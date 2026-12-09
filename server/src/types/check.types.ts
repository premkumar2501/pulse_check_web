export interface CheckTimings {
  ttfb?: number;
  total: number;
}

export interface CheckOutcome {
  success: boolean;
  statusCode?: number;
  responseMs: number;
  error?: string;
  failedAssertion?: string;
  attempt: 1 | 2;
  timings: CheckTimings;
}
