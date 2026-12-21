import { useEffect, useState, type FormEvent } from "react";
import { Button, Callout, Text, TextField } from "@radix-ui/themes";
import { ApiError } from "../lib/apiClient";
import { ChannelPicker } from "./alert-channels";
import { SslToggleField, SslWarnDaysField } from "./ssl-monitoring";
import { isHttpsUrl, validateWarnDays } from "../lib/sslHelpers";
import {
  type Monitor,
  type MonitorAssertion,
  type MonitorMethod,
  type MonitorWriteInput,
} from "../lib/monitorApi";

const monitorMethods = [
  "GET",
  "POST",
  "PUT",
  "PATCH",
  "DELETE",
  "HEAD",
] as const;
const monitorIntervals = [60, 300, 900, 1800] as const;

interface MonitorFormProps {
  monitor?: Monitor;
  onCancel: () => void;
  onSubmit: (input: MonitorWriteInput, channelIds: string[]) => Promise<void>;
  saveBlocked?: boolean;
}

const fieldClass =
  "w-full rounded-lg border border-slate-300 bg-white px-3 py-2.5 text-sm text-slate-900 outline-none transition placeholder:text-slate-400 focus:border-violet-500 focus:ring-2 focus:ring-violet-100";

function isRecord(value: unknown): value is Record<string, unknown> {
  return typeof value === "object" && value !== null && !Array.isArray(value);
}

function parseHeaders(text: string): Record<string, string> {
  const parsed: unknown = JSON.parse(text);
  if (!isRecord(parsed)) throw new Error("Headers must be a JSON object.");
  const headers: Record<string, string> = {};
  for (const [key, value] of Object.entries(parsed)) {
    if (typeof value !== "string") {
      throw new Error("Every header value must be a string.");
    }
    headers[key] = value;
  }
  return headers;
}

function isAssertion(value: unknown): value is MonitorAssertion {
  if (!isRecord(value)) return false;
  const validTypes = ["bodyContains", "jsonPath", "maxResponseMs", "header"];
  const validOperators = ["eq", "neq", "contains", "lt", "gt"];
  const allowedFields = ["type", "target", "operator", "value"];
  return (
    Object.keys(value).every((key) => allowedFields.includes(key)) &&
    typeof value.type === "string" &&
    validTypes.includes(value.type) &&
    typeof value.operator === "string" &&
    validOperators.includes(value.operator) &&
    (value.target === undefined || typeof value.target === "string") &&
    Object.prototype.hasOwnProperty.call(value, "value")
  );
}

function parseAssertions(text: string): MonitorAssertion[] {
  if (!text.trim()) return [];
  const parsed: unknown = JSON.parse(text);
  if (!Array.isArray(parsed) || !parsed.every(isAssertion)) {
    throw new Error("Assertions must be a JSON array of valid assertions.");
  }
  return parsed;
}

function parseExpectedStatus(value: string): number[] {
  const statuses = value
    .split(",")
    .map((status) => status.trim())
    .filter(Boolean)
    .map(Number);
  if (
    statuses.length === 0 ||
    statuses.some(
      (status) => !Number.isInteger(status) || status < 100 || status > 599,
    )
  ) {
    throw new Error("Enter one or more HTTP status codes from 100 to 599.");
  }
  return statuses;
}

function numberField(value: string, label: string, min: number, max: number) {
  const parsed = Number(value);
  if (!Number.isInteger(parsed) || parsed < min || parsed > max) {
    throw new Error(`${label} must be a whole number from ${min} to ${max}.`);
  }
  return parsed;
}

function parseInterval(value: string): (typeof monitorIntervals)[number] {
  const parsed = Number(value);
  const interval = monitorIntervals.find((candidate) => candidate === parsed);
  if (interval === undefined) {
    throw new Error("Select a supported check interval.");
  }
  return interval;
}

function isMonitorMethod(value: string): value is MonitorMethod {
  return monitorMethods.some((method) => method === value);
}

function errorMessage(error: unknown): string {
  return error instanceof ApiError
    ? error.message
    : error instanceof Error
      ? error.message
      : "Could not save this monitor.";
}

export function MonitorForm({
  monitor,
  onCancel,
  onSubmit,
  saveBlocked = false,
}: MonitorFormProps) {
  const [name, setName] = useState(monitor?.name ?? "");
  const [url, setUrl] = useState(monitor?.url ?? "");
  const [sslCheck, setSslCheck] = useState(monitor?.ssl?.enabled ?? false);
  const [sslWarnDays, setSslWarnDays] = useState(monitor?.sslWarnDays ?? [30, 14, 7, 3, 1]);
  const [httpsEligible, setHttpsEligible] = useState(isHttpsUrl(monitor?.url ?? ""));
  const [sslNotice, setSslNotice] = useState("");
  const [sslToggleError, setSslToggleError] = useState("");
  const [sslWarnError, setSslWarnError] = useState("");
  const [method, setMethod] = useState<MonitorMethod>(monitor?.method ?? "GET");
  const [intervalSec, setIntervalSec] = useState(
    String(monitor?.intervalSec ?? 300),
  );
  const [timeoutMs, setTimeoutMs] = useState(
    String(monitor?.timeoutMs ?? 10000),
  );
  const [expectedStatus, setExpectedStatus] = useState(
    monitor?.expectedStatus.join(", ") ?? "200",
  );
  const [tags, setTags] = useState(monitor?.tags.join(", ") ?? "");
  const [headers, setHeaders] = useState(
    JSON.stringify(monitor?.headers ?? {}, null, 2),
  );
  const [body, setBody] = useState(monitor?.body ?? "");
  const [assertions, setAssertions] = useState(
    JSON.stringify(monitor?.assertions ?? [], null, 2),
  );
  const [failureThreshold, setFailureThreshold] = useState(
    String(monitor?.failureThreshold ?? 3),
  );
  const [recoveryThreshold, setRecoveryThreshold] = useState(
    String(monitor?.recoveryThreshold ?? 2),
  );
  const [retryBeforeFail, setRetryBeforeFail] = useState(
    monitor?.retryBeforeFail ?? true,
  );
  const [alertChannels, setAlertChannels] = useState<string[]>(
    monitor?.alertChannels ?? [],
  );
  const [error, setError] = useState("");
  const [saving, setSaving] = useState(false);

  useEffect(() => {
    const timer = window.setTimeout(() => {
      const eligible = isHttpsUrl(url);
      setHttpsEligible(eligible);
      if (!eligible && sslCheck) {
        setSslCheck(false);
        setSslNotice("SSL monitoring was turned off because this URL does not use HTTPS.");
      } else if (eligible) {
        setSslNotice("");
      }
    }, 250);
    return () => window.clearTimeout(timer);
  }, [sslCheck, url]);

  const handleSubmit = async (event: FormEvent<HTMLFormElement>) => {
    event.preventDefault();
    setError("");
    setSslToggleError("");
    setSslWarnError("");

    try {
      const input: MonitorWriteInput = {
        name: name.trim(),
        url: url.trim(),
        method,
        intervalSec: parseInterval(intervalSec),
        timeoutMs: numberField(timeoutMs, "Timeout", 1000, 30000),
        expectedStatus: parseExpectedStatus(expectedStatus),
        failureThreshold: numberField(
          failureThreshold,
          "Failure threshold",
          1,
          10,
        ),
        recoveryThreshold: numberField(
          recoveryThreshold,
          "Recovery threshold",
          1,
          10,
        ),
        retryBeforeFail,
        tags: tags
          .split(",")
          .map((tag) => tag.trim().toLowerCase())
          .filter(Boolean),
        headers: parseHeaders(headers),
        assertions: parseAssertions(assertions),
        ...(method === "POST" || method === "PUT" || method === "PATCH"
          ? { body }
          : {}),
      };

      if ((input.tags?.length ?? 0) > 10) {
        throw new Error("A monitor can have at most 10 tags.");
      }
      if (alertChannels.length > 10) {
        throw new Error("A monitor can have at most 10 alert channels.");
      }
      const warnValidation = validateWarnDays(sslWarnDays);
      if (sslCheck && !warnValidation.valid) {
        setSslWarnError("Choose at least one valid warning threshold.");
        return;
      }
      input.sslCheck = sslCheck;
      if (sslCheck) input.sslWarnDays = warnValidation.sorted;

      setSaving(true);
      await onSubmit(input, alertChannels);
    } catch (submitError: unknown) {
      if (submitError instanceof ApiError && submitError.errors?.length) {
        const toggleMessage = submitError.errors.find((item) => item.field === "sslCheck" || item.field.startsWith("sslCheck."))?.message;
        const warnMessage = submitError.errors.find((item) => item.field === "sslWarnDays" || item.field.startsWith("sslWarnDays."))?.message;
        if (toggleMessage) setSslToggleError(toggleMessage);
        if (warnMessage) setSslWarnError(warnMessage);
        setError(toggleMessage || warnMessage ? "" : errorMessage(submitError));
      } else setError(errorMessage(submitError));
    } finally {
      setSaving(false);
    }
  };

  const supportsBody = method === "POST" || method === "PUT" || method === "PATCH";

  return (
    <form onSubmit={handleSubmit} className="space-y-5">
      {error && (
        <Callout.Root color="red">
          <Callout.Text>{error}</Callout.Text>
        </Callout.Root>
      )}

      <fieldset disabled={saveBlocked} className="space-y-5 disabled:opacity-70">
      <div className="grid gap-4 sm:grid-cols-2">
        <label className="block space-y-1.5 sm:col-span-2">
          <Text as="span" size="2" weight="medium">Monitor name</Text>
          <TextField.Root
            size="3"
            maxLength={100}
            placeholder="Production health check"
            value={name}
            onChange={(event) => setName(event.target.value)}
            required
          />
        </label>

        <label className="block space-y-1.5 sm:col-span-2">
          <Text as="span" size="2" weight="medium">URL</Text>
          <TextField.Root
            size="3"
            type="url"
            placeholder="https://api.example.com/health"
            value={url}
            onChange={(event) => setUrl(event.target.value)}
            required
          />
        </label>

        <label className="block space-y-1.5">
          <Text as="span" size="2" weight="medium">Method</Text>
          <select
            className={fieldClass}
            value={method}
            onChange={(event) => {
              if (isMonitorMethod(event.target.value)) {
                setMethod(event.target.value);
              }
            }}
          >
            {monitorMethods.map((item) => (
              <option key={item} value={item}>{item}</option>
            ))}
          </select>
        </label>

        <label className="block space-y-1.5">
          <Text as="span" size="2" weight="medium">Check interval</Text>
          <select
            className={fieldClass}
            value={intervalSec}
            onChange={(event) => setIntervalSec(event.target.value)}
          >
            <option value="60">Every minute</option>
            <option value="300">Every 5 minutes</option>
            <option value="900">Every 15 minutes</option>
            <option value="1800">Every 30 minutes</option>
          </select>
        </label>

        <label className="block space-y-1.5">
          <Text as="span" size="2" weight="medium">Timeout (ms)</Text>
          <TextField.Root
            size="3"
            type="number"
            min={1000}
            max={30000}
            step={1000}
            value={timeoutMs}
            onChange={(event) => setTimeoutMs(event.target.value)}
            required
          />
        </label>

        <label className="block space-y-1.5">
          <Text as="span" size="2" weight="medium">Expected HTTP status</Text>
          <TextField.Root
            size="3"
            placeholder="200, 201"
            value={expectedStatus}
            onChange={(event) => setExpectedStatus(event.target.value)}
            required
          />
        </label>

        <label className="block space-y-1.5">
          <Text as="span" size="2" weight="medium">Failure threshold</Text>
          <TextField.Root
            size="3"
            type="number"
            min={1}
            max={10}
            value={failureThreshold}
            onChange={(event) => setFailureThreshold(event.target.value)}
            required
          />
        </label>

        <label className="block space-y-1.5">
          <Text as="span" size="2" weight="medium">Recovery threshold</Text>
          <TextField.Root
            size="3"
            type="number"
            min={1}
            max={10}
            value={recoveryThreshold}
            onChange={(event) => setRecoveryThreshold(event.target.value)}
            required
          />
        </label>

        <label className="block space-y-1.5 sm:col-span-2">
          <Text as="span" size="2" weight="medium">Tags</Text>
          <TextField.Root
            size="3"
            placeholder="production, critical (comma-separated)"
            value={tags}
            onChange={(event) => setTags(event.target.value)}
          />
          <Text as="p" size="1" color="gray">Up to 10 tags. Tags are normalized to lowercase.</Text>
        </label>
      </div>

      <section className="rounded-xl border border-slate-200 bg-white p-4" aria-labelledby="ssl-settings-title">
        <h2 id="ssl-settings-title" className="mb-3 text-base font-semibold text-slate-950">SSL certificate</h2>
        <SslToggleField checked={sslCheck} disabled={!httpsEligible} onChange={(checked) => { setSslCheck(checked); setSslToggleError(""); if (checked) setSslWarnError(""); }} error={sslToggleError} />
        {sslNotice && <p role="status" className="mt-2 text-sm text-amber-950">{sslNotice}</p>}
        {sslCheck && <SslWarnDaysField value={sslWarnDays} onChange={(days) => { setSslWarnDays(days); setSslWarnError(""); }} error={sslWarnError} />}
      </section>

      <ChannelPicker
        selected={alertChannels}
        onChange={setAlertChannels}
        disabled={saveBlocked || saving}
      />

      <details className="rounded-xl border border-slate-200 bg-slate-50/70 p-4">
        <summary className="cursor-pointer text-sm font-semibold text-slate-800">
          Advanced request settings
        </summary>
        <div className="mt-4 space-y-4">
          <label className="flex items-center gap-3 text-sm text-slate-700">
            <input
              type="checkbox"
              className="h-4 w-4 accent-violet-700"
              checked={retryBeforeFail}
              onChange={(event) => setRetryBeforeFail(event.target.checked)}
            />
            Retry once before marking a check as failed
          </label>

          <label className="block space-y-1.5">
            <Text as="span" size="2" weight="medium">Headers (JSON)</Text>
            <textarea
              className={`${fieldClass} min-h-24 font-mono text-xs`}
              value={headers}
              onChange={(event) => setHeaders(event.target.value)}
              spellCheck={false}
            />
          </label>

          {supportsBody && (
            <label className="block space-y-1.5">
              <Text as="span" size="2" weight="medium">Request body</Text>
              <textarea
                className={`${fieldClass} min-h-28 font-mono text-xs`}
                placeholder='{"status":"ok"}'
                value={body}
                onChange={(event) => setBody(event.target.value)}
              />
            </label>
          )}

          <label className="block space-y-1.5">
            <Text as="span" size="2" weight="medium">Assertions (JSON array)</Text>
            <textarea
              className={`${fieldClass} min-h-28 font-mono text-xs`}
              value={assertions}
              onChange={(event) => setAssertions(event.target.value)}
              spellCheck={false}
            />
            <Text as="p" size="1" color="gray">
              Supported types: bodyContains, jsonPath, maxResponseMs, header.
            </Text>
          </label>

        </div>
      </details>
      </fieldset>

      <div className="flex justify-end gap-3 border-t border-slate-100 pt-4">
        <Button
          type="button"
          variant="soft"
          color="gray"
          onClick={onCancel}
          disabled={saving}
          className="!cursor-pointer"
        >
          Cancel
        </Button>
        <Button
          type="submit"
          disabled={saving || saveBlocked}
          className="!cursor-pointer !bg-violet-700 hover:!bg-violet-800"
        >
          {saving ? "Saving..." : saveBlocked ? "Retry channel assignment above" : monitor ? "Save changes" : "Create monitor"}
        </Button>
      </div>
    </form>
  );
}
