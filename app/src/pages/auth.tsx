import { useState, type FormEvent } from "react";
import { Button, Callout, Heading, Text, TextField } from "@radix-ui/themes";
import { Link, useLocation, useNavigate } from "react-router-dom";
import { useAuth } from "../context/useAuth";
import { ApiError } from "../lib/apiClient";
import { authApi } from "../lib/authApi";

type AuthMode =
  | "login"
  | "register"
  | "verify-email"
  | "forgot-password"
  | "reset-password";

interface RouteState {
  email?: string;
  otp?: string;
  token?: string;
  notice?: string;
}

const headings: Record<AuthMode, { title: string; subtitle: string }> = {
  login: {
    title: "Welcome back",
    subtitle: "Sign in to keep an eye on the APIs you care about.",
  },
  register: {
    title: "Create your account",
    subtitle: "Start monitoring your APIs with PulseCheck.",
  },
  "verify-email": {
    title: "Verify your email",
    subtitle: "Enter the six-digit code to finish setting up your account.",
  },
  "forgot-password": {
    title: "Reset your password",
    subtitle: "We'll help you get back into your account.",
  },
  "reset-password": {
    title: "Choose a new password",
    subtitle: "Use a strong password you haven't used before.",
  },
};

function getErrorMessage(error: unknown): string {
  return error instanceof ApiError
    ? error.message
    : "Unable to reach the server. Check your connection and try again.";
}

export function AuthPage({ mode }: { mode: AuthMode }) {
  const navigate = useNavigate();
  const location = useLocation();
  const routeState = (location.state as RouteState | null) ?? {};
  const { signIn } = useAuth();
  const [name, setName] = useState("");
  const [email, setEmail] = useState(routeState.email ?? "");
  const [password, setPassword] = useState("");
  const [otp, setOtp] = useState(routeState.otp ?? "");
  const [token, setToken] = useState(routeState.token ?? "");
  const [error, setError] = useState("");
  const [notice, setNotice] = useState(routeState.notice ?? "");
  const [busy, setBusy] = useState(false);

  const submit = async (event: FormEvent<HTMLFormElement>) => {
    event.preventDefault();
    setError("");
    setNotice("");
    setBusy(true);

    try {
      if (mode === "register") {
        const result = await authApi.register({ name, email, password });
        setOtp(result.otp);
        navigate("/verify-email", {
          state: {
            email: result.user.email,
            otp: result.otp,
            notice: "Account created. Verify your email to continue.",
          } satisfies RouteState,
        });
      } else if (mode === "login") {
        const result = await authApi.login({ email, password });
        signIn(result.user, result);
        navigate("/dashboard", { replace: true });
      } else if (mode === "verify-email") {
        await authApi.verifyEmail({ email, otp });
        navigate("/login", {
          replace: true,
          state: { notice: "Email verified. You can now sign in." } satisfies RouteState,
        });
      } else if (mode === "forgot-password") {
        const result = await authApi.forgotPassword(email);
        if (result.resetToken) {
          navigate("/reset-password", {
            state: {
              email,
              token: result.resetToken,
              notice: "Your reset token is ready. Set a new password below.",
            } satisfies RouteState,
          });
        } else {
          setNotice(
            "If that address is registered, password reset instructions will be sent.",
          );
        }
      } else {
        await authApi.resetPassword({ token, password });
        navigate("/login", {
          replace: true,
          state: { notice: "Password updated. Sign in with your new password." } satisfies RouteState,
        });
      }
    } catch (submitError) {
      setError(getErrorMessage(submitError));
    } finally {
      setBusy(false);
    }
  };

  const resendOtp = async () => {
    setError("");
    setNotice("");
    setBusy(true);
    try {
      const result = await authApi.resendOtp(email);
      setOtp(result.otp);
      setNotice("A new verification code is ready.");
    } catch (resendError) {
      setError(getErrorMessage(resendError));
    } finally {
      setBusy(false);
    }
  };

  const { title, subtitle } = headings[mode];

  return (
    <main className="auth-page min-h-screen px-4 py-8 sm:px-8">
      <div className="mx-auto flex min-h-[calc(100vh-4rem)] max-w-6xl items-center justify-center">
        <div className="grid w-full overflow-hidden rounded-[2rem] border border-slate-200 bg-white shadow-[0_30px_90px_-45px_rgba(15,23,42,0.35)] lg:grid-cols-[0.95fr_1.05fr]">
          <aside className="auth-aside relative hidden flex-col justify-between overflow-hidden p-12 text-white lg:flex">
            <div className="absolute -right-24 -top-20 h-80 w-80 rounded-full border border-white/10" />
            <div className="absolute -right-10 -top-6 h-52 w-52 rounded-full border border-white/10" />
            <Link to="/" className="relative flex items-center gap-2 text-lg font-bold">
              <span className="flex h-9 w-9 items-center justify-center rounded-xl bg-white/15 text-sm">
                P
              </span>
              PulseCheck
            </Link>
            <div className="relative max-w-md">
              <div className="mb-6 flex h-12 w-12 items-center justify-center rounded-2xl bg-white/10 text-2xl">
                ◉
              </div>
              <p className="mb-3 text-sm font-semibold uppercase tracking-[0.18em] text-violet-200">
                Reliability, in view
              </p>
              <h2 className="text-4xl font-semibold leading-tight tracking-tight">
                Know your API is down before your users do.
              </h2>
              <p className="mt-5 leading-7 text-violet-100/75">
                A clear view of your service health, so you can focus on building
                what comes next.
              </p>
            </div>
            <p className="relative text-sm text-violet-100/60">
              Simple monitoring. Fewer surprises.
            </p>
          </aside>

          <section className="flex items-center justify-center px-6 py-10 sm:px-12 lg:px-16">
            <div className="w-full max-w-md">
              <Link
                to="/"
                className="mb-9 inline-flex items-center gap-2 text-sm font-semibold text-slate-700 lg:hidden"
              >
                <span className="flex h-8 w-8 items-center justify-center rounded-lg bg-violet-100 text-violet-700">
                  P
                </span>
                PulseCheck
              </Link>

              <div className="mb-8">
                <Text as="p" size="2" color="gray" className="mb-2">
                  {mode === "register" ? "GET STARTED" : "PULSECHECK ACCOUNT"}
                </Text>
                <Heading size="7" className="tracking-tight">
                  {title}
                </Heading>
                <Text as="p" size="3" color="gray" className="mt-2">
                  {subtitle}
                </Text>
              </div>

              {notice && (
                <Callout.Root color="green" className="mb-5">
                  <Callout.Text>{notice}</Callout.Text>
                </Callout.Root>
              )}
              {mode === "verify-email" && otp && (
                <Callout.Root color="blue" className="mb-5">
                  <Callout.Text>
                    Verification code: <strong className="font-mono">{otp}</strong>
                  </Callout.Text>
                </Callout.Root>
              )}
              {error && (
                <Callout.Root color="red" className="mb-5">
                  <Callout.Text>{error}</Callout.Text>
                </Callout.Root>
              )}
              {mode === "reset-password" && routeState.token && (
                <Callout.Root color="blue" className="mb-5">
                  <Callout.Text>
                    The server returned a reset token directly. It has been
                    filled in below.
                  </Callout.Text>
                </Callout.Root>
              )}

              <div>
                <form onSubmit={submit} className="space-y-4">
                  {mode === "register" && (
                    <label className="block space-y-1.5">
                      <Text as="span" size="2" weight="medium">Full name</Text>
                      <TextField.Root
                        size="3"
                        autoComplete="name"
                        placeholder="Jordan Lee"
                        value={name}
                        onChange={(event) => setName(event.target.value)}
                        required
                      />
                    </label>
                  )}

                  {(mode === "login" ||
                    mode === "register" ||
                    mode === "verify-email" ||
                    mode === "forgot-password") && (
                    <label className="block space-y-1.5">
                      <Text as="span" size="2" weight="medium">Email address</Text>
                      <TextField.Root
                        size="3"
                        type="email"
                        autoComplete="email"
                        placeholder="you@company.com"
                        value={email}
                        onChange={(event) => setEmail(event.target.value)}
                        required
                      />
                    </label>
                  )}

                  {mode === "verify-email" && (
                    <label className="block space-y-1.5">
                      <Text as="span" size="2" weight="medium">Verification code</Text>
                      <TextField.Root
                        size="3"
                        inputMode="numeric"
                        autoComplete="one-time-code"
                        placeholder="000000"
                        maxLength={6}
                        value={otp}
                        onChange={(event) =>
                          setOtp(event.target.value.replace(/\D/g, "").slice(0, 6))
                        }
                        required
                      />
                    </label>
                  )}

                  {mode === "reset-password" && (
                    <label className="block space-y-1.5">
                      <Text as="span" size="2" weight="medium">Reset token</Text>
                      <TextField.Root
                        size="3"
                        autoComplete="one-time-code"
                        placeholder="Paste your reset token"
                        value={token}
                        onChange={(event) => setToken(event.target.value)}
                        required
                      />
                    </label>
                  )}

                  {(mode === "login" ||
                    mode === "register" ||
                    mode === "reset-password") && (
                    <label className="block space-y-1.5">
                      <div className="flex items-center justify-between">
                        <Text as="span" size="2" weight="medium">
                          {mode === "reset-password" ? "New password" : "Password"}
                        </Text>
                        {mode === "login" && (
                          <Link
                            to="/forgot-password"
                            className="text-xs font-semibold text-violet-700 hover:text-violet-900"
                          >
                            Forgot password?
                          </Link>
                        )}
                      </div>
                      <TextField.Root
                        size="3"
                        type="password"
                        autoComplete={
                          mode === "login" ? "current-password" : "new-password"
                        }
                        placeholder="At least 8 characters"
                        minLength={8}
                        value={password}
                        onChange={(event) => setPassword(event.target.value)}
                        required
                      />
                    </label>
                  )}

                  <Button
                    type="submit"
                    size="3"
                    className="!mt-6 !w-full !cursor-pointer !bg-violet-700 !font-semibold hover:!bg-violet-800"
                    disabled={busy}
                  >
                    {busy
                      ? "Please wait..."
                      : mode === "login"
                        ? "Sign in"
                        : mode === "register"
                          ? "Create account"
                          : mode === "verify-email"
                            ? "Verify email"
                            : mode === "forgot-password"
                              ? "Continue"
                              : "Update password"}
                  </Button>
                </form>

                {mode === "verify-email" && (
                  <Button
                    type="button"
                    variant="ghost"
                    className="!mt-3 !w-full !cursor-pointer !text-violet-700"
                    onClick={resendOtp}
                    disabled={busy || !email}
                  >
                    Send a new code
                  </Button>
                )}

                <div className="mt-6 text-center text-sm text-slate-500">
                  {mode === "login" ? (
                    <>
                      New to PulseCheck?{" "}
                      <Link className="font-semibold text-violet-700" to="/register">
                        Create an account
                      </Link>
                    </>
                  ) : mode === "register" ? (
                    <>
                      Already have an account?{" "}
                      <Link className="font-semibold text-violet-700" to="/login">
                        Sign in
                      </Link>
                    </>
                  ) : (
                    <Link
                      className="font-semibold text-violet-700"
                      to={mode === "verify-email" ? "/register" : "/login"}
                    >
                      {mode === "verify-email" ? "Back to sign up" : "Back to sign in"}
                    </Link>
                  )}
                </div>
              </div>
            </div>
          </section>
        </div>
      </div>
    </main>
  );
}
