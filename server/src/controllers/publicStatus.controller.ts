import { catchAsync } from "../utils/catchAsync.js";
import { sendSuccess } from "../utils/apiResponse.js";
import { HttpError } from "../utils/httpError.js";
import { HttpStatus } from "../utils/httpStatus.js";
import { getPublicStatusPage } from "../services/statusPage.service.js";
import {
  publicStatusSlugParamSchema,
  statusPageEmptyQuerySchema,
} from "../validators/statusPage.schema.js";

const get = catchAsync(async (req, res) => {
  statusPageEmptyQuerySchema.parse(req.query);
  const { slug } = publicStatusSlugParamSchema.parse(req.params);
  const result = await getPublicStatusPage(slug);
  if (result.kind === "private") {
    res.setHeader("X-Robots-Tag", "noindex");
    throw new HttpError(HttpStatus.NOT_FOUND, "Status page not found.");
  }
  if (result.kind === "not_found") {
    throw new HttpError(HttpStatus.NOT_FOUND, "Status page not found.");
  }

  res.setHeader(
    "Cache-Control",
    "public, max-age=30, stale-while-revalidate=60",
  );
  res.setHeader("ETag", result.etag);
  const suppliedEtags = req.get("If-None-Match")?.split(",") ?? [];
  if (
    suppliedEtags.some(
      (etag) =>
        etag.trim().replace(/^W\//, "") === result.etag || etag.trim() === "*",
    )
  ) {
    res.status(304).end();
    return;
  }
  sendSuccess(res, result.payload, "Public status retrieved.");
});

export const publicStatusController = { get };
