import { useState, useMemo } from 'react';
import { ChevronLeft, ChevronRight } from 'lucide-react';
import { addDays, differenceInCalendarDays, endOfYear, format, parseISO, startOfYear } from 'date-fns';
import { CAMPAIGN_TYPES, campaignSpan } from '../../utils/marketing.js';

const MONTHS = ['Jan', 'Feb', 'Mar', 'Apr', 'May', 'Jun', 'Jul', 'Aug', 'Sep', 'Oct', 'Nov', 'Dec'];

/**
 * The whole year on one screen, like the yearly planner sheet: quarters and
 * months across, one lane per campaign type down. Each bar is a campaign:
 * the faded part is the build-up (first deliverable → launch) and wrap-up,
 * the solid part is when it's live.
 */
export default function YearView({ campaigns, tasksByCampaign, holidays, onOpen }) {
  const [year, setYear] = useState(() => new Date().getFullYear());
  const first = startOfYear(new Date(year, 0, 1));
  const last = endOfYear(first);
  const days = differenceInCalendarDays(last, first) + 1;
  const pct = (d) => Math.min(100, Math.max(0, (differenceInCalendarDays(d, first) / days) * 100));
  const yearStart = format(first, 'yyyy-MM-dd');
  const yearEnd = format(last, 'yyyy-MM-dd');

  const bars = useMemo(() => campaigns.map((c) => {
    const span = campaignSpan(c, tasksByCampaign[c.id] || []);
    if (!span || span.to < yearStart || span.from > yearEnd) return null;
    return { c, span, from: parseISO(span.from), to: addDays(parseISO(span.to), 1) };
  }).filter(Boolean), [campaigns, tasksByCampaign, yearStart, yearEnd]);

  // One lane per type; overlapping campaigns stack into extra rows.
  const lanes = CAMPAIGN_TYPES.map((type) => {
    const mine = bars.filter((b) => b.c.type === type.key).sort((a, b) => a.from - b.from);
    const rows = [];
    mine.forEach((b) => {
      const free = rows.find((r) => r[r.length - 1].to <= b.from);
      if (free) free.push(b); else rows.push([b]);
    });
    return { type, rows: rows.length ? rows : [[]] };
  });

  const today = new Date();
  const showToday = today.getFullYear() === year;
  const holidayList = Object.entries(holidays || {}).filter(([d]) => d >= yearStart && d <= yearEnd);
  const undated = campaigns.filter((c) => !c.launch_date && !(tasksByCampaign[c.id] || []).some((t) => t.due_date));

  return (
    <div className="space-y-3">
      <div className="flex items-center gap-2">
        <button onClick={() => setYear((y) => y - 1)} aria-label="Previous year" className="rounded p-1 text-gray-500 hover:bg-gray-100"><ChevronLeft className="h-4 w-4" /></button>
        <span className="w-12 text-center text-sm font-semibold text-gray-900">{year}</span>
        <button onClick={() => setYear((y) => y + 1)} aria-label="Next year" className="rounded p-1 text-gray-500 hover:bg-gray-100"><ChevronRight className="h-4 w-4" /></button>
        <span className="ml-3 flex items-center gap-3 text-[11px] text-gray-500">
          <span className="flex items-center gap-1"><span className="h-2 w-4 rounded-sm bg-gray-300" /> Build-up / wrap-up</span>
          <span className="flex items-center gap-1"><span className="h-2 w-4 rounded-sm bg-gray-600" /> Live</span>
        </span>
      </div>

      <div className="overflow-x-auto rounded-xl border border-gray-200 bg-white p-3">
        <div className="min-w-[760px]">
          <div className="ml-28 grid grid-cols-4 border-b border-gray-200 pb-1 text-[11px] font-semibold uppercase tracking-wide text-gray-700">
            {['Q1', 'Q2', 'Q3', 'Q4'].map((q) => <span key={q} className="border-l border-gray-200 pl-1.5">{q}</span>)}
          </div>
          <div className="ml-28 grid grid-cols-12 pt-1 text-[10px] font-medium uppercase text-gray-500">
            {MONTHS.map((m) => <span key={m} className="pl-1">{m}</span>)}
          </div>

          <div className="relative mt-1">
            {/* month gridlines + today line, behind the lanes */}
            <div className="pointer-events-none absolute inset-y-0 left-28 right-0 grid grid-cols-12">
              {MONTHS.map((m, i) => <span key={m} className={`border-l ${i % 3 === 0 ? 'border-gray-200' : 'border-gray-100'}`} />)}
            </div>
            {showToday && (
              <div className="pointer-events-none absolute inset-y-0 left-28 right-0">
                <div className="absolute inset-y-0 w-px bg-red-400" style={{ left: `${pct(today)}%` }} title="Today" />
              </div>
            )}

            {lanes.map(({ type, rows }) => rows.map((row, i) => (
              <div key={`${type.key}-${i}`} className={`relative flex items-center ${i === 0 ? 'border-t border-gray-100' : ''}`}>
                <span className={`w-28 shrink-0 pr-2 text-xs font-medium ${type.text}`}>{i === 0 ? type.label : ''}</span>
                <div className="relative h-9 flex-1">
                  {row.map((b) => <Bar key={b.c.id} b={b} type={type} pct={pct} first={first} last={last} onOpen={onOpen} />)}
                </div>
              </div>
            )))}

            {holidayList.length > 0 && (
              <div className="relative flex items-center border-t border-gray-100">
                <span className="w-28 shrink-0 pr-2 text-xs text-gray-500">Public holidays</span>
                <div className="relative h-6 flex-1">
                  {holidayList.map(([d, name]) => (
                    <span key={d} title={`${name} · ${format(parseISO(d), 'EEE d MMM')}`}
                      className="absolute top-1.5 h-3 w-1.5 -translate-x-1/2 rounded-sm bg-gray-400"
                      style={{ left: `${pct(parseISO(d))}%` }} />
                  ))}
                </div>
              </div>
            )}
          </div>
        </div>
      </div>

      {undated.length > 0 && (
        <p className="text-xs text-gray-500">
          Not on the calendar yet (no dates):{' '}
          {undated.map((c, i) => (
            <span key={c.id}>{i > 0 && ', '}<button onClick={() => onOpen(c.id)} className="text-emerald-700 hover:underline">{c.title}</button></span>
          ))}
        </p>
      )}
    </div>
  );
}

function Bar({ b, type, pct, first, last, onOpen }) {
  const { c } = b;
  const clamp = (d) => (d < first ? first : d > last ? last : d);
  const left = pct(clamp(b.from));
  const right = pct(clamp(b.to));
  const width = Math.max(right - left, 0.6);
  // Live window inside the bar, as % of the bar's own width.
  const liveFrom = c.launch_date ? clamp(parseISO(c.launch_date)) : null;
  const liveTo = c.launch_date ? clamp(addDays(parseISO(c.end_date || c.launch_date), 1)) : null;
  const inner = (d) => ((pct(d) - left) / width) * 100;
  const range = c.launch_date
    ? `${format(parseISO(c.launch_date), 'd MMM')}${c.end_date && c.end_date !== c.launch_date ? ` – ${format(parseISO(c.end_date), 'd MMM')}` : ''}`
    : 'no launch date';
  return (
    <button
      onClick={() => onOpen(c.id)}
      title={`${c.title} · live ${range} · work from ${format(b.from, 'd MMM')}`}
      className={`absolute top-1.5 h-6 overflow-hidden rounded ${type.soft} text-left ring-1 ring-inset ring-black/5 hover:ring-2 hover:ring-gray-900/30`}
      style={{ left: `${left}%`, width: `${width}%` }}
    >
      {liveFrom && (
        <span className={`absolute inset-y-0 ${type.bar}`}
          style={{ left: `${inner(liveFrom)}%`, width: `${inner(liveTo) - inner(liveFrom)}%` }} />
      )}
      <span className="relative block truncate px-1.5 text-[11px] font-medium leading-6 text-gray-900 [text-shadow:0_0_3px_rgba(255,255,255,0.9)]">
        {c.title}
      </span>
    </button>
  );
}
