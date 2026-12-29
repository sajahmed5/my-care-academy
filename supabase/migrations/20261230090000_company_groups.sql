-- ============================================================================
-- Company groups (GROUPS.md, 29 Dec 2026)
-- ============================================================================
-- Several companies kept apart but seen in one place: HG Care's regions, or
-- the franchises under one name. Each company stays exactly as it is, with
-- its own staff, managers, package and MyRoster key. A group only adds:
--
--   * which companies belong together (organisations.group_id, one at most);
--   * who may see the group's figures (company_group_viewers);
--   * whether they see staff by name or only totals (shows_names, off until
--     the companies have agreed: a franchise's staff are its own data).
--
-- Nothing here widens any existing policy. A group viewer still reads no
-- other company's rows through the Data API; the group pages read them on
-- the server, after lib/company-groups-server.ts has checked the viewer.
-- Everything is written by a platform admin's action through the service role.

create table public.company_groups (
  id          uuid primary key default gen_random_uuid(),
  name        text not null check (length(btrim(name)) between 1 and 120),
  shows_names boolean not null default false,
  created_at  timestamptz not null default now(),
  updated_at  timestamptz not null default now()
);
comment on table public.company_groups is
  'Companies seen together on one page: regions of one company, or franchises.';
comment on column public.company_groups.shows_names is
  'Whether group viewers see each company''s staff by name, or only its totals.';

create trigger company_groups_set_updated_at
  before update on public.company_groups
  for each row execute function public.set_updated_at();

alter table public.organisations
  add column group_id uuid references public.company_groups (id) on delete set null;
create index organisations_group_id_idx on public.organisations (group_id) where group_id is not null;

create table public.company_group_viewers (
  group_id   uuid not null references public.company_groups (id) on delete cascade,
  user_id    uuid not null references public.users (id) on delete cascade,
  created_at timestamptz not null default now(),
  primary key (group_id, user_id)
);
create index company_group_viewers_user_id_idx on public.company_group_viewers (user_id);
comment on table public.company_group_viewers is
  'Managers and office workers who can open the group''s pages. Only counts while their own company is in the group.';

revoke all on public.company_groups, public.company_group_viewers from anon, authenticated;
grant select, insert, update, delete on public.company_groups, public.company_group_viewers to service_role;
grant select on public.company_groups, public.company_group_viewers to authenticated;

alter table public.company_groups enable row level security;
alter table public.company_group_viewers enable row level security;

create policy company_groups_platform_admin on public.company_groups for select to authenticated
  using ((select public.is_platform_admin()));
create policy company_group_viewers_platform_admin on public.company_group_viewers for select to authenticated
  using ((select public.is_platform_admin()));
