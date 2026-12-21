import type { Request } from "express";
import { catchAsync } from "../utils/catchAsync.js";
import { sendSuccess } from "../utils/apiResponse.js";
import { HttpError } from "../utils/httpError.js";
import { HttpStatus } from "../utils/httpStatus.js";
import {
  createMonitorSchema,
  listMonitorsQuerySchema,
  monitorIdParamSchema,
  updateMonitorSchema,
} from "../validators/monitor.schema.js";
import {
  createMonitor,
  deleteMonitor,
  getMonitor,
  listMonitors,
  pauseMonitor,
  resumeMonitor,
  updateMonitor,
} from "../services/monitor.service.js";
import { getOwnerId } from "../utils/getOwnerId.js";

function getMonitorId(req: Request): string {
  const parsed = monitorIdParamSchema.safeParse(req.params);
  if (!parsed.success) throw new HttpError(400, "Invalid monitor id.");
  return parsed.data.id;
}

const create = catchAsync(async (req, res) => {
  const input = createMonitorSchema.parse(req.body);
  const monitor = await createMonitor(getOwnerId(req), input);
  sendSuccess(res, monitor, "Monitor created.", HttpStatus.CREATED);
});

const list = catchAsync(async (req, res) => {
  const query = listMonitorsQuerySchema.parse(req.query);
  const result = await listMonitors(getOwnerId(req), query);
  sendSuccess(
    res,
    result.items,
    "Monitors retrieved.",
    HttpStatus.OK,
    result.meta,
  );
});

const detail = catchAsync(async (req, res) => {
  const monitor = await getMonitor(getOwnerId(req), getMonitorId(req));
  sendSuccess(res, monitor, "Monitor retrieved.");
});

const update = catchAsync(async (req, res) => {
  const updates = updateMonitorSchema.parse(req.body);
  const result = await updateMonitor(
    getOwnerId(req),
    getMonitorId(req),
    updates,
  );
  sendSuccess(
    res,
    result.monitor,
    result.sslDisabledForHttp
      ? "Monitor updated. SSL checking was turned off because the URL uses HTTP."
      : "Monitor updated.",
  );
});

const remove = catchAsync(async (req, res) => {
  await deleteMonitor(getOwnerId(req), getMonitorId(req));
  res.status(HttpStatus.NO_CONTENT).end();
});

const pause = catchAsync(async (req, res) => {
  const monitor = await pauseMonitor(getOwnerId(req), getMonitorId(req));
  sendSuccess(res, monitor, "Monitor paused.");
});

const resume = catchAsync(async (req, res) => {
  const monitor = await resumeMonitor(getOwnerId(req), getMonitorId(req));
  sendSuccess(res, monitor, "Monitor resumed.");
});

export default {
  create,
  list,
  detail,
  update,
  remove,
  pause,
  resume,
};
