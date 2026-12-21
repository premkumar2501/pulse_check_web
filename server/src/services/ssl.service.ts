import { connect as tlsConnect, type PeerCertificate, type TLSSocket } from "node:tls";
import { Types } from "mongoose";
import { Monitor } from "../models/monitor.model.js";
import { enqueueImmediateSslCheck } from "../queues/ssl.queue.js";
import maintenanceService from "./maintenance.service.js";
import * as notificationService from "./notification.service.js";
import { assertSafeUrl } from "../utils/ssrf.js";
import { HttpError } from "../utils/httpError.js";
import { daysRemaining, deriveSslStatus, isRenewal, nextThreshold, type SslStatus } from "../utils/sslDates.js";
import { enforceInMemoryRateLimit } from "../utils/inMemoryRateLimiter.js";

const SSL_TIMEOUT_MS = 10_000;
const DAY_MS = 86_400_000;
const CERTIFICATE_ERROR_CODES = [
  "TIMEOUT",
  "DNS_FAILED",
  "CONNECTION_REFUSED",
  "TLS_ERROR",
  "UNSAFE_URL",
  "NOT_HTTPS",
] as const;
type SslErrorCode = (typeof CERTIFICATE_ERROR_CODES)[number];
type SslAlertEvent = "ssl_expiring" | "ssl_expired";

interface CertificateRead {
  validFrom: Date;
  validTo: Date;
  issuer?: string;
  subject?: string;
  fingerprint256: string;
  authorized: boolean;
  authorizationError: string | null;
  status: SslStatus;
}

interface CertificateReadFailure {
  status: "error";
  errorCode: SslErrorCode;
}

type CertificateReadResult = CertificateRead | CertificateReadFailure;

function certificateName(value: unknown): string | undefined {
  return typeof value === "string" && value.length > 0 ? value.slice(0, 200) : undefined;
}

function errorCodeFrom(error: unknown): SslErrorCode {
  if (error instanceof HttpError) {
    if (error.message.includes("could not be resolved")) return "DNS_FAILED";
    if (error.message.includes("restricted") || error.message.includes("not allowed")) return "UNSAFE_URL";
    if (error.message.includes("must use HTTP or HTTPS")) return "NOT_HTTPS";
    return "TLS_ERROR";
  }
  if (typeof error === "object" && error !== null && "code" in error) {
    const code = String(error.code);
    if (code === "ETIMEDOUT" || code === "ESOCKETTIMEDOUT") return "TIMEOUT";
    if (["ENOTFOUND", "EAI_AGAIN", "EAI_FAIL"].includes(code)) return "DNS_FAILED";
    if (["ECONNREFUSED", "ECONNRESET", "EHOSTUNREACH", "ENETUNREACH"].includes(code)) return "CONNECTION_REFUSED";
  }
  return "TLS_ERROR";
}

function readPeerCertificate(
  hostname: string,
  address: string,
  port: number,
): Promise<{ certificate: PeerCertificate; authorized: boolean; authorizationError: string | null } | CertificateReadFailure> {
  return new Promise((resolve) => {
    let finished = false;
    let socket: TLSSocket;
    const finish = (result: { certificate: PeerCertificate; authorized: boolean; authorizationError: string | null } | CertificateReadFailure) => {
      if (finished) return;
      finished = true;
      socket.destroy();
      resolve(result);
    };
    try {
      // The IP comes from assertSafeUrl's one checked DNS lookup; servername preserves SNI and certificate hostname validation.
      socket = tlsConnect({
        host: address,
        port,
        servername: hostname,
        rejectUnauthorized: false,
      });
      socket.setTimeout(SSL_TIMEOUT_MS);
      socket.once("secureConnect", () => {
        try {
          const certificate = socket.getPeerCertificate();
          if (!certificate || Object.keys(certificate).length === 0) {
            finish({ status: "error", errorCode: "TLS_ERROR" });
            return;
          }
          finish({
            certificate,
            authorized: socket.authorized,
            authorizationError: socket.authorizationError
              ? String(socket.authorizationError).slice(0, 80)
              : null,
          });
        } catch {
          finish({ status: "error", errorCode: "TLS_ERROR" });
        }
      });
      socket.once("timeout", () => finish({ status: "error", errorCode: "TIMEOUT" }));
      socket.once("error", (error: unknown) => finish({ status: "error", errorCode: errorCodeFrom(error) }));
    } catch (error: unknown) {
      resolve({ status: "error", errorCode: errorCodeFrom(error) });
    }
  });
}

async function inspectCertificate(urlValue: string, warnDays: readonly number[], now = new Date()): Promise<CertificateReadResult> {
  try {
    const url = new URL(urlValue);
    if (url.protocol !== "https:") return { status: "error", errorCode: "NOT_HTTPS" };
    const addresses = await assertSafeUrl(urlValue);
    const address = addresses[0];
    if (!address) return { status: "error", errorCode: "DNS_FAILED" };
    const result = await readPeerCertificate(
      url.hostname,
      address.address,
      Number(url.port || 443),
    );
    if ("errorCode" in result) return result;
    const validFromMs = Date.parse(result.certificate.valid_from);
    const validToMs = Date.parse(result.certificate.valid_to);
    const fingerprint256 = result.certificate.fingerprint256;
    if (!Number.isFinite(validFromMs) || !Number.isFinite(validToMs) || !fingerprint256) {
      return { status: "error", errorCode: "TLS_ERROR" };
    }
    const status = deriveSslStatus({
      validTo: new Date(validToMs),
      authorized: result.authorized,
      authorizationError: result.authorizationError,
      warnDays,
      now,
    });
    const issuer = certificateName(result.certificate.issuer?.O) ??
      certificateName(result.certificate.issuer?.CN);
    const subject = certificateName(result.certificate.subject?.CN);
    return {
      validFrom: new Date(validFromMs),
      validTo: new Date(validToMs),
      ...(issuer === undefined ? {} : { issuer }),
      ...(subject === undefined ? {} : { subject }),
      fingerprint256: fingerprint256.slice(0, 128),
      authorized: result.authorized,
      authorizationError: result.authorizationError,
      status,
    };
  } catch (error: unknown) {
    return { status: "error", errorCode: errorCodeFrom(error) };
  }
}

/** Reloads a monitor, safely reads its TLS certificate, persists the allow-listed result, and queues one threshold/status alert. */
export async function checkMonitorCertificate(monitorId: string, now = new Date()): Promise<void> {
  if (!Types.ObjectId.isValid(monitorId)) return;
  const monitor = await Monitor.findById(monitorId);
  if (!monitor || !monitor.ssl.enabled || monitor.isPaused) return;
  if (await maintenanceService.isMonitorInMaintenance(monitor._id, now)) return;

  const read = await inspectCertificate(monitor.url, monitor.sslWarnDays, now);
  const previousSsl = monitor.ssl;
  if ("errorCode" in read) {
    await Monitor.updateOne(
      { _id: monitor._id, owner: monitor.owner, "ssl.enabled": true },
      { $set: { "ssl.status": "error", "ssl.lastCheckedAt": now, "ssl.lastError": read.errorCode } },
    );
    return;
  }

  const renewed = isRenewal(
    previousSsl.fingerprint256,
    read.fingerprint256,
    previousSsl.validTo,
    read.validTo,
  );
  const remaining = daysRemaining(read.validTo, now);
  const threshold = read.status === "expiring" && !renewed
    ? nextThreshold(remaining, monitor.sslWarnDays, previousSsl.lastAlertThreshold ?? null)
    : null;
  const statusAlert =
    (read.status === "expired" || read.status === "invalid") &&
    previousSsl.status !== read.status;
  const event: SslAlertEvent | null = threshold !== null
    ? "ssl_expiring"
    : statusAlert
      ? "ssl_expired"
      : null;
  const nextAlertThreshold = renewed ? null : threshold ?? previousSsl.lastAlertThreshold ?? null;
  const filter: Record<string, unknown> = {
    _id: monitor._id,
    owner: monitor.owner,
    "ssl.enabled": true,
    "ssl.status": previousSsl.status,
    "ssl.lastAlertThreshold": previousSsl.lastAlertThreshold ?? null,
    "ssl.fingerprint256": previousSsl.fingerprint256 ?? { $exists: false },
  };
  const updated = await Monitor.findOneAndUpdate(
    filter,
    {
      $set: {
        "ssl.status": read.status,
        "ssl.validFrom": read.validFrom,
        "ssl.validTo": read.validTo,
        "ssl.issuer": read.issuer ?? null,
        "ssl.subject": read.subject ?? null,
        "ssl.fingerprint256": read.fingerprint256,
        "ssl.authorized": read.authorized,
        "ssl.authorizationError": read.authorizationError,
        "ssl.lastCheckedAt": now,
        "ssl.lastError": null,
        "ssl.lastAlertThreshold": nextAlertThreshold,
      },
    },
    { new: true },
  );
  if (updated && event) {
    await notificationService.enqueueSslNotifications(
      String(updated._id),
      event,
      threshold,
    );
  }
}

/** Returns owner-scoped SSL details with days remaining calculated from the current UTC time. */
export async function getMonitorSsl(ownerId: string, monitorId: string) {
  const id = toObjectId(monitorId);
  const monitor = await Monitor.findOne({ _id: id, owner: toObjectId(ownerId) })
    .select("ssl")
    .lean();
  if (!monitor) throw new HttpError(404, "Monitor not found.");
  if (!monitor.ssl?.enabled) return { enabled: false as const };
  const validTo = monitor.ssl.validTo;
  return {
    ...monitor.ssl,
    daysRemaining: validTo ? daysRemaining(validTo) : null,
  };
}

function toObjectId(id: string): Types.ObjectId {
  if (!/^[\da-f]{24}$/i.test(id) || !Types.ObjectId.isValid(id)) {
    throw new HttpError(400, "Invalid ObjectId.");
  }
  return new Types.ObjectId(id);
}

/** Enforces owner, enabled, pause, and per-monitor rate-limit rules before scheduling a one-off read. */
export async function checkNow(ownerId: string, monitorId: string): Promise<void> {
  const id = toObjectId(monitorId);
  const monitor = await Monitor.findOne({ _id: id, owner: toObjectId(ownerId) }).select("ssl.enabled isPaused");
  if (!monitor) throw new HttpError(404, "Monitor not found.");
  if (!monitor.ssl.enabled) throw new HttpError(409, "SSL checking is not enabled for this monitor.");
  if (monitor.isPaused) throw new HttpError(409, "Paused monitors cannot run an SSL check.");
  enforceInMemoryRateLimit(
    `ssl-check-now:${ownerId}:${monitorId}`,
    1,
    30_000,
    Date.now(),
    "SSL check-now is limited to once every 30 seconds per monitor.",
  );
  await enqueueImmediateSslCheck(monitorId);
}

export interface SslListQuery {
  page: number;
  limit: number;
  days: number;
}

/** Returns the user's SSL status counts and five soonest, non-expired certificates in one aggregation. */
export async function getSslSummary(ownerId: string, now = new Date()) {
  const owner = toObjectId(ownerId);
  const [aggregate] = await Monitor.aggregate<{
    counts: Array<{ _id: SslStatus; count: number }>;
    soonest: Array<{ monitorId: Types.ObjectId; name: string; url: string; validTo: Date; daysRemaining: number; status: SslStatus }>;
  }>([
    { $match: { owner, "ssl.enabled": true } },
    {
      $addFields: {
        calculatedDaysRemaining: {
          $cond: [
            { $ne: [{ $ifNull: ["$ssl.validTo", null] }, null] },
            { $floor: { $divide: [{ $subtract: ["$ssl.validTo", now] }, DAY_MS] } },
            null,
          ],
        },
      },
    },
    {
      $facet: {
        counts: [
          { $group: { _id: { $ifNull: ["$ssl.status", "unknown"] }, count: { $sum: 1 } } },
        ],
        soonest: [
          { $match: { "ssl.validTo": { $gt: now }, "ssl.status": { $in: ["valid", "expiring"] } } },
          { $sort: { "ssl.validTo": 1 } },
          { $limit: 5 },
          { $project: { _id: 0, monitorId: "$_id", name: 1, url: 1, validTo: "$ssl.validTo", daysRemaining: "$calculatedDaysRemaining", status: "$ssl.status" } },
        ],
      },
    },
  ]).exec();
  const counts: Record<SslStatus, number> = {
    unknown: 0, valid: 0, expiring: 0, expired: 0, invalid: 0, error: 0,
  };
  for (const item of aggregate?.counts ?? []) counts[item._id] = item.count;
  return {
    counts,
    soonestExpiring: (aggregate?.soonest ?? []).map((item) => ({
      monitorId: String(item.monitorId),
      name: item.name,
      hostname: new URL(item.url).hostname,
      validTo: item.validTo.toISOString(),
      daysRemaining: item.daysRemaining,
      status: item.status,
    })),
  };
}

/** Returns owner-scoped certificates expiring within the requested paginated horizon. */
export async function listExpiringSsl(ownerId: string, query: SslListQuery, now = new Date()) {
  const owner = toObjectId(ownerId);
  const expiry = new Date(now.getTime() + query.days * DAY_MS);
  const filter = {
    owner,
    "ssl.enabled": true,
    "ssl.status": { $in: ["valid", "expiring"] },
    "ssl.validTo": { $gt: now, $lte: expiry },
  };
  const skip = (query.page - 1) * query.limit;
  const [monitors, total] = await Promise.all([
    Monitor.find(filter as never)
      .select("name url ssl.status ssl.validTo")
      .sort({ "ssl.validTo": 1 })
      .skip(skip)
      .limit(query.limit)
      .lean(),
    Monitor.countDocuments(filter as never),
  ]);
  return {
    items: monitors.map((monitor) => ({
      monitorId: String(monitor._id),
      name: monitor.name,
      hostname: new URL(monitor.url).hostname,
      validTo: monitor.ssl.validTo?.toISOString() ?? null,
      daysRemaining: monitor.ssl.validTo ? daysRemaining(monitor.ssl.validTo, now) : null,
      status: monitor.ssl.status,
    })),
    meta: { page: query.page, limit: query.limit, total, totalPages: Math.ceil(total / query.limit) },
  };
}

export default {
  checkMonitorCertificate,
  getMonitorSsl,
  checkNow,
  getSslSummary,
  listExpiringSsl,
};
