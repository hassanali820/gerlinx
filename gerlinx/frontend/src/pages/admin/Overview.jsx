// Overview: headline numbers, activity charts, level distribution and the latest results / payments.
import { useEffect, useState } from "react";
import { BarChart, DistributionBars, PassFailBar } from "./charts.jsx";
import { Badge, Btn, EmptyState, Icon, PageHeader, Panel, PersonCell, ResultBadge, Segmented, Spinner } from "./ui.jsx";
import { fmtDate, fmtDateOnly, fmtDay, fmtMoney, fmtShortDay } from "./format.js";
import { MethodBadge } from "./Transactions.jsx";

function Kpi({ icon, label, value, detail }) {
  return (
    <div className="bg-white rounded-xl border border-slate-200 shadow-sm p-5">
      <div className="flex items-center justify-between">
        <p className="text-sm font-medium text-slate-500">{label}</p>
        <span className="inline-flex w-8 h-8 items-center justify-center rounded-lg bg-slate-100 text-slate-600"><Icon name={icon} /></span>
      </div>
      <p className="mt-2 text-3xl font-semibold tracking-tight text-slate-900 tabular-nums">{value}</p>
      {detail && <div className="mt-1 text-sm text-slate-500">{detail}</div>}
    </div>
  );
}

// A chart with a "Table" toggle, so every number is also readable without the chart.
function ChartPanel({ title, subtitle, data, valueLabel, formatValue, children }) {
  const [table, setTable] = useState(false);
  return (
    <Panel title={title} subtitle={subtitle}
      actions={<Btn variant="ghost" icon={table ? "chart" : "table"} onClick={() => setTable(!table)}>{table ? "Chart" : "Table"}</Btn>}>
      {table ? (
        <div className="max-h-56 overflow-y-auto text-sm">
          <table className="w-full">
            <thead className="sticky top-0 bg-white"><tr className="text-xs text-slate-500 text-left"><th className="py-1.5">Day</th><th className="py-1.5 text-right">{valueLabel}</th></tr></thead>
            <tbody className="divide-y divide-slate-100">
              {[...data].reverse().map((d) => (
                <tr key={d.label}><td className="py-1.5">{d.label}</td><td className="py-1.5 text-right tabular-nums">{formatValue(d.value)}</td></tr>
              ))}
            </tbody>
          </table>
        </div>
      ) : children}
    </Panel>
  );
}

export default function Overview({ adminApi, navigate }) {
  const [days, setDays] = useState("30");
  const [stats, setStats] = useState(null);
  const [recent, setRecent] = useState(null);
  const [payments, setPayments] = useState(null);
  const [error, setError] = useState(null);

  useEffect(() => {
    adminApi(`/stats?days=${days}`).then(setStats).catch((e) => setError(e.message));
  }, [days]);
  useEffect(() => {
    adminApi("/results?pageSize=10&sort=date&dir=desc").then((d) => setRecent(d.results.slice(0, 6))).catch(() => setRecent([]));
    adminApi("/transactions?status=paid&pageSize=10&sort=date&dir=desc").then((d) => setPayments(d.transactions.slice(0, 6))).catch(() => setPayments([]));
  }, []);

  if (error) return <EmptyState icon="x" title="Could not load the overview" hint={error} />;
  if (!stats) return <div className="flex justify-center py-24"><Spinner className="w-8 h-8" /></div>;

  const passRate = stats.tests_taken ? Math.round((stats.passed / stats.tests_taken) * 100) : 0;
  const testsData = stats.daily.map((d) => ({
    label: fmtDay(d.day), short: fmtShortDay(d.day), value: d.tests,
    tooltip: [["Tests", d.tests], ["Passed", d.passed], ["Not passed", d.tests - d.passed]]
  }));
  const revenueData = stats.daily.map((d) => ({
    label: fmtDay(d.day), short: fmtShortDay(d.day), value: d.revenue_cents,
    tooltip: [["Revenue", fmtMoney(d.revenue_cents)], ["Payments", d.payments]]
  }));
  const periodTests = stats.daily.reduce((s, d) => s + d.tests, 0);
  const periodRevenue = stats.daily.reduce((s, d) => s + d.revenue_cents, 0);

  return (
    <>
      <PageHeader title="Overview" subtitle="Payments, tests and results at a glance."
        actions={<Segmented label="Period" value={days} onChange={setDays} options={[["7", "7 days"], ["30", "30 days"], ["90", "90 days"]]} />} />

      {(stats.mock_payments || stats.mock_grading) && (
        <div className="mb-6 flex items-center gap-2 rounded-lg border border-amber-200 bg-amber-50 px-4 py-3 text-sm text-amber-900">
          <Icon name="clock" />
          Test mode: {[stats.mock_payments && "payments are simulated (no real money)", stats.mock_grading && "grading is simulated"].filter(Boolean).join(" and ")}.
        </div>
      )}

      <div className="grid gap-4 sm:grid-cols-2 xl:grid-cols-4">
        <Kpi icon="euro" label="Total revenue (in EUR)" value={fmtMoney(stats.revenue_cents)}
          detail={
            <>
              {stats.paid_transactions} paid · {stats.unpaid_checkouts} abandoned
              {stats.pending_verifications > 0 && (
                <button onClick={() => navigate("/admin/transactions")} className="block mt-1 text-amber-700 font-medium hover:underline">
                  {stats.pending_verifications} payment{stats.pending_verifications === 1 ? "" : "s"} waiting for your check →
                </button>
              )}
            </>
          } />
        <Kpi icon="results" label="Tests taken" value={stats.tests_taken}
          detail={<>{stats.tests_pending} paid, not taken yet</>} />
        <Kpi icon="chart" label="Pass rate" value={`${passRate}%`}
          detail={
            <div className="space-y-1.5 pt-1">
              <PassFailBar passed={stats.passed} failed={stats.failed} />
              <p className="flex justify-between text-xs">
                <span className="text-emerald-700 font-medium">✓ {stats.passed} passed</span>
                <span className="text-red-700 font-medium">✕ {stats.failed} not passed</span>
              </p>
            </div>
          } />
        <Kpi icon="students" label="Students" value={stats.students}
          detail={<>{stats.students_tested} tested · +{stats.new_students_7d} this week</>} />
      </div>

      <div className="mt-6 grid gap-6 xl:grid-cols-2">
        <ChartPanel title="Tests taken per day" subtitle={`${periodTests} tests in the last ${stats.days} days`}
          data={testsData} valueLabel="Tests" formatValue={String}>
          <BarChart data={testsData} ariaLabel="Tests taken per day" formatTick={(n) => String(n)} />
        </ChartPanel>
        <ChartPanel title="Revenue per day" subtitle={`${fmtMoney(periodRevenue)} in the last ${stats.days} days`}
          data={revenueData} valueLabel="Revenue" formatValue={fmtMoney}>
          <BarChart data={revenueData} ariaLabel="Revenue per day" minStep={50} formatTick={(n) => fmtMoney(n, "eur", n % 100 === 0)} />
        </ChartPanel>
      </div>

      <div className="mt-6 grid gap-6 xl:grid-cols-2">
        <Panel title="Revenue by payment method" subtitle="PKR payments are converted at the rate stored with each payment" padded={false}>
          {stats.by_method.length === 0 ? <EmptyState icon="transactions" title="No payments yet" /> : (
            <table className="w-full text-sm">
              <thead><tr className="text-xs text-slate-500 border-b border-slate-100">
                <th className="text-left font-medium px-5 py-2.5">Method</th><th className="text-right font-medium px-5 py-2.5">Payments</th>
                <th className="text-right font-medium px-5 py-2.5">Received</th><th className="text-right font-medium px-5 py-2.5">In EUR</th>
              </tr></thead>
              <tbody className="divide-y divide-slate-100">
                {stats.by_method.map((m) => (
                  <tr key={m.method + m.currency}>
                    <td className="px-5 py-3"><MethodBadge method={m.method} /></td>
                    <td className="px-5 py-3 text-right tabular-nums">{m.count}</td>
                    <td className="px-5 py-3 text-right tabular-nums font-medium">{fmtMoney(m.amount_cents, m.currency)}</td>
                    <td className="px-5 py-3 text-right tabular-nums text-slate-600">{fmtMoney(m.eur_cents)}</td>
                  </tr>
                ))}
              </tbody>
            </table>
          )}
        </Panel>
        <Panel title="CEFR level distribution" subtitle={`All ${stats.tests_taken} completed tests · average ${stats.avg_score ?? "—"}/100`}>
          {stats.tests_taken ? <DistributionBars items={stats.cefr} /> : <EmptyState icon="chart" title="No tests yet" />}
        </Panel>

        <Panel title="Latest results" padded={false}
          actions={<Btn variant="ghost" onClick={() => navigate("/admin/results")}>View all</Btn>}>
          {!recent ? <div className="py-10 flex justify-center"><Spinner /></div> : recent.length === 0 ? (
            <EmptyState icon="results" title="No results yet" />
          ) : (
            <ul className="divide-y divide-slate-100">
              {recent.map((r) => (
                <li key={r.id}>
                  <button onClick={() => navigate(`/admin/reports/${r.id}`)} className="w-full flex items-center justify-between gap-3 px-5 py-3 hover:bg-slate-50 text-left">
                    <PersonCell name={r.full_name} email={`${r.roll_number} · ${fmtDateOnly(r.completed_at)}`} />
                    <span className="flex items-center gap-3">
                      <span className="font-semibold tabular-nums text-slate-900">{r.total_score}</span>
                      <ResultBadge passed={r.passed} />
                    </span>
                  </button>
                </li>
              ))}
            </ul>
          )}
        </Panel>

        <Panel title="Latest payments" padded={false}
          actions={<Btn variant="ghost" onClick={() => navigate("/admin/transactions")}>View all</Btn>}>
          {!payments ? <div className="py-10 flex justify-center"><Spinner /></div> : payments.length === 0 ? (
            <EmptyState icon="transactions" title="No payments yet" />
          ) : (
            <ul className="divide-y divide-slate-100">
              {payments.map((t) => (
                <li key={t.id} className="flex items-center justify-between gap-3 px-5 py-3">
                  <PersonCell name={t.full_name} email={fmtDate(t.paid_at || t.created_at)} />
                  <span className="flex items-center gap-3">
                    <MethodBadge method={t.payment_method} />
                    <span className="font-semibold tabular-nums text-slate-900">{fmtMoney(t.amount_cents, t.currency)}</span>
                    {t.completed ? <Badge tone="slate">Test taken</Badge> : <Badge tone="amber">Not taken</Badge>}
                  </span>
                </li>
              ))}
            </ul>
          )}
        </Panel>
      </div>
    </>
  );
}
