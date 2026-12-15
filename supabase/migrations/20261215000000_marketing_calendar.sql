-- ============================================================================
-- Marketing calendar — campaigns (events, challenges, organic lead pushes,
-- paid ads), replacing Notion's "Marketing / Event Initiatives" database.
--
-- A campaign has a live window (launch_date → end_date) and channel sections
-- (email, paid ads, organic, in studio…) for the plan, key message, budget and
-- creative links that go with it. Its deliverables are ordinary task_templates
-- rows tagged campaign_id (+ campaign_channel), so they land on the
-- assignee's Home checklist like rock tasks do.
--
-- Deadlines work back from the launch: a deliverable stores campaign_anchor
-- ('launch' | 'end') and campaign_offset (days). Moving the campaign's dates
-- moves every open deliverable with it (campaigns_shift_tasks); editing a
-- deliverable's own date re-derives its offset (task_templates_campaign_offset).
-- ============================================================================

-- ── campaigns ───────────────────────────────────────────────────────────────
create table campaigns (
  id               uuid primary key default gen_random_uuid(),
  title            text not null,
  type             text not null default 'event'
                   check (type in ('event','challenge','organic','paid_ads')),
  status           text not null default 'planned'
                   check (status in ('idea','planned','in_production','live','done','on_hold')),
  priority         text check (priority in ('high','medium','low')),
  owner_staff_id   uuid references staff(id) on delete set null,
  launch_date      date,
  end_date         date,
  goal_metric      text check (goal_metric in ('leads','sales','signups','attendees')),
  goal_value       integer check (goal_value is null or goal_value >= 0),
  goal_note        text,
  description      text,
  cover            text,
  rock_id          uuid references rocks(id) on delete set null,
  playbook_page_id uuid references playbook_pages(id) on delete set null,
  template_key     text,
  notion_page_id   text unique,
  created_by       uuid references staff(id) on delete set null default current_staff_id(),
  created_at       timestamptz not null default now(),
  updated_at       timestamptz not null default now(),
  check (end_date is null or launch_date is null or end_date >= launch_date)
);
create index campaigns_launch_idx on campaigns (launch_date);

create function campaigns_touch()
returns trigger
language plpgsql
as $$
begin
  new.updated_at := now();
  return new;
end;
$$;
create trigger campaigns_touch before update on campaigns
  for each row execute function campaigns_touch();

alter table campaigns enable row level security;
create policy "campaigns readable by staff" on campaigns
  for select using (current_staff_id() is not null);
create policy "managers create campaigns" on campaigns
  for insert with check (is_manager());
create policy "managers or owner update campaigns" on campaigns
  for update using (is_manager() or owner_staff_id = current_staff_id())
  with check (is_manager() or owner_staff_id = current_staff_id());
create policy "managers delete campaigns" on campaigns
  for delete using (is_manager());

-- Only managers may hand a campaign to someone else (an owner can edit their
-- campaign, but not give it away).
create function campaigns_guard_owner()
returns trigger
language plpgsql
as $$
begin
  if new.owner_staff_id is distinct from old.owner_staff_id and not is_manager() then
    raise exception 'Only a manager can change a campaign''s owner';
  end if;
  return new;
end;
$$;
create trigger campaigns_guard_owner before update on campaigns
  for each row execute function campaigns_guard_owner();

-- ── campaign_channels ───────────────────────────────────────────────────────
-- One section per channel the campaign uses: plan, key message, budget and
-- creative links ([{label, url}]). Anyone on staff can fill a section in (the
-- person doing the emails or content is often not the campaign owner);
-- adding/removing a channel is the owner's or a manager's call.
create table campaign_channels (
  id          uuid primary key default gen_random_uuid(),
  campaign_id uuid not null references campaigns(id) on delete cascade,
  channel     text not null
              check (channel in ('email','paid_ads','organic','in_studio','sms','partnerships')),
  plan        text,
  message     text,
  budget      numeric(10,2),
  links       jsonb not null default '[]'::jsonb,
  position    integer not null default 0,
  updated_at  timestamptz not null default now(),
  unique (campaign_id, channel)
);

alter table campaign_channels enable row level security;
create policy "campaign channels readable by staff" on campaign_channels
  for select using (current_staff_id() is not null);
create policy "owner or manager adds channels" on campaign_channels
  for insert with check (is_manager() or exists (
    select 1 from campaigns c where c.id = campaign_id and c.owner_staff_id = current_staff_id()));
create policy "staff edit channel plans" on campaign_channels
  for update using (current_staff_id() is not null) with check (current_staff_id() is not null);
create policy "owner or manager removes channels" on campaign_channels
  for delete using (is_manager() or exists (
    select 1 from campaigns c where c.id = campaign_id and c.owner_staff_id = current_staff_id()));

-- ── campaign_notes ──────────────────────────────────────────────────────────
create table campaign_notes (
  id          uuid primary key default gen_random_uuid(),
  campaign_id uuid not null references campaigns(id) on delete cascade,
  staff_id    uuid references staff(id) on delete set null default current_staff_id(),
  body        text not null,
  created_at  timestamptz not null default now()
);
create index campaign_notes_campaign_idx on campaign_notes (campaign_id, created_at desc);

alter table campaign_notes enable row level security;
create policy "campaign notes readable by staff" on campaign_notes
  for select using (current_staff_id() is not null);
create policy "anyone adds own campaign notes" on campaign_notes
  for insert with check (staff_id = current_staff_id());
create policy "author or manager deletes campaign notes" on campaign_notes
  for delete using (is_manager() or staff_id = current_staff_id());

-- ── campaign_templates ──────────────────────────────────────────────────────
-- items: [{label, channel, anchor: 'launch'|'end', offset}] — channel
-- 'planning' is for whole-campaign steps (goal, brief, review).
create table campaign_templates (
  id         uuid primary key default gen_random_uuid(),
  key        text not null unique,
  name       text not null,
  type       text not null check (type in ('event','challenge','organic','paid_ads')),
  live_days  integer not null default 7 check (live_days >= 1),
  channels   text[] not null default '{}',
  items      jsonb not null default '[]'::jsonb,
  position   integer not null default 0,
  created_at timestamptz not null default now()
);

alter table campaign_templates enable row level security;
create policy "campaign templates readable by staff" on campaign_templates
  for select using (current_staff_id() is not null);
create policy "managers manage campaign templates" on campaign_templates
  for all using (is_manager()) with check (is_manager());

-- ── deliverables = task_templates ───────────────────────────────────────────
alter table task_templates
  add column campaign_id      uuid references campaigns(id) on delete cascade,
  add column campaign_channel text
    check (campaign_channel in ('planning','email','paid_ads','organic','in_studio','sms','partnerships')),
  add column campaign_anchor  text check (campaign_anchor in ('launch','end')),
  add column campaign_offset  integer;
create index task_templates_campaign_idx on task_templates (campaign_id) where campaign_id is not null;

-- A deliverable's offset always matches its date, whoever sets the date.
create function task_templates_campaign_offset()
returns trigger
language plpgsql
security definer set search_path = public
as $$
declare
  anchor_date date;
begin
  if new.campaign_id is null or new.campaign_anchor is null or new.due_date is null then
    new.campaign_offset := null;
    return new;
  end if;
  select case when new.campaign_anchor = 'end' then coalesce(c.end_date, c.launch_date) else c.launch_date end
    into anchor_date from campaigns c where c.id = new.campaign_id;
  new.campaign_offset := case when anchor_date is null then null else new.due_date - anchor_date end;
  return new;
end;
$$;
create trigger task_templates_campaign_offset
  before insert or update of due_date, campaign_id, campaign_anchor on task_templates
  for each row execute function task_templates_campaign_offset();

-- Moving a campaign's dates moves its open deliverables. Ticked ones stay put
-- (their completion is keyed by the date they were ticked against).
create function campaigns_shift_tasks()
returns trigger
language plpgsql
security definer set search_path = public
as $$
begin
  if new.launch_date is not distinct from old.launch_date and new.end_date is not distinct from old.end_date then
    return new;
  end if;
  update task_templates t
     set due_date = (case when t.campaign_anchor = 'end' then coalesce(new.end_date, new.launch_date) else new.launch_date end)
                    + t.campaign_offset
   where t.campaign_id = new.id
     and t.campaign_anchor is not null
     and t.campaign_offset is not null
     and (case when t.campaign_anchor = 'end' then coalesce(new.end_date, new.launch_date) else new.launch_date end) is not null
     and not exists (select 1 from task_completions tc where tc.template_id = t.id);
  -- Everything that didn't move (ticked deliverables, ones with no anchor date
  -- until now) gets its offset re-derived against the new dates.
  update task_templates t
     set campaign_anchor = t.campaign_anchor
   where t.campaign_id = new.id and t.campaign_anchor is not null
     and (t.campaign_offset is null or exists (select 1 from task_completions tc where tc.template_id = t.id));
  return new;
end;
$$;
create trigger campaigns_shift_tasks after update of launch_date, end_date on campaigns
  for each row execute function campaigns_shift_tasks();

-- Task RLS: campaign deliverables behave like rock tasks — any staff can add
-- one; owner (creator), assignee or a manager edits/deletes; unassigned ones
-- are communal. Added as separate permissive policies (Postgres ORs them with
-- the existing rock/meeting ones), so no existing policy is dropped or changed.
create policy "anyone adds campaign tasks" on task_templates
  for insert with check (
    meeting_id is null and campaign_id is not null
    and scope = 'individual' and owner_staff_id = current_staff_id());

create policy "campaign tasks readable" on task_templates
  for select using (meeting_id is null and campaign_id is not null);

create policy "campaign task owner, assignee or manager updates" on task_templates
  for update using (
    campaign_id is not null
    and (is_manager() or owner_staff_id = current_staff_id() or assigned_staff_id = current_staff_id()))
  with check (
    campaign_id is not null
    and (is_manager() or owner_staff_id = current_staff_id() or assigned_staff_id = current_staff_id()));

create policy "staff edit unassigned campaign tasks" on task_templates
  for update using (
    campaign_id is not null and assigned_staff_id is null
    and current_staff_id() is not null and (meeting_id is null or can_see_meeting(meeting_id)))
  with check (
    campaign_id is not null
    and current_staff_id() is not null and (meeting_id is null or can_see_meeting(meeting_id)));

create policy "campaign task owner, assignee or manager deletes" on task_templates
  for delete using (
    campaign_id is not null
    and (is_manager() or owner_staff_id = current_staff_id() or assigned_staff_id = current_staff_id()));

-- Assignment notifications name the campaign and link to it.
create or replace function notify_task_assigned()
returns trigger
language plpgsql
security definer set search_path = public
as $$
declare
  actor uuid := current_staff_id();
  where_txt text;
begin
  if new.assigned_staff_id is null or actor is null or new.assigned_staff_id = actor then
    return new;
  end if;
  if tg_op = 'UPDATE' and old.assigned_staff_id is not distinct from new.assigned_staff_id then
    return new;
  end if;

  where_txt := case
    when new.rock_id is not null then 'Rock: ' || coalesce((select title from rocks where id = new.rock_id), 'a rock')
    when new.campaign_id is not null then 'Campaign: ' || coalesce((select title from campaigns where id = new.campaign_id), 'a campaign')
    when new.meeting_id is not null then 'Meeting to-do'
    else null end;

  insert into notifications (recipient_staff_id, kind, title, body, link_tab, link_id, actor_staff_id)
  values (
    new.assigned_staff_id, 'task_assigned',
    staff_first_name(actor) || ' assigned you a task',
    new.label
      || coalesce(' · ' || where_txt, '')
      || coalesce(' · due ' || to_char(new.due_date, 'Dy FMDD Mon'), ''),
    case when new.rock_id is not null then 'rocks'
         when new.campaign_id is not null then 'marketing'
         when new.meeting_id is not null then 'meetings' else 'home' end,
    coalesce(new.rock_id, new.campaign_id),
    actor
  );
  return new;
end;
$$;

-- ── seed templates ──────────────────────────────────────────────────────────
insert into campaign_templates (key, name, type, live_days, channels, position, items) values
('open_week', 'Open Week', 'event', 7, '{email,paid_ads,organic,in_studio}', 1, '[
  {"label":"Lock dates, offer and lead goal","channel":"planning","anchor":"launch","offset":-56},
  {"label":"Write the creative brief (offer, hook, audience)","channel":"planning","anchor":"launch","offset":-49},
  {"label":"Landing page / GHL form and pipeline stage built","channel":"paid_ads","anchor":"launch","offset":-42},
  {"label":"Ad creatives done (images + video)","channel":"paid_ads","anchor":"launch","offset":-35},
  {"label":"Ad copy written and approved","channel":"paid_ads","anchor":"launch","offset":-35},
  {"label":"Write the email sequence (announce, reminder, last chance, follow-up)","channel":"email","anchor":"launch","offset":-35},
  {"label":"Plan organic content (posts, reels, stories)","channel":"organic","anchor":"launch","offset":-28},
  {"label":"Ads live","channel":"paid_ads","anchor":"launch","offset":-28},
  {"label":"Announcement email to members and leads list","channel":"email","anchor":"launch","offset":-28},
  {"label":"Bring-a-friend push: brief coaches, member shout-outs","channel":"in_studio","anchor":"launch","offset":-21},
  {"label":"Staff briefing at team meeting (run sheet, roles)","channel":"in_studio","anchor":"launch","offset":-14},
  {"label":"Signage and printed material ordered","channel":"in_studio","anchor":"launch","offset":-14},
  {"label":"Content schedule locked for launch fortnight","channel":"organic","anchor":"launch","offset":-14},
  {"label":"Reminder email/SMS to registrants","channel":"email","anchor":"launch","offset":-7},
  {"label":"Last-chance email","channel":"email","anchor":"launch","offset":-2},
  {"label":"Studio set up and run sheet printed","channel":"in_studio","anchor":"launch","offset":-1},
  {"label":"Follow-up email/SMS to attendees with the offer","channel":"email","anchor":"end","offset":2},
  {"label":"Review: leads, attendance and sales vs goal","channel":"planning","anchor":"end","offset":7}
]'::jsonb),
('challenge', 'Challenge', 'challenge', 42, '{email,paid_ads,organic,in_studio}', 2, '[
  {"label":"Lock challenge format, dates, price and sign-up goal","channel":"planning","anchor":"launch","offset":-56},
  {"label":"Write the creative brief","channel":"planning","anchor":"launch","offset":-49},
  {"label":"Sales page / GHL form and payment link built","channel":"paid_ads","anchor":"launch","offset":-42},
  {"label":"Ad creatives done","channel":"paid_ads","anchor":"launch","offset":-35},
  {"label":"Ad copy written and approved","channel":"paid_ads","anchor":"launch","offset":-35},
  {"label":"Write the email sequence (launch, early-bird close, doors close, welcome)","channel":"email","anchor":"launch","offset":-35},
  {"label":"Plan organic content (results, testimonials, explainer)","channel":"organic","anchor":"launch","offset":-28},
  {"label":"Ads live","channel":"paid_ads","anchor":"launch","offset":-28},
  {"label":"Launch email (early-bird open)","channel":"email","anchor":"launch","offset":-28},
  {"label":"Early-bird closing email","channel":"email","anchor":"launch","offset":-14},
  {"label":"Staff briefing: structure, check-ins, scoring","channel":"in_studio","anchor":"launch","offset":-14},
  {"label":"Challenge pack, programming and tracking sheet ready","channel":"in_studio","anchor":"launch","offset":-10},
  {"label":"Doors-closing email","channel":"email","anchor":"launch","offset":-3},
  {"label":"Welcome email: what to expect","channel":"email","anchor":"launch","offset":-1},
  {"label":"Kickoff session","channel":"in_studio","anchor":"launch","offset":0},
  {"label":"Mid-challenge member highlights","channel":"organic","anchor":"launch","offset":21},
  {"label":"Final check-ins and results","channel":"in_studio","anchor":"end","offset":0},
  {"label":"Post-challenge offer to roll onto membership","channel":"email","anchor":"end","offset":3},
  {"label":"Review: sign-ups, completion and rollovers vs goal","channel":"planning","anchor":"end","offset":7}
]'::jsonb),
('paid_ads', 'Paid ads campaign', 'paid_ads', 28, '{paid_ads,email,organic}', 3, '[
  {"label":"Pick the offer and angle; set lead goal and budget","channel":"planning","anchor":"launch","offset":-21},
  {"label":"Creative brief","channel":"paid_ads","anchor":"launch","offset":-14},
  {"label":"Creatives done (3+ variations)","channel":"paid_ads","anchor":"launch","offset":-10},
  {"label":"Ad copy written","channel":"paid_ads","anchor":"launch","offset":-10},
  {"label":"Landing page / form and GHL pipeline checked","channel":"paid_ads","anchor":"launch","offset":-7},
  {"label":"Lead nurture emails/SMS set up in GHL","channel":"email","anchor":"launch","offset":-5},
  {"label":"Ads live","channel":"paid_ads","anchor":"launch","offset":0},
  {"label":"First check: cost per lead and lead quality, swap weak creatives","channel":"paid_ads","anchor":"launch","offset":7},
  {"label":"Mid-campaign check","channel":"paid_ads","anchor":"launch","offset":14},
  {"label":"Review: leads, cost per lead and sales vs goal","channel":"planning","anchor":"end","offset":3}
]'::jsonb),
('organic', 'Organic lead push', 'organic', 28, '{organic,email,in_studio}', 4, '[
  {"label":"Pick the theme, call to action and lead goal","channel":"planning","anchor":"launch","offset":-14},
  {"label":"Content plan (posts, reels, stories)","channel":"organic","anchor":"launch","offset":-10},
  {"label":"Film / shoot content","channel":"organic","anchor":"launch","offset":-7},
  {"label":"Captions written and posts scheduled","channel":"organic","anchor":"launch","offset":-3},
  {"label":"Newsletter / email to the list","channel":"email","anchor":"launch","offset":-3},
  {"label":"Brief coaches on the referral / offer ask","channel":"in_studio","anchor":"launch","offset":-3},
  {"label":"Content goes live","channel":"organic","anchor":"launch","offset":0},
  {"label":"Mid-point: what is working, double down","channel":"organic","anchor":"launch","offset":14},
  {"label":"Review: leads vs goal","channel":"planning","anchor":"end","offset":3}
]'::jsonb),
('event', 'Community event', 'event', 1, '{email,organic,in_studio}', 5, '[
  {"label":"Lock date, venue, format and attendance goal","channel":"planning","anchor":"launch","offset":-42},
  {"label":"Event graphic / creative done","channel":"organic","anchor":"launch","offset":-28},
  {"label":"Announce to members (email + app)","channel":"email","anchor":"launch","offset":-28},
  {"label":"Announce on socials","channel":"organic","anchor":"launch","offset":-28},
  {"label":"Sign-up sheet / RSVP form open","channel":"in_studio","anchor":"launch","offset":-21},
  {"label":"Book suppliers (food, gear, prizes)","channel":"in_studio","anchor":"launch","offset":-14},
  {"label":"Reminder email","channel":"email","anchor":"launch","offset":-7},
  {"label":"Staff roles and run sheet","channel":"in_studio","anchor":"launch","offset":-7},
  {"label":"Final reminder","channel":"email","anchor":"launch","offset":-1},
  {"label":"Capture photos and video on the day","channel":"organic","anchor":"launch","offset":0},
  {"label":"Post recap and member highlights","channel":"organic","anchor":"end","offset":2},
  {"label":"Review: attendance vs goal, feedback","channel":"planning","anchor":"end","offset":7}
]'::jsonb);
