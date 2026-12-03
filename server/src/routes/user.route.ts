import { Router } from "express";

const router = Router()

router.post("/register", (req, res) => {
    res.send("User register succussfully")
})

export default router