// Date and money formatting shared by the admin pages (German locale, Berlin time).
const TZ = "Europe/Berlin";

export const fmtDate = (d) =>
  d ? new Date(d).toLocaleString("de-DE", { timeZone: TZ, dateStyle: "medium", timeStyle: "short" }) : "—";

export const fmtDateOnly = (d) => (d ? new Date(d).toLocaleDateString("de-DE", { timeZone: TZ, dateStyle: "medium" }) : "—");

// "2026-12-15" (a calendar day, no time) → "Di., 15. Dez." / "15.12."
export const fmtDay = (day) =>
  new Date(`${day}T12:00:00Z`).toLocaleDateString("de-DE", { weekday: "short", day: "numeric", month: "short" });
export const fmtShortDay = (day) => new Date(`${day}T12:00:00Z`).toLocaleDateString("de-DE", { day: "2-digit", month: "2-digit" });

export const fmtMoney = (cents, currency = "eur", compact = false) =>
  cents == null
    ? "—"
    : new Intl.NumberFormat("de-DE", {
        style: "currency",
        currency: currency.toUpperCase(),
        ...(compact ? { maximumFractionDigits: 0, minimumFractionDigits: 0 } : {})
      }).format(cents / 100);
