import express from "express"
import mongoose from "mongoose"
import {Sequelize, DataTypes } from "sequelize";
const app = express()
app.use (express.json())
app.listen (3000,()=>{
    console.log("Сервер запущен на http://localhost:3000")
})

const sequelize = new Sequelize({
    dialect: "postgres",
    host: "localhost",
    port: 5432,
    username: "postgres",
    password: "12345",
    database: "pr19"
})

const User = sequelize.define('User', {
    ID: { type: DataTypes.INTEGER, primaryKey: true, autoIncrement: true},
    first_name: { type: DataTypes.STRING, allowNull: false },
    last_name: { type: DataTypes.STRING, allowNull: false },
    age: { type: DataTypes.INTEGER}
});

User.sync ({alter: true})

mongoose.connect("mongodb://YourMongoAdmin:1234@localhost:27017/admin")
    .then(() => console.log("MongoDB connected"))
    .catch((err) => console.log(err))
    const userSchema = new mongoose.Schema({
    first_name: { type: String, required: true },
    last_name: { type: String, required: true },
    age: { type: Number },
    updated_at: { type: Date, default: Date.now },
    created_at: { type: Date, default: Date.now }
})
const UserModel = mongoose.model("User", userSchema)

app.post("/pg/users", async (req, res) => {
    const{first_name, last_name, age} = req.body
    try {
        const user = await User.create({first_name, last_name, age})
        return res.json ({message: "Пользователь создан"})
    } catch (error:any) {
        return res.json ({error: error.message})
    }
})


app.patch("/pg/users/:id", async (req, res) => {
    const {id} = req.params
    const {first_name, last_name, age} = req.body
    try {
        const user = await User.update({first_name, last_name, age}, {where:{ID:id}})
        return res.json ({message: "Пользователь изменен"})
    } catch (error:any) {
        return res.json ({error: error.message})
    }
})


app.get("/pg/users", async (req, res) => {
    try {
        const users = await User.findAll()
        return res.json ({users: users})
    } catch (error:any) {
        return res.json ({error: error.message})
    }
})


app.get("/pg/users/:id", async (req, res) => {
    const {id} = req.params
    try {
        const user = await User.findByPk(id)
        return res.json ({user: user})
    } catch (error:any) {
        return res.json ({error: error.message})
    }
})


app.delete("/pg/users/:id", async (req, res) => {
    const {id} = req.params
    try {
        const user = await User.findByPk(id)
        if (!user) return res.json ({error: "Пользователь не найден"})
        user.destroy()
        return res.json ({message: "Пользователь уничтожен <з"})
    } catch (error:any) {
        return res.json ({error: error.message})
    }
})


app.post("/mong/users", async (req, res) => {
    const{first_name, last_name, age} = req.body
    try {
        const user = await UserModel.create({first_name, last_name, age})
        return res.json ({message: "Пользователь создан"})
    } catch (error:any) {
        return res.json ({error: error.message})
    }
})


app.patch("/mong/users/:id", async (req, res) => {
    const {id} = req.params
    const {first_name, last_name, age} = req.body
    try {
        const user = await UserModel.findByIdAndUpdate(id, {first_name, last_name, age, updated_at: new Date()})
        return res.json ({message: "Пользователь изменен"})
    } catch (error:any) {
        return res.json ({error: error.message})
    }
})


app.get("/mong/users", async (req, res) => {
    try {
        const users = await UserModel.find()
        return res.json ({users: users})
    } catch (error:any) {
        return res.json ({error: error.message})
    }
})


app.get("/mong/users/:id", async (req, res) => {
    const {id} = req.params
    try {
        const user = await UserModel.findById(id)
        return res.json ({user: user})
    } catch (error:any) {
        return res.json ({error: error.message})
    }
})


app.delete("/mong/users/:id", async (req, res) => {
    const {id} = req.params
    try {
        const user = await UserModel.findByIdAndDelete(id)
        return res.json ({message: "Пользователь уничтожен <з"})
    } catch (error:any) {
        return res.json ({error: error.message})
    }
})

