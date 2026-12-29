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

## Moving carers

Companies → Groups → Move carers, platform admins only, between two companies in the same
group. The database does it (`move_people`, migration `20261230100000`), all or nothing.

- **Goes with them:** their login, MyRoster link, courses with progress and due dates, quiz
  attempts, stars, certificates and Care Certificate records. A certificate's PDF stays as
  it was issued.
- **Stays behind:** the old company's history: emails sent, AI use, problem reports and its
  audit trail. Both companies' trails record the move.
- **Stops the move:** any other record naming them, such as a supervision or an HR case. It
  belongs to that company and would be left without a name. A new table that names a person
  stops moves too, until `records_that_stop_a_move` is told otherwise.
- **Managers and office workers can't be moved.** Their access is to a company.
- **Someone signed in** stays signed in: `assertActiveMember` sees their row has changed
  company and `/auth/moved` refreshes the session.
- **MyRoster** looks people up inside the company its key belongs to. Moving a carer out of
  the company MyRoster is linked to takes their training out of MyRoster until it can hold
  a key for each company. Don't move HG Care's carers before then.

Not built: changing anything in another company from the group, and one bill for a group.
