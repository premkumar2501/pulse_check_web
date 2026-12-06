import type { Request } from "express";
import { catchAsync } from "../utils/catchAsync.js";
import { sendSuccess } from "../utils/apiResponse.js";
import { HttpError } from "../utils/httpError.js";
import { HttpStatus } from "../utils/httpStatus.js";
import {
  checkHistoryQuerySchema,
  checkNowIdParamSchema,
  monitorStatsIdParamSchema,
  monitorStatsQuerySchema,
  monitorSummaryQuerySchema,
  sparklinesQuerySchema,
} from "../validators/checkResult.schema.js";
import {
  enqueueManualCheck,
  listCheckResults,
} from "../services/checkResult.service.js";
import {
  getMonitorStats,
  getMonitorSummary,
  getMonitorSparklines,
} from "../services/stats.service.js";

function getOwnerId(req: Request): string {
  const ownerId = req.user?.id;
  if (!ownerId) throw new HttpError(401, "Authentication required.");
  return ownerId;
}

function parseMonitorId(
  req: Request,
  schema: typeof monitorStatsIdParamSchema | typeof checkNowIdParamSchema,
): string {
  const parsed = schema.safeParse(req.params);
  if (!parsed.success) throw new HttpError(400, "Invalid monitor id.");
  return parsed.data.id;
}

const checks = catchAsync(async (req, res) => {
  const query = checkHistoryQuerySchema.parse(req.query);
  const result = await listCheckResults(
    getOwnerId(req),
    parseMonitorId(req, monitorStatsIdParamSchema),
    query,
  );
  sendSuccess(
    res,
    result.items,
    "Check results retrieved.",
    HttpStatus.OK,
    result.meta,
  );
});

const stats = catchAsync(async (req, res) => {
  const query = monitorStatsQuerySchema.parse(req.query);
  const result = await getMonitorStats(
    getOwnerId(req),
    parseMonitorId(req, monitorStatsIdParamSchema),
    query.range,
  );
  sendSuccess(res, result, "Monitor statistics retrieved.");
});

const checkNow = catchAsync(async (req, res) => {
  const result = await enqueueManualCheck(
    getOwnerId(req),
    parseMonitorId(req, checkNowIdParamSchema),
  );
  sendSuccess(
    res,
    result,
    "Manual check queued.",
    HttpStatus.ACCEPTED,
  );
});

const summary = catchAsync(async (req, res) => {
  monitorSummaryQuerySchema.parse(req.query);
  const result = await getMonitorSummary(getOwnerId(req));
  sendSuccess(res, result, "Monitor summary retrieved.");
});

const sparklines = catchAsync(async (req, res) => {
  const query = sparklinesQuerySchema.parse(req.query);
  const result = await getMonitorSparklines(getOwnerId(req), query.ids);
  sendSuccess(res, result.items, "Monitor sparklines retrieved.");
});

export const monitorStatsController = {
  checks,
  stats,
  checkNow,
  summary,
  sparklines,
};
