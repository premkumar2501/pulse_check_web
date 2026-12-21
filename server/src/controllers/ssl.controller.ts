import type { Request } from "express";
import { catchAsync } from "../utils/catchAsync.js";
import { sendSuccess } from "../utils/apiResponse.js";
import { HttpStatus } from "../utils/httpStatus.js";
import { getOwnerId } from "../utils/getOwnerId.js";
import { checkNow, getMonitorSsl, getSslSummary, listExpiringSsl } from "../services/ssl.service.js";
import { expiringSslQuerySchema, sslMonitorIdSchema } from "../validators/ssl.schema.js";
import { HttpError } from "../utils/httpError.js";

function monitorId(req: Request): string {
  const parsed = sslMonitorIdSchema.safeParse(req.params);
  if (!parsed.success) throw new HttpError(400, "Invalid monitor id.");
  return parsed.data.id;
}

const detail = catchAsync(async (req, res) => {
  const result = await getMonitorSsl(getOwnerId(req), monitorId(req));
  sendSuccess(res, result, "SSL certificate status retrieved.");
});

const check = catchAsync(async (req, res) => {
  await checkNow(getOwnerId(req), monitorId(req));
  sendSuccess(res, { queued: true }, "SSL check queued.", HttpStatus.ACCEPTED);
});

const summary = catchAsync(async (req, res) => {
  const result = await getSslSummary(getOwnerId(req));
  sendSuccess(res, result, "SSL summary retrieved.");
});

const expiring = catchAsync(async (req, res) => {
  const query = expiringSslQuerySchema.parse(req.query);
  const result = await listExpiringSsl(getOwnerId(req), query);
  sendSuccess(res, result.items, "Expiring SSL certificates retrieved.", HttpStatus.OK, result.meta);
});

export default { detail, check, summary, expiring };
