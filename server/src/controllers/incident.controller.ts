import type { Request } from "express";
import { catchAsync } from "../utils/catchAsync.js";
import { sendSuccess } from "../utils/apiResponse.js";
import { HttpError } from "../utils/httpError.js";
import { HttpStatus } from "../utils/httpStatus.js";
import {
  acknowledgeIncident,
  addIncidentNote,
  getIncident,
  getIncidentSummary,
  listIncidents,
  listMonitorIncidents,
} from "../services/incident.service.js";
import {
  incidentIdParamSchema,
  incidentNoteBodySchema,
  listIncidentsQuerySchema,
  monitorIncidentParamSchema,
} from "../validators/incident.schema.js";
import { getOwnerId } from "../utils/getOwnerId.js";

function getIncidentId(req: Request): string {
  const parsed = incidentIdParamSchema.safeParse(req.params);
  if (!parsed.success) throw new HttpError(400, "Invalid incident id.");
  return parsed.data.id;
}

function getMonitorId(req: Request): string {
  const parsed = monitorIncidentParamSchema.safeParse(req.params);
  if (!parsed.success) throw new HttpError(400, "Invalid monitor id.");
  return parsed.data.monitorId;
}

const list = catchAsync(async (req, res) => {
  const query = listIncidentsQuerySchema.parse(req.query);
  const result = await listIncidents(getOwnerId(req), query);
  sendSuccess(
    res,
    result.items,
    "Incidents retrieved.",
    HttpStatus.OK,
    result.meta,
  );
});

const detail = catchAsync(async (req, res) => {
  const incident = await getIncident(getOwnerId(req), getIncidentId(req));
  sendSuccess(res, incident, "Incident retrieved.");
});

const acknowledge = catchAsync(async (req, res) => {
  const incident = await acknowledgeIncident(
    getOwnerId(req),
    getIncidentId(req),
  );
  sendSuccess(res, incident, "Incident acknowledged.");
});

const addNote = catchAsync(async (req, res) => {
  const input = incidentNoteBodySchema.parse(req.body);
  const incident = await addIncidentNote(
    getOwnerId(req),
    getIncidentId(req),
    input,
  );
  sendSuccess(res, incident, "Incident note added.");
});

const listForMonitor = catchAsync(async (req, res) => {
  const query = listIncidentsQuerySchema.parse(req.query);
  const result = await listMonitorIncidents(
    getOwnerId(req),
    getMonitorId(req),
    query,
  );
  sendSuccess(
    res,
    result.items,
    "Monitor incidents retrieved.",
    HttpStatus.OK,
    result.meta,
  );
});

const summary = catchAsync(async (req, res) => {
  const result = await getIncidentSummary(getOwnerId(req));
  sendSuccess(res, result, "Incident summary retrieved.");
});

export const incidentController = {
  list,
  detail,
  acknowledge,
  addNote,
  listForMonitor,
  summary,
};
