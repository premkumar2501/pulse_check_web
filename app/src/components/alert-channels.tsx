import { useMemo, useState, type FormEvent } from "react";
import {
  Button,
  Callout,
  Dialog,
} from "@radix-ui/themes";
import { alertChannelsApi, type AlertChannel, type AlertChannelType, type AlertEvent, type AlertLog } from "../lib/alertChannelsApi";
import { ApiError } from "../lib/apiClient";
import {
  buildCreateChannelInput,
  buildUpdateChannelInput,
  formatAbsoluteTime,
  formatRelativeTime,
  getChannelTypeLabel,
  getLogReasonLabel,
  validateChannelDraft,
  type ChannelFormDraft,
  type ChannelFormErrors,
} from "../lib/incidentAlertHelpers";
import { useAlertChannels } from "../hooks/useAlertChannels";

const fieldClass =
  "min-h-11 w-full rounded-lg border border-slate-300 bg-white px-3 py-2 text-sm text-slate-900 outline-none focus:border-blue-600 focus:ring-2 focus:ring-blue-100";

const eventOptions: Array<{ value: AlertEvent; label: string }> = [
  { value: "incident_opened", label: "Incident opened" },
  { value: "incident_resolved", label: "Incident resolved" },
];
const noChannels: AlertChannel[] = [];

function createDraft(type: AlertChannelType = "email"): ChannelFormDraft {
  const common = {
    name: "",
    events: ["incident_opened"] as AlertEvent[],
    cooldownMin: "10",
    isActive: true,
  };
  switch (type) {
    case "email":
      return { ...common, type, to: "" };
    case "slack":
    case "discord":
      return { ...common, type, webhookUrl: "", replaceWebhookUrl: true };
    case "webhook":
      return {
        ...common,
        type,
        url: "",
        replaceUrl: true,
        secret: "",
        replaceSecret: true,
      };
  }
}

function changeDraftType(
  current: ChannelFormDraft,
  type: AlertChannelType,
): ChannelFormDraft {
  const common = {
    name: current.name,
    events: current.events,
    cooldownMin: current.cooldownMin,
    isActive: current.isActive,
  };
  switch (type) {
    case "email":
      return { ...common, type, to: "" };
    case "slack":
    case "discord":
      return { ...common, type, webhookUrl: "", replaceWebhookUrl: true };
    case "webhook":
      return {
        ...common,
        type,
        url: "",
        replaceUrl: true,
        secret: "",
        replaceSecret: true,
      };
  }
}

function editDraft(channel: AlertChannel): ChannelFormDraft {
  const common = {
    name: channel.name,
    events: [...channel.events],
    cooldownMin: String(channel.cooldownMin),
    isActive: channel.isActive,
  };
  switch (channel.type) {
    case "email":
      return {
        ...common,
        type: "email",
        to: "to" in channel.config ? channel.config.to : "",
      };
    case "slack":
    case "discord":
      return {
        ...common,
        type: channel.type,
        webhookUrl: "",
        replaceWebhookUrl: false,
      };
    case "webhook":
      return {
        ...common,
        type: "webhook",
        url: "",
        replaceUrl: false,
        secret: "",
        replaceSecret: false,
      };
  }
}

function maskedValue(channel: AlertChannel | undefined, field: "url" | "webhookUrl" | "secret"): string {
  if (!channel) return "";
  if (channel.type === "webhook") {
    if (field === "url") return channel.config.url;
    if (field === "secret") return channel.config.secret ?? "";
    return "";
  }
  if (channel.type === "slack" || channel.type === "discord") {
    return field === "webhookUrl" ? channel.config.webhookUrl : "";
  }
  return "";
}

function formFieldForServerField(field: string): keyof ChannelFormErrors | undefined {
  const normalized = field.toLowerCase();
  if (normalized === "name" || normalized.endsWith(".name")) return "name";
  if (normalized === "events" || normalized.endsWith(".events")) return "events";
  if (normalized === "cooldownmin" || normalized.endsWith(".cooldownmin")) return "cooldownMin";
  if (normalized.includes("webhookurl")) return "webhookUrl";
  if (normalized.includes("url")) return "url";
  if (normalized === "to" || normalized.endsWith(".to")) return "to";
  if (normalized.includes("secret")) return "secret";
  return undefined;
}

function serverError(error: unknown): {
  message: string;
  fields: ChannelFormErrors;
} {
  if (!(error instanceof ApiError)) {
    return {
      message: error instanceof Error ? error.message : "Could not save this channel.",
      fields: {},
    };
  }
  const fields: ChannelFormErrors = {};
  for (const item of error.errors ?? []) {
    const field = formFieldForServerField(item.field);
    if (field) fields[field] = item.message;
  }
  if (
    error.status === 400 &&
    /url|address|private|allowed|unsafe/i.test(error.message) &&
    !Object.keys(fields).some((field) => field === "url" || field === "webhookUrl")
  ) {
    fields.url = "This URL is not allowed.";
    fields.webhookUrl = "This URL is not allowed.";
  }
  return { message: error.message, fields };
}

export function ChannelForm({
  channel,
  onCreate,
  onUpdate,
  onCancel,
}: {
  channel?: AlertChannel;
  onCreate: (input: ReturnType<typeof buildCreateChannelInput>) => Promise<void>;
  onUpdate: (
    id: string,
    input: ReturnType<typeof buildUpdateChannelInput>,
  ) => Promise<void>;
  onCancel: () => void;
}) {
  const [draft, setDraft] = useState<ChannelFormDraft>(() =>
    channel ? editDraft(channel) : createDraft(),
  );
  const [errors, setErrors] = useState<ChannelFormErrors>({});
  const [formError, setFormError] = useState("");
  const [saving, setSaving] = useState(false);
  const [showSecret, setShowSecret] = useState(false);
  const fieldId = channel?._id ?? "new";

  const changeName = (name: string) => setDraft((current) => ({ ...current, name }));
  const changeCooldown = (cooldownMin: string) =>
    setDraft((current) => ({ ...current, cooldownMin }));
  const changeActive = (isActive: boolean) =>
    setDraft((current) => ({ ...current, isActive }));

  const setFieldError = (field: keyof ChannelFormErrors) => {
    const validation = validateChannelDraft(draft);
    setErrors((current) => {
      const next = { ...current };
      if (validation[field]) next[field] = validation[field];
      else delete next[field];
      return next;
    });
  };

  const handleSubmit = async (event: FormEvent<HTMLFormElement>) => {
    event.preventDefault();
    const validation = validateChannelDraft(draft);
    setErrors(validation);
    setFormError("");
    if (Object.keys(validation).length > 0) return;
    setSaving(true);
    try {
      if (channel) {
        await onUpdate(channel._id, buildUpdateChannelInput(draft, channel));
      } else {
        await onCreate(buildCreateChannelInput(draft));
      }
    } catch (saveError: unknown) {
      const mapped = serverError(saveError);
      setErrors(mapped.fields);
      setFormError(mapped.message);
    } finally {
      setSaving(false);
    }
  };

  const toggleEvent = (event: AlertEvent, checked: boolean) => {
    setDraft((current) => ({
      ...current,
      events: checked
        ? [...current.events, event]
        : current.events.filter((item) => item !== event),
    }));
  };

  return (
    <form onSubmit={(event) => void handleSubmit(event)} className="space-y-5">
      {formError && (
        <Callout.Root color="red" role="alert">
          <Callout.Text>{formError}</Callout.Text>
        </Callout.Root>
      )}
      <label className="block space-y-1.5">
        <span className="text-sm font-medium text-slate-800">Name</span>
        <input
          className={fieldClass}
          value={draft.name}
          maxLength={80}
          onChange={(event) => changeName(event.target.value)}
          onBlur={() => setFieldError("name")}
          required
        />
        {errors.name && <span className="block text-sm text-red-800">{errors.name}</span>}
      </label>

      <label className="block space-y-1.5">
        <span className="text-sm font-medium text-slate-800">Channel type</span>
        <select
          className={fieldClass}
          value={draft.type}
          disabled={Boolean(channel)}
          onChange={(event) => {
            const value = event.target.value;
            if (
              value === "email" ||
              value === "slack" ||
              value === "discord" ||
              value === "webhook"
            ) {
              setDraft((current) => changeDraftType(current, value));
            }
            setErrors({});
          }}
        >
          <option value="email">Email</option>
          <option value="slack">Slack</option>
          <option value="discord">Discord</option>
          <option value="webhook">Webhook</option>
        </select>
      </label>

      <fieldset className="space-y-2">
        <legend className="text-sm font-medium text-slate-800">Subscribed events</legend>
        {eventOptions.map((option) => (
          <label key={option.value} className="flex min-h-11 items-center gap-3 rounded-lg border border-slate-200 px-3">
            <input
              type="checkbox"
              className="h-4 w-4 accent-blue-700"
              checked={draft.events.includes(option.value)}
              onChange={(event) => toggleEvent(option.value, event.target.checked)}
            />
            <span className="text-sm text-slate-800">{option.label}</span>
          </label>
        ))}
        {errors.events && <p className="text-sm text-red-800">{errors.events}</p>}
      </fieldset>

      <label className="block space-y-1.5">
        <span className="text-sm font-medium text-slate-800">Cooldown (minutes)</span>
        <input
          className={fieldClass}
          type="number"
          min={0}
          max={1440}
          step={1}
          value={draft.cooldownMin}
          onChange={(event) => changeCooldown(event.target.value)}
          onBlur={() => setFieldError("cooldownMin")}
        />
        <span className="block text-xs text-slate-600">
          Minimum time between “down” alerts for the same monitor on this channel.
        </span>
        {errors.cooldownMin && <span className="block text-sm text-red-800">{errors.cooldownMin}</span>}
      </label>

      {draft.type === "email" && (
        <label className="block space-y-1.5">
          <span className="text-sm font-medium text-slate-800">Send to</span>
          <input
            className={fieldClass}
            type="email"
            autoComplete="email"
            value={draft.to}
            onChange={(event) => setDraft((current) => current.type === "email" ? { ...current, to: event.target.value } : current)}
            onBlur={() => setFieldError("to")}
            required
          />
          {errors.to && <span className="block text-sm text-red-800">{errors.to}</span>}
        </label>
      )}

      {(draft.type === "slack" || draft.type === "discord") && (
        <div className="space-y-2">
          <label htmlFor={`channel-webhook-url-${fieldId}`} className="block text-sm font-medium text-slate-800">Webhook URL</label>
          {channel && !draft.replaceWebhookUrl && (
            <div className="flex flex-wrap items-center gap-2">
              <p className="min-w-0 flex-1 truncate rounded-lg bg-slate-100 px-3 py-2 text-sm text-slate-700" title={maskedValue(channel, "webhookUrl")}>
                Saved URL: {maskedValue(channel, "webhookUrl")}
              </p>
              <button
                type="button"
                onClick={() => setDraft((current) => current.type === "slack" || current.type === "discord" ? { ...current, replaceWebhookUrl: true } : current)}
                className="min-h-11 rounded-lg border border-slate-300 px-3 text-sm font-semibold text-slate-700 focus-visible:outline focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-blue-700"
              >
                Replace
              </button>
            </div>
          )}
          {(!channel || draft.replaceWebhookUrl) && (
            <input
              id={`channel-webhook-url-${fieldId}`}
              className={fieldClass}
              type="url"
              value={draft.webhookUrl}
              placeholder={
                draft.type === "slack"
                  ? "https://hooks.slack.com/..."
                  : "https://discord.com/api/webhooks/..."
              }
              onChange={(event) => setDraft((current) => current.type === "slack" || current.type === "discord" ? { ...current, webhookUrl: event.target.value } : current)}
              onBlur={() => setFieldError("webhookUrl")}
              required={!channel || draft.replaceWebhookUrl}
            />
          )}
          <p className="text-xs text-slate-600">Use an HTTPS {draft.type === "slack" ? "hooks.slack.com" : "discord.com"} webhook URL.</p>
          {errors.webhookUrl && <p className="text-sm text-red-800">{errors.webhookUrl}</p>}
        </div>
      )}

      {draft.type === "webhook" && (
        <div className="space-y-4">
          <div className="space-y-2">
            <label htmlFor={`channel-url-${fieldId}`} className="block text-sm font-medium text-slate-800">Webhook URL</label>
            {channel && !draft.replaceUrl && (
              <div className="flex flex-wrap items-center gap-2">
                <p className="min-w-0 flex-1 truncate rounded-lg bg-slate-100 px-3 py-2 text-sm text-slate-700" title={maskedValue(channel, "url")}>
                  Saved URL: {maskedValue(channel, "url")}
                </p>
                <button
                  type="button"
                  onClick={() => setDraft((current) => current.type === "webhook" ? { ...current, replaceUrl: true } : current)}
                  className="min-h-11 rounded-lg border border-slate-300 px-3 text-sm font-semibold text-slate-700 focus-visible:outline focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-blue-700"
                >
                  Replace
                </button>
              </div>
            )}
            {(!channel || draft.replaceUrl) && (
              <input
                id={`channel-url-${fieldId}`}
                className={fieldClass}
                type="url"
                value={draft.url}
                placeholder="https://example.com/webhook"
                onChange={(event) => setDraft((current) => current.type === "webhook" ? { ...current, url: event.target.value } : current)}
                onBlur={() => setFieldError("url")}
                required={!channel || draft.replaceUrl}
              />
            )}
            <p className="text-xs text-slate-600">The server verifies that this HTTPS URL is safe.</p>
            {errors.url && <p className="text-sm text-red-800">{errors.url}</p>}
          </div>

          <div className="space-y-2">
            <label htmlFor={`channel-secret-${fieldId}`} className="block text-sm font-medium text-slate-800">Signing secret (optional)</label>
            {channel && !draft.replaceSecret && (
              <div className="flex flex-wrap items-center gap-2">
                <p className="min-w-0 flex-1 truncate rounded-lg bg-slate-100 px-3 py-2 text-sm text-slate-700" title={maskedValue(channel, "secret") || "No signing secret configured"}>
                  {maskedValue(channel, "secret") ? "Saved secret: " + maskedValue(channel, "secret") : "No signing secret configured"}
                </p>
                <button
                  type="button"
                  onClick={() => setDraft((current) => current.type === "webhook" ? { ...current, replaceSecret: true } : current)}
                  className="min-h-11 rounded-lg border border-slate-300 px-3 text-sm font-semibold text-slate-700 focus-visible:outline focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-blue-700"
                >
                  Replace
                </button>
              </div>
            )}
            {(!channel || draft.replaceSecret) && (
              <div className="flex gap-2">
                <input
                  id={`channel-secret-${fieldId}`}
                  className={fieldClass}
                  type={showSecret ? "text" : "password"}
                  autoComplete="new-password"
                  value={draft.secret}
                  onChange={(event) => setDraft((current) => current.type === "webhook" ? { ...current, secret: event.target.value } : current)}
                  onBlur={() => setFieldError("secret")}
                  placeholder="Signing secret"
                />
                <button
                  type="button"
                  onClick={() => setShowSecret((shown) => !shown)}
                  aria-label={showSecret ? "Hide signing secret" : "Show signing secret"}
                  className="min-h-11 shrink-0 rounded-lg border border-slate-300 px-3 text-sm font-semibold text-slate-700 focus-visible:outline focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-blue-700"
                >
                  {showSecret ? "Hide" : "Show"}
                </button>
              </div>
            )}
            <p className="text-xs text-slate-600">Signs requests with an HMAC-SHA256 header.</p>
            {errors.secret && <p className="text-sm text-red-800">{errors.secret}</p>}
          </div>
        </div>
      )}

      <label className="flex min-h-11 items-center gap-3">
        <input
          type="checkbox"
          className="h-4 w-4 accent-blue-700"
          checked={draft.isActive}
          onChange={(event) => changeActive(event.target.checked)}
        />
        <span className="text-sm font-medium text-slate-800">Active</span>
      </label>

      <div className="flex justify-end gap-2 border-t border-slate-100 pt-4">
        <Button type="button" variant="soft" color="gray" onClick={onCancel} disabled={saving} className="!min-h-11 !cursor-pointer">
          Cancel
        </Button>
        <Button type="submit" disabled={saving} className="!min-h-11 !cursor-pointer !bg-blue-700 hover:!bg-blue-800">
          {saving ? "Saving…" : channel ? "Save changes" : "Create channel"}
        </Button>
      </div>
    </form>
  );
}

function destination(channel: AlertChannel): string {
  if ("to" in channel.config) return channel.config.to;
  if ("webhookUrl" in channel.config) return channel.config.webhookUrl;
  return channel.config.url;
}

export function ChannelCard({
  channel,
  toggling,
  testing,
  cooldownSeconds,
  testMessage,
  onToggle,
  onTest,
  onEdit,
  onLogs,
  onDelete,
}: {
  channel: AlertChannel;
  toggling: boolean;
  testing: boolean;
  cooldownSeconds: number;
  testMessage: { text: string; tone: "success" | "error" } | null;
  onToggle: (isActive: boolean) => void;
  onTest: () => void;
  onEdit: () => void;
  onLogs: () => void;
  onDelete: () => void;
}) {
  return (
    <article className="min-w-0 rounded-xl border border-slate-200 bg-white p-5 shadow-sm">
      <div className="flex min-w-0 flex-col justify-between gap-4 sm:flex-row sm:items-start">
        <div className="min-w-0 flex-1">
          <div className="flex flex-wrap items-center gap-2">
            <h2 className="max-w-full break-words text-lg font-semibold text-slate-950">{channel.name}</h2>
            <span className="inline-flex min-h-7 items-center gap-1.5 rounded-full border border-slate-300 bg-slate-50 px-2.5 text-xs font-semibold text-slate-800">
              <span aria-hidden="true">{channel.type === "email" ? "✉" : channel.type === "webhook" ? "↗" : "◉"}</span>
              {getChannelTypeLabel(channel.type)}
            </span>
          </div>
          <p className="mt-2 max-w-full truncate text-sm text-slate-600" title={destination(channel)}>
            {destination(channel)}
          </p>
          <div className="mt-3 flex flex-wrap gap-2">
            {channel.events.map((event) => (
              <span key={event} className="rounded-full bg-slate-100 px-2.5 py-1 text-xs font-medium text-slate-700">
                {event === "incident_opened" ? "Incident opened" : "Incident resolved"}
              </span>
            ))}
            <span className="rounded-full bg-slate-100 px-2.5 py-1 text-xs font-medium text-slate-700">
              Cooldown: {channel.cooldownMin} min
            </span>
          </div>
        </div>
        <label className="flex min-h-11 shrink-0 items-center gap-2 text-sm font-medium text-slate-800">
          <input
            type="checkbox"
            checked={channel.isActive}
            disabled={toggling}
            onChange={(event) => onToggle(event.target.checked)}
            aria-label={`${channel.isActive ? "Deactivate" : "Activate"} ${channel.name}`}
            className="h-4 w-4 accent-blue-700"
          />
          {toggling ? "Updating…" : channel.isActive ? "Active" : "Inactive"}
        </label>
      </div>

      <div className="mt-4 flex flex-wrap items-center gap-2 border-t border-slate-100 pt-4">
        {channel.lastStatus ? (
          <span className={`inline-flex min-h-7 items-center gap-1.5 rounded-full px-2.5 text-xs font-semibold ${channel.lastStatus === "sent" ? "bg-emerald-50 text-emerald-900" : "bg-red-50 text-red-900"}`}>
            <span aria-hidden="true">{channel.lastStatus === "sent" ? "✓" : "!"}</span>
            {channel.lastStatus === "sent" ? "Sent" : "Failed"}
          </span>
        ) : (
          <span className="text-xs text-slate-500">No tests or alerts sent yet</span>
        )}
        {channel.lastUsedAt && (
          <time dateTime={channel.lastUsedAt} title={formatAbsoluteTime(channel.lastUsedAt)} className="text-xs text-slate-500">
            {channel.lastStatus === "failed" ? "Last attempt" : "Last sent"} {formatRelativeTime(channel.lastUsedAt)}
          </time>
        )}
        {channel.lastStatus === "failed" && channel.lastError && (
          <p className="min-w-0 flex-1 truncate text-sm text-red-800" title={channel.lastError}>
            {channel.lastError}
          </p>
        )}
      </div>

      {testMessage && (
        <p role={testMessage.tone === "error" ? "alert" : "status"} className={`mt-3 rounded-lg border p-3 text-sm ${testMessage.tone === "success" ? "border-emerald-200 bg-emerald-50 text-emerald-900" : "border-red-200 bg-red-50 text-red-900"}`}>
          {testMessage.text}
        </p>
      )}
      <div className="mt-4 flex flex-wrap gap-2">
        <button
          type="button"
          onClick={onTest}
          disabled={testing || cooldownSeconds > 0}
          className="min-h-11 rounded-lg bg-blue-700 px-4 text-sm font-semibold text-white hover:bg-blue-800 disabled:cursor-not-allowed disabled:opacity-60 focus-visible:outline focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-blue-700"
        >
          {testing && (
            <span
              aria-hidden="true"
              className="mr-2 inline-block h-4 w-4 animate-spin rounded-full border-2 border-white/50 border-t-white align-[-3px]"
            />
          )}
          {testing ? "Sending test…" : cooldownSeconds > 0 ? `Try again in ${cooldownSeconds}s` : "Send test"}
        </button>
        <button type="button" onClick={onEdit} className="min-h-11 rounded-lg border border-slate-300 px-4 text-sm font-semibold text-slate-700 hover:bg-slate-50 focus-visible:outline focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-blue-700">Edit</button>
        <button type="button" onClick={onLogs} className="min-h-11 rounded-lg border border-slate-300 px-4 text-sm font-semibold text-slate-700 hover:bg-slate-50 focus-visible:outline focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-blue-700">View logs</button>
        <button type="button" onClick={onDelete} className="min-h-11 rounded-lg border border-red-300 px-4 text-sm font-semibold text-red-800 hover:bg-red-50 focus-visible:outline focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-red-700">Delete</button>
      </div>
    </article>
  );
}

export function ChannelLogsTable({
  items,
  loading,
  error,
  monitorNames,
  onRetry,
}: {
  items: AlertLog[];
  loading: boolean;
  error: string;
  monitorNames: Record<string, string>;
  onRetry: () => void;
}) {
  if (loading && items.length === 0) {
    return <div className="h-48 animate-pulse rounded-xl bg-slate-100" aria-label="Loading channel logs" />;
  }
  if (error) {
    return (
      <div role="alert" className="rounded-lg border border-red-200 bg-red-50 p-4 text-sm text-red-900">
        <p>{error}</p>
        <button type="button" onClick={onRetry} className="mt-2 min-h-11 font-semibold underline">Retry</button>
      </div>
    );
  }
  if (items.length === 0) {
    return <p className="rounded-xl border border-dashed border-slate-300 p-8 text-center text-sm text-slate-600">No alerts sent through this channel yet.</p>;
  }
  const eventLabel = (event: AlertLog["event"]) => {
    switch (event) {
      case "incident_opened": return "Opened";
      case "incident_resolved": return "Resolved";
      case "test": return "Test";
    }
  };
  return (
    <div className="overflow-x-auto rounded-xl border border-slate-200">
      <table className="w-full min-w-[700px] divide-y divide-slate-200 text-left text-sm">
        <thead className="bg-slate-50 text-xs uppercase text-slate-600">
          <tr>
            <th className="px-3 py-3">Time</th>
            <th className="px-3 py-3">Event</th>
            <th className="px-3 py-3">Result</th>
            <th className="px-3 py-3">Reason</th>
            <th className="px-3 py-3">Monitor</th>
            <th className="px-3 py-3">Attempts</th>
          </tr>
        </thead>
        <tbody className="divide-y divide-slate-100">
          {items.map((item) => {
            const monitorId =
              typeof item.monitor === "string"
                ? item.monitor
                : item.monitor?._id;
            const monitor =
              typeof item.monitor === "object" && item.monitor
                ? item.monitor.name
                : monitorId
                  ? monitorNames[monitorId]
                  : undefined;
            const monitorLabel =
              item.event === "test"
                ? "—"
                : monitor ?? "Monitor name unavailable";
            const reason = getLogReasonLabel(item.reason);
            return (
              <tr key={item._id}>
                <td className="whitespace-nowrap px-3 py-3 text-slate-600">
                  <time dateTime={item.sentAt} title={formatAbsoluteTime(item.sentAt)}>{formatRelativeTime(item.sentAt)}</time>
                </td>
                <td className="px-3 py-3 text-slate-700">{eventLabel(item.event)}</td>
                <td className="px-3 py-3">
                  <span className={`inline-flex items-center gap-1.5 font-semibold ${item.status === "sent" ? "text-emerald-800" : item.status === "failed" ? "text-red-800" : "text-slate-700"}`}>
                    <span aria-hidden="true">{item.status === "sent" ? "✓" : item.status === "failed" ? "!" : "–"}</span>
                    {item.status[0]?.toUpperCase()}{item.status.slice(1)}
                  </span>
                </td>
                <td className="max-w-56 truncate px-3 py-3 text-slate-600" title={reason}>{reason}</td>
                <td className="max-w-44 truncate px-3 py-3 text-slate-700" title={monitorLabel}>{monitorLabel}</td>
                <td className="px-3 py-3 text-slate-700">{item.attempts}</td>
              </tr>
            );
          })}
        </tbody>
      </table>
    </div>
  );
}

export function NoChannelsBanner({
  onAttach,
}: {
  onAttach: () => void;
}) {
  return (
    <section className="flex flex-col justify-between gap-3 rounded-xl border border-amber-300 bg-amber-50 p-4 sm:flex-row sm:items-center">
      <div>
        <h2 className="font-semibold text-amber-950">No alert channels are attached.</h2>
        <p className="mt-1 text-sm text-amber-900">You won’t be notified about incidents.</p>
      </div>
      <button type="button" onClick={onAttach} className="min-h-11 shrink-0 rounded-lg bg-amber-800 px-4 text-sm font-semibold text-white hover:bg-amber-900 focus-visible:outline focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-amber-800">
        Attach channels
      </button>
    </section>
  );
}

export function ChannelPicker({
  selected,
  onChange,
  disabled = false,
}: {
  selected: string[];
  onChange: (channelIds: string[]) => void;
  disabled?: boolean;
}) {
  const { data, loading, error, refresh } = useAlertChannels(1, 50);
  const [search, setSearch] = useState("");
  const [createOpen, setCreateOpen] = useState(false);
  const [createError, setCreateError] = useState("");
  const channels = data?.items ?? noChannels;
  const filtered = useMemo(
    () => channels.filter((channel) => channel.name.toLowerCase().includes(search.trim().toLowerCase())),
    [channels, search],
  );
  const toggle = (id: string, checked: boolean) => {
    if (checked && selected.length >= 10) return;
    onChange(checked ? [...selected, id] : selected.filter((item) => item !== id));
  };
  return (
    <section className="space-y-3">
      <div className="flex flex-wrap items-center justify-between gap-2">
        <div>
          <h3 className="text-sm font-semibold text-slate-900">Alert channels</h3>
          <p className="text-xs text-slate-600">Select up to 10 channels. Inactive channels can be attached but will not send alerts.</p>
        </div>
        <button
          type="button"
          onClick={() => {
            setCreateError("");
            setCreateOpen(true);
          }}
          disabled={disabled || selected.length >= 10}
          className="min-h-11 rounded-lg border border-blue-300 bg-white px-3 text-sm font-semibold text-blue-800 hover:bg-blue-50 disabled:opacity-50 focus-visible:outline focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-blue-700"
        >
          Create channel
        </button>
      </div>
      <label className="block space-y-1">
        <span className="text-xs font-medium text-slate-700">Search channels</span>
        <input className={fieldClass} value={search} onChange={(event) => setSearch(event.target.value)} placeholder="Search by channel name" />
      </label>
      {error && (
        <div role="alert" className="rounded-lg border border-red-200 bg-red-50 p-3 text-sm text-red-900">
          <p>{error}</p>
          <button type="button" onClick={refresh} className="mt-2 min-h-11 font-semibold underline">Retry</button>
        </div>
      )}
      {!loading && channels.length === 0 ? (
        <div className="rounded-lg border border-dashed border-slate-300 p-4 text-sm text-slate-600">
          <p>No alert channels yet.</p>
          <button
            type="button"
            onClick={() => setCreateOpen(true)}
            className="mt-2 min-h-11 font-semibold text-blue-800 underline focus-visible:outline focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-blue-700"
          >
            Create one without leaving this monitor form
          </button>
        </div>
      ) : loading ? (
        <div className="h-28 animate-pulse rounded-lg bg-slate-100" aria-label="Loading alert channels" />
      ) : filtered.length === 0 ? (
        <p className="rounded-lg border border-dashed border-slate-300 p-4 text-sm text-slate-600">No channels match this search.</p>
      ) : (
        <div className="max-h-64 space-y-2 overflow-y-auto rounded-lg border border-slate-200 p-2">
          {filtered.map((channel) => {
            const checked = selected.includes(channel._id);
            return (
              <label key={channel._id} className="flex min-h-11 items-center gap-3 rounded-md px-2 hover:bg-slate-50">
                <input
                  type="checkbox"
                  checked={checked}
                  disabled={disabled || (!checked && selected.length >= 10)}
                  onChange={(event) => toggle(channel._id, event.target.checked)}
                  className="h-4 w-4 accent-blue-700"
                />
                <span aria-hidden="true">{channel.type === "email" ? "✉" : channel.type === "webhook" ? "↗" : "◉"}</span>
                <span className="min-w-0 flex-1 truncate text-sm font-medium text-slate-800" title={channel.name}>{channel.name}</span>
                <span className="text-xs text-slate-600">{channel.isActive ? "Active" : "Inactive"}</span>
              </label>
            );
          })}
        </div>
      )}
      <p className="text-xs text-slate-500">{selected.length}/10 selected</p>

      <Dialog.Root open={createOpen} onOpenChange={setCreateOpen}>
        <Dialog.Content className="!max-h-[90vh] !overflow-y-auto" maxWidth="560px">
          <Dialog.Title>Create alert channel</Dialog.Title>
          <Dialog.Description size="2" mb="4" color="gray">
            Create a channel and attach it without losing your current monitor form.
          </Dialog.Description>
          {createError && <p role="alert" className="mb-3 text-sm text-red-800">{createError}</p>}
          <ChannelForm
            onCancel={() => setCreateOpen(false)}
            onCreate={async (input) => {
              try {
                const created = await alertChannelsApi.create(input);
                onChange([...selected, created._id]);
                refresh();
                setCreateOpen(false);
              } catch (saveError: unknown) {
                setCreateError(saveError instanceof Error ? saveError.message : "Could not create this channel.");
                throw saveError;
              }
            }}
            onUpdate={async () => undefined}
          />
        </Dialog.Content>
      </Dialog.Root>
    </section>
  );
}
