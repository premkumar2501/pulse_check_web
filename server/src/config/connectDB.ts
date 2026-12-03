import mongoose from "mongoose";

export async function connectDB(dbUrl: string) {
  mongoose.set("strictQuery", true);
  try {
    await mongoose.connect(dbUrl);
    console.log("Connected to MongoDB");
  } catch (error) {
    console.error("Error connecting to MongoDB:", error);
    process.exit(1);
  }
}
