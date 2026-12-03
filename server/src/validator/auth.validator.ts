import { z } from "zod";

const createUserSchema = z.object({
  name: z
    .string()
    .trim()
    .min(1, "Name is required")
    .max(100, "Name must be at most 100 Charactors"),
  email: z.string().trim().toLowerCase().min(1, "Email is required"),
  password: z.string().min(8, "Password must be 8 charactors"),
});

const loginUserScheme = z.object({
  email: z.string().trim().toLowerCase().min(1, "Email is required"),
  password: z.string().min(8, "Password must be 8 charactors"),
});

export default { createUserSchema, loginUserScheme };
