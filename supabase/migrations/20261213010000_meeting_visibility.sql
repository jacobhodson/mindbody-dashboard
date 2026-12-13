-- ============================================================================
-- Who sees each meeting type, and whether it's open right now.
--   audience  'team' = everyone signed in, 'managers' = managers only
--   is_open   false = put away between meetings: hidden from the team (RLS),
--             tucked under "Closed" for managers. Nothing is deleted, and
--             to-dos already assigned stay on people's Home checklists.
-- The Quarterly opens to coaches here. The weekly meetings can't be closed.
-- Replaces the hard-coded "meeting_type = 'team' or is_manager()" checks.
-- ============================================================================

create table meeting_type_settings (
  meeting_type text primary key check (meeting_type in ('team','leadership','monthly','quarterly','planning')),
  audience     text not null default 'managers' check (audience in ('team','managers')),
  is_open      boolean not null default true,
  updated_at   timestamptz not null default now(),
  check (is_open or meeting_type not in ('team','leadership'))
);

insert into meeting_type_settings (meeting_type, audience) values
  ('team', 'team'), ('leadership', 'managers'), ('monthly', 'managers'), ('quarterly', 'team'), ('planning', 'managers');

alter table meeting_type_settings enable row level security;
create policy "meeting settings readable" on meeting_type_settings
  for select using (auth.uid() is not null);
create policy "managers update meeting settings" on meeting_type_settings
  for update using (is_manager()) with check (is_manager());

create function can_see_meeting_type(p_type text)
returns boolean
language sql
security definer set search_path = public
stable
as $$
  select is_manager() or (auth.uid() is not null and exists (
    select 1 from meeting_type_settings
    where meeting_type = p_type and audience = 'team' and is_open
  ));
$$;

create or replace function can_see_meeting(p_meeting_id uuid)
returns boolean
language sql
security definer set search_path = public
stable
as $$
  select exists (
    select 1 from meetings
    where id = p_meeting_id and can_see_meeting_type(meeting_type)
  );
$$;

alter policy "meetings readable by audience" on meetings using (can_see_meeting_type(meeting_type));
alter policy "audience creates meetings" on meetings with check (can_see_meeting_type(meeting_type));
alter policy "audience updates meetings" on meetings
  using (can_see_meeting_type(meeting_type)) with check (can_see_meeting_type(meeting_type));
alter policy "meeting sections readable" on meeting_sections using (can_see_meeting_type(meeting_type));
