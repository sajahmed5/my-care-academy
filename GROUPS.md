# Company groups

Several companies kept apart but seen in one place (Saj, 29 Dec 2026). The first use is HG
Care's regions, each its own company here; the same thing serves a franchise, one company
per franchisee.

- **A company stays a company.** Its staff, managers, package, bill and MyRoster key are
  untouched by being in a group. A company is in one group at most.
- **Who sees the group** is a list of managers and office workers, set by a platform admin at
  Companies → Groups. It only counts while their own company is in the group. A franchise's
  head office is itself a company in the group.
- **What they see** is Group in the menu (`/org/group`): each company's training side by
  side. With "Show staff by name" on, a company's name opens its staff list, read only.
  It starts off, because a franchisee's staff are its own data.
- **No existing policy is widened.** Group pages read on the server with the service role,
  and `requireGroupViewer()` in `lib/company-groups-server.ts` is the only way in. Every
  read takes its companies from the group that returned, never from the address.

Not built: moving a person between companies with their records, changing anything in
another company from the group, and one bill for a group.
