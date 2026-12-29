-- The size band becomes a number (issue report 105): how many staff the
-- agreed price covers, typed in by the platform admin. Null is "not set".
-- Like the band it replaces, nothing enforces it: no invite is ever blocked,
-- and going past it only marks the company on the platform's own pages.
alter table public.organisations
  add column if not exists staff_allowance integer
    check (staff_allowance is null or staff_allowance between 1 and 100000);

-- Bands with a top become that number. "25+ staff" had none, so it is left
-- not set rather than guessed. size_band itself stays, unused, so the version
-- already live keeps working until the new one replaces it.
update public.organisations
   set staff_allowance = case size_band when 'under_10' then 9 when '10_to_25' then 25 end
 where staff_allowance is null and size_band in ('under_10', '10_to_25');
