import { useEffect, useMemo, useRef, useState, type FormEvent } from "react";
import { Callout } from "@radix-ui/themes";
import { Link, useNavigate, useParams } from "react-router-dom";
import { StatusPageView } from "../components/status-page-view";
import { useStatusPage } from "../hooks/useStatusPages";
import { useSlugAvailability } from "../hooks/useSlugAvailability";
import { ApiError } from "../lib/apiClient";
import { isValidStatusSlug } from "../lib/statusPageHelpers";
import { monitorApi, type Monitor } from "../lib/monitorApi";
import {
  statusPagesApi,
  type PublicStatusPayload,
  type StatusPageComponentInput,
  type StatusPageInput,
  type StatusPage,
} from "../lib/statusPagesApi";
import { StatusPagesHeader } from "./status-pages";

interface EditorComponent {
  monitor: string;
  monitorName: string;
  displayName: string;
  group: string;
}

interface EditorForm {
  title: string;
  slug: string;
  description: string;
  brandColor: string;
  isPublic: boolean;
  showUptimeDays: 30 | 60 | 90;
  components: EditorComponent[];
}

const emptyForm: EditorForm = {
  title: "",
  slug: "",
  description: "",
  brandColor: "#2563EB",
  isPublic: true,
  showUptimeDays: 90,
  components: [],
};

function formSnapshot(form: EditorForm): string {
  return JSON.stringify(form);
}

function toEditorForm(page: StatusPage): EditorForm {
  return {
    title: page.title,
    slug: page.slug,
    description: page.description ?? "",
    brandColor: page.brandColor,
    isPublic: page.isPublic,
    showUptimeDays: page.showUptimeDays,
    components: page.components.map((component) => ({
      monitor: component.monitorId,
      monitorName: component.monitorName,
      displayName: component.displayName,
      group: component.group ?? "",
    })),
  };
}

function slugFromTitle(value: string): string {
  return value
    .toLowerCase()
    .replace(/[^a-z0-9]+/g, "-")
    .replace(/^-+|-+$/g, "")
    .slice(0, 40);
}

function fieldErrorsFrom(error: ApiError): Record<string, string> {
  const result: Record<string, string> = {};
  for (const item of error.errors ?? []) {
    const componentMatch = /^components\.(\d+)\.displayName$/.exec(item.field);
    if (componentMatch) {
      result[`components.${componentMatch[1]}.displayName`] = item.message;
    } else if (item.field.startsWith("components")) {
      result.components = item.message;
    } else if (["title", "slug", "description", "brandColor"].includes(item.field)) {
      result[item.field] = item.message;
    }
  }
  return result;
}

function currentPublicUrl(slug: string): string {
  return `${window.location.origin}/status/${slug}`;
}

function createPreviewPayload(form: EditorForm): PublicStatusPayload {
  const now = new Date();
  const today = new Date(
    Date.UTC(now.getUTCFullYear(), now.getUTCMonth(), now.getUTCDate()),
  );
  const components = form.components.map((component, index) => {
    const result: PublicStatusPayload["components"][number] = {
      id: `sample-component-${index}`,
      name: component.displayName.trim() || component.monitorName,
      status: "operational",
      uptimePct: 99.99,
      days: Array.from({ length: form.showUptimeDays }, (_, dayIndex) => {
        const date = new Date(
          today.getTime() -
            (form.showUptimeDays - dayIndex - 1) * 24 * 60 * 60 * 1000,
        )
          .toISOString()
          .slice(0, 10);
        return { date, uptimePct: 99.99, status: "operational" as const };
      }),
    };
    if (component.group.trim()) result.group = component.group.trim();
    return result;
  });
  return {
    page: {
      title: form.title.trim() || "Your status page",
      ...(form.description.trim()
        ? { description: form.description.trim() }
        : {}),
      brandColor: form.brandColor,
    },
    overallStatus: components.length ? "operational" : "no_data",
    components,
    scheduledMaintenance: [],
    activeIncidents: [],
    recentIncidents: [],
    generatedAt: now.toISOString(),
  };
}

export function StatusPageEditorPage() {
  const { id } = useParams();
  const pageState = useStatusPage(id ?? "");

  if (id && pageState.notFound) {
    return (
      <main className="min-h-screen bg-slate-50">
        <StatusPagesHeader />
        <section className="mx-auto max-w-3xl px-4 py-16 sm:px-8">
          <div className="rounded-2xl border border-slate-200 bg-white p-8 text-center">
            <h1 className="text-2xl font-semibold text-slate-950">
              Status page not found
            </h1>
            <p className="mt-2 text-sm text-slate-600">
              This page may have been deleted, or you may not have access to it.
            </p>
            <Link
              to="/status-pages"
              className="mt-6 inline-flex min-h-11 items-center rounded-lg bg-blue-700 px-5 font-semibold text-white hover:bg-blue-800 focus-visible:outline focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-blue-700"
            >
              Return to status pages
            </Link>
          </div>
        </section>
      </main>
    );
  }
  if (id && pageState.error && !pageState.page) {
    return (
      <main className="min-h-screen bg-slate-50">
        <StatusPagesHeader />
        <section className="mx-auto max-w-3xl px-4 py-12 sm:px-8">
          <Callout.Root color="red">
            <Callout.Text>{pageState.error}</Callout.Text>
            <button
              type="button"
              onClick={pageState.refresh}
              className="mt-3 inline-flex min-h-11 items-center rounded-lg border border-red-300 px-4 text-sm font-semibold text-red-900"
            >
              Retry
            </button>
          </Callout.Root>
        </section>
      </main>
    );
  }
  if (id && (pageState.loading || !pageState.page)) {
    return (
      <main className="min-h-screen bg-slate-50">
        <StatusPagesHeader />
        <div className="mx-auto max-w-7xl px-4 py-8 sm:px-8">
          <div className="h-9 w-72 animate-pulse rounded bg-slate-200" />
          <div className="mt-6 h-[34rem] animate-pulse rounded-2xl border border-slate-200 bg-white" />
        </div>
      </main>
    );
  }

  return <StatusPageEditorForm initialPage={pageState.page ?? undefined} />;
}

function StatusPageEditorForm({ initialPage }: { initialPage?: StatusPage }) {
  const navigate = useNavigate();
  const editing = Boolean(initialPage);
  const initialForm = initialPage ? toEditorForm(initialPage) : emptyForm;
  const [form, setForm] = useState<EditorForm>(initialForm);
  const [initialSnapshot] = useState(() => formSnapshot(initialForm));
  const [slugTouched, setSlugTouched] = useState(Boolean(initialPage));
  const [monitors, setMonitors] = useState<Monitor[]>([]);
  const [monitorLoading, setMonitorLoading] = useState(true);
  const [monitorError, setMonitorError] = useState("");
  const [monitorRefreshVersion, setMonitorRefreshVersion] = useState(0);
  const [monitorSearch, setMonitorSearch] = useState("");
  const [formErrors, setFormErrors] = useState<Record<string, string>>({});
  const [submitError, setSubmitError] = useState("");
  const [saving, setSaving] = useState(false);
  const [showPreview, setShowPreview] = useState(false);
  const availability = useSlugAvailability(
    form.slug,
    initialPage?.slug,
  );
  const isDirty = formSnapshot(form) !== initialSnapshot;
  const isDirtyRef = useRef(isDirty);
  useEffect(() => {
    isDirtyRef.current = isDirty;
  }, [isDirty]);

  useEffect(() => {
    let active = true;
    const filters = {
      page: 1,
      limit: 50,
      search: "",
      status: "" as const,
      tag: "",
      sortBy: "name" as const,
      order: "asc" as const,
    };
    const loadMonitors = async () => {
      setMonitorError("");
      try {
        const firstPage = await monitorApi.list(filters);
        const allMonitors = [...firstPage.items];
        for (let page = 2; page <= firstPage.meta.totalPages; page += 1) {
          const next = await monitorApi.list({ ...filters, page });
          allMonitors.push(...next.items);
        }
        if (active) setMonitors(allMonitors);
      } catch (error: unknown) {
        if (active) {
          setMonitorError(
            error instanceof Error ? error.message : "Could not load monitors.",
          );
        }
      } finally {
        if (active) setMonitorLoading(false);
      }
    };
    void loadMonitors();
    return () => {
      active = false;
    };
  }, [monitorRefreshVersion]);

  useEffect(() => {
    if (!isDirty) return;
    const warnBeforeUnload = (event: BeforeUnloadEvent) => {
      event.preventDefault();
      event.returnValue = "";
    };
    window.addEventListener("beforeunload", warnBeforeUnload);
    return () => window.removeEventListener("beforeunload", warnBeforeUnload);
  }, [isDirty]);

  useEffect(() => {
    if (!isDirty) return;
    const currentUrl = `${window.location.pathname}${window.location.search}${window.location.hash}`;
    const currentState: unknown = window.history.state;
    const guardState =
      typeof currentState === "object" && currentState !== null
        ? { ...currentState, statusPageUnsavedGuard: true }
        : { statusPageUnsavedGuard: true };
    if (
      typeof currentState !== "object" ||
      currentState === null ||
      !("statusPageUnsavedGuard" in currentState)
    ) {
      window.history.pushState(guardState, "", currentUrl);
    }
    let allowNextPop = false;
    const handlePopState = () => {
      if (allowNextPop) {
        allowNextPop = false;
        return;
      }
      if (window.confirm("You have unsaved changes. Leave without saving?")) {
        allowNextPop = true;
        window.history.back();
      } else {
        window.history.pushState(guardState, "", currentUrl);
      }
    };
    window.addEventListener("popstate", handlePopState);
    return () => {
      window.removeEventListener("popstate", handlePopState);
      const currentHistoryState: unknown = window.history.state;
      if (
        !isDirtyRef.current &&
        typeof currentHistoryState === "object" &&
        currentHistoryState !== null &&
        "statusPageUnsavedGuard" in currentHistoryState
      ) {
        window.history.back();
      }
    };
  }, [isDirty]);

  const selectedIds = useMemo(
    () => new Set(form.components.map((component) => component.monitor)),
    [form.components],
  );
  const visibleMonitors = useMemo(() => {
    const query = monitorSearch.trim().toLowerCase();
    if (!query) return monitors;
    return monitors.filter(
      (monitor) =>
        monitor.name.toLowerCase().includes(query) ||
        monitor.url.toLowerCase().includes(query),
    );
  }, [monitorSearch, monitors]);
  const previewPayload = useMemo(() => createPreviewPayload(form), [form]);

  const leavePage = (path: string) => {
    if (isDirty && !window.confirm("You have unsaved changes. Leave without saving?")) {
      return;
    }
    navigate(path);
  };

  const updateForm = <K extends keyof EditorForm>(key: K, value: EditorForm[K]) => {
    setForm((current) => ({ ...current, [key]: value }));
    setFormErrors((current) => ({ ...current, [key]: "" }));
  };

  const addMonitor = (monitor: Monitor) => {
    if (selectedIds.has(monitor._id)) return;
    if (form.components.length >= 20) {
      setFormErrors((current) => ({
        ...current,
        components: "A status page can include up to 20 components.",
      }));
      return;
    }
    setForm((current) => ({
      ...current,
      components: [
        ...current.components,
        {
          monitor: monitor._id,
          monitorName: monitor.name,
          displayName: monitor.name.slice(0, 80),
          group: "",
        },
      ],
    }));
    setFormErrors((current) => ({ ...current, components: "" }));
  };

  const retryMonitors = () => {
    setMonitorError("");
    setMonitorLoading(true);
    setMonitorRefreshVersion((version) => version + 1);
  };

  const updateComponent = (
    index: number,
    key: "displayName" | "group",
    value: string,
  ) => {
    setForm((current) => ({
      ...current,
      components: current.components.map((component, itemIndex) =>
        itemIndex === index ? { ...component, [key]: value } : component,
      ),
    }));
    setFormErrors((current) => ({
      ...current,
      [`components.${index}.displayName`]: "",
      components: "",
    }));
  };

  const moveComponent = (index: number, direction: -1 | 1) => {
    const target = index + direction;
    if (target < 0 || target >= form.components.length) return;
    setForm((current) => {
      const components = [...current.components];
      [components[index], components[target]] = [
        components[target],
        components[index],
      ];
      return { ...current, components };
    });
  };

  const validate = (): StatusPageComponentInput[] | null => {
    const nextErrors: Record<string, string> = {};
    if (!form.title.trim()) nextErrors.title = "Enter a title.";
    if (form.title.trim().length > 80) {
      nextErrors.title = "Title must be 80 characters or fewer.";
    }
    if (!isValidStatusSlug(form.slug)) {
      nextErrors.slug =
        "Use 3–40 lowercase letters, numbers, or hyphens; do not start or end with a hyphen.";
    }
    if (form.description.length > 300) {
      nextErrors.description = "Description must be 300 characters or fewer.";
    }
    if (!/^#[\da-f]{6}$/i.test(form.brandColor)) {
      nextErrors.brandColor = "Enter a valid six-digit hex color.";
    }
    if (form.components.length > 20) {
      nextErrors.components = "A status page can include up to 20 components.";
    }
    const seen = new Set<string>();
    const components: StatusPageComponentInput[] = [];
    form.components.forEach((component, index) => {
      if (!component.displayName.trim()) {
        nextErrors[`components.${index}.displayName`] =
          "Enter a display name.";
      } else if (component.displayName.trim().length > 80) {
        nextErrors[`components.${index}.displayName`] =
          "Display name must be 80 characters or fewer.";
      }
      if (component.group.trim().length > 40) {
        nextErrors.components = "Group names must be 40 characters or fewer.";
      }
      if (seen.has(component.monitor)) {
        nextErrors.components = "A monitor can appear only once.";
      }
      seen.add(component.monitor);
      components.push({
        monitor: component.monitor,
        displayName: component.displayName.trim(),
        order: index,
        ...(component.group.trim() ? { group: component.group.trim() } : {}),
      });
    });
    setFormErrors(nextErrors);
    return Object.keys(nextErrors).length ? null : components;
  };

  const submit = async (event: FormEvent<HTMLFormElement>) => {
    event.preventDefault();
    setSubmitError("");
    const components = validate();
    if (!components) return;

    const input: StatusPageInput = {
      slug: form.slug,
      title: form.title.trim(),
      ...(form.description.trim()
        ? { description: form.description.trim() }
        : editing
          ? { description: "" }
          : {}),
      brandColor: form.brandColor,
      isPublic: form.isPublic,
      showUptimeDays: form.showUptimeDays,
      components,
    };
    setSaving(true);
    try {
      if (initialPage) {
        await statusPagesApi.update(initialPage.id, input);
        navigate("/status-pages", {
          replace: true,
          state: { notice: "Status page updated successfully." },
        });
      } else {
        await statusPagesApi.create(input);
        navigate("/status-pages", {
          replace: true,
          state: { notice: "Status page created successfully." },
        });
      }
    } catch (saveError: unknown) {
      if (saveError instanceof ApiError) {
        if (saveError.status === 404) {
          navigate("/status-pages", {
            replace: true,
            state: {
              notice:
                "This status page was deleted or is no longer available.",
            },
          });
          return;
        }
        if (saveError.status === 409) {
          setFormErrors((current) => ({
            ...current,
            slug: "This slug is already taken. Choose another.",
          }));
        }
        const mapped = fieldErrorsFrom(saveError);
        if (Object.keys(mapped).length) {
          setFormErrors((current) => ({ ...current, ...mapped }));
        }
        setSubmitError(saveError.message);
      } else {
        setSubmitError(
          saveError instanceof Error
            ? saveError.message
            : "Could not save this status page.",
        );
      }
    } finally {
      setSaving(false);
    }
  };

  const copyPublicUrl = async () => {
    try {
      await navigator.clipboard.writeText(currentPublicUrl(form.slug));
      setSubmitError("Public URL copied to clipboard.");
    } catch {
      setSubmitError("Could not copy the public URL.");
    }
  };

  const slugStatus = {
    empty: { icon: "·", text: "Enter a slug", className: "text-slate-600" },
    invalid: { icon: "×", text: "Invalid", className: "text-red-800" },
    checking: { icon: "…", text: "Checking availability", className: "text-slate-700" },
    available: { icon: "✓", text: "Available", className: "text-emerald-800" },
    taken: { icon: "×", text: "Taken", className: "text-red-800" },
    error: { icon: "!", text: "Could not check availability", className: "text-amber-900" },
  }[availability];

  return (
    <main className="min-h-screen overflow-x-hidden bg-slate-50">
      <StatusPagesHeader
        onNavigate={leavePage}
        onBeforeSignOut={() =>
          !isDirty ||
          window.confirm("You have unsaved changes. Leave without saving?")
        }
      />
      <section className="mx-auto max-w-7xl px-4 py-6 sm:px-8 sm:py-9">
        <div className="flex flex-col justify-between gap-4 sm:flex-row sm:items-end">
          <div>
            <p className="text-sm font-semibold text-violet-700">
              {editing ? "EDIT STATUS PAGE" : "NEW STATUS PAGE"}
            </p>
            <h1 className="mt-2 text-3xl font-semibold tracking-tight text-slate-950">
              {editing ? "Edit your status page" : "Create a status page"}
            </h1>
            <p className="mt-2 text-sm text-slate-600">
              Choose what customers see when they visit your public page.
            </p>
          </div>
          <button
            type="button"
            onClick={() => setShowPreview((visible) => !visible)}
            aria-pressed={showPreview}
            className="inline-flex min-h-11 items-center justify-center rounded-lg border border-slate-300 bg-white px-4 text-sm font-semibold text-slate-800 hover:bg-slate-100 focus-visible:outline focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-blue-700 lg:hidden"
          >
            {showPreview ? "Show editor" : "Preview"}
          </button>
        </div>

        <div className="mt-6 grid min-w-0 gap-6 lg:grid-cols-[minmax(0,1.05fr)_minmax(360px,0.95fr)]">
          <form
            onSubmit={(event) => void submit(event)}
            className={`min-w-0 space-y-6 rounded-2xl border border-slate-200 bg-white p-4 shadow-sm sm:p-6 ${showPreview ? "hidden lg:block" : ""}`}
          >
            {submitError && (
              <p
                className={`rounded-lg border p-3 text-sm ${
                  submitError.includes("copied")
                    ? "border-blue-200 bg-blue-50 text-blue-950"
                    : "border-red-200 bg-red-50 text-red-900"
                }`}
                role="status"
              >
                {submitError}
              </p>
            )}

            <div className="grid gap-5">
              <label className="block space-y-1.5">
                <span className="text-sm font-semibold text-slate-800">Title</span>
                <input
                  type="text"
                  required
                  maxLength={80}
                  value={form.title}
                  onChange={(event) => {
                    const title = event.target.value;
                    setForm((current) => ({
                      ...current,
                      title,
                      ...(!slugTouched ? { slug: slugFromTitle(title) } : {}),
                    }));
                    setFormErrors((current) => ({ ...current, title: "" }));
                  }}
                  aria-invalid={Boolean(formErrors.title)}
                  aria-describedby={formErrors.title ? "title-error" : undefined}
                  className="min-h-11 w-full rounded-lg border border-slate-300 px-3 text-sm text-slate-950 outline-none focus-visible:border-blue-700 focus-visible:ring-2 focus-visible:ring-blue-200"
                  placeholder="Acme service status"
                />
                <span className="block text-right text-xs text-slate-500">
                  {form.title.length}/80
                </span>
                {formErrors.title && (
                  <span id="title-error" className="block text-sm text-red-800" role="alert">
                    {formErrors.title}
                  </span>
                )}
              </label>

              <label className="block space-y-1.5">
                <span className="text-sm font-semibold text-slate-800">Slug</span>
                <input
                  type="text"
                  required
                  minLength={3}
                  maxLength={40}
                  autoCapitalize="none"
                  autoCorrect="off"
                  spellCheck={false}
                  value={form.slug}
                  onChange={(event) => {
                    setSlugTouched(true);
                    updateForm("slug", event.target.value);
                  }}
                  aria-invalid={Boolean(formErrors.slug) || availability === "invalid"}
                  aria-describedby={formErrors.slug ? "slug-error" : "slug-hint"}
                  className="min-h-11 w-full rounded-lg border border-slate-300 px-3 text-sm text-slate-950 outline-none focus-visible:border-blue-700 focus-visible:ring-2 focus-visible:ring-blue-200"
                  placeholder="acme-status"
                />
                <span
                  className={`inline-flex min-h-6 items-center gap-1.5 text-sm font-medium ${slugStatus.className}`}
                  aria-live="polite"
                >
                  <span aria-hidden="true">{slugStatus.icon}</span>
                  {slugStatus.text}
                </span>
                <span id="slug-hint" className="block text-xs text-slate-500">
                  Lowercase letters, numbers, and hyphens; 3–40 characters.
                </span>
                {formErrors.slug && (
                  <span id="slug-error" className="block text-sm text-red-800" role="alert">
                    {formErrors.slug}
                  </span>
                )}
                <div className="flex min-w-0 flex-wrap items-center gap-2 rounded-lg bg-slate-50 p-2.5">
                  <span className="min-w-0 flex-1 break-all text-xs text-slate-700">
                    {currentPublicUrl(form.slug || "your-slug")}
                  </span>
                  <button
                    type="button"
                    onClick={() => void copyPublicUrl()}
                    disabled={!isValidStatusSlug(form.slug)}
                    className="min-h-11 shrink-0 rounded-md px-3 text-xs font-semibold text-blue-800 hover:bg-blue-50 disabled:cursor-not-allowed disabled:opacity-50 focus-visible:outline focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-blue-700"
                  >
                    Copy URL
                  </button>
                </div>
              </label>

              <label className="block space-y-1.5">
                <span className="text-sm font-semibold text-slate-800">Description</span>
                <textarea
                  maxLength={300}
                  rows={3}
                  value={form.description}
                  onChange={(event) => updateForm("description", event.target.value)}
                  aria-invalid={Boolean(formErrors.description)}
                  className="w-full rounded-lg border border-slate-300 px-3 py-2.5 text-sm text-slate-950 outline-none focus-visible:border-blue-700 focus-visible:ring-2 focus-visible:ring-blue-200"
                  placeholder="A short message about your services."
                />
                <span className="block text-right text-xs text-slate-500">
                  {form.description.length}/300
                </span>
                {formErrors.description && (
                  <span className="block text-sm text-red-800" role="alert">
                    {formErrors.description}
                  </span>
                )}
              </label>

              <fieldset>
                <legend className="text-sm font-semibold text-slate-800">Brand color</legend>
                <div className="mt-2 flex flex-wrap items-center gap-3">
                  <input
                    aria-label="Choose brand color"
                    type="color"
                    value={/^#[\da-f]{6}$/i.test(form.brandColor) ? form.brandColor : "#2563EB"}
                    onChange={(event) => updateForm("brandColor", event.target.value)}
                    className="h-11 w-14 cursor-pointer rounded-lg border border-slate-300 bg-white p-1 focus-visible:outline focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-blue-700"
                  />
                  <label className="min-w-0 flex-1 space-y-1">
                    <span className="sr-only">Brand color hex value</span>
                    <input
                      type="text"
                      maxLength={7}
                      value={form.brandColor}
                      onChange={(event) => updateForm("brandColor", event.target.value)}
                      aria-invalid={Boolean(formErrors.brandColor)}
                      className="min-h-11 w-full rounded-lg border border-slate-300 px-3 font-mono text-sm uppercase text-slate-950 outline-none focus-visible:border-blue-700 focus-visible:ring-2 focus-visible:ring-blue-200"
                      placeholder="#2563EB"
                    />
                  </label>
                </div>
                <p className="mt-1.5 text-xs text-slate-500">
                  Used for page accents. Status colors remain consistent for everyone.
                </p>
                {formErrors.brandColor && (
                  <span className="mt-1 block text-sm text-red-800" role="alert">
                    {formErrors.brandColor}
                  </span>
                )}
              </fieldset>

              <fieldset>
                <legend className="text-sm font-semibold text-slate-800">Visibility</legend>
                <div className="mt-2 grid grid-cols-2 gap-2">
                  {[
                    { value: true, label: "Public" },
                    { value: false, label: "Private" },
                  ].map((option) => (
                    <button
                      key={option.label}
                      type="button"
                      aria-pressed={form.isPublic === option.value}
                      onClick={() => updateForm("isPublic", option.value)}
                      className={`min-h-11 rounded-lg border px-4 text-sm font-semibold focus-visible:outline focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-blue-700 ${
                        form.isPublic === option.value
                          ? "border-blue-700 bg-blue-50 text-blue-900"
                          : "border-slate-300 text-slate-700 hover:bg-slate-50"
                      }`}
                    >
                      {option.label}
                    </button>
                  ))}
                </div>
              </fieldset>

              <fieldset>
                <legend className="text-sm font-semibold text-slate-800">Days to show</legend>
                <div className="mt-2 grid grid-cols-3 gap-2">
                  {([30, 60, 90] as const).map((days) => (
                    <button
                      key={days}
                      type="button"
                      aria-pressed={form.showUptimeDays === days}
                      onClick={() => updateForm("showUptimeDays", days)}
                      className={`min-h-11 rounded-lg border px-3 text-sm font-semibold focus-visible:outline focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-blue-700 ${
                        form.showUptimeDays === days
                          ? "border-blue-700 bg-blue-50 text-blue-900"
                          : "border-slate-300 text-slate-700 hover:bg-slate-50"
                      }`}
                    >
                      {days} days
                    </button>
                  ))}
                </div>
              </fieldset>
            </div>

            <section aria-labelledby="components-picker-heading">
              <div className="flex flex-wrap items-center justify-between gap-2">
                <div>
                  <h2 id="components-picker-heading" className="text-base font-semibold text-slate-950">
                    Components
                  </h2>
                  <p className="mt-1 text-xs text-slate-600">
                    Add up to 20 monitors. Reorder them to set their display order.
                  </p>
                </div>
                <span className="text-xs font-medium text-slate-600">
                  {form.components.length}/20 selected
                </span>
              </div>
              {formErrors.components && (
                <p className="mt-2 text-sm text-red-800" role="alert">
                  {formErrors.components}
                </p>
              )}
              <label className="mt-4 block">
                <span className="sr-only">Search monitors</span>
                <input
                  type="search"
                  value={monitorSearch}
                  onChange={(event) => setMonitorSearch(event.target.value)}
                  className="min-h-11 w-full rounded-lg border border-slate-300 px-3 text-sm outline-none focus-visible:border-blue-700 focus-visible:ring-2 focus-visible:ring-blue-200"
                  placeholder="Search monitors by name or URL"
                />
              </label>
              {monitorLoading ? (
                <div className="mt-3 space-y-2" aria-label="Loading monitors">
                  <div className="h-16 animate-pulse rounded-lg bg-slate-100" />
                  <div className="h-16 animate-pulse rounded-lg bg-slate-100" />
                </div>
              ) : monitorError ? (
                <Callout.Root color="red" className="mt-3">
                  <Callout.Text>{monitorError}</Callout.Text>
                  <button
                    type="button"
                    onClick={retryMonitors}
                    className="mt-2 min-h-11 rounded-md border border-red-300 px-3 text-sm font-semibold"
                  >
                    Retry
                  </button>
                </Callout.Root>
              ) : monitors.length === 0 ? (
                <p className="mt-3 rounded-lg border border-dashed border-slate-300 bg-slate-50 p-4 text-sm text-slate-600">
                  No monitors yet.{" "}
                  <Link
                    to="/dashboard"
                    onClick={(event) => {
                      event.preventDefault();
                      leavePage("/dashboard");
                    }}
                    className="font-semibold text-blue-800 underline"
                  >
                    Create a monitor
                  </Link>{" "}
                  to add it here.
                </p>
              ) : (
                <ul className="mt-3 max-h-64 space-y-2 overflow-y-auto rounded-lg border border-slate-200 p-2">
                  {visibleMonitors.map((monitor) => {
                    const selected = selectedIds.has(monitor._id);
                    return (
                      <li key={monitor._id}>
                        <button
                          type="button"
                          onClick={() => addMonitor(monitor)}
                          disabled={selected || form.components.length >= 20}
                          className="flex min-h-14 w-full min-w-0 items-center justify-between gap-3 rounded-md px-3 py-2 text-left hover:bg-slate-50 focus-visible:outline focus-visible:outline-2 focus-visible:outline-offset-[-2px] focus-visible:outline-blue-700 disabled:cursor-not-allowed disabled:opacity-60"
                        >
                          <span className="min-w-0">
                            <span className="block truncate text-sm font-semibold text-slate-900">
                              {monitor.name}
                            </span>
                            <span className="block truncate text-xs text-slate-500">
                              {monitor.url}
                            </span>
                          </span>
                          <span className="shrink-0 text-sm font-semibold text-blue-800">
                            {selected ? "Added" : "Add"}
                          </span>
                        </button>
                      </li>
                    );
                  })}
                  {visibleMonitors.length === 0 && (
                    <li className="p-3 text-sm text-slate-600">No matching monitors.</li>
                  )}
                </ul>
              )}

              <div className="mt-4 space-y-3">
                {form.components.map((component, index) => (
                  <article
                    key={component.monitor}
                    className="min-w-0 rounded-xl border border-slate-200 bg-slate-50 p-3 sm:p-4"
                  >
                    <div className="mb-3 flex min-w-0 items-center justify-between gap-3">
                      <p className="min-w-0 truncate text-sm font-semibold text-slate-900">
                        {component.monitorName}
                      </p>
                      <button
                        type="button"
                        onClick={() =>
                          setForm((current) => ({
                            ...current,
                            components: current.components.filter(
                              (_, itemIndex) => itemIndex !== index,
                            ),
                          }))
                        }
                        className="min-h-11 shrink-0 rounded-md px-3 text-sm font-semibold text-red-800 hover:bg-red-50 focus-visible:outline focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-red-700"
                        aria-label={`Remove ${component.monitorName}`}
                      >
                        Remove
                      </button>
                    </div>
                    <div className="grid gap-3 sm:grid-cols-2">
                      <label className="block space-y-1">
                        <span className="text-xs font-semibold text-slate-700">Display name</span>
                        <input
                          type="text"
                          maxLength={80}
                          value={component.displayName}
                          onChange={(event) =>
                            updateComponent(index, "displayName", event.target.value)
                          }
                          aria-invalid={Boolean(formErrors[`components.${index}.displayName`])}
                          className="min-h-11 w-full rounded-lg border border-slate-300 bg-white px-3 text-sm outline-none focus-visible:border-blue-700 focus-visible:ring-2 focus-visible:ring-blue-200"
                        />
                        {formErrors[`components.${index}.displayName`] && (
                          <span className="text-xs text-red-800" role="alert">
                            {formErrors[`components.${index}.displayName`]}
                          </span>
                        )}
                      </label>
                      <label className="block space-y-1">
                        <span className="text-xs font-semibold text-slate-700">Group (optional)</span>
                        <input
                          type="text"
                          maxLength={40}
                          value={component.group}
                          onChange={(event) =>
                            updateComponent(index, "group", event.target.value)
                          }
                          className="min-h-11 w-full rounded-lg border border-slate-300 bg-white px-3 text-sm outline-none focus-visible:border-blue-700 focus-visible:ring-2 focus-visible:ring-blue-200"
                          placeholder="e.g. Core services"
                        />
                      </label>
                    </div>
                    <div className="mt-3 flex justify-end gap-2">
                      <button
                        type="button"
                        onClick={() => moveComponent(index, -1)}
                        disabled={index === 0}
                        aria-label={`Move ${component.displayName || component.monitorName} up`}
                        className="min-h-11 rounded-md border border-slate-300 bg-white px-3 text-sm font-semibold text-slate-700 hover:bg-slate-100 focus-visible:outline focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-blue-700 disabled:cursor-not-allowed disabled:opacity-50"
                      >
                        Move up
                      </button>
                      <button
                        type="button"
                        onClick={() => moveComponent(index, 1)}
                        disabled={index === form.components.length - 1}
                        aria-label={`Move ${component.displayName || component.monitorName} down`}
                        className="min-h-11 rounded-md border border-slate-300 bg-white px-3 text-sm font-semibold text-slate-700 hover:bg-slate-100 focus-visible:outline focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-blue-700 disabled:cursor-not-allowed disabled:opacity-50"
                      >
                        Move down
                      </button>
                    </div>
                  </article>
                ))}
              </div>
            </section>

            <div className="flex flex-wrap justify-end gap-3 border-t border-slate-100 pt-4">
              <button
                type="button"
                onClick={() => leavePage("/status-pages")}
                disabled={saving}
                className="min-h-11 rounded-lg border border-slate-300 bg-white px-4 text-sm font-semibold text-slate-700 hover:bg-slate-50 focus-visible:outline focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-blue-700 disabled:opacity-50"
              >
                Cancel
              </button>
              <button
                type="submit"
                disabled={saving}
                className="min-h-11 rounded-lg bg-blue-700 px-5 text-sm font-semibold text-white hover:bg-blue-800 focus-visible:outline focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-blue-700 disabled:cursor-wait disabled:opacity-60"
              >
                {saving ? "Saving..." : editing ? "Save changes" : "Create status page"}
              </button>
            </div>
          </form>

          <aside
            className={`min-w-0 self-start rounded-2xl border border-slate-200 bg-white p-3 shadow-sm sm:p-4 lg:sticky lg:top-4 ${showPreview ? "" : "hidden lg:block"}`}
            aria-label="Live public page preview"
          >
            <div className="mb-3 flex flex-wrap items-center justify-between gap-2 px-2">
              <h2 className="text-sm font-semibold text-slate-800">Live preview</h2>
              <span className="text-xs text-slate-500">Sample data only</span>
            </div>
            <div className="max-h-[calc(100vh-7rem)] overflow-y-auto rounded-xl border border-slate-200">
              <StatusPageView payload={previewPayload} isPreview />
            </div>
          </aside>
        </div>
      </section>
    </main>
  );
}
