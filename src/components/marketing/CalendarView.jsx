import { useState, useMemo } from 'react';
import { ChevronLeft, ChevronRight, Plane } from 'lucide-react';
import {
  addMonths, eachDayOfInterval, endOfMonth, endOfWeek, format, isSameMonth, startOfMonth, startOfWeek,
} from 'date-fns';
import { TYPE_BY_KEY, CHANNEL_BY_KEY, iso } from '../../utils/marketing.js';

const WEEKDAYS = ['Mon', 'Tue', 'Wed', 'Thu', 'Fri', 'Sat', 'Sun'];
const MAX_ITEMS = 4;

/**
 * Month calendar: live campaigns, launch days, deliverable deadlines — with
 * public holidays and approved leave underneath so clashes ("creatives due
 * the week Jess is away") are easy to spot.
 */
export default function CalendarView({ campaigns, tasks, completionFor, holidays, leave, staffList, nameById, onOpen }) {
  const [offset, setOffset] = useState(0);
  const month = startOfMonth(addMonths(new Date(), offset));
  const gridDays = eachDayOfInterval({
    start: startOfWeek(month, { weekStartsOn: 1 }),
    end: endOfWeek(endOfMonth(month), { weekStartsOn: 1 }),
  });
  const todayIso = iso(new Date());
  const byId = useMemo(() => Object.fromEntries(campaigns.map((c) => [c.id, c])), [campaigns]);
  const firstName = useMemo(() => Object.fromEntries(staffList.map((s) => [s.id, s.full_name?.split(' ')[0]])), [staffList]);

  const tasksByDay = useMemo(() => {
    const m = {};
    for (const t of tasks) if (t.due_date && byId[t.campaign_id]) (m[t.due_date] ||= []).push(t);
    return m;
  }, [tasks, byId]);

  const approvedLeave = (leave || []).filter((r) => r.status === 'approved');

  return (
    <div className="space-y-3">
      <div className="flex items-center gap-2">
        <button onClick={() => setOffset((o) => o - 1)} aria-label="Previous month" className="rounded p-1 text-gray-500 hover:bg-gray-100"><ChevronLeft className="h-4 w-4" /></button>
        <span className="w-36 text-center text-sm font-semibold text-gray-900">{format(month, 'MMMM yyyy')}</span>
        <button onClick={() => setOffset((o) => o + 1)} aria-label="Next month" className="rounded p-1 text-gray-500 hover:bg-gray-100"><ChevronRight className="h-4 w-4" /></button>
        {offset !== 0 && <button onClick={() => setOffset(0)} className="text-xs text-emerald-700 hover:underline">This month</button>}
      </div>

      <div className="overflow-x-auto rounded-xl border border-gray-200 bg-white">
        <div className="grid min-w-[760px] grid-cols-7">
          {WEEKDAYS.map((d) => (
            <div key={d} className="border-b border-gray-200 bg-gray-50 px-2 py-1.5 text-[11px] font-semibold uppercase text-gray-500">{d}</div>
          ))}
          {gridDays.map((day) => {
            const d = iso(day);
            const live = campaigns.filter((c) => c.launch_date && c.launch_date <= d && (c.end_date || c.launch_date) >= d);
            const due = tasksByDay[d] || [];
            const away = approvedLeave.filter((r) => r.start_date <= d && r.end_date >= d);
            return (
              <DayCell
                key={d}
                day={day}
                inMonth={isSameMonth(day, month)}
                isToday={d === todayIso}
                holiday={holidays?.[d]}
                live={live}
                due={due}
                away={away}
                d={d}
                byId={byId}
                completionFor={completionFor}
                firstName={firstName}
                nameById={nameById}
                todayIso={todayIso}
                onOpen={onOpen}
              />
            );
          })}
        </div>
      </div>
    </div>
  );
}

function DayCell({ day, inMonth, isToday, holiday, live, due, away, d, byId, completionFor, firstName, nameById, todayIso, onOpen }) {
  const [expanded, setExpanded] = useState(false);
  const items = [
    ...live.map((c) => ({ kind: 'live', c })),
    ...due.map((t) => ({ kind: 'due', t })),
  ];
  const shown = expanded ? items : items.slice(0, MAX_ITEMS);
  const weekday = day.getDay(); // 1 = Monday

  return (
    <div className={`min-h-[7rem] border-b border-r border-gray-100 p-1.5 ${inMonth ? '' : 'bg-gray-50/70'} ${holiday ? 'bg-amber-50/60' : ''}`}>
      <div className="mb-1 flex items-center justify-between gap-1">
        <span className={`flex h-5 w-5 items-center justify-center rounded-full text-[11px] font-medium ${
          isToday ? 'bg-emerald-600 text-white' : inMonth ? 'text-gray-700' : 'text-gray-400'
        }`}>{format(day, 'd')}</span>
        {holiday && <span className="truncate text-[10px] font-medium text-amber-800" title={holiday}>{holiday}</span>}
      </div>
      <div className="space-y-0.5">
        {shown.map((it) => {
          if (it.kind === 'live') {
            const { c } = it;
            const type = TYPE_BY_KEY[c.type];
            const isLaunch = c.launch_date === d;
            // Name the bar where it starts, and again at the start of each week.
            const showName = isLaunch || weekday === 1 || format(day, 'd') === '1';
            return (
              <button key={`l-${c.id}`} onClick={() => onOpen(c.id)} title={`${c.title} — live`}
                className={`block w-full truncate rounded px-1 py-px text-left text-[10px] font-medium ${isLaunch ? `${type.bar} text-white` : `${type.soft} ${type.text}`}`}>
                {showName ? `${isLaunch ? '🚀 ' : ''}${c.title}` : ' '}
              </button>
            );
          }
          const { t } = it;
          const c = byId[t.campaign_id];
          const done = !!completionFor(t);
          const late = !done && d < todayIso;
          return (
            <button key={`t-${t.id}`} onClick={() => onOpen(t.campaign_id)}
              title={`${t.label} · ${c?.title} · ${CHANNEL_BY_KEY[t.campaign_channel]?.label || 'General'} · ${nameById[t.assigned_staff_id] || 'Unassigned'}`}
              className={`flex w-full items-start gap-1 rounded px-0.5 text-left text-[10px] leading-tight hover:bg-gray-100 ${done ? 'text-gray-400 line-through' : late ? 'text-red-700' : 'text-gray-700'}`}>
              <span className={`mt-[3px] h-1.5 w-1.5 shrink-0 rotate-45 ${TYPE_BY_KEY[c?.type]?.bar || 'bg-gray-400'}`} />
              <span className="line-clamp-2">{t.label}</span>
            </button>
          );
        })}
        {items.length > MAX_ITEMS && (
          <button onClick={() => setExpanded((e) => !e)} className="px-0.5 text-[10px] font-medium text-gray-500 hover:text-gray-900">
            {expanded ? 'Show less' : `+${items.length - MAX_ITEMS} more`}
          </button>
        )}
        {away.length > 0 && (
          <p className="flex items-center gap-1 px-0.5 pt-0.5 text-[10px] text-gray-500" title="Approved leave">
            <Plane className="h-2.5 w-2.5 shrink-0" />
            <span className="truncate">{away.map((r) => firstName[r.staff_id] || 'Someone').join(', ')} away</span>
          </p>
        )}
      </div>
    </div>
  );
}
