export type IncidentTransition = "OPEN" | "RESOLVE" | "INCREMENT" | "NONE";

export interface IncidentTransitionInput {
  hasActiveIncident: boolean;
  consecutiveFailures: number;
  consecutiveSuccesses: number;
  failureThreshold: number;
  recoveryThreshold: number;
  isPaused: boolean;
}

/**
 * Selects an incident transition from the monitor's atomically updated counters.
 */
export function decideTransition({
  hasActiveIncident,
  consecutiveFailures,
  consecutiveSuccesses,
  failureThreshold,
  recoveryThreshold,
  isPaused,
}: IncidentTransitionInput): IncidentTransition {
  if (isPaused) return "NONE";

  if (hasActiveIncident) {
    if (consecutiveSuccesses >= recoveryThreshold) return "RESOLVE";
    if (consecutiveFailures > 0) return "INCREMENT";
    return "NONE";
  }

  return consecutiveFailures >= failureThreshold ? "OPEN" : "NONE";
}
