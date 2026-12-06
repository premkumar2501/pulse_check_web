import type { Request } from "express";
import { catchAsync } from "../utils/catchAsync.js";
import { sendSuccess } from "../utils/apiResponse.js";
import { HttpError } from "../utils/httpError.js";
import { HttpStatus } from "../utils/httpStatus.js";
import {
  createAlertChannel,
  deleteAlertChannel,
  getAlertChannel,
  listAlertChannelLogs,
  listAlertChannels,
  setMonitorAlertChannels,
  testAlertChannel,
  updateAlertChannel,
} from "../services/alertChannel.service.js";
import {
  alertChannelIdParamSchema,
  alertChannelLogsQuerySchema,
  createAlertChannelSchema,
  listAlertChannelsQuerySchema,
  monitorAlertChannelsParamSchema,
  setMonitorAlertChannelsSchema,
  updateAlertChannelSchema,
} from "../validators/alertChannel.schema.js";

function getOwnerId(req: Request): string {
  const ownerId = req.user?.id;
  if (!ownerId) throw new HttpError(401, "Authentication required.");
  return ownerId;
}

function getChannelId(req: Request): string {
  const parsed = alertChannelIdParamSchema.safeParse(req.params);
  if (!parsed.success) throw new HttpError(400, "Invalid alert channel id.");
  return parsed.data.id;
}

const create = catchAsync(async (req, res) => {
  const input = createAlertChannelSchema.parse(req.body);
  const channel = await createAlertChannel(getOwnerId(req), input);
  sendSuccess(
    res,
    channel,
    "Alert channel created.",
    HttpStatus.CREATED,
  );
});

const list = catchAsync(async (req, res) => {
  const query = listAlertChannelsQuerySchema.parse(req.query);
  const result = await listAlertChannels(getOwnerId(req), query);
  sendSuccess(
    res,
    result.items,
    "Alert channels retrieved.",
    HttpStatus.OK,
    {
      page: result.page,
      limit: result.limit,
      total: result.total,
      totalPages: Math.ceil(result.total / result.limit),
    },
  );
});

const detail = catchAsync(async (req, res) => {
  const channel = await getAlertChannel(getOwnerId(req), getChannelId(req));
  sendSuccess(res, channel, "Alert channel retrieved.");
});

const update = catchAsync(async (req, res) => {
  const input = updateAlertChannelSchema.parse(req.body);
  const channel = await updateAlertChannel(
    getOwnerId(req),
    getChannelId(req),
    input,
  );
  sendSuccess(res, channel, "Alert channel updated.");
});

const remove = catchAsync(async (req, res) => {
  await deleteAlertChannel(getOwnerId(req), getChannelId(req));
  res.status(HttpStatus.NO_CONTENT).end();
});

const test = catchAsync(async (req, res) => {
  const result = await testAlertChannel(getOwnerId(req), getChannelId(req));
  sendSuccess(res, result, "Test notification sent.");
});

const logs = catchAsync(async (req, res) => {
  const query = alertChannelLogsQuerySchema.parse(req.query);
  const result = await listAlertChannelLogs(
    getOwnerId(req),
    getChannelId(req),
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
  const result = await setMonitorAlertChannels(
    getOwnerId(req),
    params.data.monitorId,
    input.channelIds,
  );
  sendSuccess(res, result, "Monitor alert channels updated.");
});

export const alertChannelController = {
  create,
  list,
  detail,
  update,
  remove,
  test,
  logs,
  setForMonitor,
};
