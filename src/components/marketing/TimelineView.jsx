import { useState, useMemo } from 'react';
import { ChevronLeft, ChevronRight } from 'lucide-react';
import {
  addDays, addMonths, differenceInCalendarDays, eachWeekOfInterval, endOfMonth, format, parseISO, startOfMonth,
} from 'date-fns';
import { TYPE_BY_KEY, CHANNEL_BY_KEY, campaignSpan, iso } from '../../utils/marketing.js';

/**
 * Gantt view over 3 or 6 months: one row per campaign, the build-up and
 * live window as a bar, and a dot per deliverable on its due date (green =
 * done, red = overdue).
 */
export default function TimelineView({ campaigns, tasksByCampaign, completionFor, nameById, onOpen }) {
  const [offset, setOffset] = useState(0);
  const [months, setMonths] = useState(3);
  const start = startOfMonth(addMonths(new Date(), offset));
  const end = endOfMonth(addMonths(start, months - 1));
  const endExcl = addDays(end, 1);
  const days = differenceInCalendarDays(endExcl, start);
  const pct = (d) => Math.min(100, Math.max(0, (differenceInCalendarDays(d, start) / days) * 100));
  const startIso = iso(start);
  const endIso = iso(end);
  const today = new Date();
  const todayIso = iso(today);

  const rows = useMemo(() => campaigns.map((c) => {
    const tasks = tasksByCampaign[c.id] || [];
    const span = campaignSpan(c, tasks);
    if (!span || span.to < startIso || span.from > endIso) return null;
    return { c, tasks, span };
  }).filter(Boolean).sort((a, b) => (a.c.launch_date || a.span.from).localeCompare(b.c.launch_date || b.span.from)),
  [campaigns, tasksByCampaign, startIso, endIso]);

  const monthStarts = Array.from({ length: months }, (_, i) => addMonths(start, i));
  const weeks = eachWeekOfInterval({ start, end }, { weekStartsOn: 1 }).filter((w) => w >= start);

  return (
    <div className="space-y-3">
      <div className="flex flex-wrap items-center gap-2">
        <button onClick={() => setOffset((o) => o - 1)} aria-label="Earlier" className="rounded p-1 text-gray-500 hover:bg-gray-100"><ChevronLeft className="h-4 w-4" /></button>
        <span className="min-w-[10rem] text-center text-sm font-semibold text-gray-900">{format(start, 'MMM yyyy')} – {format(end, 'MMM yyyy')}</span>
        <button onClick={() => setOffset((o) => o + 1)} aria-label="Later" className="rounded p-1 text-gray-500 hover:bg-gray-100"><ChevronRight className="h-4 w-4" /></button>
        {offset !== 0 && <button onClick={() => setOffset(0)} className="text-xs text-emerald-700 hover:underline">This month</button>}
        <div className="ml-auto flex gap-0.5 rounded-lg border border-gray-200 bg-white p-0.5">
          {[3, 6].map((m) => (
            <button key={m} onClick={() => setMonths(m)} aria-pressed={months === m}
              className={`rounded-md px-2 py-1 text-xs font-medium ${months === m ? 'bg-gray-900 text-white' : 'text-gray-500 hover:bg-gray-100'}`}>
              {m} months
            </button>
          ))}
        </div>
      </div>

      <div className="overflow-x-auto rounded-xl border border-gray-200 bg-white p-3">
        <div className={months === 6 ? 'min-w-[980px]' : 'min-w-[760px]'}>
          <div className="relative ml-48 h-5 border-b border-gray-200 text-[11px] font-semibold uppercase tracking-wide text-gray-700">
            {monthStarts.map((m) => (
              <span key={m.toISOString()} className="absolute border-l border-gray-200 pl-1.5" style={{ left: `${pct(m)}%` }}>{format(m, 'MMMM')}</span>
            ))}
          </div>
          <div className="relative ml-48 h-4 text-[10px] text-gray-400">
            {weeks.map((w) => (
              <span key={w.toISOString()} className="absolute pl-0.5" style={{ left: `${pct(w)}%` }}>{format(w, 'd')}</span>
            ))}
          </div>

          <div className="relative">
            <div className="pointer-events-none absolute inset-y-0 left-48 right-0">
              {weeks.map((w) => <span key={w.toISOString()} className="absolute inset-y-0 border-l border-gray-100" style={{ left: `${pct(w)}%` }} />)}
              {monthStarts.map((m) => <span key={m.toISOString()} className="absolute inset-y-0 border-l border-gray-200" style={{ left: `${pct(m)}%` }} />)}
              {today >= start && today <= end && <span className="absolute inset-y-0 w-px bg-red-400" style={{ left: `${pct(today)}%` }} />}
            </div>

            {rows.length === 0 && <p className="ml-48 py-6 text-sm text-gray-500">Nothing scheduled in these months.</p>}
            {rows.map(({ c, tasks, span }) => {
              const type = TYPE_BY_KEY[c.type];
              const from = parseISO(span.from);
              const to = addDays(parseISO(span.to), 1);
              const left = pct(from);
              const width = Math.max(pct(to) - left, 0.5);
              const liveL = c.launch_date ? pct(parseISO(c.launch_date)) : null;
              const liveR = c.launch_date ? pct(addDays(parseISO(c.end_date || c.launch_date), 1)) : null;
              return (
                <div key={c.id} className="relative flex items-center border-t border-gray-100">
                  <button onClick={() => onOpen(c.id)} className="flex w-48 shrink-0 items-center gap-1.5 truncate py-2 pr-2 text-left text-xs font-medium text-gray-800 hover:text-emerald-700">
                    <span className={`h-2 w-2 shrink-0 rounded-full ${type?.bar}`} />
                    <span className="truncate">{c.title}</span>
                  </button>
                  <div className="relative h-10 flex-1">
                    <button onClick={() => onOpen(c.id)} title={`${c.title}`}
                      className={`absolute top-3 h-4 rounded-full ${type?.soft} hover:ring-2 hover:ring-gray-900/20`}
                      style={{ left: `${left}%`, width: `${width}%` }} />
                    {liveL != null && (
                      <span
                        title={`Live ${format(parseISO(c.launch_date), 'd MMM')}${c.end_date && c.end_date !== c.launch_date ? ` – ${format(parseISO(c.end_date), 'd MMM')}` : ''}`}
                        className={`absolute top-3 h-4 rounded-full ${type?.bar}`}
                        style={{ left: `${liveL}%`, width: `${Math.max(liveR - liveL, 0.4)}%` }} />
                    )}
                    {tasks.filter((t) => t.due_date && t.due_date >= startIso && t.due_date <= endIso).map((t) => {
                      const done = !!completionFor(t);
                      const late = !done && t.due_date < todayIso;
                      return (
                        <span
                          key={t.id}
                          title={`${t.label} · ${format(parseISO(t.due_date), 'EEE d MMM')} · ${CHANNEL_BY_KEY[t.campaign_channel]?.label || 'General'} · ${nameById[t.assigned_staff_id] || 'Unassigned'}${done ? ' · done' : late ? ' · overdue' : ''}`}
                          className={`absolute top-[0.9rem] h-2.5 w-2.5 -translate-x-1/2 rotate-45 border border-white ${done ? 'bg-emerald-600' : late ? 'bg-red-600' : 'bg-gray-800'}`}
                          style={{ left: `${pct(parseISO(t.due_date)) + 50 / days}%` }}
                        />
                      );
                    })}
                  </div>
                </div>
              );
            })}
          </div>
        </div>
      </div>
      <p className="flex flex-wrap gap-x-4 gap-y-1 text-[11px] text-gray-500">
        <span className="flex items-center gap-1"><span className="h-2 w-2 rotate-45 bg-gray-800" /> Deliverable due</span>
        <span className="flex items-center gap-1"><span className="h-2 w-2 rotate-45 bg-emerald-600" /> Done</span>
        <span className="flex items-center gap-1"><span className="h-2 w-2 rotate-45 bg-red-600" /> Overdue</span>
        <span>Hover a diamond for the details.</span>
      </p>
    </div>
  );
}
