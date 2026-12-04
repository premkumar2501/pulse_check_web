import type { MonitorDocument } from "../models/monitor.model.js";
import type { CheckOutcome } from "./check.service.js";

/**
 * Incident lifecycle hook; incident handling will be implemented separately.
 */
export async function onCheckCompleted(
  _monitor: MonitorDocument,
  _outcome: CheckOutcome,
): Promise<void> {
  // TODO: Implement incident creation and recovery handling.
}
