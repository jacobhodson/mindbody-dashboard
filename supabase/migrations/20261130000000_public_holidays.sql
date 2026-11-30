-- Public holidays (HR → Leave Planner). Everyone reads; managers add/edit/remove.
-- Shown across the planner views and excluded from a request's auto "work days".
create table if not exists public.public_holidays (
  id          uuid primary key default gen_random_uuid(),
  holiday_date date not null,
  name        text not null,
  region      text not null default 'NSW',
  created_at  timestamptz not null default now(),
  created_by  uuid references public.staff(id) on delete set null,
  unique (holiday_date, region)
);

alter table public.public_holidays enable row level security;

drop policy if exists public_holidays_read on public.public_holidays;
create policy public_holidays_read on public.public_holidays
  for select to authenticated using (true);

drop policy if exists public_holidays_manager_write on public.public_holidays;
create policy public_holidays_manager_write on public.public_holidays
  for all to authenticated using (public.is_manager()) with check (public.is_manager());

-- NSW 2026 & 2027 (incl. the additional Anzac Mondays declared for 2026/27).
-- The August Bank Holiday is left out — it only applies to banks.
insert into public.public_holidays (holiday_date, name) values
  ('2026-01-01', 'New Year''s Day'),
  ('2026-01-26', 'Australia Day'),
  ('2026-04-03', 'Good Friday'),
  ('2026-04-04', 'Easter Saturday'),
  ('2026-04-05', 'Easter Sunday'),
  ('2026-04-06', 'Easter Monday'),
  ('2026-04-25', 'Anzac Day'),
  ('2026-04-27', 'Anzac Day (additional day)'),
  ('2026-06-08', 'King''s Birthday'),
  ('2026-10-05', 'Labour Day'),
  ('2026-12-25', 'Christmas Day'),
  ('2026-12-26', 'Boxing Day'),
  ('2026-12-28', 'Boxing Day (additional day)'),
  ('2027-01-01', 'New Year''s Day'),
  ('2027-01-26', 'Australia Day'),
  ('2027-03-26', 'Good Friday'),
  ('2027-03-27', 'Easter Saturday'),
  ('2027-03-28', 'Easter Sunday'),
  ('2027-03-29', 'Easter Monday'),
  ('2027-04-25', 'Anzac Day'),
  ('2027-04-26', 'Anzac Day (additional day)'),
  ('2027-06-14', 'King''s Birthday'),
  ('2027-10-04', 'Labour Day'),
  ('2027-12-25', 'Christmas Day'),
  ('2027-12-26', 'Boxing Day'),
  ('2027-12-27', 'Christmas Day (additional day)'),
  ('2027-12-28', 'Boxing Day (additional day)')
on conflict (holiday_date, region) do nothing;
