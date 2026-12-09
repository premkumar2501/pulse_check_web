import type { Request } from "express";
import { catchAsync } from "../utils/catchAsync.js";
import { sendSuccess } from "../utils/apiResponse.js";
import { HttpError } from "../utils/httpError.js";
import { HttpStatus } from "../utils/httpStatus.js";
import { alertChannelService } from "../services";
import {
  alertChannelIdParamSchema,
  alertChannelLogsQuerySchema,
  createAlertChannelSchema,
  listAlertChannelsQuerySchema,
  monitorAlertChannelsParamSchema,
  setMonitorAlertChannelsSchema,
  updateAlertChannelSchema,
} from "../validators/alertChannel.schema.js";
import { getOwnerId } from "../utils/getOwnerId.js";
import { Types } from "mongoose";

function getChannelId(req: Request): string {
  const parsed = alertChannelIdParamSchema.safeParse(req.params);
  if (!parsed.success) throw new HttpError(400, "Invalid alert channel id.");
  return parsed.data.id;
}

function assertObjectId(id: string, field: string): Types.ObjectId {
  if (!Types.ObjectId.isValid(id)) {
    throw new HttpError(400, `${field} must be a valid ObjectId.`);
  }
  return new Types.ObjectId(id);
}

function getIdsObj(req: Request, msg = "Alert channel") {
  const ownerId = assertObjectId(getOwnerId(req), "User ID");
  const channelId = assertObjectId(getChannelId(req), "Alert channel ID");
  return { ownerId, channelId };
}

const create = catchAsync(async (req, res) => {
  const input = createAlertChannelSchema.parse(req.body);
  const channel = await alertChannelService.createAlertChannel(
    getOwnerId(req),
    input,
  );
  sendSuccess(res, channel, "Alert channel created.", HttpStatus.CREATED);
});

const list = catchAsync(async (req, res) => {
  const query = listAlertChannelsQuerySchema.parse(req.query);
  const ownerId = assertObjectId(getOwnerId(req), "User ID");
  const result = await alertChannelService.listAlertChannels(ownerId, query);
  sendSuccess(res, result.items, "Alert channels retrieved.", HttpStatus.OK, {
    page: result.page,
    limit: result.limit,
    total: result.total,
    totalPages: Math.ceil(result.total / result.limit),
  });
});

const detail = catchAsync(async (req, res) => {
  const { ownerId, channelId } = getIdsObj(req);
  const channel = await alertChannelService.getAlertChannel(ownerId, channelId);
  sendSuccess(res, channel, "Alert channel retrieved.");
});

const update = catchAsync(async (req, res) => {
  const input = updateAlertChannelSchema.parse(req.body);
  const { ownerId, channelId } = getIdsObj(req);
  const channel = await alertChannelService.updateAlertChannel(
    ownerId,
    channelId,
    input,
  );
  sendSuccess(res, channel, "Alert channel updated.");
});

const remove = catchAsync(async (req, res) => {
  const { ownerId, channelId } = getIdsObj(req);
  await alertChannelService.deleteAlertChannel(ownerId, channelId);
  res.status(HttpStatus.NO_CONTENT).end();
});

const test = catchAsync(async (req, res) => {
  const { ownerId, channelId } = getIdsObj(req);
  const result = await alertChannelService.testAlertChannel(ownerId, channelId);
  sendSuccess(res, result, "Test notification sent.");
});

const logs = catchAsync(async (req, res) => {
  const query = alertChannelLogsQuerySchema.parse(req.query);
  const { ownerId, channelId } = getIdsObj(req);
  const result = await alertChannelService.listAlertChannelLogs(
    ownerId,
    channelId,
    query,
  );
  sendSuccess(
    res,
    result.items,
    "Alert channel logs retrieved.",
    HttpStatus.OK,
    {
      page: result.page,
      limit: result.limit,
      total: result.total,
      totalPages: Math.ceil(result.total / result.limit),
    },
  );
});

const setForMonitor = catchAsync(async (req, res) => {
  const params = monitorAlertChannelsParamSchema.safeParse(req.params);
  if (!params.success) throw new HttpError(400, "Invalid monitor id.");
  const input = setMonitorAlertChannelsSchema.parse(req.body);
  const ownerId = assertObjectId(getOwnerId(req), "User ID");
  const monitorId = assertObjectId(params.data.monitorId, "Monitor ID");
  const result = await alertChannelService.setMonitorAlertChannels(
    ownerId,
    monitorId,
    input.channelIds,
  );
  sendSuccess(res, result, "Monitor alert channels updated.");
});

export default {
  create,
  list,
  detail,
  update,
  remove,
  test,
  logs,
  setForMonitor,
};
