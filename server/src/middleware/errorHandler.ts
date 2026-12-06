import type { ErrorRequestHandler } from "express";
import mongoose from "mongoose";
import { ZodError } from "zod";
import { HttpError } from "../utils/httpError.js";

export const errorHandler: ErrorRequestHandler = (
  error: unknown,
  _req,
  res,
  _next,
) => {
  if (error instanceof HttpError) {
    res
      .status(error.statusCode)
      .json({ status: "error", message: error.message });
    return;
  }

  if (
    error instanceof mongoose.mongo.MongoServerError &&
    (error.code === 11000 || error.code === 11001)
  ) {
    res
      .status(409)
      .json({
        status: "error",
        message: "A record with that value already exists.",
      });
    return;
  }

  if (error instanceof mongoose.Error.CastError) {
    res
      .status(400)
      .json({
        status: "error",
        message: "The requested resource has an invalid identifier.",
      });
    return;
  }

  if (error instanceof mongoose.Error.ValidationError) {
    res.status(400).json({
      status: "error",
      message: "Request validation failed.",
      errors: Object.values(error.errors).map((issue) => ({
        field: issue.path,
        message: issue.message,
      })),
    });
    return;
  }

  if (error instanceof ZodError) {
    res.status(400).json({
      status: "error",
      message: "Request validation failed.",
      errors: error.issues.map((issue) => ({
        field: issue.path.length > 0 ? issue.path.join(".") : "body",
        message: issue.message,
      })),
    });
    return;
  }

  if (
    error instanceof SyntaxError &&
    "status" in error &&
    error.status === 400
  ) {
    res
      .status(400)
      .json({
        status: "error",
        message: "The request body contains invalid JSON.",
      });
    return;
  }

  if (process.env.NODE_ENV === "production") {
    console.error(
      "Unhandled API error:",
      error instanceof Error ? error.name : "Unknown error",
    );
  } else if (error instanceof Error) {
    console.error("Unhandled API error:", {
      name: error.name,
      message: error.message,
      stack: error.stack,
    });
  } else {
    console.error("Unhandled API error:", error);
  }
  res
    .status(500)
    .json({ status: "error", message: "An unexpected error occurred." });
};
