-- ============================================================================
-- Quarterly Team Meeting — a fifth meeting type, 'quarterly', keyed by the
-- first day of the quarter being reviewed (Q4 2026 = 2026-10-01) and managers
-- only, like every type except 'team' (no policy changes).
--
-- The agenda is the standing template; anything that belongs to one quarter
-- (survey results, scorecard numbers, the year's calendar) is seeded into that
-- quarter's meeting instead, so the next one starts clean. Text in a quarterly
-- section can use {this quarter}, {next quarter}, {next quarter end} and
-- {plan year} — see fillTokens() in meetingAgendas.js.
--
-- planning_block config gains (all editable in build mode, BlockEditor.jsx):
--   tables[].rows[].key   stable key for a fixed row (default 'r<index>')
--   tables[].carry, lists[].carry   offer to copy the previous meeting's entries
--   tables[].view 'calendar'        draw the rows as a year calendar
--   rocks.suggestions ['Title | Owner'], rocks.details (extra columns);
--   rocks.due blank = end of the next quarter
--
-- edit_meeting_section(): an edit applies from the given period on. If earlier
-- meetings used the section, the old wording is kept for them as its own row,
-- which is why (meeting_type, key) is now unique per active_from.
-- ============================================================================

alter table meetings drop constraint meetings_meeting_type_check;
alter table meetings add constraint meetings_meeting_type_check
  check (meeting_type in ('team','leadership','monthly','quarterly','planning'));

alter table meeting_sections drop constraint meeting_sections_meeting_type_check;
alter table meeting_sections add constraint meeting_sections_meeting_type_check
  check (meeting_type in ('team','leadership','monthly','quarterly','planning'));

alter table meeting_sections drop constraint meeting_sections_meeting_type_key_key;
alter table meeting_sections add constraint meeting_sections_type_key_from_key
  unique nulls not distinct (meeting_type, key, active_from);

alter table rocks add column linked_priority text;
alter table rocks add column measure_of_done text;

create function edit_meeting_section(p_id uuid, p_from date, p_patch jsonb)
returns void
language plpgsql
security invoker set search_path = public
as $$
declare
  s meeting_sections;
  n meeting_sections;
begin
  select * into s from meeting_sections where id = p_id;
  if not found then raise exception 'That section no longer exists — reload the page.'; end if;

  n := s;
  if p_patch ? 'title'   then n.title   := p_patch->>'title'; end if;
  if p_patch ? 'hint'    then n.hint    := p_patch->>'hint'; end if;
  if p_patch ? 'minutes' then n.minutes := (p_patch->>'minutes')::int; end if;
  if p_patch ? 'config'  then n.config  := coalesce(p_patch->'config', '{}'::jsonb); end if;

  if (s.active_from is null or s.active_from < p_from) and exists (
    select 1 from meetings m
    where m.meeting_type = s.meeting_type and m.meeting_date < p_from
      and (s.active_from is null or m.meeting_date >= s.active_from)
  ) then
    update meeting_sections set active_until = p_from where id = p_id;
    if not found then raise exception 'Only managers can edit the agenda.'; end if;
    n.id := gen_random_uuid();
    n.active_from := p_from;
    n.created_at := now();
    insert into meeting_sections select n.*;
  else
    update meeting_sections
      set title = n.title, hint = n.hint, minutes = n.minutes, config = n.config
      where id = p_id;
    if not found then raise exception 'Only managers can edit the agenda.'; end if;
  end if;
end;
$$;

-- ── The agenda (standing template) ──────────────────────────────────────────
insert into meeting_sections (meeting_type, key, title, kind, hint, minutes, config, sort_order) values
('quarterly', 'details', 'Meeting details', 'planning_block',
 'We close out {this quarter}, check the scorecard, walk the {plan year} events and program plans, and leave with {next quarter} rocks and owners.', null,
 '{"unnumbered": true, "tables": [{"key": "details", "title": "Details",
     "columns": [{"key": "item", "label": "Item", "fixed": true}, {"key": "detail", "label": "Detail"}],
     "rows": [{"key": "r0", "label": "Date"}, {"key": "r1", "label": "Time"}, {"key": "r2", "label": "Facilitator"}, {"key": "r3", "label": "Notes"},
              {"key": "r4", "label": "Attending", "values": {"detail": "GM, Lead Coaches, founders"}}]}]}', 0),

('quarterly', 'segue', '🧠 Segue (personal + professional wins)', 'planning_block', null, 10,
 '{"tables": [
    {"key": "personal", "title": "Personal wins", "add_rows": true, "rows": [{"key": "r0"}, {"key": "r1"}, {"key": "r2"}],
     "columns": [{"key": "name", "label": "Name", "type": "person"}, {"key": "win", "label": "Win"}]},
    {"key": "professional", "title": "Professional wins", "add_rows": true, "rows": [{"key": "r0"}, {"key": "r1"}, {"key": "r2"}],
     "columns": [{"key": "name", "label": "Name", "type": "person"}, {"key": "win", "label": "Win"}]}]}', 1),

('quarterly', 'review', '🎯 {this quarter} review', 'planning_block', 'Go category by category.', 20,
 '{"tables": [
    {"key": "categories", "title": "What went well / lessons learned", "add_rows": true,
     "columns": [{"key": "category", "label": "Category", "fixed": true}, {"key": "well", "label": "🏆 What went well"}, {"key": "lessons", "label": "🫣 Lessons learned"}],
     "rows": [{"key": "r0", "label": "Group programming"}, {"key": "r1", "label": "Events"}, {"key": "r2", "label": "Community"}, {"key": "r3", "label": "Nurture / retention"},
              {"key": "r4", "label": "PT"}, {"key": "r5", "label": "Systems / operations"}, {"key": "r6", "label": "Content"}, {"key": "r7", "label": "Sales"}]},
    {"key": "survey", "title": "🗣️ Team survey results", "add_rows": true,
     "columns": [{"key": "area", "label": "Area"}, {"key": "said", "label": "What the team said"}]}],
   "lists": [{"key": "themes", "title": "Survey: top themes"}, {"key": "flagged", "title": "Already flagged"}]}', 2),

('quarterly', 'scorecard', '📊 Scorecard review', 'planning_block', 'Anything off track goes to IDS: identify the real issue, discuss, solve with an owner.', 15,
 '{"tables": [
    {"key": "measures", "title": "Scorecard", "add_rows": true,
     "columns": [{"key": "measure", "label": "Measure", "fixed": true}, {"key": "target", "label": "{this quarter} target"}, {"key": "actual", "label": "{this quarter} actual"},
                 {"key": "track", "label": "On track?", "type": "select", "options": ["On track", "Off track"]}, {"key": "next", "label": "{next quarter} target"}],
     "rows": [{"key": "r0", "label": "Leads"}, {"key": "r1", "label": "Sales"}, {"key": "r2", "label": "Rollovers"}, {"key": "r3", "label": "Average attendance per week"}, {"key": "r4", "label": "Churn (monthly av.)"}]},
    {"key": "off_track", "title": "Off-track metrics", "add_rows": true, "rows": [{"key": "r0"}, {"key": "r1"}],
     "columns": [{"key": "metric", "label": "Metric"}, {"key": "issue", "label": "Issue"}, {"key": "solve", "label": "Solve"}, {"key": "owner", "label": "Owner", "type": "person"}, {"key": "due", "label": "Due", "type": "date"}]}]}', 3),

('quarterly', 'events', '📅 {plan year} events overview', 'planning_block',
 'Main events are locked into the calendar; everything else is added ad hoc depending on capacity, availability and what''s trending. Plan around school holidays, long weekends and NS Games. The calendar also drives the content plan.', 20,
 '{"tables": [
    {"key": "calendar", "title": "{plan year} calendar", "view": "calendar", "year": "{plan year}", "add_rows": true, "carry": true,
     "columns": [{"key": "item", "label": "What"}, {"key": "type", "label": "Type", "type": "select", "options": ["Training block", "Program", "In-house event", "Fundraiser", "External event"]},
                 {"key": "start", "label": "Date / starts", "type": "date"}, {"key": "end", "label": "Ends", "type": "date"},
                 {"key": "month", "label": "Month (if date TBC)", "type": "select", "options": ["Jan", "Feb", "Mar", "Apr", "May", "Jun", "Jul", "Aug", "Sep", "Oct", "Nov", "Dec"]},
                 {"key": "detail", "label": "Detail"}]},
    {"key": "projects", "title": "Project management — programs and in-house events", "add_rows": true, "carry": true,
     "hint": "One owner per project; GM plans and delegates, the team delivers. Review status at the weekly meeting; anything stuck goes to IDS.",
     "columns": [{"key": "project", "label": "Project"}, {"key": "type", "label": "Type", "type": "select", "options": ["Program", "Fundraiser", "In-house event"]},
                 {"key": "dates", "label": "Date(s)"}, {"key": "owner", "label": "Owner", "type": "person"}, {"key": "support", "label": "Support"},
                 {"key": "planning", "label": "Planning starts"}, {"key": "promo", "label": "Promo / sales opens"}, {"key": "content", "label": "Content plan"},
                 {"key": "status", "label": "Status", "type": "select", "options": ["Not started", "In progress", "Done"]}, {"key": "debrief", "label": "Debrief notes"}]}],
   "lists": [{"key": "main", "title": "Main events raised at the planning day", "carry": true}, {"key": "ideas", "title": "Ad hoc ideas pool (pull in when capacity allows)", "carry": true}]}', 4),

('quarterly', 'program', '🏋️ {plan year} program overview', 'planning_block',
 'Slightly shorter blocks, set around school holidays, long weekends and events so we stop extending or shifting them mid-year. Every session has to work for 24, including the 5:30am class.', 20,
 '{"tables": [{"key": "blocks", "title": "Training blocks", "add_rows": true, "carry": true,
     "columns": [{"key": "block", "label": "Block"}, {"key": "dates", "label": "Dates"}, {"key": "focus", "label": "Phase / focus"}, {"key": "testing", "label": "Testing or benchmark day"},
                 {"key": "around", "label": "Events / programs / holidays it runs around"}, {"key": "classes", "label": "Specialist classes"}]}],
   "lists": [{"key": "address", "title": "From the team survey to address"}]}', 5),

('quarterly', 'rocks', '🪨 {next quarter} rocks', 'planning_block',
 '3–7 rocks for the team, each done by {next quarter end}, one owner each, linked to a {plan year} priority from the planning day. These are real rocks — they show in the Rocks tab straight away.', 20,
 '{"rocks": {"due": "", "details": true, "suggestions": ["PT onboarding & retention makeover | Claire", "Group Onboarding Implementation", "Lead coach role/workflow"]}}', 6),

('quarterly', 'opportunities', '💡 Opportunities — {next quarter} brainstorm', 'planning_block',
 'Brain-dump first, then sort into categories. Anything we act on becomes a rock or a to-do; the rest goes to the parking lot.', 15,
 '{"tables": [{"key": "ideas", "title": "Ideas", "add_rows": true,
     "columns": [{"key": "category", "label": "Category", "fixed": true}, {"key": "ideas", "label": "Ideas"}, {"key": "next", "label": "Next step / owner"}],
     "rows": [{"key": "r0", "label": "Content"}, {"key": "r1", "label": "Sales"}, {"key": "r2", "label": "Events & community"}, {"key": "r3", "label": "Group programming"},
              {"key": "r4", "label": "PT"}, {"key": "r5", "label": "Nurture / retention"}, {"key": "r6", "label": "Systems / operations"}, {"key": "r7", "label": "Partnerships"}]}],
   "lists": [{"key": "parking", "title": "Parking lot", "carry": true}],
   "todos": {"label": "Add to-do"}}', 7);

-- ── This quarter's content (Q4 2026 review & Q1 2027 plan) ──────────────────
insert into meetings (meeting_type, meeting_date) values ('quarterly', '2026-10-01')
on conflict (meeting_type, meeting_date) do nothing;

insert into meeting_items (meeting_id, section, staff_id, body, created_at)
select m.id, v.section, null, v.body, now() + v.n * interval '1 millisecond'
from meetings m, (values
  (1, 'review:themes', 'Three responses, all Lead Coaches (30 Nov). Systems and SOPs rated 3, 4 and 4 out of 5.'),
  (2, 'review:themes', '**Saturdays need a decision.** Raised in four answers: drop Super Saturdays (not bringing new people in), members dislike Saturday running, clean up and agree the Saturday format, and ideas for monthly Saturday community days and testing days.'),
  (3, 'review:themes', '**Community events drive both growth and retention.** Open events and fundraisers instead of open weeks, more to look forward to, more celebration of members.'),
  (4, 'review:themes', '**Clearer roles and simpler systems.** Clearer team roles and more coach crossover; onboarding admin and Mindbody setup are where things break; too many links, wanted all in one place.'),
  (5, 'review:flagged', 'Win: hitting attendance and member targets'),
  (6, 'review:flagged', 'Lessons: Saturdays, onboarding admin and too many links'),
  (7, 'events:main', 'Mo''s Bros, Strong in Pink (and Teal), Burgs & Barbells, Strongmile, birthday event and kids'' movie, Elevate'),
  (8, 'events:main', '**Still to decide:** Women''s Wellness as a series, Super Saturdays (dropping?), a monthly Saturday community/fundraiser day'),
  (9, 'events:ideas', 'Hyrox sim'), (10, 'events:ideas', 'Running clinic'), (11, 'events:ideas', '5k/10k test days'), (12, 'events:ideas', 'Glute series'),
  (13, 'events:ideas', 'Olympic lifting series before Strongmile'), (14, 'events:ideas', 'Kids and parents day'),
  (15, 'events:ideas', 'Retreat attached to a marathon weekend'), (16, 'events:ideas', 'Member networking or education night'),
  (17, 'program:address', 'Agree the Saturday format'), (18, 'program:address', 'Refresh block names and add variety (e.g. team erg efforts)'),
  (19, 'program:address', 'Shorter warm-ups with time for established lifters to prep'), (20, 'program:address', 'More options for knee and shoulder issues'),
  (21, 'program:address', 'Built-in Friday or Saturday testing days'), (22, 'program:address', 'More focus on tracking and progress')
) as v(n, section, body)
where m.meeting_type = 'quarterly' and m.meeting_date = '2026-10-01';

insert into meeting_table_rows (meeting_id, section, row_key, sort_order, cells, updated_by)
select m.id, v.section, coalesce(v.row_key, gen_random_uuid()::text), v.n, v.cells::jsonb, null
from meetings m, (values
  (0, 'scorecard:measures', 'r0', '{"target": "205", "actual": "129"}'),
  (1, 'scorecard:measures', 'r1', '{"target": "45 (22% conversion)", "actual": "45 (35% conversion)"}'),
  (2, 'scorecard:measures', 'r2', '{"target": "67%", "actual": "69%"}'),
  (3, 'scorecard:measures', 'r3', '{"target": "350", "actual": "360"}'),
  (4, 'scorecard:measures', 'r4', '{"target": "<2%", "actual": "2%"}'),

  (1000, 'review:survey', null, '{"area": "2026 wins", "said": "Hit attendance and member-count targets; clearer on who we serve and marketing to them; Claire stepping into management so the founders have more time"}'),
  (1001, 'review:survey', null, '{"area": "Change for 2027", "said": "Clearer roles and better collaboration; how we run and measure community events; start upgrading the gym"}'),
  (1002, 'review:survey', null, '{"area": "Growth", "said": "Partnerships (e.g. physio clinics); challenges and events (fat loss, Strongmile, Hyrox sim, women''s events); open events and fundraisers in place of open weeks"}'),
  (1003, 'review:survey', null, '{"area": "Team & workflows", "said": "Post-onboarding admin and setup; onboarding needs more tech/AI and more reps; one place for links and info"}'),
  (1004, 'review:survey', null, '{"area": "Events — keep", "said": "Mo''s Bros, Strong in Pink and charity events (add Teal), Burgs & Barbells, birthday event and kids'' movie, Elevate"}'),
  (1005, 'review:survey', null, '{"area": "Events — evolve or drop", "said": "Strongmile (less input for the return); Women''s Wellness (rebrand as a series); Super Saturdays"}'),
  (1006, 'review:survey', null, '{"area": "Events — new ideas", "said": "Monthly Saturday community/fundraiser day; Hyrox sim or endurance challenge; running clinic; 5k/10k test days; glute series; Olympic lifting series before Strongmile; kids and parents day; marathon-weekend retreat; member networking night"}'),
  (1007, 'review:survey', null, '{"area": "Programming — members love", "said": "The vibe and structure; coaches'' cues and attention to detail; \"no dickheads, no mirrors\" culture; exercises adjusted to them"}'),
  (1008, 'review:survey', null, '{"area": "Programming — struggles", "said": "Conditioning; busy classes feel chaotic (equipment, kids); warm-ups too long, not enough prep time for established lifters; knee and shoulder issues; Saturday running"}'),
  (1009, 'review:survey', null, '{"area": "Programming — ideas", "said": "Agree the Saturday format; refresh block names and variety (e.g. team erg efforts); Friday/Saturday testing days; more injury options; more focus on tracking progress"}'),
  (1010, 'review:survey', null, '{"area": "Retention", "said": "Members leave over low accountability or consistency, no results, losing their \"why\" or next goal, weak connection, cost and value, injuries. Ideas: celebrate milestones (e.g. 500 sessions), more to look forward to. One view: we already have what we need, keep doing it"}'),

  (1000, 'events:calendar', null, '{"item": "Block 1", "type": "Training block", "start": "2027-01-11", "end": "2027-03-21", "detail": "10 weeks"}'),
  (1001, 'events:calendar', null, '{"item": "Feb Shred", "type": "Program", "start": "2027-02-01", "detail": "6 week fat loss program"}'),
  (1002, 'events:calendar', null, '{"item": "Ovarian Cancer Fundraiser", "type": "Fundraiser", "month": "Feb"}'),
  (1003, 'events:calendar', null, '{"item": "NS Games", "type": "In-house event", "start": "2027-03-19"}'),
  (1004, 'events:calendar', null, '{"item": "Block 2", "type": "Training block", "start": "2027-03-22", "end": "2027-05-30", "detail": "10 weeks"}'),
  (1005, 'events:calendar', null, '{"item": "Newy Run", "type": "External event", "start": "2027-04-04", "detail": "4 & 18 Apr · 6km · 12km · Half · Full"}'),
  (1006, 'events:calendar', null, '{"item": "Paladin", "type": "External event", "month": "Apr"}'),
  (1007, 'events:calendar', null, '{"item": "Block 3", "type": "Training block", "start": "2027-05-31", "end": "2027-08-08", "detail": "10 weeks"}'),
  (1008, 'events:calendar', null, '{"item": "South West Rocks", "type": "External event", "start": "2027-06-13", "detail": "10km · Half · Full"}'),
  (1009, 'events:calendar', null, '{"item": "Elevate", "type": "Program", "start": "2027-06-19", "end": "2027-07-31", "detail": "Fat loss program"}'),
  (1010, 'events:calendar', null, '{"item": "HYROX", "type": "External event", "month": "Jul", "detail": "A race"}'),
  (1011, 'events:calendar', null, '{"item": "Elevate finisher", "type": "Program", "start": "2027-07-31"}'),
  (1012, 'events:calendar', null, '{"item": "Strong Mile", "type": "In-house event", "start": "2027-08-07", "detail": "PM"}'),
  (1013, 'events:calendar', null, '{"item": "10th Birthday", "type": "In-house event", "month": "Aug"}'),
  (1014, 'events:calendar', null, '{"item": "Block 4", "type": "Training block", "start": "2027-08-09", "end": "2027-10-17", "detail": "10 weeks"}'),
  (1015, 'events:calendar', null, '{"item": "Mountain Man", "type": "External event", "month": "Sep"}'),
  (1016, 'events:calendar', null, '{"item": "Fernleigh 15", "type": "External event", "month": "Oct"}'),
  (1017, 'events:calendar', null, '{"item": "B2M (Bondi to Manly)", "type": "External event", "month": "Oct"}'),
  (1018, 'events:calendar', null, '{"item": "Spring Sprint", "type": "Program", "start": "2027-10-16", "end": "2027-11-27", "detail": "Fat loss"}'),
  (1019, 'events:calendar', null, '{"item": "Breast Cancer Fundraiser", "type": "Fundraiser", "month": "Oct"}'),
  (1020, 'events:calendar', null, '{"item": "Block 5", "type": "Training block", "start": "2027-10-18", "end": "2027-12-19", "detail": "9 weeks"}'),
  (1021, 'events:calendar', null, '{"item": "Spring Sprint finisher", "type": "Program", "start": "2027-11-27", "detail": "+ BBQ & Barbell"}'),
  (1022, 'events:calendar', null, '{"item": "Mos & Bros Fundraiser", "type": "Fundraiser", "month": "Nov"}'),
  (1023, 'events:calendar', null, '{"item": "Christmas Party", "type": "In-house event", "start": "2027-12-18"}'),

  (1000, 'events:projects', null, '{"project": "Feb Shred (6-week fat loss)", "type": "Program", "dates": "From 1 Feb", "owner": "Nath", "status": "Not started"}'),
  (1001, 'events:projects', null, '{"project": "Ovarian Cancer Fundraiser", "type": "Fundraiser", "dates": "Feb, TBC", "owner": "Jess", "status": "Not started"}'),
  (1002, 'events:projects', null, '{"project": "NS Games (or whatever we call it)", "type": "In-house event", "dates": "19 Mar", "owner": "Lily/Jess", "status": "Not started"}'),
  (1003, 'events:projects', null, '{"project": "Elevate (+fat loss)", "type": "Program", "dates": "19 Jun - 31 Jul", "owner": "Nath", "status": "Not started"}'),
  (1004, 'events:projects', null, '{"project": "Strong Mile", "type": "In-house event", "dates": "7 Aug, PM", "status": "Not started"}'),
  (1005, 'events:projects', null, '{"project": "10th Birthday", "type": "In-house event", "dates": "Aug, TBC", "owner": "Claire", "status": "Not started"}'),
  (1006, 'events:projects', null, '{"project": "Spring Sprint (fat loss) + BBQ & Barbell finisher", "type": "Program", "dates": "16 Oct - 27 Nov", "owner": "Nath", "status": "Not started"}'),
  (1007, 'events:projects', null, '{"project": "Breast Cancer Fundraiser", "type": "Fundraiser", "dates": "Oct, TBC", "owner": "Lily/Jess", "status": "Not started"}'),
  (1008, 'events:projects', null, '{"project": "Mos & Bros Fundraiser", "type": "Fundraiser", "dates": "Nov, TBC", "owner": "Nath", "status": "Not started"}'),
  (1009, 'events:projects', null, '{"project": "Christmas Party", "type": "In-house event", "dates": "18 Dec", "owner": "Claire", "status": "Not started"}'),

  (1000, 'program:blocks', null, '{"block": "Block 1", "dates": "11 Jan - 21 March", "testing": "NS Games 19/3", "classes": "Lifting Foundations\nLearn to run"}'),
  (1001, 'program:blocks', null, '{"block": "Block 2", "dates": "22 Mar - 30 May", "around": "Easter 28/3\nSchool Hols", "classes": "Oly Lifting foundations"}'),
  (1002, 'program:blocks', null, '{"block": "Block 3", "dates": "31 May - 8 Aug", "testing": "Strongmile 7/8", "around": "Elevate\n19 June - 31 July", "classes": "Hyrox sims / Running speed"}'),
  (1003, 'program:blocks', null, '{"block": "Block 4", "dates": "9 Aug - 17 Oct"}'),
  (1004, 'program:blocks', null, '{"block": "Block 5", "dates": "18 Oct - 19 Dec", "testing": "Barbells & BBQ 27/11", "around": "Spring Sprint\n16 Oct - 27 Nov"}')
) as v(n, section, row_key, cells)
where m.meeting_type = 'quarterly' and m.meeting_date = '2026-10-01';
