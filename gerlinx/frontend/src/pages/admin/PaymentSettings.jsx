// Payment settings: stop/start all payments, the price (EUR, with PKR converted at the admin's rate),
// and which methods candidates can use, including the Easypaisa / JazzCash account they pay into.
import { useEffect, useState } from "react";
import { Btn, EmptyState, Icon, PageHeader, Panel, Spinner, TextInput, Toggle } from "./ui.jsx";
import { fmtDate } from "./format.js";

const LOCAL = [
  ["easypaisa", "Easypaisa", "e.g. 0345-1234567"],
  ["jazzcash", "JazzCash", "e.g. 0300-1234567"]
];

export default function PaymentSettings({ adminApi, flash }) {
  const [saved, setSaved] = useState(null); // last saved settings from the server
  const [form, setForm] = useState(null);
  const [stripeMock, setStripeMock] = useState(false);
  const [busy, setBusy] = useState(false);
  const [notice, setNotice] = useState(null);
  const [error, setError] = useState(null);

  // The form holds the price as text in euros ("1.00") and the rate as text, so typing is not fought.
  const toForm = (s) => ({ ...s, price_eur: (s.price_eur_cents / 100).toFixed(2), rate: String(s.pkr_per_eur), methods: JSON.parse(JSON.stringify(s.methods)) });
  const load = (d) => { setSaved(d.settings); setForm(toForm(d.settings)); setStripeMock(d.stripe_mock); };

  useEffect(() => { adminApi("/settings/payments").then(load).catch((e) => setError(e.message)); }, []);

  if (error) return <EmptyState icon="x" title="Could not load the payment settings" hint={error} />;
  if (!form) return <div className="flex justify-center py-24"><Spinner className="w-8 h-8" /></div>;

  const set = (patch) => setForm((f) => ({ ...f, ...patch }));
  const setMethod = (m, patch) => setForm((f) => ({ ...f, methods: { ...f.methods, [m]: { ...f.methods[m], ...patch } } }));

  const priceCents = Math.round(Number(String(form.price_eur).replace(",", ".")) * 100);
  const rate = Number(String(form.rate).replace(",", "."));
  const pkr = Number.isFinite(priceCents) && Number.isFinite(rate) ? Math.round((priceCents / 100) * rate) : null;
  const body = {
    enabled: form.enabled, paused_message: form.paused_message,
    price_eur_cents: priceCents, pkr_per_eur: rate, methods: form.methods
  };
  const dirty = JSON.stringify(body) !== JSON.stringify({
    enabled: saved.enabled, paused_message: saved.paused_message,
    price_eur_cents: saved.price_eur_cents, pkr_per_eur: saved.pkr_per_eur, methods: saved.methods
  });
  const anyMethod = form.methods.card.enabled || LOCAL.some(([m]) => form.methods[m].enabled);

  // save(): saves the whole form. toggleOpen(): flips only payments on/off, keeping other unsaved edits in the form.
  async function save(onlyEnabled) {
    setBusy(true);
    setNotice(null);
    try {
      const payload = onlyEnabled === undefined ? body : { ...saved, enabled: onlyEnabled };
      const d = await adminApi("/settings/payments", { method: "PUT", body: payload });
      if (onlyEnabled === undefined) load(d);
      else { setSaved(d.settings); setForm((f) => ({ ...f, enabled: d.settings.enabled })); }
      setNotice(onlyEnabled === undefined ? "Saved. Candidates see the new settings immediately."
        : onlyEnabled ? "Payments started. Candidates can buy tests again." : "Payments stopped. Candidates now see your message.");
    } catch (err) {
      flash(err.message);
    } finally {
      setBusy(false);
    }
  }

  return (
    <>
      <PageHeader title="Payment settings" subtitle={`Price, payment methods and whether new tests can be bought. Last change: ${fmtDate(saved.updated_at)}`}
        actions={
          <>
            <Btn variant="ghost" disabled={!dirty || busy} onClick={() => setForm(toForm(saved))}>Discard</Btn>
            <Btn variant="primary" disabled={!dirty || busy} onClick={() => save()}>{busy ? "Saving…" : "Save changes"}</Btn>
          </>
        } />

      {notice && (
        <div className="mb-6 flex items-center gap-2 rounded-lg border border-emerald-200 bg-emerald-50 px-4 py-3 text-sm text-emerald-800">
          <Icon name="check" /> {notice}
        </div>
      )}

      <div className="grid gap-6 lg:grid-cols-3">
        <div className="space-y-6 lg:col-span-2">
          {/* stop / start */}
          <Panel title="Accepting payments" subtitle="Stopping blocks new payments only. Paid tests can still be taken, and pending payments can still be approved.">
            <div className={`flex flex-wrap items-center justify-between gap-4 rounded-lg p-4 ${saved.enabled ? "bg-emerald-50" : "bg-red-50"}`}>
              <div className="flex items-center gap-3">
                <span className={`inline-flex w-3 h-3 rounded-full ${saved.enabled ? "bg-emerald-500" : "bg-red-500"}`} />
                <div>
                  <p className="font-semibold text-slate-900">{saved.enabled ? "Payments are open" : "Payments are stopped"}</p>
                  <p className="text-sm text-slate-600">{saved.enabled ? "Candidates can buy new tests." : "Candidates see the message below instead of the pay buttons."}</p>
                </div>
              </div>
              <Btn variant={saved.enabled ? "danger" : "success"} disabled={busy}
                onClick={() => {
                  if (saved.enabled && !window.confirm("Stop all new payments? Candidates will not be able to buy a test until you start them again.")) return;
                  save(!saved.enabled);
                }}>
                {saved.enabled ? "Stop payments" : "Start payments"}
              </Btn>
            </div>
            <div className="mt-4">
              <TextInput label="Message shown while payments are stopped" value={form.paused_message}
                onChange={(e) => set({ paused_message: e.target.value })} maxLength={300} />
            </div>
          </Panel>

          {/* methods */}
          <Panel title="Payment methods">
            <div className="divide-y divide-slate-100">
              <div className="pb-5">
                <Toggle checked={form.methods.card.enabled} onChange={(v) => setMethod("card", { enabled: v })}
                  label="Card (Stripe)" hint={stripeMock ? "Stripe is in MOCK mode: payments are simulated." : "Visa / Mastercard etc. Confirmed automatically by Stripe."} />
              </div>
              {LOCAL.map(([m, label, example]) => (
                <div key={m} className="py-5 space-y-4">
                  <Toggle checked={form.methods[m].enabled} onChange={(v) => setMethod(m, { enabled: v })}
                    label={label} hint={`Candidate sends PKR ${pkr ?? "…"} to this account and enters the transaction ID; you approve it under Transactions → Pending.`} />
                  <div className="grid gap-4 sm:grid-cols-2">
                    <TextInput label="Account number" value={form.methods[m].account_number} placeholder={example} inputMode="tel"
                      onChange={(e) => setMethod(m, { account_number: e.target.value })} />
                    <TextInput label="Account title (name on the account)" value={form.methods[m].account_title} placeholder="e.g. GerLinx / Your Name"
                      onChange={(e) => setMethod(m, { account_title: e.target.value })} />
                  </div>
                </div>
              ))}
            </div>
            {!anyMethod && <p className="mt-2 text-sm text-red-700">No method is switched on: candidates cannot pay.</p>}
          </Panel>
        </div>

        {/* price */}
        <div className="space-y-6">
          <Panel title="Price per test">
            <div className="space-y-4">
              <TextInput label="Price in EUR (card)" value={form.price_eur} inputMode="decimal"
                onChange={(e) => set({ price_eur: e.target.value })} hint="Minimum €0.50 (Stripe)." />
              <TextInput label="Exchange rate: PKR per 1 EUR" value={form.rate} inputMode="decimal"
                onChange={(e) => set({ rate: e.target.value })} hint="Used for Easypaisa and JazzCash." />
              <div className="rounded-lg bg-slate-50 p-4">
                <p className="text-xs text-slate-500">Candidates pay</p>
                <p className="text-lg font-semibold text-slate-900 tabular-nums">
                  {Number.isFinite(priceCents) ? `€${(priceCents / 100).toFixed(2)}` : "—"} <span className="text-slate-400 font-normal">by card</span>
                </p>
                <p className="text-lg font-semibold text-slate-900 tabular-nums">
                  {pkr != null && pkr > 0 ? `PKR ${pkr.toLocaleString("en-PK")}` : "—"} <span className="text-slate-400 font-normal">Easypaisa / JazzCash</span>
                </p>
              </div>
              <p className="text-xs text-slate-500">A new price applies to payments started after you save. Earlier payments keep the amount that was paid.</p>
            </div>
          </Panel>
        </div>
      </div>
    </>
  );
}
