import { Link } from "react-router-dom";
import { Navbar } from "../components/navbar";

const features = [
  {
    number: "01",
    title: "Know when it matters",
    description:
      "See service availability at a glance and find out when an endpoint needs attention.",
  },
  {
    number: "02",
    title: "Get ahead of issues",
    description:
      "Keep a clear history of checks so unexpected changes are easier to spot.",
  },
  {
    number: "03",
    title: "Stay focused",
    description:
      "A calm, uncluttered workspace for the services your team depends on.",
  },
];

export const Home = () => {
  return (
    <div className="min-h-screen overflow-hidden bg-[#f8f9ff]">
      <Navbar />
      <main>
        <section className="relative mx-auto grid max-w-7xl items-center gap-12 px-5 pb-24 pt-16 sm:px-8 lg:grid-cols-[1.05fr_0.95fr] lg:gap-16 lg:pb-32 lg:pt-24">
          <div className="hero-glow absolute -left-56 top-20 -z-0 h-[34rem] w-[34rem] rounded-full" />
          <div className="relative z-10">
            <div className="mb-7 inline-flex items-center gap-2 rounded-full border border-violet-200 bg-white/80 px-3.5 py-2 text-xs font-semibold tracking-wide text-violet-800 shadow-sm">
              <span className="h-2 w-2 rounded-full bg-emerald-500" />
              API MONITORING, MADE CLEAR
            </div>
            <h1 className="max-w-2xl text-5xl font-semibold leading-[1.08] tracking-[-0.045em] text-slate-950 sm:text-6xl lg:text-[4.5rem]">
              Know your API is down{" "}
              <span className="text-violet-700">before your users do.</span>
            </h1>
            <p className="mt-7 max-w-xl text-lg leading-8 text-slate-600">
              PulseCheck gives your team a simple, dependable view of service
              health—so you can find issues early and get back to building.
            </p>
            <div className="mt-9 flex flex-wrap items-center gap-4">
              <Link
                to="/register"
                className="rounded-full bg-violet-700 px-6 py-3.5 text-sm font-semibold text-white shadow-xl shadow-violet-700/20 transition hover:-translate-y-0.5 hover:bg-violet-800"
              >
                Create your account <span aria-hidden="true">→</span>
              </Link>
              <Link
                to="/login"
                className="px-3 py-3 text-sm font-semibold text-slate-700 transition hover:text-violet-700"
              >
                I already have an account
              </Link>
            </div>
            <div className="mt-12 flex items-center gap-4 text-sm text-slate-500">
              <div className="flex -space-x-2">
                <span className="flex h-8 w-8 items-center justify-center rounded-full border-2 border-[#f8f9ff] bg-violet-200 text-xs font-bold text-violet-800">P</span>
                <span className="flex h-8 w-8 items-center justify-center rounded-full border-2 border-[#f8f9ff] bg-blue-200 text-xs font-bold text-blue-800">C</span>
                <span className="flex h-8 w-8 items-center justify-center rounded-full border-2 border-[#f8f9ff] bg-emerald-200 text-xs font-bold text-emerald-800">✓</span>
              </div>
              <span>Built for teams that value reliability</span>
            </div>
          </div>

          <div className="relative z-10 mx-auto w-full max-w-xl">
            <div className="absolute -inset-5 rounded-[2.5rem] bg-gradient-to-br from-violet-200/70 via-blue-100/40 to-cyan-100/70 blur-2xl" />
            <div className="relative rounded-[1.75rem] border border-white bg-white/90 p-5 shadow-[0_35px_90px_-40px_rgba(70,58,140,0.42)] backdrop-blur sm:p-7">
              <div className="flex items-center justify-between border-b border-slate-100 pb-5">
                <div>
                  <p className="text-sm font-semibold text-slate-900">Service overview</p>
                  <p className="mt-1 text-xs text-slate-500">Your endpoints, at a glance</p>
                </div>
                <span className="inline-flex items-center gap-2 rounded-full bg-emerald-50 px-3 py-1.5 text-xs font-semibold text-emerald-700">
                  <span className="h-1.5 w-1.5 rounded-full bg-emerald-500" />
                  All systems operational
                </span>
              </div>
              <div className="mt-5 grid grid-cols-2 gap-3">
                <div className="rounded-2xl bg-slate-50 p-4">
                  <p className="text-xs font-medium text-slate-500">Monitored endpoints</p>
                  <p className="mt-2 text-3xl font-semibold tracking-tight text-slate-900">12</p>
                  <p className="mt-1 text-xs text-emerald-700">All responding</p>
                </div>
                <div className="rounded-2xl bg-violet-50 p-4">
                  <p className="text-xs font-medium text-violet-700">Uptime this month</p>
                  <p className="mt-2 text-3xl font-semibold tracking-tight text-slate-900">99.98%</p>
                  <p className="mt-1 text-xs text-slate-500">Across your services</p>
                </div>
              </div>
              <div className="mt-5 rounded-2xl border border-slate-100 p-4 sm:p-5">
                <div className="flex items-center justify-between">
                  <div>
                    <p className="text-sm font-semibold text-slate-800">API response time</p>
                    <p className="mt-1 text-xs text-slate-500">Average over the last 24 hours</p>
                  </div>
                  <span className="text-sm font-semibold text-slate-800">124 ms</span>
                </div>
                <div className="mt-7 flex h-24 items-end gap-1.5">
                  {[48, 62, 54, 72, 59, 78, 64, 86, 67, 74, 58, 69, 82, 61, 76, 65, 92, 70, 79, 63, 84, 72, 66, 88, 75, 58, 80, 68, 91, 73, 82, 61].map(
                    (height, index) => (
                      <span
                        key={index}
                        className="min-w-0 flex-1 rounded-t-sm bg-gradient-to-t from-violet-600 to-violet-400 opacity-80"
                        style={{ height: `${height}%` }}
                      />
                    ),
                  )}
                </div>
                <div className="mt-3 flex justify-between text-[10px] font-medium text-slate-400">
                  <span>12:00 AM</span>
                  <span>6:00 AM</span>
                  <span>12:00 PM</span>
                  <span>6:00 PM</span>
                  <span>Now</span>
                </div>
              </div>
              <div className="mt-4 flex items-center justify-between rounded-xl bg-emerald-50/80 px-4 py-3">
                <span className="text-xs font-medium text-slate-700">api.yourcompany.com</span>
                <span className="text-xs font-semibold text-emerald-700">Healthy · 98 ms</span>
              </div>
            </div>
          </div>
        </section>

        <section id="features" className="border-t border-slate-200/70 bg-white px-5 py-20 sm:px-8 lg:py-24">
          <div className="mx-auto max-w-7xl">
            <div className="max-w-2xl">
              <p className="text-xs font-bold tracking-[0.18em] text-violet-700">A LITTLE MORE PEACE OF MIND</p>
              <h2 className="mt-4 text-3xl font-semibold tracking-tight text-slate-950 sm:text-4xl">
                Reliability without the noise.
              </h2>
            </div>
            <div className="mt-12 grid gap-5 md:grid-cols-3">
              {features.map((feature) => (
                <article key={feature.number} className="rounded-2xl border border-slate-200/80 bg-slate-50/60 p-7 transition hover:-translate-y-1 hover:bg-white hover:shadow-xl hover:shadow-slate-200/50">
                  <span className="text-xs font-bold tracking-widest text-violet-700">{feature.number}</span>
                  <h3 className="mt-6 text-lg font-semibold text-slate-900">{feature.title}</h3>
                  <p className="mt-3 text-sm leading-6 text-slate-600">{feature.description}</p>
                </article>
              ))}
            </div>
          </div>
        </section>
      </main>
      <footer className="border-t border-slate-200/70 bg-white px-5 py-6 text-center text-xs text-slate-500">
        © {new Date().getFullYear()} PulseCheck
      </footer>
    </div>
  );
};
