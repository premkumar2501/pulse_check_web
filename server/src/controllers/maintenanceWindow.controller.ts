import type { Request } from "express";
import { maintenanceService } from "../services";
import { catchAsync } from "../utils/catchAsync.js";
import { sendSuccess } from "../utils/apiResponse.js";
import { HttpStatus } from "../utils/httpStatus.js";
import {
  createMaintenanceWindowSchema,
  deleteMaintenanceWindowQuerySchema,
  emptyMaintenanceWindowQuerySchema,
  listMaintenanceWindowsQuerySchema,
  maintenanceWindowIdParamSchema,
  updateMaintenanceWindowSchema,
} from "../validators/maintenanceWindow.schema.js";
import { getOwnerId } from "../utils/getOwnerId.js";

function getWindowId(req: Request): string {
  return maintenanceWindowIdParamSchema.parse(req.params).id;
}

const create = catchAsync(async (req, res) => {
  emptyMaintenanceWindowQuerySchema.parse(req.query);
  const input = createMaintenanceWindowSchema.parse(req.body);
  const window = await maintenanceService.createMaintenanceWindow(
    getOwnerId(req),
    input,
  );
  sendSuccess(res, window, "Maintenance window created.", HttpStatus.CREATED);
});

const list = catchAsync(async (req, res) => {
  const query = listMaintenanceWindowsQuerySchema.parse(req.query);
  const result = await maintenanceService.listMaintenanceWindows(
    getOwnerId(req),
    query,
  );
  sendSuccess(
    res,
    result.items,
    "Maintenance windows retrieved.",
    HttpStatus.OK,
    result.meta,
  );
});

const detail = catchAsync(async (req, res) => {
  emptyMaintenanceWindowQuerySchema.parse(req.query);
  const window = await maintenanceService.getMaintenanceWindow(
    getOwnerId(req),
    getWindowId(req),
  );
  sendSuccess(res, window, "Maintenance window retrieved.");
});

const update = catchAsync(async (req, res) => {
  emptyMaintenanceWindowQuerySchema.parse(req.query);
  const input = updateMaintenanceWindowSchema.parse(req.body);
  const window = await maintenanceService.updateMaintenanceWindow(
    getOwnerId(req),
    getWindowId(req),
    input,
  );
  sendSuccess(res, window, "Maintenance window updated.");
});

const endNow = catchAsync(async (req, res) => {
  emptyMaintenanceWindowQuerySchema.parse(req.query);
  const window = await maintenanceService.endMaintenanceWindowNow(
    getOwnerId(req),
    getWindowId(req),
  );
  sendSuccess(res, window, "Maintenance window ended.");
});

const remove = catchAsync(async (req, res) => {
  const query = deleteMaintenanceWindowQuerySchema.parse(req.query);
  await maintenanceService.deleteMaintenanceWindow(
    getOwnerId(req),
    getWindowId(req),
    query.force,
  );
  res.status(HttpStatus.NO_CONTENT).end();
});

export default {
  create,
  list,
  detail,
  update,
  endNow,
  remove,
};
