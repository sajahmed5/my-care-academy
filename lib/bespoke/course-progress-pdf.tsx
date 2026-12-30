import { Document, Image, Page, StyleSheet, Text, View, renderToBuffer } from "@react-pdf/renderer";
import { formatDate, formatDateTime } from "@/lib/dates";
import { CERTIFICATE_LOGO } from "@/lib/certificate-logo";
import { COURSE_PROGRESS_TITLE, hoursMinutes, oneDecimal, percent, plural, statusLabel, usersLabel, type Totals } from "./course-progress";
import type { ProgressRun } from "./course-progress-load";

/**
 * The Learner Course Progress Report as a landscape PDF: the column headings
 * repeat on every page, and each organisation can start on its own page.
 */

const NAVY = "#123b4a";
const WIDTHS = ["16%", "13%", "23%", "8%", "9%", "6%", "7%", "10%", "8%"];
const HEADS = ["Organisation", "Learner", "Course", "Assigned", "Status", "Progress", "Time spent", "Attempts", "Due date"];
const STATUS: Record<string, { color: string; backgroundColor: string }> = {
  completed: { color: "#065f46", backgroundColor: "#d1fae5" },
  in_progress: { color: "#92400e", backgroundColor: "#fef3c7" },
  not_started: { color: "#475569", backgroundColor: "#e8edf2" },
  expired: { color: "#b42318", backgroundColor: "#fdecea" },
};

const s = StyleSheet.create({
  page: { paddingTop: 28, paddingBottom: 40, paddingHorizontal: 28, fontSize: 8, color: "#13302e", fontFamily: "Helvetica" },
  banner: { backgroundColor: NAVY, borderRadius: 6, padding: 14, marginBottom: 10, flexDirection: "row", justifyContent: "space-between", alignItems: "center" },
  title: { fontSize: 17, fontFamily: "Helvetica-Bold", color: "#ffffff", marginBottom: 5 },
  meta: { fontSize: 8, color: "#d5e6ec", marginBottom: 2 },
  logoBox: { backgroundColor: "#ffffff", borderRadius: 4, padding: 6 },
  logo: { width: 96 },
  head: { flexDirection: "row", backgroundColor: NAVY, color: "#ffffff", fontFamily: "Helvetica-Bold", paddingVertical: 5, paddingHorizontal: 5 },
  row: { flexDirection: "row", alignItems: "center", paddingVertical: 3, paddingHorizontal: 5, borderBottom: "0.5 solid #e1e9e7" },
  total: { flexDirection: "row", paddingVertical: 5, paddingHorizontal: 5, backgroundColor: "#dcebfa", fontFamily: "Helvetica-Bold", marginBottom: 8 },
  grand: { flexDirection: "row", paddingVertical: 7, paddingHorizontal: 5, backgroundColor: NAVY, color: "#ffffff", fontFamily: "Helvetica-Bold" },
  cell: { paddingRight: 5 },
  pill: { alignSelf: "flex-start", borderRadius: 6, paddingVertical: 1.5, paddingHorizontal: 5, fontSize: 7, fontFamily: "Helvetica-Bold" },
  footer: { position: "absolute", bottom: 18, left: 28, right: 28, flexDirection: "row", justifyContent: "space-between", fontSize: 7, color: "#5b6b69" },
});

function Cells({ values, red }: { values: string[]; red?: boolean }) {
  return values.map((v, i) => (
    <Text key={i} style={[s.cell, { width: WIDTHS[i] }, ...(red && i === 8 ? [{ color: "#b42318" }] : [])]}>
      {v}
    </Text>
  ));
}

function totalValues(label: string, t: Totals, grand: boolean): string[] {
  return [
    label,
    plural(t.learners, "learner"),
    plural(t.courses, "course"),
    "",
    `${percent(t.completeRate)} complete`,
    percent(t.averageProgress === null ? null : t.averageProgress / 100),
    hoursMinutes(t.timeSpent),
    grand ? `${oneDecimal(t.attemptsToComplete)} avg to complete` : plural(t.attempts, "attempt"),
    `${t.overdue} overdue`,
  ];
}

const day = (d: string | null) => (d ? formatDate(d, { day: "2-digit", month: "2-digit", year: "numeric" }) : "");

function Doc({ run, pageEach }: { run: ProgressRun; pageEach: boolean }) {
  const { report } = run;
  const g = report.grand;
  return (
    <Document title={COURSE_PROGRESS_TITLE} author="My Care Academy" creator="My Care Academy">
      <Page size="A4" orientation="landscape" style={s.page}>
        <View style={s.banner}>
          <View style={{ flex: 1, paddingRight: 16 }}>
            <Text style={s.title}>{COURSE_PROGRESS_TITLE}</Text>
            <Text style={s.meta}>Organisations: {run.chosen.map((o) => o.name).join(", ")}</Text>
            <Text style={s.meta}>Users: {usersLabel(run.includeInactive)}</Text>
            <Text style={s.meta}>Run: {formatDateTime(run.runAt)}</Text>
          </View>
          <View style={s.logoBox}>
            {/* eslint-disable-next-line jsx-a11y/alt-text -- react-pdf's Image has no alt */}
            <Image src={CERTIFICATE_LOGO} style={s.logo} />
          </View>
        </View>
        <View style={s.head} fixed>
          <Cells values={HEADS} />
        </View>
        {report.organisations.map((o, n) => (
          <View key={o.id} break={pageEach && n > 0}>
            {o.rows.map((r, i) => (
              <View key={i} style={[s.row, ...(i % 2 ? [{ backgroundColor: "#f5f9f8" }] : [])]} wrap={false}>
                <Cells values={[r.organisation, r.learner, r.course, day(r.assignedOn)]} />
                <View style={{ width: WIDTHS[4] }}>
                  <Text style={[s.pill, STATUS[r.status] ?? STATUS.not_started]}>{statusLabel(r.status)}</Text>
                </View>
                <Text style={[s.cell, { width: WIDTHS[5] }]}>{r.progress === null ? "" : `${r.progress}%`}</Text>
                <Text style={[s.cell, { width: WIDTHS[6] }]}>{r.timeSpent === null ? "" : hoursMinutes(r.timeSpent)}</Text>
                <Text style={[s.cell, { width: WIDTHS[7] }]}>{r.attempts ?? ""}</Text>
                <Text style={[s.cell, { width: WIDTHS[8] }, ...(r.overdue ? [{ color: "#b42318", fontFamily: "Helvetica-Bold" }] : [])]}>{day(r.dueOn)}</Text>
              </View>
            ))}
            <View style={s.total} wrap={false}>
              <Cells values={totalValues(`Total – ${o.name}`, o.totals, false)} red={o.totals.overdue > 0} />
            </View>
          </View>
        ))}
        <View style={s.grand} wrap={false}>
          <Cells values={totalValues("GRAND TOTAL – all selected organisations", g, true)} />
        </View>
        <View style={s.footer} fixed>
          <Text>My Care Academy · {COURSE_PROGRESS_TITLE} · confidential, for platform admins only</Text>
          <Text render={({ pageNumber, totalPages }) => `Page ${pageNumber} of ${totalPages}`} />
        </View>
      </Page>
    </Document>
  );
}

export function renderProgressPdf(run: ProgressRun, opts: { pageEach: boolean }): Promise<Buffer> {
  return renderToBuffer(<Doc run={run} pageEach={opts.pageEach} />);
}
