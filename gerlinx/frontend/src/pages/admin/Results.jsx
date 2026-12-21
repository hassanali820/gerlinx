// Test results: every completed test with marks, level and pass/fail; opens the printable report.
import { Btn, DataTable, Icon, EmptyState, PageHeader, Pagination, Panel, PersonCell, ResultBadge, SearchInput, Segmented, downloadFile, useListQuery } from "./ui.jsx";
import { fmtDate } from "./format.js";

function Marks({ r }) {
  const parts = [["G", r.grammar_score, "Grammar"], ["V", r.vocabulary_score, "Vocabulary"], ["P", r.pronunciation_score, "Pronunciation"], ["S", r.sentence_structure_score, "Sentence structure"]];
  return (
    <span className="inline-flex gap-1.5">
      {parts.map(([k, v, title]) => (
        <span key={k} title={`${title}: ${v}/25`} className="inline-flex items-baseline gap-0.5 rounded bg-slate-100 px-1.5 py-0.5 text-xs tabular-nums">
          <span className="text-slate-400">{k}</span><span className="font-medium text-slate-700">{v ?? "—"}</span>
        </span>
      ))}
    </span>
  );
}

export default function Results({ adminApi, token, navigate, flash }) {
  const list = useListQuery(adminApi, "/results", { filterKey: "result", sort: { key: "date", dir: "desc" } });
  const rows = list.data?.results;

  const columns = [
    { key: "name", label: "Student", sort: "name",
      render: (r) => <PersonCell name={r.full_name} email={<><span className="font-mono">{r.roll_number}</span> · {r.mobile_number}</>} /> },
    { key: "date", label: "Test date", sort: "date", render: (r) => fmtDate(r.completed_at) },
    { key: "marks", label: "Marks (each /25)", render: (r) => <Marks r={r} /> },
    { key: "score", label: "Total", sort: "score", align: "right", render: (r) => <span className="font-semibold text-slate-900">{r.total_score}<span className="text-slate-400 font-normal">/100</span></span> },
    { key: "cefr", label: "Level", render: (r) => <span className="font-medium">{r.cefr_level}</span> },
    { key: "result", label: "Result", render: (r) => <ResultBadge passed={r.passed} /> },
    { key: "open", label: <span className="sr-only">Open report</span>, align: "right", render: () => <Icon name="chevronRight" className="w-4 h-4 text-slate-400" /> }
  ];

  async function exportCsv() {
    try { await downloadFile(`/results.csv?${list.exportQuery}`, token); } catch (err) { flash(err.message); }
  }

  return (
    <>
      <PageHeader title="Test results" subtitle="Every completed test. Click a row to open the student's report."
        actions={<Btn icon="download" onClick={exportCsv}>Export CSV</Btn>} />
      <Panel padded={false}>
        <div className="flex flex-wrap items-center justify-between gap-3 px-4 py-3 border-b border-slate-100">
          <SearchInput value={list.q} onChange={list.setQ} />
          <Segmented label="Result" value={list.filter} onChange={list.setFilter}
            options={[["", "All"], ["passed", "Passed"], ["failed", "Not passed"]]} />
        </div>
        <DataTable columns={columns} rows={rows} sort={list.sort} onSort={list.toggleSort} loading={list.loading}
          onRowClick={(r) => navigate(`/admin/reports/${r.id}`)}
          empty={<EmptyState icon="results" title={list.q || list.filter ? "No matching results" : "No tests taken yet"}
            hint={list.error || (list.q || list.filter ? "Try another search or filter." : undefined)} />} />
        {list.data && <Pagination page={list.page} pageSize={list.data.pageSize} total={list.data.total} onPage={list.setPage} />}
      </Panel>
    </>
  );
}
