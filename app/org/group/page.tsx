import Link from "next/link";
import { AlertTriangle, Award, CheckCircle2, UserRoundX, Users } from "lucide-react";
import { DashboardShell } from "@/components/dashboard-shell";
import { StatTile } from "@/components/learner-ui";
import { Pill } from "@/components/pill";
import { completionLabel, groupTotals } from "@/lib/company-groups";
import { loadGroupCompanies, requireGroupViewer } from "@/lib/company-groups-server";

/** Every company in the group, side by side (GROUPS.md). Read only. */
export default async function GroupPage() {
  const { context, group } = await requireGroupViewer();
  const companies = await loadGroupCompanies(group);
  const all = groupTotals(companies);
  const num = "px-4 py-3 text-right tabular-nums";

  return (
    <DashboardShell title={group.name} context={context}>
      <div className="space-y-6">
        <div className="grid grid-cols-2 gap-4 sm:grid-cols-3 xl:grid-cols-5">
          <StatTile label="Staff" value={all.staff} icon={Users} color="#0284c7" />
          <StatTile label="Assigned training complete" value={completionLabel(all)} icon={CheckCircle2} color="#10b981" hint={`${all.completed} of ${all.assigned} courses`} />
          <StatTile label="Courses overdue" value={all.overdue} icon={AlertTriangle} color="#ef4444" />
          <StatTile label="Certificates expiring" value={all.expiring} icon={Award} color="#f59e0b" hint="Within 60 days, or expired" />
          <StatTile label="Never signed in" value={all.neverSignedIn} icon={UserRoundX} color="#e11d48" />
        </div>

        <div className="overflow-x-auto rounded-2xl border bg-card">
          <table className="w-full min-w-[720px] text-sm">
            <caption className="sr-only">Training in each company in {group.name}</caption>
            <thead>
              <tr className="border-b text-left text-muted-foreground">
                <th scope="col" className="px-4 py-3 font-semibold">Company</th>
                <th scope="col" className="px-4 py-3 text-right font-semibold">Staff</th>
                <th scope="col" className="px-4 py-3 text-right font-semibold">Training complete</th>
                <th scope="col" className="px-4 py-3 text-right font-semibold">Overdue</th>
                <th scope="col" className="px-4 py-3 text-right font-semibold">Expiring</th>
                <th scope="col" className="px-4 py-3 text-right font-semibold">Never signed in</th>
              </tr>
            </thead>
            <tbody>
              {companies.map((c) => (
                <tr key={c.id} className="border-b last:border-0">
                  <th scope="row" className="px-4 py-3 text-left font-semibold">
                    {group.showsNames ? (
                      <Link href={`/org/group/${c.id}`} className="text-primary hover:underline">{c.name}</Link>
                    ) : (
                      c.name
                    )}
                    {c.suspended && <Pill className="ml-2">Suspended</Pill>}
                  </th>
                  <td className={num}>{c.staff}</td>
                  <td className={num}>{completionLabel(c)}</td>
                  <td className={num}>{c.overdue}</td>
                  <td className={num}>{c.expiring}</td>
                  <td className={num}>{c.neverSignedIn}</td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      </div>
    </DashboardShell>
  );
}
