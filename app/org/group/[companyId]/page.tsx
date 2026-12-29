import { notFound } from "next/navigation";
import { DashboardShell } from "@/components/dashboard-shell";
import { LearnersTable } from "@/app/org/learners/learners-table";
import { loadGroupStaff, requireGroupViewer } from "@/lib/company-groups-server";

/** One company's staff and their training, read only (GROUPS.md). */
export default async function GroupCompanyPage({ params }: { params: Promise<{ companyId: string }> }) {
  const { context, group } = await requireGroupViewer();
  const company = await loadGroupStaff(group, (await params).companyId);
  if (!company) notFound();
  return (
    <DashboardShell title={company.name} context={context} back={{ href: "/org/group", label: group.name }}>
      {company.rows.length > 0 ? (
        <LearnersTable rows={company.rows} readOnly />
      ) : (
        <p className="rounded-2xl border bg-card p-6 text-center text-sm text-muted-foreground">No staff yet.</p>
      )}
    </DashboardShell>
  );
}
