-- GHL cancellation form submissions polled by scheduled-ghl-sync (2026-12-07).
-- The GHL workflow only emailed staff and never called /api/ghl-cancellation,
-- so notices now come straight from the form's submissions; this id keeps
-- each submission to one row.
alter table public.cancellations add column if not exists ghl_submission_id text;
create unique index if not exists cancellations_ghl_submission_id_key
  on public.cancellations (ghl_submission_id) where ghl_submission_id is not null;
