import type { Request } from "express";
import { catchAsync } from "../utils/catchAsync.js";
import { sendSuccess } from "../utils/apiResponse.js";
import { HttpError } from "../utils/httpError.js";
import { HttpStatus } from "../utils/httpStatus.js";
import {
  createStatusPage,
  deleteStatusPage,
  getStatusPageDetail,
  isStatusSlugAvailable,
  listStatusPages,
  updateStatusPage,
} from "../services/statusPage.service.js";
import {
  statusPageCreateSchema,
  statusPageEmptyQuerySchema,
  statusPageIdParamSchema,
  statusPageSlugAvailableQuerySchema,
  statusPageUpdateSchema,
} from "../validators/statusPage.schema.js";

function getOwnerId(req: Request): string {
  const ownerId = req.user?.id;
  if (!ownerId) throw new HttpError(401, "Authentication required.");
  return ownerId;
}

function getPageId(req: Request): string {
  return statusPageIdParamSchema.parse(req.params).id;
}

const create = catchAsync(async (req, res) => {
  statusPageEmptyQuerySchema.parse(req.query);
  const input = statusPageCreateSchema.parse(req.body);
  const page = await createStatusPage(getOwnerId(req), input);
  sendSuccess(res, page, "Status page created.", HttpStatus.CREATED);
});

const list = catchAsync(async (req, res) => {
  statusPageEmptyQuerySchema.parse(req.query);
  const pages = await listStatusPages(getOwnerId(req));
  sendSuccess(res, pages, "Status pages retrieved.");
});

const detail = catchAsync(async (req, res) => {
  statusPageEmptyQuerySchema.parse(req.query);
  const page = await getStatusPageDetail(getOwnerId(req), getPageId(req));
  sendSuccess(res, page, "Status page retrieved.");
});

const update = catchAsync(async (req, res) => {
  statusPageEmptyQuerySchema.parse(req.query);
  const input = statusPageUpdateSchema.parse(req.body);
  const page = await updateStatusPage(
    getOwnerId(req),
    getPageId(req),
    input,
  );
  sendSuccess(res, page, "Status page updated.");
});

const remove = catchAsync(async (req, res) => {
  statusPageEmptyQuerySchema.parse(req.query);
  await deleteStatusPage(getOwnerId(req), getPageId(req));
  res.status(HttpStatus.NO_CONTENT).end();
});

const slugAvailable = catchAsync(async (req, res) => {
  const query = statusPageSlugAvailableQuerySchema.parse(req.query);
  const available = await isStatusSlugAvailable(query.slug);
  sendSuccess(res, { available }, "Status page slug availability checked.");
});

export const statusPageController = {
  create,
  list,
  detail,
  update,
  remove,
  slugAvailable,
};
