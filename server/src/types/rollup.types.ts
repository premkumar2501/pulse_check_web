import { Types } from "mongoose";

export interface RawHourlyRollup {
  _id: Types.ObjectId;
  totalChecks: number;
  successChecks: number;
  successfulResponseSamples: number;
  avgMs: number | null;
  minMs: number;
  maxMs: number;
  p95Values?: (number | null)[];
}

export interface MonitorRollupInfo {
  _id: Types.ObjectId;
  owner: Types.ObjectId;
  intervalSec: number;
}

export interface HourlyDocument {
  monitor: Types.ObjectId;
  owner: Types.ObjectId;
  totalChecks: number;
  successChecks: number;
  avgMs: number | null;
  minMs: number | null;
  maxMs: number | null;
  p95Ms: number | null;
  downtimeSec: number;
}

export interface RollupResult {
  bucketStart: Date;
  monitors: number;
  upserted: number;
  modified: number;
}