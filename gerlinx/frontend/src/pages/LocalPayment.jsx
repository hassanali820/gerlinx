// Easypaisa / JazzCash: the candidate sends money to our account, then reports the transaction for the admin to verify.
import { useState } from "react";
import { api } from "../lib/api.js";
import { Button, Field } from "../components/ui.jsx";

const MAX_PROOF = 3 * 1024 * 1024;

const readAsDataUrl = (file) =>
  new Promise((resolve, reject) => {
    const r = new FileReader();
    r.onload = () => resolve(r.result);
    r.onerror = () => reject(new Error("Could not read the screenshot."));
    r.readAsDataURL(file);
  });

export default function LocalPayment({ method, onCancel, onSubmitted, flash }) {
  const [payerNumber, setPayerNumber] = useState("");
  const [ref, setRef] = useState("");
  const [proof, setProof] = useState(null); // { name, dataUrl }
  const [busy, setBusy] = useState(false);
  const [copied, setCopied] = useState(false);
  if (!method) return null;

  async function pickProof(e) {
    const file = e.target.files?.[0];
    if (!file) return setProof(null);
    if (!/^image\/(png|jpeg|webp)$/.test(file.type)) { e.target.value = ""; return flash("Please choose a PNG or JPG screenshot.", "error"); }
    if (file.size > MAX_PROOF) { e.target.value = ""; return flash("The screenshot is too large (max 3 MB).", "error"); }
    setProof({ name: file.name, dataUrl: await readAsDataUrl(file) });
  }

  async function submit(e) {
    e.preventDefault();
    setBusy(true);
    try {
      await api("/payments/manual", {
        method: "POST",
        body: { method: method.id, payer_number: payerNumber, transaction_ref: ref, proof: proof?.dataUrl || null }
      });
      onSubmitted();
    } catch (err) {
      flash(err.message, "error");
    } finally {
      setBusy(false);
    }
  }

  const copy = () => {
    navigator.clipboard?.writeText(method.account_number.replace(/[\s-]/g, "")).then(() => { setCopied(true); setTimeout(() => setCopied(false), 1500); });
  };

  return (
    <form onSubmit={submit} className="space-y-4 rounded-lg border border-slate-200 p-4">
      <div className="flex items-center justify-between">
        <h3 className="font-semibold">Pay with {method.label}</h3>
        <button type="button" onClick={onCancel} className="text-xs text-slate-500 underline">Back</button>
      </div>

      <div className="rounded-lg bg-slate-50 p-3 text-sm space-y-1">
        <p className="text-xs font-semibold uppercase text-slate-500">Step 1 · Send the money</p>
        <p>Send <b>PKR {method.amount.toLocaleString("en-PK")}</b> from your {method.label} app to:</p>
        <p className="flex items-center gap-2">
          <span className="font-mono text-lg font-bold tracking-wide">{method.account_number}</span>
          <button type="button" onClick={copy} className="text-xs rounded border px-2 py-0.5 bg-white">{copied ? "Copied ✓" : "Copy"}</button>
        </p>
        <p>Account title: <b>{method.account_title}</b></p>
        <p className="text-xs text-slate-500">Send the exact amount. Keep the confirmation SMS: it contains the transaction ID (TID).</p>
      </div>

      <div className="space-y-3">
        <p className="text-xs font-semibold uppercase text-slate-500">Step 2 · Tell us about the payment</p>
        <Field label={`Your ${method.label} number (sent from)`} value={payerNumber} onChange={(e) => setPayerNumber(e.target.value)}
          placeholder="e.g. 0300-1234567" inputMode="tel" required />
        <Field label="Transaction ID (TID) from the SMS" value={ref} onChange={(e) => setRef(e.target.value.trim())}
          placeholder="e.g. 41234567890" required />
        <label className="block">
          <span className="block text-xs font-medium text-slate-600">Screenshot of the payment (optional, speeds up checking)</span>
          <input type="file" accept="image/png,image/jpeg,image/webp" onChange={pickProof}
            className="mt-1 block w-full text-sm file:mr-3 file:rounded file:border-0 file:bg-slate-100 file:px-3 file:py-1.5" />
        </label>
      </div>

      <Button disabled={busy}>{busy ? "Submitting…" : "Submit payment for verification"}</Button>
      <p className="text-xs text-slate-500 text-center">Your test unlocks once we have confirmed the payment, usually within a few hours.</p>
    </form>
  );
}
