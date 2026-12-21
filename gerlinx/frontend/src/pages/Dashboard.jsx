import { useEffect, useState } from "react";
import { api } from "../lib/api.js";
import { Button, Card } from "../components/ui.jsx";
import LocalPayment from "./LocalPayment.jsx";

const price = (m) => (m.currency === "EUR" ? `€${m.amount.toFixed(2)}` : `PKR ${m.amount.toLocaleString("en-PK")}`);
const METHOD_NAMES = { card: "card", easypaisa: "Easypaisa", jazzcash: "JazzCash" };

export default function Dashboard({ user, flash, onStart }) {
  const [attempts, setAttempts] = useState([]);
  const [options, setOptions] = useState(null);
  const [paying, setPaying] = useState(false);
  const [localMethod, setLocalMethod] = useState(null); // easypaisa / jazzcash form open

  const load = () =>
    Promise.all([api("/attempts"), api("/payments/options")])
      .then(([a, o]) => { setAttempts(a.attempts); setOptions(o); })
      .catch((err) => flash(err.message, "error"));
  useEffect(() => { load(); }, []);

  const openAttempt = attempts.find((a) => a.paid && !a.completed);
  const pending = attempts.filter((a) => a.payment_status === "pending");
  // Show a rejection only if nothing newer has been paid or submitted since.
  const latestManual = attempts.find((a) => a.payment_status);
  const rejected = latestManual?.payment_status === "rejected" ? latestManual : null;
  const finished = attempts.filter((a) => a.completed);
  const card = options?.methods.find((m) => m.id === "card");
  const locals = options?.methods.filter((m) => m.id !== "card") || [];

  async function payByCard() {
    setPaying(true);
    try {
      const { url } = await api("/payments/checkout", { method: "POST" });
      window.location.href = url;
    } catch (err) {
      flash(err.message, "error");
      setPaying(false);
    }
  }

  const priceLine = options?.methods.length
    ? options.methods.map(price).filter((v, i, all) => all.indexOf(v) === i).join(" or ")
    : null;

  return (
    <div className="space-y-4">
      <Card className="space-y-4">
        <div>
          <p className="text-sm text-slate-500">Willkommen,</p>
          <h2 className="text-xl font-bold">{user?.full_name || user?.email}</h2>
        </div>
        <ul className="text-sm text-slate-700 space-y-1.5">
          <li>🎤 <b>10 spoken questions</b> (A1 → B2, random order), read aloud in German</li>
          <li>⏱️ <b>10 s</b> preparation + <b>50 s</b> answer per question (about 11 minutes)</li>
          <li>📊 Scored out of <b>100</b> — pass mark <b>70</b></li>
          {priceLine && <li>💶 <b>{priceLine}</b> per attempt</li>}
        </ul>

        {openAttempt ? (
          <div className="rounded-lg bg-emerald-50 border border-emerald-200 p-4 space-y-2">
            <p className="text-sm text-emerald-800 font-medium">✅ You have a paid, unused attempt.</p>
            <Button variant="success" onClick={() => onStart(openAttempt.id)}>Continue to Exam</Button>
          </div>
        ) : pending.length > 0 ? (
          <div className="rounded-lg bg-sky-50 border border-sky-200 p-4 space-y-1 text-sm text-sky-900">
            <p className="font-semibold">⏳ Your payment is being verified</p>
            {pending.map((p) => (
              <p key={p.id}>
                {METHOD_NAMES[p.payment_method]} · PKR {(p.amount_cents / 100).toLocaleString("en-PK")} · transaction ID <b>{p.transaction_ref}</b>
              </p>
            ))}
            <p className="text-xs text-sky-700">This usually takes a few hours. Your test unlocks here as soon as the payment is confirmed.</p>
            <button onClick={load} className="text-xs font-semibold underline">Refresh</button>
          </div>
        ) : !options ? null : !options.enabled ? (
          <div className="rounded-lg bg-amber-50 border border-amber-200 p-4 text-sm text-amber-900">⏸️ {options.paused_message}</div>
        ) : localMethod ? (
          <LocalPayment
            method={locals.find((m) => m.id === localMethod)}
            onCancel={() => setLocalMethod(null)}
            onSubmitted={() => { setLocalMethod(null); flash("Payment submitted. We will verify it and unlock your test.", "success"); load(); }}
            flash={flash}
          />
        ) : (
          <div className="space-y-3">
            {rejected && (
              <div className="rounded-lg bg-red-50 border border-red-200 p-3 text-sm text-red-800">
                <p className="font-semibold">Your {METHOD_NAMES[rejected.payment_method]} payment (ID {rejected.transaction_ref}) could not be confirmed.</p>
                {rejected.review_note && <p>Reason: {rejected.review_note}</p>}
                <p className="text-xs mt-1">Please check the details and submit it again.</p>
              </div>
            )}
            {card && (
              <Button onClick={payByCard} disabled={paying} className="py-3">
                {paying ? "Redirecting to secure payment…" : `Pay ${price(card)} by card & start test`}
              </Button>
            )}
            {locals.length > 0 && (
              <>
                {card && <p className="text-center text-xs text-slate-400">or pay from Pakistan</p>}
                <div className={`grid gap-2 ${locals.length > 1 ? "grid-cols-2" : ""}`}>
                  {locals.map((m) => (
                    <button key={m.id} onClick={() => setLocalMethod(m.id)}
                      className={`rounded-lg border-2 px-3 py-2.5 text-sm font-semibold transition ${m.id === "easypaisa" ? "border-emerald-500 text-emerald-700 hover:bg-emerald-50" : "border-red-500 text-red-700 hover:bg-red-50"}`}>
                      {m.label}
                      <span className="block text-xs font-normal text-slate-500">{price(m)}</span>
                    </button>
                  ))}
                </div>
              </>
            )}
          </div>
        )}
        <p className="text-xs text-slate-500 text-center">Use a quiet room, a working microphone and a stable internet connection.</p>
      </Card>

      {finished.length > 0 && (
        <Card>
          <h3 className="font-semibold mb-3">Previous results</h3>
          <ul className="divide-y text-sm">
            {finished.map((a) => (
              <li key={a.id} className="py-2 flex justify-between items-center">
                <span>{new Date(a.completed_at || a.created_at).toLocaleString()}</span>
                <span className={`font-semibold ${a.passed ? "text-emerald-700" : "text-red-700"}`}>
                  {a.total_score}/100 · {a.cefr_level || "-"} · {a.passed ? "Passed" : "Not passed"}
                </span>
              </li>
            ))}
          </ul>
        </Card>
      )}
    </div>
  );
}
