// One student's result report: details on top, marks, then grading. "Print / Save as PDF" prints just this sheet.
import { useEffect, useState } from "react";
import { Btn, EmptyState, Spinner } from "./ui.jsx";
import { fmtDate } from "./format.js";

const MARKS = [
  ["Grammar", "grammar_score", "Verb conjugation, cases, word order, tenses"],
  ["Vocabulary", "vocabulary_score", "Range, precision, appropriateness"],
  ["Pronunciation", "pronunciation_score", "Clarity, phonetics, stress, fluency"],
  ["Sentence structure", "sentence_structure_score", "Coherence, connectors, complete answers"]
];

const CEFR_TEXT = {
  "Below A1": "Below beginner level",
  A1: "Beginner",
  A2: "Elementary",
  B1: "Intermediate",
  B2: "Upper intermediate",
  C1: "Advanced"
};

export default function AdminReport({ id, adminApi, navigate }) {
  const [r, setR] = useState(null);
  const [error, setError] = useState(null);

  useEffect(() => {
    adminApi(`/results/${id}`).then((d) => setR(d.report)).catch((err) => setError(err.message));
  }, [id]);

  const back = () => (window.history.length > 1 ? window.history.back() : navigate("/admin/results"));
  if (error) return <EmptyState icon="x" title="Could not load this report" hint={error} />;
  if (!r) return <div className="flex justify-center py-24"><Spinner className="w-8 h-8" /></div>;
  const ev = r.evaluation || {};

  const info = [
    ["Full name", r.full_name], ["Roll number", r.roll_number],
    ["Mobile number", r.mobile_number], ["Email", r.email],
    ["Date of birth", r.date_of_birth], ["City", r.city],
    ["Test date", fmtDate(r.completed_at)], ["Test ID", <span className="font-mono text-[11px]">{r.id}</span>]
  ];

  return (
    <div className="space-y-6">
      <div className="flex flex-wrap items-center justify-between gap-3 max-w-4xl mx-auto no-print">
        <Btn variant="ghost" icon="back" onClick={back} className="-ml-2">Back</Btn>
        <div className="flex gap-2">
          <Btn icon="user" onClick={() => navigate(`/admin/students/${r.user_id}`)}>Student profile</Btn>
          <Btn variant="primary" icon="printer" onClick={() => window.print()}>Print / Save as PDF</Btn>
        </div>
      </div>

      <article className="print-sheet bg-white rounded-xl border border-slate-200 shadow-sm p-10 max-w-4xl mx-auto text-slate-900 space-y-7">
        <header className="flex justify-between items-start border-b-2 border-slate-900 pb-4">
          <div>
            <h2 className="text-2xl font-bold">GerLinx<span className="text-amber-600">.de</span></h2>
            <p className="text-sm text-slate-600">German Oral Proficiency Test · Result Report</p>
          </div>
          <div className="text-right text-xs text-slate-500">
            <p>Roll no.</p>
            <p className="text-lg font-mono font-bold text-slate-900">{r.roll_number}</p>
          </div>
        </header>

        <section>
          <h3 className="text-xs font-bold uppercase tracking-wide text-slate-500 mb-2">Student details</h3>
          <table className="w-full text-sm border border-slate-300">
            <tbody>
              {Array.from({ length: info.length / 2 }, (_, i) => (
                <tr key={i} className="border-b border-slate-300">
                  {info.slice(i * 2, i * 2 + 2).map(([label, value]) => [
                    <td key={`${label}-l`} className="bg-slate-50 font-semibold px-3 py-2 w-[18%] border-r border-slate-300">{label}</td>,
                    <td key={`${label}-v`} className="px-3 py-2 w-[32%] border-r border-slate-300 break-all">{value || "—"}</td>
                  ])}
                </tr>
              ))}
            </tbody>
          </table>
        </section>

        <section>
          <h3 className="text-xs font-bold uppercase tracking-wide text-slate-500 mb-2">Marks</h3>
          <table className="w-full text-sm border border-slate-300">
            <thead className="bg-slate-900 text-white">
              <tr>
                <th className="text-left px-3 py-2">Category</th>
                <th className="text-left px-3 py-2">Assessed on</th>
                <th className="text-right px-3 py-2">Max</th>
                <th className="text-right px-3 py-2">Obtained</th>
              </tr>
            </thead>
            <tbody>
              {MARKS.map(([label, key, what]) => (
                <tr key={key} className="border-b border-slate-300">
                  <td className="px-3 py-2 font-semibold">{label}</td>
                  <td className="px-3 py-2 text-slate-600">{what}</td>
                  <td className="px-3 py-2 text-right">25</td>
                  <td className="px-3 py-2 text-right font-semibold">{r[key] ?? "—"}</td>
                </tr>
              ))}
              <tr className="bg-slate-100 font-bold">
                <td className="px-3 py-2" colSpan={2}>Total</td>
                <td className="px-3 py-2 text-right">100</td>
                <td className="px-3 py-2 text-right text-lg">{r.total_score}</td>
              </tr>
            </tbody>
          </table>
        </section>

        <section>
          <h3 className="text-xs font-bold uppercase tracking-wide text-slate-500 mb-2">Grading</h3>
          <div className="grid grid-cols-3 border border-slate-300 text-center">
            <div className="p-4 border-r border-slate-300">
              <p className="text-xs text-slate-500">Result</p>
              <p className={`text-xl font-bold ${r.passed ? "text-emerald-700" : "text-red-700"}`}>{r.passed ? "PASSED" : "NOT PASSED"}</p>
              <p className="text-xs text-slate-500">Pass mark {r.pass_mark}/100</p>
            </div>
            <div className="p-4 border-r border-slate-300">
              <p className="text-xs text-slate-500">CEFR level</p>
              <p className="text-xl font-bold">{r.cefr_level || "—"}</p>
              <p className="text-xs text-slate-500">{CEFR_TEXT[r.cefr_level] || ""}</p>
            </div>
            <div className="p-4">
              <p className="text-xs text-slate-500">Percentage</p>
              <p className="text-xl font-bold">{r.total_score}%</p>
              <p className="text-xs text-slate-500">{r.total_score} of 100 marks</p>
            </div>
          </div>
        </section>

        {(ev.summary || ev.strengths?.length || ev.improvements?.length) && (
          <section className="text-sm space-y-2">
            <h3 className="text-xs font-bold uppercase tracking-wide text-slate-500">Examiner remarks</h3>
            {ev.summary && <p>{ev.summary}</p>}
            <div className="grid sm:grid-cols-2 gap-4">
              {[["Strengths", ev.strengths], ["Areas to improve", ev.improvements]].map(([title, items]) =>
                items?.length ? (
                  <div key={title}>
                    <p className="font-semibold">{title}</p>
                    <ul className="list-disc pl-5 text-slate-700">{items.map((t, i) => <li key={i}>{t}</li>)}</ul>
                  </div>
                ) : null
              )}
            </div>
          </section>
        )}

        {ev.answers?.length > 0 && (
          <section className="print-break text-sm space-y-2">
            <h3 className="text-xs font-bold uppercase tracking-wide text-slate-500">Answers &amp; transcripts</h3>
            {ev.answers.map((a) => (
              <div key={a.question_number} className="border border-slate-300 rounded p-3 break-inside-avoid">
                <p className="text-xs text-slate-500">Frage {a.question_number} · {a.level}{a.on_topic === false ? " · off-topic / no answer" : ""}</p>
                <p className="font-semibold">{a.question}</p>
                <p className="italic text-slate-700">„{a.transcript}“</p>
                {a.feedback && <p className="text-slate-600">{a.feedback}</p>}
              </div>
            ))}
          </section>
        )}

        <footer className="pt-4 border-t text-xs text-slate-500 flex justify-between">
          <span>GerLinx.de · AI-graded oral assessment ({ev.model || "—"})</span>
          <span>Printed {fmtDate(new Date())}</span>
        </footer>
      </article>
    </div>
  );
}
