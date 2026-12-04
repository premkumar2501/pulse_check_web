import { Link } from "react-router-dom";

export const Navbar = () => {
  return (
    <nav className="mx-auto flex max-w-7xl items-center justify-between px-5 py-5 sm:px-8">
      <Link to="/" className="flex items-center gap-2 text-lg font-bold tracking-tight">
        <span className="flex h-9 w-9 items-center justify-center rounded-xl bg-violet-700 text-sm text-white shadow-lg shadow-violet-700/20">
          P
        </span>
        <span className="text-slate-900">Pulse<span className="text-violet-700">Check</span></span>
      </Link>
      <div className="flex items-center gap-3 sm:gap-6">
        <a
          href="#features"
          className="hidden text-sm font-medium text-slate-500 transition hover:text-slate-900 sm:inline"
        >
          Features
        </a>
        <Link
          to="/login"
          className="rounded-full px-3 py-2 text-sm font-semibold text-slate-700 transition hover:text-violet-700"
        >
          Log in
        </Link>
        <Link
          to="/register"
          className="rounded-full bg-violet-700 px-4 py-2.5 text-sm font-semibold text-white shadow-lg shadow-violet-700/20 transition hover:bg-violet-800"
        >
          Get started
        </Link>
      </div>
    </nav>
  );
};
