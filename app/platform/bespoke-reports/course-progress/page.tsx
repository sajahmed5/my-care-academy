import Link from "next/link";
import { Download } from "lucide-react";
import { requireRole } from "@/lib/auth";
import { createClient } from "@/lib/supabase/server";
import { DashboardShell } from "@/components/dashboard-shell";
import {
  COURSE_PROGRESS_PATH,
  COURSE_PROGRESS_TITLE,
  choiceQuery,
  hoursMinutes,
  oneDecimal,
  percent,
  plural,
  readChoice,
  rowTime,
  statusLabel,
  usersLabel,
  type Totals,
} from "@/lib/bespoke/course-progress";
import { progressOrganisations, runCourseProgress, type ProgressRun } from "@/lib/bespoke/course-progress-load";
import { formatDate, formatDateTime } from "@/lib/dates";
import { ChooseForm } from "./choose-form";

export const metadata = { title: COURSE_PROGRESS_TITLE };

/**
 * The Learner Course Progress Report (issue report 106): every course each
 * learner has been assigned, across the organisations chosen. Platform
 * admins only, because it reads across companies. Nothing loads until
 * organisations are chosen and View report is pressed.
 */
export default async function CourseProgressPage({ searchParams }: { searchParams: Promise<{ org?: string | string[]; inactive?: string }> }) {
  const context = await requireRole("platform_admin");
  const choice = readChoice(await searchParams);
  const db = await createClient();
  const organisations = await progressOrganisations(db);
  const run = await runCourseProgress(db, organisations, choice);

  return (
    <DashboardShell
      title={COURSE_PROGRESS_TITLE}
      context={context}
      header={
        <nav aria-label="Breadcrumb" className="mb-4 text-sm">
          <Link href="/platform/bespoke-reports" className="font-semibold text-primary hover:underline">
            Bespoke reports
          </Link>
          <span className="mx-1.5 text-muted-foreground">/</span>
          <span className="text-muted-foreground">{COURSE_PROGRESS_TITLE}</span>
        </nav>
      }
    >
      <div className="space-y-5">
        <div className="rounded-card bg-gradient-to-r from-[#123b4a] via-[#0f5f67] to-[#0f766e] px-6 py-6 text-white">
          <h1 className="text-[26px] font-extrabold leading-tight tracking-tight">{COURSE_PROGRESS_TITLE}</h1>
          <p className="mt-1.5 max-w-5xl text-[15px] text-white/85">
            {run
              ? `${run.chosen.length > 4 ? plural(run.chosen.length, "organisation") : run.chosen.map((o) => o.name).join(", ")} · ${usersLabel(run.includeInactive)} · run ${formatDateTime(run.runAt)}`
              : "Every course each learner has been assigned: how far they've got, how long it took and what's overdue."}
          </p>
        </div>
        {/* Keyed by the choice, so the ticks follow the address on back and forward. */}
        <ChooseForm
          key={choiceQuery(choice)}
          organisations={organisations}
          chosen={(run?.chosen ?? []).map((o) => o.id)}
          includeInactive={choice.includeInactive}
        />
        {run ? (
          <Results run={run} query={choiceQuery(choice)} />
        ) : (
          <p className="rounded-card border border-dashed px-6 py-14 text-center text-muted-foreground">
            Choose one or more organisations, then press <span className="font-semibold text-foreground">View report</span>.
          </p>
        )}
      </div>
    </DashboardShell>
  );
}

function Results({ run, query }: { run: ProgressRun; query: string }) {
  const { organisations, grand } = run.report;
  const file = `${COURSE_PROGRESS_PATH}/download?${query}`;
  const link = "inline-flex min-h-10 items-center gap-2 rounded-lg border bg-card px-3.5 text-sm font-semibold hover:bg-muted";
  return (
    <>
      <section aria-labelledby="detail-heading" className="space-y-3">
        <div className="flex flex-wrap items-center justify-between gap-3">
          <h2 id="detail-heading" className="text-lg font-extrabold tracking-tight">
            Learner by learner
          </h2>
          <div className="flex flex-wrap gap-2">
            {/* Plain links: these are files, not pages to load ahead. */}
            <a href={`${file}&format=xlsx`} className={link}>
              <Download className="size-4" aria-hidden /> Excel
            </a>
            <a href={`${file}&format=pdf`} className={link}>
              <Download className="size-4" aria-hidden /> PDF
            </a>
            {organisations.length > 1 && (
              <a href={`${file}&format=pdf&pages=each`} className={link}>
                <Download className="size-4" aria-hidden /> PDF, a page per organisation
              </a>
            )}
          </div>
        </div>
        <div tabIndex={0} role="region" aria-labelledby="detail-heading" className="relative max-h-[80vh] overflow-auto rounded-card border bg-card">
          <table className="w-full min-w-[1180px] border-separate border-spacing-0 text-sm">
            <thead>
              <tr className="text-left text-white">
                {["Organisation", "Learner", "Course", "Assigned", "Status", "Progress", "Time spent", "Attempts", "Due date"].map((h) => (
                  <th key={h} scope="col" className="sticky top-0 z-10 whitespace-nowrap bg-[#123b4a] px-3.5 py-3 font-semibold">
                    {h}
                  </th>
                ))}
              </tr>
            </thead>
            {organisations.map((o) => (
              <tbody key={o.id}>
                {o.rows.map((r, i) => (
                  <tr key={`${r.userId}-${i}`} className={`${i % 2 ? "bg-[#f5f9f8]" : "bg-card"} hover:bg-accent`}>
                    <td className={cell}>{r.organisation}</td>
                    <td className={`${cell} whitespace-nowrap font-semibold`}>{r.learner}</td>
                    <td className={cell}>{r.course}</td>
                    <td className={`${cell} whitespace-nowrap tabular-nums`}>{shortDay(r.assignedOn)}</td>
                    <td className={cell}>
                      <span className={`inline-flex whitespace-nowrap rounded-full px-2.5 py-1 text-xs font-bold leading-none ${STATUS_PILL[r.status] ?? STATUS_PILL.not_started}`}>
                        {statusLabel(r.status)}
                      </span>
                    </td>
                    <td className={cell}>
                      {r.progress !== null && (
                        <span className="flex items-center gap-2">
                          <span className="h-2 w-16 overflow-hidden rounded-full bg-[#dfe8e6]" aria-hidden>
                            <span className="block h-full rounded-full bg-[#0f766e]" style={{ width: `${Math.min(100, Math.max(0, r.progress))}%` }} />
                          </span>
                          <span className="tabular-nums">{r.progress}%</span>
                        </span>
                      )}
                    </td>
                    <td className={`${cell} tabular-nums`}>{rowTime(r)}</td>
                    <td className={`${cell} tabular-nums`}>{r.attempts}</td>
                    <td className={`${cell} whitespace-nowrap tabular-nums ${r.overdue ? "font-bold text-red-700" : ""}`}>
                      {shortDay(r.dueOn)}
                      {r.overdue && <span className="sr-only"> (overdue)</span>}
                    </td>
                  </tr>
                ))}
                <TotalRow label={`Total – ${o.name}`} t={o.totals} />
              </tbody>
            ))}
            <tfoot>
              <TotalRow label="GRAND TOTAL – all selected organisations" t={grand} grand />
            </tfoot>
          </table>
        </div>
        <p className="text-sm text-muted-foreground">
          A date in red is overdue: past its due date on {formatDate(run.runAt)} and not completed. Expired means the course was passed but the
          certificate has run out, so it isn&apos;t counted as completed. Time spent is hours and minutes; &ldquo;est.&rdquo; is an
          estimate, where the time recorded was wrong.
        </p>
      </section>
    </>
  );
}

const cell = "border-b border-border px-3.5 py-2.5 align-middle";
const shortDay = (d: string | null) => (d ? formatDate(d, { day: "2-digit", month: "2-digit", year: "numeric" }) : "");

const STATUS_PILL: Record<string, string> = {
  completed: "bg-emerald-100 text-emerald-900",
  in_progress: "bg-amber-100 text-amber-900",
  not_started: "bg-slate-200 text-slate-800",
  expired: "bg-red-100 text-red-900",
};

function TotalRow({ label, t, grand = false }: { label: string; t: Totals; grand?: boolean }) {
  const td = grand ? "bg-[#123b4a] px-3.5 py-3.5 text-white" : "border-y border-sky-200 bg-sky-100 px-3.5 py-3 text-sky-950";
  return (
    <tr className="text-left font-bold">
      <th scope="row" className={td}>
        {label}
      </th>
      <td className={`${td} whitespace-nowrap`}>{plural(t.learners, "learner")}</td>
      <td className={`${td} whitespace-nowrap`}>{plural(t.courses, "course")}</td>
      <td className={td} />
      <td className={`${td} whitespace-nowrap`}>{percent(t.completeRate)} complete</td>
      <td className={td}>{percent(t.averageProgress === null ? null : t.averageProgress / 100)}</td>
      <td className={`${td} tabular-nums`}>{hoursMinutes(t.timeSpent)}</td>
      <td className={`${td} whitespace-nowrap`}>{grand ? `${oneDecimal(t.attemptsToComplete)} avg to complete` : plural(t.attempts, "attempt")}</td>
      <td className={`${td} whitespace-nowrap ${!grand && t.overdue > 0 ? "text-red-700" : ""}`}>{t.overdue.toLocaleString("en-GB")} overdue</td>
    </tr>
  );
}
