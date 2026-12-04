import { Theme } from "@radix-ui/themes";
import { Navigate, Route, Routes } from "react-router-dom";
import { useAuth } from "./context/useAuth";
import { AuthPage } from "./pages/auth";
import { Dashboard } from "./pages/dashboard";
import { Home } from "./pages/home";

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
        <Route path="*" element={<Navigate to="/" replace />} />
      </Routes>
    </Theme>
  );
}

export default App;
