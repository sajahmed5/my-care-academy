-- The course timer ran while the course was off screen until 31 Dec 2026, so
-- some learners have days recorded on a 20-minute course (Ammara). Where we
-- put an estimate in time_spent, what was recorded is kept here, and its
-- being there is what marks the time as an estimate on every screen.
alter table public.enrolments
  add column if not exists time_spent_original integer;

comment on column public.enrolments.time_spent_original is
  'Seconds the timer recorded, kept when time_spent was replaced by an estimate. Null: time_spent is as measured.';
