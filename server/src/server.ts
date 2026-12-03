import "dotenv/config";
import { connectDB } from "./config/connectDB";
import { app } from "./app";

const port = process.env.PORT || 3000;

(async () => {
    connectDB(process.env.DATABASE_URL as string);
    app.listen(port, () => {
        console.log("Server listen the port" + port)
    })
})()