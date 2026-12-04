import type { RequestHandler, Response } from "express";
import type { ParamsDictionary } from "express-serve-static-core";
import { z } from "zod";

function respondWithValidationErrors(
  res: Response,
  issues: z.ZodIssue[],
): void {
  res.status(400).json({
    status: "error",
    message: "Request validation failed.",
    errors: issues.map((issue) => ({
      field: issue.path.length > 0 ? issue.path.join(".") : "request",
      message: issue.message,
    })),
  });
}

export function validateRequest<TSchema extends z.ZodType>(
  schema: TSchema,
): RequestHandler<ParamsDictionary, unknown, z.output<TSchema>> {
  return (req, res, next) => {
    const result = schema.safeParse(req.body);

    if (!result.success) {
      console.log(result.error, "RESULT")
      respondWithValidationErrors(res, result.error.issues);
      return;
    }

    req.body = result.data;
    next();
  };
}

export function validateParams<TSchema extends z.ZodType>(
  schema: TSchema,
): RequestHandler {
  return (req, res, next) => {
    const result = schema.safeParse(req.params);
    if (!result.success) {
      respondWithValidationErrors(res, result.error.issues);
      return;
    }

    next();
  };
}

export function validateQuery<TSchema extends z.ZodType>(
  schema: TSchema,
): RequestHandler {
  return (req, res, next) => {
    const result = schema.safeParse(req.query);
    if (!result.success) {
      respondWithValidationErrors(res, result.error.issues);
      return;
    }

    next();
  };
}
