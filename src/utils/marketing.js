// Marketing calendar constants and date helpers. Values match the check
// constraints in 20261215000000_marketing_calendar.sql. Tailwind class
// strings are written out in full so the build keeps them.
import { addDays, differenceInCalendarDays, format, parseISO } from 'date-fns';

export const CAMPAIGN_TYPES = [
  { key: 'event',     label: 'Events',       single: 'Event',        bar: 'bg-rose-500',    soft: 'bg-rose-100',    text: 'text-rose-700',    chip: 'bg-rose-50 text-rose-700 border-rose-200' },
  { key: 'challenge', label: 'Challenges',   single: 'Challenge',    bar: 'bg-amber-500',   soft: 'bg-amber-100',   text: 'text-amber-700',   chip: 'bg-amber-50 text-amber-700 border-amber-200' },
  { key: 'organic',   label: 'Organic leads', single: 'Organic leads', bar: 'bg-emerald-500', soft: 'bg-emerald-100', text: 'text-emerald-700', chip: 'bg-emerald-50 text-emerald-700 border-emerald-200' },
  { key: 'paid_ads',  label: 'Paid ads',     single: 'Paid ads',     bar: 'bg-sky-500',     soft: 'bg-sky-100',     text: 'text-sky-700',     chip: 'bg-sky-50 text-sky-700 border-sky-200' },
];
export const TYPE_BY_KEY = Object.fromEntries(CAMPAIGN_TYPES.map((t) => [t.key, t]));

export const CAMPAIGN_STATUSES = [
  { key: 'idea',          label: 'Idea',          dot: 'bg-gray-400',    badge: 'bg-gray-50 text-gray-700 border-gray-200' },
  { key: 'planned',       label: 'Planned',       dot: 'bg-sky-500',     badge: 'bg-sky-50 text-sky-700 border-sky-200' },
  { key: 'in_production', label: 'In production', dot: 'bg-amber-500',   badge: 'bg-amber-50 text-amber-700 border-amber-200' },
  { key: 'live',          label: 'Live',          dot: 'bg-emerald-500', badge: 'bg-emerald-50 text-emerald-700 border-emerald-200' },
  { key: 'on_hold',       label: 'On hold',       dot: 'bg-red-500',     badge: 'bg-red-50 text-red-700 border-red-200' },
  { key: 'done',          label: 'Done',          dot: 'bg-violet-500',  badge: 'bg-violet-50 text-violet-700 border-violet-200' },
];
export const STATUS_BY_KEY = Object.fromEntries(CAMPAIGN_STATUSES.map((s) => [s.key, s]));

// Channel sections on a campaign page. 'planning' is whole-campaign work
// (goal, brief, review) and is always shown; the rest are added per campaign.
export const CHANNELS = [
  { key: 'planning',     label: 'Planning & review', hint: 'Goal, brief and the wrap-up review.' },
  { key: 'email',        label: 'Email',             hint: 'The email (and SMS) sequence that goes with it.', planLabel: 'Sequence plan', messageLabel: 'Subject lines / key message' },
  { key: 'paid_ads',     label: 'Paid ads',          hint: 'Meta ads, landing page and GHL form.',             planLabel: 'Ad plan (audience, placements, offer)', messageLabel: 'Hook / ad angle', hasBudget: true },
  { key: 'organic',      label: 'Organic social',    hint: 'Posts, reels and stories.',                        planLabel: 'Content plan', messageLabel: 'Key message / call to action' },
  { key: 'in_studio',    label: 'In studio',         hint: 'Signage, coach briefing, member word of mouth.',   planLabel: 'Studio plan', messageLabel: 'What coaches say' },
  { key: 'sms',          label: 'SMS',               hint: 'Text blasts and reminders.',                       planLabel: 'SMS plan', messageLabel: 'Message' },
  { key: 'partnerships', label: 'Partnerships',      hint: 'Local businesses, joint ventures, sponsors.',      planLabel: 'Partner plan', messageLabel: 'The pitch' },
];
export const CHANNEL_BY_KEY = Object.fromEntries(CHANNELS.map((c) => [c.key, c]));
export const ADDABLE_CHANNELS = CHANNELS.filter((c) => c.key !== 'planning');

export const GOAL_METRICS = [
  { key: 'leads',     label: 'Leads' },
  { key: 'sales',     label: 'Sales' },
  { key: 'signups',   label: 'Sign-ups' },
  { key: 'attendees', label: 'Attendees' },
];

export const iso = (d) => format(d, 'yyyy-MM-dd');
export const toDate = (s) => (s ? parseISO(s) : null);

/** The date a deliverable's offset counts from. */
export function anchorDate(campaign, anchor) {
  if (!campaign) return null;
  return anchor === 'end' ? (campaign.end_date || campaign.launch_date) : campaign.launch_date;
}

/** "3 wks before launch", "Launch day", "2 days after end"… */
export function offsetLabel(task) {
  if (task.campaign_offset == null || !task.campaign_anchor) return null;
  const n = task.campaign_offset;
  const what = task.campaign_anchor === 'end' ? 'end' : 'launch';
  if (n === 0) return what === 'end' ? 'Last day' : 'Launch day';
  const abs = Math.abs(n);
  const amount = abs % 7 === 0 ? `${abs / 7} wk${abs === 7 ? '' : 's'}` : `${abs} day${abs === 1 ? '' : 's'}`;
  return `${amount} ${n < 0 ? 'before' : 'after'} ${what}`;
}

/** Deliverable rows for a template, dated from the campaign's launch/end. */
export function templateTasks(template, campaign) {
  return (template?.items || []).map((item, i) => {
    const base = anchorDate(campaign, item.anchor);
    return {
      label: item.label,
      channel: item.channel,
      anchor: item.anchor || 'launch',
      due_date: base ? iso(addDays(parseISO(base), item.offset || 0)) : null,
      order: i,
    };
  });
}

/** First and last dates a campaign touches: prep work through to the review. */
export function campaignSpan(campaign, tasks = []) {
  const dates = [campaign.launch_date, campaign.end_date, ...tasks.map((t) => t.due_date)].filter(Boolean).sort();
  return dates.length ? { from: dates[0], to: dates[dates.length - 1] } : null;
}

export function daysUntil(dateStr) {
  return dateStr ? differenceInCalendarDays(parseISO(dateStr), new Date()) : null;
}
