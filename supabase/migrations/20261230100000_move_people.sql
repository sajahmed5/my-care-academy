-- ============================================================================
-- Moving carers between the companies of a group (GROUPS.md, 29 Dec 2026)
-- ============================================================================
-- A person belongs to one company, and so does every record about them. A move
-- changes both together, in one transaction: all of it or none of it.
--
-- Every table that names a person is one of three kinds:
--   * training: theirs, and goes with them (moved below);
--   * history: what the old company did or sent, and stays with it;
--   * anything else (supervisions, HR, incidents and so on) is the company's
--     own record of them. Those can't be split from the person, so having one
--     refuses the move. A table added later is of this kind until someone
--     decides otherwise here: it can stop a move, never be left behind by one.
--
-- Both functions are the service role's alone, called by a platform admin's
-- action (app/platform/groups/[id]/move).

create function public.records_that_stop_a_move(p_users uuid[])
returns table (user_id uuid, records text[])
language plpgsql stable security definer set search_path = ''
as $$
declare
  ref record;
  hits uuid[];
  found_users uuid[] := '{}';
  found_records text[] := '{}';
begin
  for ref in
    select k.relname::text as tbl, a.attname::text as col
      from pg_catalog.pg_constraint c
      join pg_catalog.pg_class k on k.oid = c.conrelid
      join pg_catalog.pg_attribute a on a.attrelid = c.conrelid and a.attnum = c.conkey[1]
     where c.contype = 'f'
       and c.confrelid = 'public.users'::regclass
       and c.connamespace = 'public'::regnamespace
       and not (a.attname = 'user_id' and k.relname in (
         -- training, moved by move_people
         'enrolments', 'quiz_attempts', 'certificates', 'content_question_stars',
         'care_cert_observations', 'care_cert_signoffs',
         -- history, stays
         'ai_usage', 'email_log', 'issue_reports', 'policy_reminder_log',
         -- only ever counts for a manager or office worker, who can't be moved
         'company_group_viewers'))
       and not (a.attname = 'actor_id' and k.relname = 'audit_logs')
  loop
    execute format('select array_agg(distinct t.%1$I) from public.%2$I t where t.%1$I = any ($1)', ref.col, ref.tbl)
      into hits using p_users;
    if hits is not null then
      found_users := found_users || hits;
      found_records := found_records || array_fill(ref.tbl, array[cardinality(hits)]);
    end if;
  end loop;
  return query
    select f.u, array_agg(distinct f.r order by f.r)
      from unnest(found_users, found_records) as f(u, r) group by f.u;
end;
$$;

create function public.move_people(p_users uuid[], p_from uuid, p_to uuid, p_actor uuid)
returns integer
language plpgsql security definer set search_path = ''
as $$
declare
  ids uuid[];
  from_group uuid;
  to_org public.organisations;
  from_name text;
  actor_mail text;
begin
  select array_agg(distinct x) into ids from unnest(p_users) x where x is not null;
  if ids is null then raise exception 'Choose at least one carer.' using errcode = 'P0001'; end if;
  if p_from = p_to then raise exception 'Choose two different companies.' using errcode = 'P0001'; end if;

  -- Held to the end, so neither company can leave the group part-way through.
  perform 1 from public.organisations where id in (p_from, p_to) order by id for update;
  select name, group_id into from_name, from_group from public.organisations where id = p_from;
  select * into to_org from public.organisations where id = p_to;
  if from_group is null or to_org.group_id is distinct from from_group then
    raise exception 'Both companies have to be in the same group.' using errcode = 'P0001';
  end if;
  if to_org.status = 'suspended' or to_org.trial_ends_at <= now() then
    raise exception '% is suspended or its trial has ended, so its carers couldn''t get in.', to_org.name using errcode = 'P0001';
  end if;

  -- Holding the people stops any new record naming them until this is done:
  -- saving one has to lock the row it points at.
  perform 1 from public.users where id = any (ids) order by id for update;
  if (select count(*) from public.users where id = any (ids) and organisation_id = p_from and role = 'learner') <> cardinality(ids) then
    raise exception 'Someone you chose isn''t a carer at % any more. Refresh and try again.', from_name using errcode = 'P0001';
  end if;
  if exists (select 1 from public.records_that_stop_a_move(ids)) then
    raise exception 'Someone you chose has other records at %, so they can''t be moved. Refresh to see who.', from_name using errcode = 'P0001';
  end if;
  if exists (
    select 1 from public.users m join public.users t on t.external_ref = m.external_ref
     where m.id = any (ids) and t.organisation_id = p_to
  ) then
    raise exception 'Someone you chose is already at % as the same MyRoster carer.', to_org.name using errcode = 'P0001';
  end if;

  update public.users set organisation_id = p_to where id = any (ids);
  update public.enrolments set organisation_id = p_to where user_id = any (ids);
  update public.quiz_attempts set organisation_id = p_to where user_id = any (ids);
  update public.certificates set organisation_id = p_to where user_id = any (ids);
  update public.content_question_stars set organisation_id = p_to where user_id = any (ids);
  update public.care_cert_observations set organisation_id = p_to where user_id = any (ids);
  update public.care_cert_signoffs set organisation_id = p_to where user_id = any (ids);

  -- In both companies' audit trails, one entry a person.
  select email into actor_mail from public.users where id = p_actor;
  insert into public.audit_logs (organisation_id, actor_id, actor_email, action, entity, entity_id, detail)
  select side.org, p_actor, actor_mail, side.action, 'user', u.id::text,
         jsonb_build_object('name', u.full_name, 'email', u.email, 'from', from_name, 'to', to_org.name)
    from public.users u
   cross join (values (p_from, 'user.moved_out'), (p_to, 'user.moved_in')) as side(org, action)
   where u.id = any (ids);

  return cardinality(ids);
end;
$$;

revoke all on function public.records_that_stop_a_move(uuid[]) from public, anon, authenticated;
revoke all on function public.move_people(uuid[], uuid, uuid, uuid) from public, anon, authenticated;
grant execute on function public.records_that_stop_a_move(uuid[]) to service_role;
grant execute on function public.move_people(uuid[], uuid, uuid, uuid) to service_role;
