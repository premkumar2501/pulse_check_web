import { lazy, Suspense, type ReactNode } from "react";
import { Theme } from "@radix-ui/themes";
import { Navigate, Route, Routes } from "react-router-dom";
import { useAuth } from "./context/useAuth";
import { AuthPage } from "./pages/auth";
import { Dashboard } from "./pages/dashboard";
import { Home } from "./pages/home";

const MonitorDetailPage = lazy(() =>
  import("./pages/monitor-detail").then((module) => ({
    default: module.MonitorDetailPage,
  })),
);

const StatusPagesPage = lazy(() =>
  import("./pages/status-pages").then((module) => ({
    default: module.StatusPagesPage,
  })),
);

const StatusPageEditorPage = lazy(() =>
  import("./pages/status-page-editor").then((module) => ({
    default: module.StatusPageEditorPage,
  })),
);

const PublicStatusPage = lazy(() =>
  import("./pages/public-status-page").then((module) => ({
    default: module.PublicStatusPage,
  })),
);

const IncidentsPage = lazy(() =>
  import("./pages/incidents").then((module) => ({
    default: module.IncidentsPage,
  })),
);

const IncidentDetailPage = lazy(() =>
  import("./pages/incident-detail").then((module) => ({
    default: module.IncidentDetailPage,
  })),
);

const AlertChannelsPage = lazy(() =>
  import("./pages/alert-channels").then((module) => ({
    default: module.AlertChannelsPage,
  })),
);

const MaintenanceWindowsPage = lazy(() =>
  import("./pages/maintenance-windows").then((module) => ({ default: module.MaintenanceWindowsPage })),
);
const MaintenanceWindowDetailPage = lazy(() =>
  import("./pages/maintenance-window-detail").then((module) => ({ default: module.MaintenanceWindowDetailPage })),
);
const MaintenanceWindowFormPage = lazy(() =>
  import("./pages/maintenance-window-form").then((module) => ({ default: module.MaintenanceWindowFormPage })),
);
const SslPage = lazy(() => import("./pages/ssl").then((module) => ({ default: module.SslPage })));

function ProtectedDashboard() {
  const { user, loading } = useAuth();
  if (loading) {
    return (
      <main className="flex min-h-screen items-center justify-center text-sm text-slate-500">
        Loading your workspace...
      </main>
    );
  }
  return user ? <Dashboard /> : <Navigate to="/login" replace />;
}

function ProtectedMonitorDetail() {
  const { user, loading } = useAuth();
  if (loading) {
    return (
      <main className="flex min-h-screen items-center justify-center text-sm text-slate-500">
        Loading your workspace...
      </main>
    );
  }
  return user ? (
    <Suspense
      fallback={
        <main className="flex min-h-screen items-center justify-center text-sm text-slate-500">
          Loading monitor results...
        </main>
      }
    >
      <MonitorDetailPage />
    </Suspense>
  ) : (
    <Navigate to="/login" replace />
  );
}

function ProtectedStatusPages() {
  const { user, loading } = useAuth();
  if (loading) {
    return (
      <main className="flex min-h-screen items-center justify-center text-sm text-slate-500">
        Loading your workspace...
      </main>
    );
  }
  return user ? (
    <Suspense
      fallback={
        <main className="flex min-h-screen items-center justify-center text-sm text-slate-500">
          Loading status pages...
        </main>
      }
    >
      <StatusPagesPage />
    </Suspense>
  ) : (
    <Navigate to="/login" replace />
  );
}

function ProtectedStatusPageEditor() {
  const { user, loading } = useAuth();
  if (loading) {
    return (
      <main className="flex min-h-screen items-center justify-center text-sm text-slate-500">
        Loading your workspace...
      </main>
    );
  }
  return user ? (
    <Suspense
      fallback={
        <main className="flex min-h-screen items-center justify-center text-sm text-slate-500">
          Loading the editor...
        </main>
      }
    >
      <StatusPageEditorPage />
    </Suspense>
  ) : (
    <Navigate to="/login" replace />
  );
}

function ProtectedIncidents() {
  const { user, loading } = useAuth();
  if (loading) {
    return (
      <main className="flex min-h-screen items-center justify-center text-sm text-slate-500">
        Loading your workspace...
      </main>
    );
  }
  return user ? (
    <Suspense
      fallback={
        <main className="flex min-h-screen items-center justify-center text-sm text-slate-500">
          Loading incidents...
        </main>
      }
    >
      <IncidentsPage />
    </Suspense>
  ) : (
    <Navigate to="/login" replace />
  );
}

function ProtectedIncidentDetail() {
  const { user, loading } = useAuth();
  if (loading) {
    return (
      <main className="flex min-h-screen items-center justify-center text-sm text-slate-500">
        Loading your workspace...
      </main>
    );
  }
  return user ? (
    <Suspense
      fallback={
        <main className="flex min-h-screen items-center justify-center text-sm text-slate-500">
          Loading incident...
        </main>
      }
    >
      <IncidentDetailPage />
    </Suspense>
  ) : (
    <Navigate to="/login" replace />
  );
}

function ProtectedAlertChannels() {
  const { user, loading } = useAuth();
  if (loading) {
    return (
      <main className="flex min-h-screen items-center justify-center text-sm text-slate-500">
        Loading your workspace...
      </main>
    );
  }
  return user ? (
    <Suspense
      fallback={
        <main className="flex min-h-screen items-center justify-center text-sm text-slate-500">
          Loading alert channels...
        </main>
      }
    >
      <AlertChannelsPage />
    </Suspense>
  ) : (
    <Navigate to="/login" replace />
  );
}

function ProtectedMaintenance({ children }: { children: ReactNode }) {
  const { user, loading } = useAuth();
  if (loading) return <main className="flex min-h-screen items-center justify-center text-sm text-slate-500">Loading your workspace...</main>;
  return user ? <Suspense fallback={<main className="flex min-h-screen items-center justify-center text-sm text-slate-500">Loading maintenance windows...</main>}>{children}</Suspense> : <Navigate to="/login" replace />;
}

function ProtectedSsl() {
  const { user, loading } = useAuth();
  if (loading) return <main className="flex min-h-screen items-center justify-center text-sm text-slate-500">Loading your workspace...</main>;
  return user ? <Suspense fallback={<main className="flex min-h-screen items-center justify-center text-sm text-slate-500">Loading certificates...</main>}><SslPage /></Suspense> : <Navigate to="/login" replace />;
}

function App() {
  return (
    <Theme appearance="light" accentColor="violet" radius="large">
      <Routes>
        <Route path="/" element={<Home />} />
        <Route path="/login" element={<AuthPage mode="login" />} />
        <Route path="/register" element={<AuthPage mode="register" />} />
        <Route path="/verify-email" element={<AuthPage mode="verify-email" />} />
        <Route
          path="/forgot-password"
          element={<AuthPage mode="forgot-password" />}
        />
        <Route
          path="/reset-password"
          element={<AuthPage mode="reset-password" />}
        />
        <Route path="/dashboard" element={<ProtectedDashboard />} />
        <Route path="/ssl" element={<ProtectedSsl />} />
        <Route
          path="/dashboard/monitors/:id"
          element={<ProtectedMonitorDetail />}
        />
        <Route path="/incidents" element={<ProtectedIncidents />} />
        <Route path="/incidents/:id" element={<ProtectedIncidentDetail />} />
        <Route path="/settings/alerts" element={<ProtectedAlertChannels />} />
        <Route path="/maintenance" element={<ProtectedMaintenance><MaintenanceWindowsPage /></ProtectedMaintenance>} />
        <Route path="/maintenance/new" element={<ProtectedMaintenance><MaintenanceWindowFormPage /></ProtectedMaintenance>} />
        <Route path="/maintenance/:id" element={<ProtectedMaintenance><MaintenanceWindowDetailPage /></ProtectedMaintenance>} />
        <Route path="/maintenance/:id/edit" element={<ProtectedMaintenance><MaintenanceWindowFormPage /></ProtectedMaintenance>} />
        <Route path="/status-pages" element={<ProtectedStatusPages />} />
        <Route
          path="/status-pages/new"
          element={<ProtectedStatusPageEditor />}
        />
        <Route
          path="/status-pages/:id/edit"
          element={<ProtectedStatusPageEditor />}
        />
        <Route
          path="/status/:slug"
          element={
            <Suspense
              fallback={
                <main className="flex min-h-screen items-center justify-center bg-white text-sm text-slate-500">
                  Loading public status...
                </main>
              }
            >
              <PublicStatusPage />
            </Suspense>
          }
        />
        <Route path="*" element={<Navigate to="/" replace />} />
      </Routes>
    </Theme>
  );
}

export default App;
