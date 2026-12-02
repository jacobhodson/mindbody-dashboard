-- ============================================================================
-- Per-person LER colour targets (Team tab). No row = the default bands in
-- src/utils/teamMetrics.js (green from 3x, orange from 2.5x, red below).
--
-- Its own table rather than columns on `staff`: every signed-in coach can
-- read `staff`, and LER is manager-only.
-- ============================================================================

create table staff_ler_targets (
  staff_id   uuid primary key references staff(id) on delete cascade,
  green_at   numeric not null,
  orange_at  numeric not null,
  updated_by uuid references staff(id) on delete set null,
  updated_at timestamptz not null default now(),
  check (orange_at > 0 and orange_at < green_at)
);

alter table staff_ler_targets enable row level security;
create policy "ler targets manager only" on staff_ler_targets
  for all using (is_manager()) with check (is_manager());
