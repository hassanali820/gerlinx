// Transactions: every payment (card via Stripe, Easypaisa / JazzCash by manual transfer).
// Manual payments arrive as "Pending": the admin checks them in the Easypaisa / JazzCash account and approves or rejects.
import { useState } from "react";
import { AuthImage, Badge, Btn, DataTable, EmptyState, Modal, PageHeader, Pagination, Panel, PersonCell, SearchInput, Segmented, downloadFile, useListQuery } from "./ui.jsx";
import { fmtDate, fmtMoney } from "./format.js";

export const METHOD = {
  card: { label: "Card", tone: "blue" },
  easypaisa: { label: "Easypaisa", tone: "green" },
  jazzcash: { label: "JazzCash", tone: "red" }
};

export function MethodBadge({ method }) {
  const m = METHOD[method] || { label: method, tone: "slate" };
  return <Badge tone={m.tone}>{m.label}</Badge>;
}

export function PaymentStatus({ t }) {
  if (t.paid) return <Badge tone="green" icon="check">Paid</Badge>;
  if (t.payment_status === "pending") return <Badge tone="amber" icon="clock">Pending</Badge>;
  if (t.payment_status === "rejected") return <Badge tone="red" icon="x">Rejected</Badge>;
  return <Badge tone="slate">Unpaid</Badge>;
}

const amountCell = (t) => (
  <span className="text-right">
    <span className="block font-semibold text-slate-900">{fmtMoney(t.amount_cents, t.currency)}</span>
    {t.currency !== "eur" && <span className="block text-xs text-slate-500">≈ {fmtMoney(t.eur_cents)}</span>}
  </span>
);

export default function Transactions({ adminApi, token, navigate, flash, onReviewed }) {
  const [method, setMethod] = useState("");
  const list = useListQuery(adminApi, "/transactions", { filterKey: "status", filter: "paid", sort: { key: "date", dir: "desc" } }, { method });
  const rows = list.data?.transactions;
  const [reviewing, setReviewing] = useState(null);

  const columns = [
    { key: "date", label: "Date", sort: "date", render: (t) => fmtDate(t.paid_at || t.submitted_at || t.created_at) },
    { key: "name", label: "Student", sort: "name",
      render: (t) => <PersonCell name={t.full_name} email={<><span className="font-mono">{t.roll_number}</span> · {t.mobile_number}</>}
        onClick={(e) => { e.stopPropagation(); navigate(`/admin/students/${t.user_id}`); }} /> },
    { key: "method", label: "Method", render: (t) => <MethodBadge method={t.payment_method} /> },
    { key: "amount", label: "Amount", sort: "amount", align: "right", render: amountCell },
    { key: "status", label: "Payment", render: (t) => <PaymentStatus t={t} /> },
    { key: "test", label: "Test", render: (t) => (t.completed ? <Badge tone="blue">Taken</Badge> : t.paid ? <Badge tone="amber">Not taken yet</Badge> : <span className="text-slate-400">—</span>) },
    { key: "ref", label: "Reference", render: (t) => (
      t.transaction_ref
        ? <span className="text-xs"><span className="font-mono font-medium text-slate-900">{t.transaction_ref}</span><span className="block text-slate-500">from {t.payer_number}</span></span>
        : <span className="font-mono text-xs text-slate-500" title={t.stripe_session_id || ""}>{t.stripe_session_id ? `${t.stripe_session_id.slice(0, 18)}…` : "—"}</span>
    ) },
    { key: "action", label: <span className="sr-only">Action</span>, align: "right", render: (t) => (
      t.payment_status === "pending"
        ? <Btn variant="accent" onClick={(e) => { e.stopPropagation(); setReviewing(t); }}>Review</Btn>
        : t.payment_status ? <Btn variant="ghost" onClick={(e) => { e.stopPropagation(); setReviewing(t); }}>Details</Btn> : null
    ) }
  ];

  async function exportCsv() {
    try { await downloadFile(`/transactions.csv?${list.exportQuery}`, token); } catch (err) { flash(err.message); }
  }

  const statusOptions = [["paid", "Paid"], ["pending", "Pending"], ["rejected", "Rejected"], ["unpaid", "Abandoned"], ["", "All"]];

  return (
    <>
      <PageHeader title="Transactions" subtitle="Card payments are confirmed by Stripe. Easypaisa / JazzCash payments wait under Pending until you check them."
        actions={<Btn icon="download" onClick={exportCsv}>Export CSV</Btn>} />
      <Panel padded={false}>
        <div className="flex flex-wrap items-center justify-between gap-3 px-4 py-3 border-b border-slate-100">
          <SearchInput value={list.q} onChange={list.setQ} placeholder="Search name, mobile, roll no. or transaction ID" />
          <div className="flex flex-wrap items-center gap-3">
            {list.data && list.filter === "paid" && (
              <p className="text-sm text-slate-500">Total: <b className="text-slate-900 tabular-nums">{fmtMoney(list.data.total_cents)}</b></p>
            )}
            <select value={method} onChange={(e) => { setMethod(e.target.value); list.setPage(1); }} aria-label="Payment method"
              className="rounded-lg border-0 py-1.5 pl-3 pr-8 text-sm ring-1 ring-inset ring-slate-300 bg-white">
              <option value="">All methods</option>
              <option value="card">Card</option>
              <option value="easypaisa">Easypaisa</option>
              <option value="jazzcash">JazzCash</option>
            </select>
            <Segmented label="Payment status" value={list.filter} onChange={list.setFilter} options={statusOptions} />
          </div>
        </div>
        <DataTable columns={columns} rows={rows} sort={list.sort} onSort={list.toggleSort} loading={list.loading}
          onRowClick={(t) => t.payment_status && setReviewing(t)}
          empty={<EmptyState icon="transactions" title={list.filter === "pending" ? "Nothing to verify" : "No transactions"}
            hint={list.error || (list.filter === "pending" ? "New Easypaisa / JazzCash payments will appear here." : list.q ? "Try another search." : undefined)} />} />
        {list.data && <Pagination page={list.page} pageSize={list.data.pageSize} total={list.data.total} onPage={list.setPage} />}
      </Panel>

      {reviewing && (
        <ReviewPayment t={reviewing} adminApi={adminApi} token={token} flash={flash}
          onClose={() => setReviewing(null)}
          onDone={() => { setReviewing(null); list.reload(); onReviewed?.(); }} />
      )}
    </>
  );
}

function ReviewPayment({ t, adminApi, token, flash, onClose, onDone }) {
  const [rejecting, setRejecting] = useState(false);
  const [note, setNote] = useState("");
  const [busy, setBusy] = useState(false);
  const pending = t.payment_status === "pending";

  async function decide(approve) {
    setBusy(true);
    try {
      await adminApi(`/payments/${t.id}/${approve ? "approve" : "reject"}`, { method: "POST", body: approve ? {} : { note } });
      onDone();
    } catch (err) {
      flash(err.message);
      setBusy(false);
    }
  }

  const rows = [
    ["Student", <>{t.full_name} <span className="text-slate-500">({t.roll_number})</span></>],
    ["Registered mobile", t.mobile_number],
    ["Method", <MethodBadge method={t.payment_method} />],
    ["Amount expected", <>{fmtMoney(t.amount_cents, t.currency)} <span className="text-slate-500">≈ {fmtMoney(t.eur_cents)}</span></>],
    ["Sent from", <span className="font-mono">{t.payer_number}</span>],
    ["Transaction ID", <span className="font-mono font-semibold">{t.transaction_ref}</span>],
    ["Submitted", fmtDate(t.submitted_at)],
    ["Status", <PaymentStatus t={t} />],
    ...(t.reviewed_at ? [["Decided", fmtDate(t.reviewed_at)]] : []),
    ...(t.review_note ? [["Reason", t.review_note]] : [])
  ];

  const footer = !pending ? <Btn onClick={onClose}>Close</Btn> : rejecting ? (
    <>
      <Btn variant="ghost" onClick={() => setRejecting(false)} disabled={busy}>Back</Btn>
      <Btn variant="danger" disabled={busy || !note.trim()} onClick={() => decide(false)}>Reject payment</Btn>
    </>
  ) : (
    <>
      <Btn onClick={() => setRejecting(true)} disabled={busy} icon="x">Reject…</Btn>
      <Btn variant="success" onClick={() => decide(true)} disabled={busy} icon="check">
        Approve & unlock test
      </Btn>
    </>
  );

  return (
    <Modal title={pending ? "Verify payment" : "Payment details"} onClose={onClose} footer={footer} wide={t.has_proof}>
      <div className={`grid gap-6 ${t.has_proof ? "md:grid-cols-2" : ""}`}>
        <div className="space-y-4">
          <dl className="space-y-2.5 text-sm">
            {rows.map(([k, v]) => (
              <div key={k} className="flex justify-between gap-4"><dt className="text-slate-500">{k}</dt><dd className="text-right">{v}</dd></div>
            ))}
          </dl>
          {pending && !rejecting && (
            <p className="rounded-lg bg-amber-50 border border-amber-200 p-3 text-xs text-amber-900">
              Open your {t.payment_method === "jazzcash" ? "JazzCash" : "Easypaisa"} account and check that this transaction ID
              arrived with the full amount before approving. Approving unlocks the test immediately.
            </p>
          )}
          {rejecting && (
            <label className="block">
              <span className="block text-sm font-medium text-slate-700 mb-1.5">Reason (the candidate sees this)</span>
              <textarea value={note} onChange={(e) => setNote(e.target.value)} rows={3} autoFocus maxLength={300}
                placeholder="e.g. No payment with this transaction ID was received."
                className="w-full rounded-lg border-0 px-3 py-2 text-sm ring-1 ring-inset ring-slate-300 focus:ring-2 focus:ring-amber-500 outline-none" />
            </label>
          )}
        </div>
        {t.has_proof && (
          <div>
            <p className="text-xs font-semibold uppercase text-slate-500 mb-2">Screenshot from the candidate</p>
            <AuthImage path={`/payments/${t.id}/proof`} token={token} alt="Payment screenshot" />
          </div>
        )}
      </div>
    </Modal>
  );
}
