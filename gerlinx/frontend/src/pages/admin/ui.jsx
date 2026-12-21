// Building blocks shared by the admin pages: icons, badges, page header, data table, pagination.
import { useEffect, useRef, useState } from "react";

// ------------------------------------------------------------------ icons (24px stroke, inherit color)

const PATHS = {
  overview: "M3 13h8V3H3zM13 21h8V11h-8zM3 21h8v-6H3zM13 3v6h8V3z",
  results: "M9 11l3 3L22 4M21 12v7a2 2 0 01-2 2H5a2 2 0 01-2-2V5a2 2 0 012-2h11",
  transactions: "M2 7h20v12a1 1 0 01-1 1H3a1 1 0 01-1-1zM2 11h20M6 16h4M2 7l2-3h16l2 3",
  students: "M17 21v-2a4 4 0 00-4-4H5a4 4 0 00-4 4v2M9 11a4 4 0 100-8 4 4 0 000 8zM23 21v-2a4 4 0 00-3-3.87M16 3.13a4 4 0 010 7.75",
  logout: "M9 21H5a2 2 0 01-2-2V5a2 2 0 012-2h4M16 17l5-5-5-5M21 12H9",
  search: "M11 19a8 8 0 100-16 8 8 0 000 16zM21 21l-4.35-4.35",
  download: "M21 15v4a2 2 0 01-2 2H5a2 2 0 01-2-2v-4M7 10l5 5 5-5M12 15V3",
  printer: "M6 9V2h12v7M6 18H4a2 2 0 01-2-2v-5a2 2 0 012-2h16a2 2 0 012 2v5a2 2 0 01-2 2h-2M6 14h12v8H6z",
  back: "M19 12H5M12 19l-7-7 7-7",
  chevronLeft: "M15 18l-6-6 6-6",
  chevronRight: "M9 18l6-6-6-6",
  sortUp: "M7 14l5-5 5 5",
  sortDown: "M7 10l5 5 5-5",
  menu: "M3 6h18M3 12h18M3 18h18",
  close: "M18 6L6 18M6 6l12 12",
  euro: "M4 10h12M4 14h9M19 6a7.7 7.7 0 00-5.2-2A7.9 7.9 0 006 12c0 4.4 3.5 8 7.8 8 2 0 3.8-.8 5.2-2",
  check: "M20 6L9 17l-5-5",
  x: "M18 6L6 18M6 6l12 12",
  chart: "M3 3v18h18M7 16v-5M12 16V8M17 16v-8",
  clock: "M12 22a10 10 0 100-20 10 10 0 000 20zM12 6v6l4 2",
  user: "M20 21v-2a4 4 0 00-4-4H8a4 4 0 00-4 4v2M12 11a4 4 0 100-8 4 4 0 000 8z",
  external: "M18 13v6a2 2 0 01-2 2H5a2 2 0 01-2-2V8a2 2 0 012-2h6M15 3h6v6M10 14L21 3",
  table: "M3 3h18v18H3zM3 9h18M3 15h18M9 3v18",
  settings: "M4 21v-7M4 10V3M12 21v-9M12 8V3M20 21v-5M20 12V3M1 14h6M9 8h6M17 16h6",
  image: "M3 3h18v18H3zM8.5 10a1.5 1.5 0 100-3 1.5 1.5 0 000 3zM21 15l-5-5L5 21",
  phone: "M5 2h14v20H5zM12 18h.01"
};

export function Icon({ name, className = "w-4 h-4" }) {
  return (
    <svg viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round"
      className={className} aria-hidden="true">
      <path d={PATHS[name]} />
    </svg>
  );
}

// ------------------------------------------------------------------ small pieces

const BADGE = {
  green: "bg-emerald-50 text-emerald-700 ring-emerald-600/20",
  red: "bg-red-50 text-red-700 ring-red-600/20",
  amber: "bg-amber-50 text-amber-800 ring-amber-600/20",
  slate: "bg-slate-100 text-slate-600 ring-slate-500/20",
  blue: "bg-blue-50 text-blue-700 ring-blue-600/20"
};

export function Badge({ tone = "slate", icon, children }) {
  return (
    <span className={`inline-flex items-center gap-1 rounded-md px-2 py-0.5 text-xs font-medium ring-1 ring-inset whitespace-nowrap ${BADGE[tone]}`}>
      {icon && <Icon name={icon} className="w-3 h-3" />}
      {children}
    </span>
  );
}

// Pass / fail always carries an icon and a word, never color alone.
export const ResultBadge = ({ passed }) =>
  passed ? <Badge tone="green" icon="check">Passed</Badge> : <Badge tone="red" icon="x">Not passed</Badge>;

export function Avatar({ name }) {
  const initials = String(name || "?").split(/\s+/).filter(Boolean).slice(0, 2).map((p) => p[0].toUpperCase()).join("");
  return (
    <span className="inline-flex w-8 h-8 shrink-0 items-center justify-center rounded-full bg-slate-100 text-xs font-semibold text-slate-600">
      {initials}
    </span>
  );
}

export function PersonCell({ name, email, onClick }) {
  const body = (
    <span className="flex items-center gap-3 min-w-0">
      <Avatar name={name} />
      <span className="min-w-0 text-left">
        <span className={`block font-medium text-slate-900 truncate ${onClick ? "group-hover:text-amber-700" : ""}`}>{name}</span>
        <span className="block text-xs text-slate-500 truncate">{email}</span>
      </span>
    </span>
  );
  return onClick ? <button onClick={onClick} className="group">{body}</button> : body;
}

export function PageHeader({ title, subtitle, actions }) {
  return (
    <div className="flex flex-wrap items-end justify-between gap-4 mb-6">
      <div>
        <h1 className="text-2xl font-semibold tracking-tight text-slate-900">{title}</h1>
        {subtitle && <p className="mt-1 text-sm text-slate-500">{subtitle}</p>}
      </div>
      {actions && <div className="flex flex-wrap gap-2">{actions}</div>}
    </div>
  );
}

export function Panel({ title, subtitle, actions, children, className = "", padded = true }) {
  return (
    <section className={`bg-white rounded-xl border border-slate-200 shadow-sm ${className}`}>
      {(title || actions) && (
        <header className="flex flex-wrap items-center justify-between gap-3 px-5 py-4 border-b border-slate-100">
          <div>
            <h2 className="text-sm font-semibold text-slate-900">{title}</h2>
            {subtitle && <p className="text-xs text-slate-500 mt-0.5">{subtitle}</p>}
          </div>
          {actions}
        </header>
      )}
      <div className={padded ? "p-5" : ""}>{children}</div>
    </section>
  );
}

const BTN = {
  primary: "bg-slate-900 text-white hover:bg-slate-800 shadow-sm",
  accent: "bg-amber-600 text-white hover:bg-amber-700 shadow-sm",
  secondary: "bg-white text-slate-700 ring-1 ring-inset ring-slate-300 hover:bg-slate-50 shadow-sm",
  ghost: "text-slate-600 hover:bg-slate-100",
  danger: "bg-red-600 text-white hover:bg-red-700 shadow-sm",
  success: "bg-emerald-600 text-white hover:bg-emerald-700 shadow-sm"
};

export function Btn({ variant = "secondary", icon, children, className = "", ...props }) {
  return (
    <button className={`inline-flex items-center justify-center gap-2 rounded-lg px-3.5 py-2 text-sm font-medium transition disabled:opacity-50 ${BTN[variant]} ${className}`} {...props}>
      {icon && <Icon name={icon} />}
      {children}
    </button>
  );
}

export function SearchInput({ value, onChange, placeholder = "Search name, email, mobile or roll no." }) {
  return (
    <label className="relative flex-1 min-w-[240px] max-w-md">
      <span className="absolute inset-y-0 left-3 flex items-center text-slate-400"><Icon name="search" /></span>
      <input value={value} onChange={(e) => onChange(e.target.value)} placeholder={placeholder} aria-label="Search"
        className="w-full rounded-lg border-0 py-2 pl-9 pr-3 text-sm ring-1 ring-inset ring-slate-300 placeholder:text-slate-400 focus:ring-2 focus:ring-amber-500 outline-none" />
    </label>
  );
}

// Segmented filter: [["", "All"], ["passed", "Passed"], ...]
export function Segmented({ value, onChange, options, label }) {
  return (
    <div role="group" aria-label={label} className="inline-flex rounded-lg bg-slate-100 p-0.5">
      {options.map(([v, l]) => (
        <button key={v} onClick={() => onChange(v)} aria-pressed={value === v}
          className={`px-3 py-1.5 text-sm font-medium rounded-md transition ${value === v ? "bg-white text-slate-900 shadow-sm" : "text-slate-600 hover:text-slate-900"}`}>
          {l}
        </button>
      ))}
    </div>
  );
}

export function Spinner({ className = "w-6 h-6" }) {
  return <span className={`inline-block rounded-full border-2 border-slate-200 border-t-amber-600 animate-spin ${className}`} />;
}

export function EmptyState({ icon = "search", title, hint }) {
  return (
    <div className="flex flex-col items-center justify-center text-center py-14 px-6">
      <span className="mb-3 inline-flex w-11 h-11 items-center justify-center rounded-full bg-slate-100 text-slate-400">
        <Icon name={icon} className="w-5 h-5" />
      </span>
      <p className="text-sm font-medium text-slate-900">{title}</p>
      {hint && <p className="mt-1 text-sm text-slate-500">{hint}</p>}
    </div>
  );
}

// ------------------------------------------------------------------ data table

// columns: [{ key, label, sort?: sortKey, align?: "right", render: (row) => node, className? }]
export function DataTable({ columns, rows, sort, onSort, onRowClick, loading, empty }) {
  return (
    <div className="relative overflow-x-auto">
      {loading && rows && (
        <div className="absolute inset-0 bg-white/60 flex items-start justify-center pt-16 z-10"><Spinner /></div>
      )}
      <table className="min-w-full text-sm">
        <thead>
          <tr className="border-b border-slate-200 bg-slate-50/60">
            {columns.map((c) => {
              const active = sort && c.sort && sort.key === c.sort;
              return (
                <th key={c.key} scope="col" aria-sort={active ? (sort.dir === "asc" ? "ascending" : "descending") : undefined}
                  className={`px-4 py-3 text-xs font-semibold uppercase tracking-wide text-slate-500 whitespace-nowrap ${c.align === "right" ? "text-right" : "text-left"}`}>
                  {c.sort ? (
                    <button onClick={() => onSort(c.sort)}
                      className={`inline-flex items-center gap-1 uppercase hover:text-slate-900 ${active ? "text-slate-900" : ""}`}>
                      {c.label}
                      <Icon name={active && sort.dir === "asc" ? "sortUp" : "sortDown"} className={`w-3.5 h-3.5 ${active ? "" : "opacity-30"}`} />
                    </button>
                  ) : c.label}
                </th>
              );
            })}
          </tr>
        </thead>
        <tbody className="divide-y divide-slate-100">
          {!rows ? (
            <tr><td colSpan={columns.length} className="py-16 text-center"><Spinner /></td></tr>
          ) : rows.length === 0 ? (
            <tr><td colSpan={columns.length}>{empty}</td></tr>
          ) : (
            rows.map((r) => (
              <tr key={r.id} onClick={onRowClick ? () => onRowClick(r) : undefined}
                className={`hover:bg-slate-50 ${onRowClick ? "cursor-pointer" : ""}`}>
                {columns.map((c) => (
                  <td key={c.key} className={`px-4 py-3 whitespace-nowrap text-slate-700 ${c.align === "right" ? "text-right tabular-nums" : ""} ${c.className || ""}`}>
                    {c.render(r)}
                  </td>
                ))}
              </tr>
            ))
          )}
        </tbody>
      </table>
    </div>
  );
}

export function Pagination({ page, pageSize, total, onPage }) {
  if (!total) return null;
  const pages = Math.max(1, Math.ceil(total / pageSize));
  const from = (page - 1) * pageSize + 1;
  const to = Math.min(total, page * pageSize);
  return (
    <div className="flex items-center justify-between gap-4 px-4 py-3 border-t border-slate-100 text-sm text-slate-600">
      <p>Showing <b className="text-slate-900">{from}–{to}</b> of <b className="text-slate-900">{total}</b></p>
      <div className="flex items-center gap-1">
        <Btn variant="ghost" icon="chevronLeft" disabled={page <= 1} onClick={() => onPage(page - 1)} aria-label="Previous page" className="px-2" />
        <span className="px-2 tabular-nums">Page {page} of {pages}</span>
        <Btn variant="ghost" icon="chevronRight" disabled={page >= pages} onClick={() => onPage(page + 1)} aria-label="Next page" className="px-2" />
      </div>
    </div>
  );
}

// ------------------------------------------------------------------ list state (search, filter, sort, page)

// Loads `path` with the current filters; reloads 300 ms after search changes, immediately after anything else.
// `extra`: more fixed filters, e.g. { method: "easypaisa" }; reload(): fetch the current page again.
export function useListQuery(adminApi, path, { filterKey, filter: initialFilter = "", sort: initialSort }, extra = {}) {
  const [q, setQ] = useState("");
  const [filter, setFilterRaw] = useState(initialFilter);
  const [sort, setSort] = useState(initialSort);
  const [page, setPage] = useState(1);
  const [data, setData] = useState(null);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState(null);
  const [tick, setTick] = useState(0);
  const lastQ = useRef(q);

  const params = new URLSearchParams({ q, [filterKey]: filter, ...extra, sort: sort.key, dir: sort.dir, page: String(page), pageSize: "25" });
  const qs = params.toString();

  useEffect(() => {
    const typing = lastQ.current !== q;
    lastQ.current = q;
    let cancelled = false;
    const t = setTimeout(() => {
      setLoading(true);
      adminApi(`${path}?${qs}`)
        .then((d) => { if (!cancelled) { setData(d); setError(null); } })
        .catch((err) => { if (!cancelled) setError(err.message); })
        .finally(() => { if (!cancelled) setLoading(false); });
    }, typing ? 300 : 0);
    return () => { cancelled = true; clearTimeout(t); };
  }, [qs, tick]);

  return {
    reload: () => setTick((t) => t + 1),
    q, setQ: (v) => { setQ(v); setPage(1); },
    filter, setFilter: (v) => { setFilterRaw(v); setPage(1); },
    sort, toggleSort: (key) => { setSort((s) => ({ key, dir: s.key === key && s.dir === "desc" ? "asc" : "desc" })); setPage(1); },
    page, setPage, data, loading, error,
    exportQuery: new URLSearchParams({ q, [filterKey]: filter, ...extra, sort: sort.key, dir: sort.dir }).toString()
  };
}

// Centered dialog; closes on Escape or a click on the backdrop.
export function Modal({ title, onClose, children, footer, wide = false }) {
  useEffect(() => {
    const onKey = (e) => e.key === "Escape" && onClose();
    window.addEventListener("keydown", onKey);
    return () => window.removeEventListener("keydown", onKey);
  }, [onClose]);
  return (
    <div className="fixed inset-0 z-50 flex items-center justify-center p-4" role="dialog" aria-modal="true" aria-label={title}>
      <div className="absolute inset-0 bg-slate-900/50" onClick={onClose} />
      <div className={`relative w-full ${wide ? "max-w-3xl" : "max-w-lg"} max-h-[90vh] overflow-y-auto rounded-xl bg-white shadow-xl`}>
        <header className="flex items-center justify-between px-5 py-4 border-b border-slate-100 sticky top-0 bg-white">
          <h2 className="text-base font-semibold">{title}</h2>
          <button onClick={onClose} className="text-slate-400 hover:text-slate-700" aria-label="Close"><Icon name="close" className="w-5 h-5" /></button>
        </header>
        <div className="p-5">{children}</div>
        {footer && <footer className="flex flex-wrap justify-end gap-2 px-5 py-4 border-t border-slate-100 bg-slate-50/60">{footer}</footer>}
      </div>
    </div>
  );
}

// On/off switch with a label.
export function Toggle({ checked, onChange, label, hint }) {
  return (
    <label className="flex items-start justify-between gap-4 cursor-pointer">
      <span>
        <span className="block text-sm font-medium text-slate-900">{label}</span>
        {hint && <span className="block text-xs text-slate-500 mt-0.5">{hint}</span>}
      </span>
      <button type="button" role="switch" aria-checked={checked} onClick={() => onChange(!checked)}
        className={`relative mt-0.5 inline-flex h-6 w-11 shrink-0 rounded-full transition ${checked ? "bg-emerald-600" : "bg-slate-300"}`}>
        <span className={`absolute top-0.5 left-0.5 h-5 w-5 rounded-full bg-white shadow transition ${checked ? "translate-x-5" : ""}`} />
      </button>
    </label>
  );
}

export function TextInput({ label, hint, className = "", ...props }) {
  return (
    <label className={`block ${className}`}>
      <span className="block text-sm font-medium text-slate-700 mb-1.5">{label}</span>
      <input className="w-full rounded-lg border-0 px-3 py-2 text-sm ring-1 ring-inset ring-slate-300 focus:ring-2 focus:ring-amber-500 outline-none disabled:bg-slate-50 disabled:text-slate-500" {...props} />
      {hint && <span className="block text-xs text-slate-500 mt-1">{hint}</span>}
    </label>
  );
}

// Fetches an admin-only image (it needs the login token) and shows it.
export function AuthImage({ path, token, alt }) {
  const [src, setSrc] = useState(null);
  const [failed, setFailed] = useState(false);
  useEffect(() => {
    let url;
    fetch(`/api/admin${path}`, { headers: { Authorization: `Bearer ${token}` } })
      .then((r) => (r.ok ? r.blob() : Promise.reject()))
      .then((b) => setSrc((url = URL.createObjectURL(b))))
      .catch(() => setFailed(true));
    return () => url && URL.revokeObjectURL(url);
  }, [path]);
  if (failed) return <p className="text-sm text-slate-500">Screenshot could not be loaded.</p>;
  if (!src) return <div className="py-10 flex justify-center"><Spinner /></div>;
  return <a href={src} target="_blank" rel="noreferrer"><img src={src} alt={alt} className="max-h-[50vh] w-auto mx-auto rounded-lg border" /></a>;
}

// Downloads a CSV endpoint with the admin token.
export async function downloadFile(path, token) {
  const res = await fetch(`/api/admin${path}`, { headers: { Authorization: `Bearer ${token}` } });
  if (!res.ok) throw new Error(`Download failed (${res.status})`);
  const name = /filename="([^"]+)"/.exec(res.headers.get("Content-Disposition") || "")?.[1] || "export.csv";
  const url = URL.createObjectURL(await res.blob());
  Object.assign(document.createElement("a"), { href: url, download: name }).click();
  setTimeout(() => URL.revokeObjectURL(url), 1000);
}
