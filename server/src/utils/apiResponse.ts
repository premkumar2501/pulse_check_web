import { Response } from "express";
import { HttpStatus, HttpStatusCode } from "./httpStatus";

type FieldError = { field: string; message: string };

export const sendSuccess = <T>(
  res: Response,
  data: T,
  message = "success",
  statusCode: HttpStatusCode = HttpStatus.OK,
  meta?: Record<string, unknown>,
) => {
  return res.status(statusCode).json({
    status: "success",
    message,
    data,
    ...(meta && { meta }),
  });
};

export const sendError = (
  res: Response,
  message = "Somethong went wrong",
  statusCode: HttpStatusCode = HttpStatus.INTERNAL_SERVER_ERROR,
  error?: FieldError[],
) => {
  return res.status(statusCode).json({
    status: "error",
    message,
    ...(error && { error }),
  });
};
