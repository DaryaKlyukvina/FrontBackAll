const express = require('express');
const bcrypt = require('bcrypt');
const jwt = require('jsonwebtoken');
const {createClient} = require('redis');

const app = express();
app.use(express.json());

const port = 3000;

const ACESS_TOKEN_SECRET = 'access_secret'
const REFRESH_SECRET = 'refresh_secret'

const ACCESS_EXPIRES_IN = '15m';
const REFRESH_EXPIRES_IN = '7d';

const USER_CASHE_TTL = 60
const PRODUCT_CACHE_TTL = 600

const users = []
const products = [
    { id: "0", name: "Ноутбук ASUS ROG", price: 85000, description: "Игровой ноутбук с RTX 4060" },
    { id: "1", name: "Монитор LG 27", price: 32000, description: "IPS монитор 2K 144Hz"},
    { id: "2", name: "Мышь Logitech G502", price: 5500, description: "Игровая мышь с настраиваемым весом" },
    { id: "3", name: "Клавиатура HyperX Alloy", price: 7000, description: "Механическая клавиатура с RGB" },
    { id: "4", name: "Наушники Sony WH-1000XM5", price: 22000, description: "Беспроводные с шумоподавлением" },
    { id: "5", name: "iPhone 15", price: 90000, description: "Флагман Apple 2023" },
    { id: "6", name: "Samsung Galaxy S24", price: 75000, description: "Флагман Samsung с AI" },
    { id: "7", name: "Веб-камера Logitech C920", price: 8500, description: "Full HD 1080p для стриминга" },
    { id: "8", name: "SSD Samsung 970 EVO 1TB", price: 9000, description: "NVMe M.2 накопитель" },
    { id: "9", name: "Коврик SteelSeries QcK XXL", price: 3500, description: "Игровой коврик 900x400мм" },
]
const refreshTokens = new Set()

const redisClient = createClient({
    url: 'redis://localhost:6379'
});

redisClient.on('error', (err) => console.error('Redis Client Error', err));

const initRedis = async() => {
    await redisClient.connect();
    console.log('Connected to Redis');
}

const generateAccessToken = (user) => {
    return jwt.sign({
      sub: user.id,
      username: user.username,
      role: user.role
    },
    ACESS_TOKEN_SECRET, 
    {
      expiresIn: ACCESS_EXPIRES_IN
    }
  );
}

const generateRefreshToken = (user) => {
  return jwt.sign({
    sub: user.id,
    username: user.username,
    role: user.role
  },
  REFRESH_SECRET,
  {
    expiresIn: REFRESH_EXPIRES_IN
  }
);
}

const authMiddleware = (req, res, next) => {
  const header = req.headers.authorization || ''
  const [scheme, token] = header.split(' ')

  if(scheme !== 'Bearer' || !token) {
    return res.status(401).json({message: 'Пользователь не авторизован'})
  }
    try {
      const payload = jwt.verify(token, ACESS_TOKEN_SECRET)
      const user = users.find(u => u.id === payload.sub)
      if(!user || user.blocked) {
        return res.status(401).json({message: 'Пользователь не найден или доступ запрещен'})
      }
      req.user = payload // Добавляем информацию о пользователе в объект запроса
      next()
    } catch (err) {
      return res.status(401).json({message: 'Неверный токен'})
    }
  }

const roleMiddleware = (allowedRoles) => {
  return (req, res, next) => {
    if (!req.user || !allowedRoles
      .includes(req.user.role)) {
      return res.status(403).json({message: 'Доступ запрещен'})
    }
    next()
  }
}

  const casheMiddleware = (KeyBuilder, ttl) => {
    return async (req, res, next) => {
      try {
        const key = KeyBuilder(req) // Получаем данные из Redis по ключу, функция возвращает путь к данным в Redis 
        // (например, для пользователя - user:{id}, для продукта - product:{id})
        const cachedData = await redisClient.get(key)

        if (cachedData) {
          console.log('Данные получены из кеша')
          return res.json({soucrce: 'cache', data: JSON.parse(cachedData)})
        }
        // Если данных нет в кеше, то выполняем запрос к базе данных

        req.cacheKey = key // Сохраняем ключ для кеширования данных после получения их из базы данных
        req.cacheTTL = ttl // Сохраняем время жизни кеша
        next()
      } catch (err) {
        console.error('Ошибка кеширования:', err)
        next() // В случае ошибки кеширования продолжаем выполнение запроса без кеша
      }
    }
  } 

  const saveToCache = async (key, data, ttl) => {
    try {
      await redisClient.setEx(key, ttl, JSON.stringify(data),{
    EX: ttl
    })
    } catch (err) {
      console.error('Ошибка сохранения в кеш:', err)
    }
  }

  const invalidateUsersCache = async (userId = null) => {
    try {
      await redisClient.del("user:all")
      if (userId) {
        await redisClient.del(`user:${userId}`)
      }
    } catch (err) {
      console.error('Ошибка инвалидации кеша пользователей:', err)
    }
  }

  app.post('/api/auth/register', async (req, res) => {
    const {username, password, role} = req.body
    if (!username || !password) {
      return res.status(400).json({message: 'Имя пользователя и пароль обязательны'})
    }

    const exist = users.some(u => u.username === username)
    if (exist) {
      return res.status(409).json({message: 'Пользователь с таким именем уже существует'})
    }

    const passwordHash = await bcrypt.hash(password, 10) // количество раундов для хеширования пароля
    const user = {
      id:String(users.length + 1),
      username,
      passwordHash,
      role: role || 'user',
      blocked: false
    }
    users.push(user)

    res.status(201).json({
      id: user.id,
      username: user.username,
      role: user.role,
      blocked: user.blocked
    })
  })

  app.post('/api/auth/login', async (req, res) => {
    const {username, password} = req.body

    if (!username || !password) {
      return res.status(400).json({message: 'Имя пользователя и пароль обязательны'})
    }

    const user = users.find(u => u.username === username)
    if (!user || user.blocked) {
      return res.status(401).json({message: 'Пользователь не найден или доступ запрещен'})
    }

    const isValid = await bcrypt.compare(password, user.passwordHash)
    if (!isValid) {
      return res.status(401).json({message: 'Неверный пароль'})
    }

    const accessToken = generateAccessToken(user)
    const refreshToken = generateRefreshToken(user)

    refreshTokens.add(refreshToken)

    res.json({accessToken, refreshToken})
  })

  app.post('/api/auth/refresh', (req, res) => {
    const {refreshToken} = req.body

    if (!refreshToken || !refreshTokens.has(refreshToken)) {
      return res.status(401).json({message: 'Неверный токен обновления'})
    }

    try {
      const payload = jwt.verify(refreshToken, REFRESH_SECRET)

      const user = users.find(u => u.id === payload.sub)
      if (!user || user.blocked) {
        return res.status(401).json({message: 'Пользователь не найден или доступ запрещен'})
      }

      refreshTokens.delete(refreshToken)

      const newAccessToken = generateAccessToken(user)
      const newRefreshToken = generateRefreshToken(user)

      refreshTokens.add(newRefreshToken)

      res.json({accessToken: newAccessToken, refreshToken: newRefreshToken})
    } catch (err) {
      return res.status(401).json({message: 'Неверный токен обновления'})
    }
  })

  app.get('/api/auth/me', authMiddleware, roleMiddleware(['user', 'seller', 'admin']), (req, res) => {
    const user = users.find(u => u.id === req.user.sub)

    res.json({
      id: user.id,
      username: user.username,
      role: user.role,
      blocked: user.blocked
    })
  })

  app.get('/api/auth/users', authMiddleware, roleMiddleware(['admin']),
    casheMiddleware(() => 'user:all', USER_CASHE_TTL), 
    async (req, res) => {
      const data = users.map(u => ({
        id: u.id,
        username: u.username,
        role: u.role,
        blocked: u.blocked
      }))
      await saveToCache(req.cacheKey, data, req.cacheTTL) // Сохраняем данные в кеш после получения их из базы данных
      res.json({source: 'server', data})
    })

    app.get('/api/auth/users/:id', authMiddleware, roleMiddleware(['admin']),
    casheMiddleware(req => `user:${req.params.id}`, USER_CASHE_TTL), 
    async (req, res) => {
      const user = users.find(u => u.id === req.params.id)

      if (!user || user.blocked) {
        return res.status(404).json({message: 'Пользователь не найден'})
      }
      
      const data = {
        id: user.id,
        username: user.username,
        role: user.role,
        blocked: user.blocked
      }
      await saveToCache(req.cacheKey, data, req.cacheTTL) // Сохраняем данные в кеш после получения их из базы данных
      res.json({source: 'server', data})
    })

  app.put('/api/auth/users/:id/block', authMiddleware, roleMiddleware(['admin']), async (req, res) => {
    const user = users.find(u => u.id === req.params.id)
    if (!user) {
      return res.status(404).json({message: 'Пользователь не найден'})
    }
    
    if (username !== undefined) user.username = username
    if (role !== undefined) user.role = role
    if (blocked !== undefined) user.blocked = blocked

    await invalidateUsersCache(user.id) // Инвалидация кеша для всех пользователей и конкретного пользователя при изменении его данных
    res.json({  
      id: user.id,
      username: user.username,
      role: user.role,
      blocked: user.blocked
    })
  })

  app.delete('/api/auth/users/:id', authMiddleware, roleMiddleware(['admin']), async (req, res) => {
    const user = users.find(u => u.id === req.params.id)
    if (!user) {
      return res.status(404).json({message: 'Пользователь не найден'})
    }
    user.blocked = true
    await invalidateUsersCache(user.id) // Инвалидация кеша для всех пользователей и конкретного пользователя при изменении его данных
    res.json({message: 'Пользователь заблокирован'})
  })

  app.get('/api/products', casheMiddleware(() => 'products:all', PRODUCT_CACHE_TTL), async (req, res) => {
      const data = products.map((product) => ({
        id: product.id,
        name: product.name,
        price: product.price,
        description: product.description
      }))

      await saveToCache(req.cacheKey, data, req.cacheTTL) // Сохраняем данные в кеш после получения их из базы данных

      res.json({source: 'server', data})
    })

  app.get('/api/products/:id', casheMiddleware(req => `products:${req.params.id}`, PRODUCT_CACHE_TTL), 
    async (req, res) => {
      const product = products.find(product => product.id === req.params.id)

      if (!product) {
        return res.status(404).json({message: 'Товар не найден'})
      }
      
      const data = {
        id: product.id,
        name: product.name,
        price: product.price,
        description: product.description
      }
      await saveToCache(req.cacheKey, data, req.cacheTTL) // Сохраняем данные в кеш после получения их из базы данных
      res.json({source: 'server', data})
    })

  initRedis().then(() => {
    app.listen(port, () => {
      console.log(`Server running on port ${port}`)
    })
  })