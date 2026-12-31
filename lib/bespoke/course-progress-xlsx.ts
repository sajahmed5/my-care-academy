import { formatDate, formatDateTime } from "@/lib/dates";
import { COURSE_PROGRESS_TITLE, statusLabel, usersLabel, type Totals } from "./course-progress";
import type { ProgressRun } from "./course-progress-load";
import { buildXlsx, excelDate, type StyledCell, type XlsxCell, type XlsxSheet } from "./xlsx-write";

/**
 * The Learner Course Progress Report as Excel: one sheet, the totals as rows
 * under each organisation (the spec's "not separate text boxes"). Every
 * figure is a real number wearing its words ("12 learners" is 12), so the
 * sheet still sorts, filters and adds up.
 */

const NAVY = "FF123B4A";
const BLUE = "FFDCEBFA";
const GREEN = "FF047857";
const RED = "FFB42318";

/** Fonts, by position in the stylesheet below. */
const FONT = { plain: 0, bold: 1, title: 2, white: 3, green: 4, red: 5, muted: 6, boldRed: 7, amber: 8 } as const;
const FILL = { none: 0, navy: 2, blue: 3, stripe: 4 } as const;
const FORMATS = [
  "General",
  "dd/mm/yyyy",
  "0%",
  "[h]:mm",
  '[h]:mm" est."',
  '#,##0" learners"',
  '#,##0" courses"',
  '0%" complete"',
  '#,##0" attempts"',
  '0.0" avg to complete"',
  '#,##0" overdue"',
] as const;
type Format = (typeof FORMATS)[number];

interface Look {
  font: number;
  fill: number;
  format: Format;
  border: boolean;
}

/** Collects the formats a workbook uses, after the three every workbook has. */
class Looks {
  private looks: Look[] = [];

  cell(value: string | number | null, look: Partial<Look> = {}): StyledCell {
    const full: Look = { font: FONT.plain, fill: FILL.none, format: "General", border: true, ...look };
    const key = JSON.stringify(full);
    let i = this.looks.findIndex((l) => JSON.stringify(l) === key);
    if (i < 0) i = this.looks.push(full) - 1;
    return { styled: i + 3, value };
  }

  stylesheet(): string {
    const numFmts = FORMATS.map((f, i) => `<numFmt numFmtId="${170 + i}" formatCode="${f.replace(/&/g, "&amp;").replace(/"/g, "&quot;")}"/>`).join("");
    const font = (color: string | null, bold: boolean, size = 10) =>
      `<font>${bold ? "<b/>" : ""}<sz val="${size}"/>${color ? `<color rgb="${color}"/>` : ""}<name val="Arial"/></font>`;
    const fonts = [
      font(null, false),
      font(null, true),
      font(NAVY, true, 16),
      font("FFFFFFFF", true),
      font(GREEN, true),
      font(RED, false),
      font("FF5B6B69", false),
      font(RED, true),
      font("FF92400E", false),
    ];
    const solid = (c: string) => `<fill><patternFill patternType="solid"><fgColor rgb="${c}"/><bgColor indexed="64"/></patternFill></fill>`;
    const fills = [
      '<fill><patternFill patternType="none"/></fill>',
      '<fill><patternFill patternType="gray125"/></fill>',
      solid(NAVY),
      solid(BLUE),
      solid("FFF5F9F8"),
    ];
    const base = [
      '<xf numFmtId="0" fontId="0" fillId="0" borderId="0" xfId="0"/>',
      '<xf numFmtId="0" fontId="1" fillId="0" borderId="0" xfId="0" applyFont="1"/>',
      '<xf numFmtId="14" fontId="0" fillId="0" borderId="0" xfId="0" applyNumberFormat="1"/>',
    ];
    const xfs = [
      ...base,
      ...this.looks.map(
        (l) =>
          `<xf numFmtId="${l.format === "General" ? 0 : 170 + FORMATS.indexOf(l.format)}" fontId="${l.font}" fillId="${l.fill}" borderId="${l.border ? 1 : 0}" xfId="0" applyNumberFormat="1" applyFont="1" applyFill="1" applyBorder="1" applyAlignment="1"><alignment horizontal="left" vertical="center"/></xf>`,
      ),
    ];
    return `<?xml version="1.0" encoding="UTF-8" standalone="yes"?>
<styleSheet xmlns="http://schemas.openxmlformats.org/spreadsheetml/2006/main">
<numFmts count="${FORMATS.length}">${numFmts}</numFmts>
<fonts count="${fonts.length}">${fonts.join("")}</fonts>
<fills count="${fills.length}">${fills.join("")}</fills>
<borders count="2"><border><left/><right/><top/><bottom/><diagonal/></border><border><left/><right/><top/><bottom style="thin"><color rgb="FFE1E9E7"/></bottom><diagonal/></border></borders>
<cellStyleXfs count="1"><xf numFmtId="0" fontId="0" fillId="0" borderId="0"/></cellStyleXfs>
<cellXfs count="${xfs.length}">${xfs.join("")}</cellXfs>
</styleSheet>`;
  }
}

export const PROGRESS_COLUMNS = ["Organisation", "Learner", "Course", "Assigned", "Status", "Progress", "Time spent", "Attempts", "Due date"];
/** Title, what was chosen, who, when, a gap, then the headings. */
const HEADER_ROW = 6;

export function progressSheet(run: ProgressRun, looks = new Looks()): { sheet: XlsxSheet; stylesXml: string } {
  const { report } = run;
  const head = (v: string) => looks.cell(v, { font: FONT.white, fill: FILL.navy });
  const plain = (v: string, font: number = FONT.muted) => looks.cell(v, { font, border: false });

  const totalRow = (label: string, t: Totals, grand: boolean): XlsxCell[] => {
    const look = { font: grand ? FONT.white : FONT.bold, fill: grand ? FILL.navy : FILL.blue };
    const c = (v: string | number | null, format: Format = "General") => looks.cell(v, { ...look, format });
    return [
      c(label),
      c(t.learners, '#,##0" learners"'),
      c(t.courses, '#,##0" courses"'),
      c(null),
      c(t.completeRate, '0%" complete"'),
      c(t.averageProgress === null ? null : t.averageProgress / 100, "0%"),
      c(t.timeSpent / 86_400, "[h]:mm"),
      grand ? c(t.attemptsToComplete, '0.0" avg to complete"') : c(t.attempts, '#,##0" attempts"'),
      looks.cell(t.overdue, { ...look, font: t.overdue > 0 && !grand ? FONT.boldRed : look.font, format: '#,##0" overdue"' }),
    ];
  };

  const body = report.organisations.flatMap((o) => [
    ...o.rows.map((r, i): XlsxCell[] => {
      const fill = i % 2 ? FILL.stripe : FILL.none;
      const c = (v: string | number | null, format: Format = "General", font: number = FONT.plain) => looks.cell(v, { fill, format, font });
      const statusFont = { completed: FONT.green, in_progress: FONT.amber, expired: FONT.red }[r.status] ?? FONT.muted;
      return [
        c(r.organisation),
        c(r.learner),
        c(r.course),
        c(r.assignedOn && excelDate(r.assignedOn), "dd/mm/yyyy"),
        c(statusLabel(r.status), "General", statusFont),
        c(r.progress === null ? null : r.progress / 100, "0%"),
        r.timeEstimated && !r.timeSpent
          ? c("not known")
          : c(r.timeSpent === null ? null : r.timeSpent / 86_400, r.timeEstimated ? '[h]:mm" est."' : "[h]:mm"),
        c(r.attempts),
        c(r.dueOn && excelDate(r.dueOn), "dd/mm/yyyy", r.overdue ? FONT.boldRed : FONT.plain),
      ];
    }),
    totalRow(`Total – ${o.name}`, o.totals, false),
  ]);

  const rows: XlsxCell[][] = [
    [looks.cell(COURSE_PROGRESS_TITLE, { font: FONT.title, border: false })],
    [plain(`Organisations: ${run.chosen.map((o) => o.name).join(", ")}`)],
    [plain(`Users: ${usersLabel(run.includeInactive)}`)],
    [plain(`Run: ${formatDateTime(run.runAt)}. Overdue is counted at ${formatDate(run.runAt)}.`)],
    [],
    PROGRESS_COLUMNS.map(head),
    ...body,
    totalRow("GRAND TOTAL – all selected organisations", report.grand, true),
  ];
  return {
    sheet: { name: "Course progress", rows, headerRows: HEADER_ROW, widths: [42, 28, 44, 13, 16, 11, 12, 22, 14], landscape: true },
    stylesXml: looks.stylesheet(),
  };
}

export function renderProgressXlsx(run: ProgressRun): Promise<Uint8Array> {
  const { sheet, stylesXml } = progressSheet(run);
  return buildXlsx([sheet], stylesXml);
}
