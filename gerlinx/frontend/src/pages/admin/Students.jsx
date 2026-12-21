// Students: everyone who registered, with test count and best score; and one student's profile with all attempts.
import { useEffect, useState } from "react";
import { Badge, Btn, DataTable, EmptyState, PageHeader, Pagination, Panel, PersonCell, ResultBadge, SearchInput, Segmented, Spinner, useListQuery } from "./ui.jsx";
import { fmtDate, fmtDateOnly, fmtMoney } from "./format.js";

export default function Students({ adminApi, navigate }) {
  const list = useListQuery(adminApi, "/students", { filterKey: "status", sort: { key: "registered", dir: "desc" } });
  const rows = list.data?.students;

  const columns = [
    { key: "roll", label: "Roll no.", sort: "roll", render: (s) => <span className="font-mono text-xs text-slate-600">{s.roll_number}</span> },
    { key: "name", label: "Student", sort: "name", render: (s) => <PersonCell name={s.full_name} email={`${s.mobile_number} · ${s.email}`} /> },
    { key: "city", label: "City", render: (s) => s.city },
    { key: "registered", label: "Registered", sort: "registered", render: (s) => fmtDateOnly(s.created_at) },
    { key: "tests", label: "Tests", sort: "tests", align: "right", render: (s) => s.tests },
    { key: "best", label: "Best score", sort: "best", align: "right", render: (s) => (s.best_score == null ? <span className="text-slate-400">—</span> : <b className="text-slate-900">{s.best_score}</b>) },
    { key: "status", label: "Status", render: (s) => (s.tests === 0 ? <Badge tone="slate">No test yet</Badge> : <ResultBadge passed={s.ever_passed} />) }
  ];

  return (
    <>
      <PageHeader title="Students" subtitle="Everyone who registered. Click a student to see all their tests." />
      <Panel padded={false}>
        <div className="flex flex-wrap items-center justify-between gap-3 px-4 py-3 border-b border-slate-100">
          <SearchInput value={list.q} onChange={list.setQ} />
          <Segmented label="Status" value={list.filter} onChange={list.setFilter}
            options={[["", "All"], ["tested", "Tested"], ["passed", "Passed"], ["untested", "No test yet"]]} />
        </div>
        <DataTable columns={columns} rows={rows} sort={list.sort} onSort={list.toggleSort} loading={list.loading}
          onRowClick={(s) => navigate(`/admin/students/${s.id}`)}
          empty={<EmptyState icon="students" title="No students found" hint={list.error || (list.q ? "Try another search." : undefined)} />} />
        {list.data && <Pagination page={list.page} pageSize={list.data.pageSize} total={list.data.total} onPage={list.setPage} />}
      </Panel>
    </>
  );
}

export function StudentProfile({ id, adminApi, navigate }) {
  const [data, setData] = useState(null);
  const [error, setError] = useState(null);
  useEffect(() => { adminApi(`/students/${id}`).then(setData).catch((e) => setError(e.message)); }, [id]);

  if (error) return <EmptyState icon="x" title="Could not load this student" hint={error} />;
  if (!data) return <div className="flex justify-center py-24"><Spinner className="w-8 h-8" /></div>;
  const { student: s, attempts } = data;
  const done = attempts.filter((a) => a.completed);
  const spent = attempts.reduce((sum, a) => sum + (a.eur_cents || 0), 0); // EUR value of everything paid
  const best = done.length ? Math.max(...done.map((a) => a.total_score)) : null;

  const details = [
    ["Roll number", <span className="font-mono">{s.roll_number}</span>], ["Email", s.email], ["Mobile", s.mobile_number],
    ["Date of birth", s.date_of_birth], ["City", s.city], ["Registered", fmtDate(s.created_at)]
  ];

  return (
    <>
      <Btn variant="ghost" icon="back" onClick={() => navigate("/admin/students")} className="mb-4 -ml-2">All students</Btn>
      <PageHeader title={s.full_name} subtitle={`${s.roll_number} · ${s.city}`} />

      <div className="grid gap-6 lg:grid-cols-3">
        <Panel title="Details">
          <dl className="space-y-3 text-sm">
            {details.map(([k, v]) => (
              <div key={k} className="flex justify-between gap-4">
                <dt className="text-slate-500">{k}</dt><dd className="text-right font-medium text-slate-900 break-all">{v}</dd>
              </div>
            ))}
          </dl>
          <div className="mt-5 grid grid-cols-3 gap-3 border-t border-slate-100 pt-5 text-center">
            <div><p className="text-xs text-slate-500">Tests</p><p className="text-xl font-semibold">{done.length}</p></div>
            <div><p className="text-xs text-slate-500">Best</p><p className="text-xl font-semibold">{best ?? "—"}</p></div>
            <div><p className="text-xs text-slate-500">Paid</p><p className="text-xl font-semibold">{fmtMoney(spent)}</p></div>
          </div>
        </Panel>

        <Panel title="Tests & payments" subtitle={`${attempts.length} checkouts`} padded={false} className="lg:col-span-2">
          {attempts.length === 0 ? <EmptyState icon="transactions" title="No checkouts yet" /> : (
            <ul className="divide-y divide-slate-100">
              {attempts.map((a) => (
                <li key={a.id} className="flex flex-wrap items-center justify-between gap-3 px-5 py-3.5">
                  <div className="text-sm">
                    <p className="font-medium text-slate-900">{fmtDate(a.completed_at || a.paid_at || a.created_at)}</p>
                    <p className="text-xs text-slate-500">
                      {a.paid ? `Paid ${fmtMoney(a.amount_cents, a.currency)}` : a.payment_status === "pending" ? `Waiting for verification · ${fmtMoney(a.amount_cents, a.currency)}` : a.payment_status === "rejected" ? "Payment rejected" : "Checkout not paid"}
                      {a.payment_method !== "card" && a.transaction_ref ? ` · ${a.payment_method === "jazzcash" ? "JazzCash" : "Easypaisa"} ${a.transaction_ref}` : ""}
                      {a.completed ? ` · Level ${a.cefr_level}` : a.paid ? " · Test not taken yet" : ""}
                    </p>
                  </div>
                  {a.completed ? (
                    <div className="flex items-center gap-3">
                      <span className="font-semibold tabular-nums">{a.total_score}<span className="text-slate-400 font-normal">/100</span></span>
                      <ResultBadge passed={a.passed} />
                      <Btn onClick={() => navigate(`/admin/reports/${a.id}`)}>Report</Btn>
                    </div>
                  ) : (
                    <Badge tone={a.paid || a.payment_status === "pending" ? "amber" : "slate"}>
                      {a.paid ? "Not taken" : a.payment_status === "pending" ? "Pending" : a.payment_status === "rejected" ? "Rejected" : "Unpaid"}
                    </Badge>
                  )}
                </li>
              ))}
            </ul>
          )}
        </Panel>
      </div>
    </>
  );
}
