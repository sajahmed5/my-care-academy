import { NextResponse, type NextRequest } from "next/server";
import { requireRole } from "@/lib/auth";
import { createClient } from "@/lib/supabase/server";
import { COURSE_PROGRESS_TITLE, readChoice } from "@/lib/bespoke/course-progress";
import { progressOrganisations, runCourseProgress } from "@/lib/bespoke/course-progress-load";
import { renderProgressPdf } from "@/lib/bespoke/course-progress-pdf";
import { renderProgressXlsx } from "@/lib/bespoke/course-progress-xlsx";
import { reportFilename } from "@/lib/bespoke/excel";
import { fileResponse } from "@/lib/bespoke/render";
import { ukToday } from "@/lib/bespoke/working-days";

export const dynamic = "force-dynamic";
export const maxDuration = 60;

/** The Learner Course Progress Report as Excel or a PDF, run now with the same choices as the page. */
export async function GET(req: NextRequest) {
  await requireRole("platform_admin");
  const q = req.nextUrl.searchParams;
  const db = await createClient();
  const run = await runCourseProgress(
    db,
    await progressOrganisations(db),
    readChoice({ org: q.getAll("org"), inactive: q.getAll("inactive") }),
  );
  if (!run) return new NextResponse("Choose at least one organisation.", { status: 400 });
  const today = ukToday(run.runAt);
  if (q.get("format") === "xlsx") {
    return fileResponse({
      body: await renderProgressXlsx(run),
      contentType: "application/vnd.openxmlformats-officedocument.spreadsheetml.sheet",
      filename: reportFilename(COURSE_PROGRESS_TITLE, today, "xlsx"),
    });
  }
  return fileResponse({
    body: new Uint8Array(await renderProgressPdf(run, { pageEach: q.get("pages") === "each" })),
    contentType: "application/pdf",
    filename: reportFilename(COURSE_PROGRESS_TITLE, today, "pdf"),
  });
}
