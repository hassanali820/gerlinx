// Admin panel at /admin: sidebar layout and page routing (URLs work with reload and back/forward).
// There is no separate admin login: admins sign in on the normal login page, and this page checks
// /auth/me (is_admin) before showing anything. The server checks it again on every /api/admin call.
import { useEffect, useState } from "react";
import { api, getToken, setToken } from "../../lib/api.js";
import { Icon, Spinner } from "./ui.jsx";
import Overview from "./Overview.jsx";
import Results from "./Results.jsx";
import Transactions from "./Transactions.jsx";
import Students, { StudentProfile } from "./Students.jsx";
import AdminReport from "./AdminReport.jsx";
import PaymentSettings from "./PaymentSettings.jsx";

const NAV = [
  ["/admin", "Overview", "overview"],
  ["/admin/results", "Test results", "results"],
  ["/admin/transactions", "Transactions", "transactions"],
  ["/admin/students", "Students", "students"],
  ["/admin/settings", "Payment settings", "settings"]
];

function route(path) {
  let m;
  if ((m = path.match(/^\/admin\/reports\/([\w-]+)/))) return { page: "report", id: m[1], nav: "/admin/results" };
  if ((m = path.match(/^\/admin\/students\/([\w-]+)/))) return { page: "student", id: m[1], nav: "/admin/students" };
  const hit = NAV.find(([p]) => p !== "/admin" && path.startsWith(p));
  return hit ? { page: hit[2], nav: hit[0] } : { page: "overview", nav: "/admin" };
}

export default function AdminApp() {
  const token = getToken();
  const [admin, setAdmin] = useState(null); // the signed-in admin user, once confirmed
  const [path, setPath] = useState(window.location.pathname);
  const [toast, setToast] = useState(null);
  const [menuOpen, setMenuOpen] = useState(false);
  const [pendingCount, setPendingCount] = useState(0); // Easypaisa / JazzCash payments waiting for review

  // Not signed in, or not an admin → back to the normal app (login page or test dashboard).
  useEffect(() => {
    if (!token) return window.location.replace("/");
    api("/auth/me")
      .then(({ user }) => (user.is_admin ? setAdmin(user) : window.location.replace("/")))
      .catch(() => { setToken(null); window.location.replace("/"); });
  }, []);

  useEffect(() => {
    const onPop = () => setPath(window.location.pathname);
    window.addEventListener("popstate", onPop);
    return () => window.removeEventListener("popstate", onPop);
  }, []);
  useEffect(() => {
    if (!toast) return;
    const t = setTimeout(() => setToast(null), 5000);
    return () => clearTimeout(t);
  }, [toast]);

  const navigate = (to) => {
    if (to !== window.location.pathname) window.history.pushState(null, "", to);
    setPath(to);
    setMenuOpen(false);
    window.scrollTo({ top: 0 });
  };
  const logout = () => { setToken(null); window.location.assign("/"); };
  const flash = (text) => setToast(text);
  const adminApi = (p, opts = {}) =>
    api(`/admin${p}`, opts).catch((err) => {
      if (err.status === 401) logout();
      if (err.status === 403) window.location.replace("/");
      throw err;
    });

  const refreshPending = () =>
    adminApi("/transactions?status=pending&pageSize=10").then((d) => setPendingCount(d.total)).catch(() => {});
  useEffect(() => { if (admin) refreshPending(); }, [admin, path]);

  if (!admin) return <div className="min-h-screen flex items-center justify-center bg-slate-50"><Spinner className="w-8 h-8" /></div>;

  const r = route(path);
  const props = { adminApi, token, navigate, flash };
  const page = {
    overview: <Overview {...props} />,
    results: <Results {...props} />,
    transactions: <Transactions {...props} onReviewed={refreshPending} />,
    settings: <PaymentSettings {...props} />,
    students: <Students {...props} />,
    student: <StudentProfile key={r.id} id={r.id} {...props} />,
    report: <AdminReport key={r.id} id={r.id} {...props} />
  }[r.page];

  const sidebar = (
    <nav className="flex h-full w-full flex-col bg-slate-900 text-slate-300">
      <div className="flex items-center gap-3 px-6 h-16 border-b border-white/10">
        <span className="inline-flex w-8 h-8 items-center justify-center rounded-lg bg-amber-500 text-slate-900 font-bold">G</span>
        <div className="leading-tight">
          <p className="font-semibold text-white">GerLinx<span className="text-amber-400">.de</span></p>
          <p className="text-xs text-slate-400">Admin console</p>
        </div>
      </div>
      <ul className="flex-1 space-y-1 p-3">
        {NAV.map(([to, label, icon]) => {
          const active = r.nav === to;
          return (
            <li key={to}>
              <a href={to} onClick={(e) => { e.preventDefault(); navigate(to); }} aria-current={active ? "page" : undefined}
                className={`flex items-center gap-3 rounded-lg px-3 py-2 text-sm font-medium transition ${active ? "bg-white/10 text-white" : "hover:bg-white/5 hover:text-white"}`}>
                <Icon name={icon} className={`w-5 h-5 ${active ? "text-amber-400" : "text-slate-400"}`} />
                {label}
                {icon === "transactions" && pendingCount > 0 && (
                  <span className="ml-auto rounded-full bg-amber-500 px-2 py-0.5 text-xs font-semibold text-slate-900" title="Payments waiting for verification">
                    {pendingCount}
                  </span>
                )}
              </a>
            </li>
          );
        })}
      </ul>
      <div className="p-3 border-t border-white/10">
        <button onClick={logout} className="flex w-full items-center gap-3 rounded-lg px-3 py-2 text-sm font-medium hover:bg-white/5 hover:text-white">
          <Icon name="logout" className="w-5 h-5 text-slate-400" /> Log out
        </button>
      </div>
    </nav>
  );

  return (
    <div className="min-h-screen bg-slate-50 print:bg-white text-slate-900">
      {/* desktop sidebar */}
      <aside className="hidden lg:fixed lg:inset-y-0 lg:flex lg:w-64 no-print">{sidebar}</aside>

      {/* mobile sidebar */}
      {menuOpen && (
        <div className="fixed inset-0 z-40 lg:hidden no-print">
          <div className="absolute inset-0 bg-slate-900/50" onClick={() => setMenuOpen(false)} />
          <aside className="absolute inset-y-0 left-0 flex w-64">{sidebar}</aside>
        </div>
      )}

      <div className="lg:pl-64 print:pl-0">
        <header className="sticky top-0 z-30 flex h-16 items-center gap-4 border-b border-slate-200 bg-white/90 backdrop-blur px-4 sm:px-8 no-print">
          <button className="lg:hidden text-slate-600" onClick={() => setMenuOpen(true)} aria-label="Open menu"><Icon name="menu" className="w-6 h-6" /></button>
          <p className="text-sm text-slate-500">
            {NAV.find(([p]) => p === r.nav)?.[1]}
            {r.page === "report" && <span className="text-slate-400"> / Report</span>}
            {r.page === "student" && <span className="text-slate-400"> / Profile</span>}
          </p>
          <span className="ml-auto inline-flex items-center gap-2 text-sm text-slate-600">
            <span className="inline-flex w-8 h-8 items-center justify-center rounded-full bg-slate-900 text-white text-xs font-semibold">A</span>
            <span className="hidden sm:inline">{admin.email}</span>
          </span>
        </header>
        <main className="px-4 py-8 sm:px-8 max-w-7xl print:p-0 print:max-w-none">{page}</main>
      </div>

      {toast && (
        <div role="alert" className="fixed bottom-6 right-6 z-50 flex items-center gap-3 rounded-lg bg-slate-900 px-4 py-3 text-sm text-white shadow-lg no-print">
          <Icon name="x" className="w-4 h-4 text-red-400" /> {toast}
          <button onClick={() => setToast(null)} className="text-slate-400 hover:text-white" aria-label="Dismiss"><Icon name="close" /></button>
        </div>
      )}
    </div>
  );
}
