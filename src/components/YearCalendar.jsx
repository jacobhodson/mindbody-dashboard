import { differenceInCalendarDays, endOfYear, format, isValid, parseISO, startOfYear } from 'date-fns';

const MONTHS = ['Jan', 'Feb', 'Mar', 'Apr', 'May', 'Jun', 'Jul', 'Aug', 'Sep', 'Oct', 'Nov', 'Dec'];
const FULL = ['January', 'February', 'March', 'April', 'May', 'June', 'July', 'August', 'September', 'October', 'November', 'December'];

// By position in the Type dropdown, so renaming a type keeps its colour.
const COLOURS = [
  { bar: 'bg-teal-700',    text: 'text-teal-800' },
  { bar: 'bg-orange-600',  text: 'text-orange-700' },
  { bar: 'bg-violet-600',  text: 'text-violet-700' },
  { bar: 'bg-emerald-600', text: 'text-emerald-700' },
  { bar: 'bg-blue-900',    text: 'text-blue-900' },
  { bar: 'bg-pink-600',    text: 'text-pink-700' },
];
const OTHER = { bar: 'bg-gray-400', text: 'text-gray-600' };

const toDate = (s) => { const d = s ? parseISO(s) : null; return d && isValid(d) ? d : null; };

/**
 * A planning-block table drawn as a year: bars along the top for anything
 * with a start and an end, then a card per month. `entries` are the table's
 * rows: { item, type, start, end, month, detail }; `month` places an entry
 * whose date isn't set yet.
 */
export default function YearCalendar({ year, types, entries }) {
  const colour = (type) => COLOURS[types.indexOf(type)] || OTHER;
  const items = entries.filter((e) => e.item?.trim()).map((e) => {
    const from = toDate(e.start);
    const to = toDate(e.end);
    return { ...e, from, to: from && to && to >= from ? to : null, monthIndex: from ? from.getMonth() : MONTHS.indexOf(e.month) };
  });
  const inYear = items.filter((e) => !e.from || e.from.getFullYear() === year);
  const unplaced = items.filter((e) => !inYear.includes(e) || e.monthIndex === -1);

  const first = startOfYear(new Date(year, 0, 1));
  const days = differenceInCalendarDays(endOfYear(first), first) + 1;
  const pct = (d) => (differenceInCalendarDays(d, first) / days) * 100;

  // One lane per type; a type whose bars overlap gets as many as it needs.
  const lanes = [];
  types.forEach((type) => {
    const mine = inYear.filter((e) => e.type === type && e.to).sort((a, b) => a.from - b.from);
    const rows = [];
    mine.forEach((e) => {
      const free = rows.find((r) => r[r.length - 1].to < e.from);
      if (free) free.push(e); else rows.push([e]);
    });
    rows.forEach((bars, i) => lanes.push({ key: `${type}-${i}`, label: i === 0 ? type : '', bars }));
  });
  const used = types.filter((t) => items.some((e) => e.type === t));

  if (!items.length) return <p className="text-xs text-gray-500">Nothing on the calendar yet. Open the entries below to add some.</p>;

  return (
    <div className="rounded-lg border border-gray-200 bg-gray-50/60 p-3">
      <ul className="mb-2 flex flex-wrap gap-x-3 gap-y-1">
        {used.map((t) => (
          <li key={t} className="flex items-center gap-1.5 text-[11px] text-gray-600">
            <span className={`h-2 w-2 rounded-sm ${colour(t).bar}`} aria-hidden /> {t}
          </li>
        ))}
      </ul>

      {lanes.length > 0 && (
        <div className="mb-3 overflow-x-auto rounded-lg border border-gray-200 bg-white p-2">
          <div className="min-w-[640px]">
            <div className="ml-24 grid grid-cols-12 text-[10px] font-semibold uppercase text-gray-500">
              {MONTHS.map((m) => <span key={m}>{m}</span>)}
            </div>
            {lanes.map((lane) => (
              <div key={lane.key} className="mt-1 flex items-center">
                <span className="w-24 shrink-0 pr-2 text-[11px] text-gray-600">{lane.label}</span>
                <div className="relative h-8 flex-1">
                  {lane.bars.map((e) => {
                    const end = e.to.getFullYear() > year ? endOfYear(first) : e.to;
                    const range = `${format(e.from, 'd MMM')} – ${format(e.to, 'd MMM')}`;
                    return (
                      <div
                        key={e.key}
                        title={`${e.item} · ${range}`}
                        style={{ left: `${pct(e.from)}%`, width: `calc(${pct(end) - pct(e.from) + 100 / days}% - 2px)` }}
                        className={`absolute inset-y-0 overflow-hidden whitespace-nowrap rounded px-1.5 py-0.5 text-white ${colour(e.type).bar}`}
                      >
                        <p className="truncate text-[11px] font-semibold leading-tight">{e.item}</p>
                        <p className="truncate text-[10px] leading-tight">{range}</p>
                      </div>
                    );
                  })}
                </div>
              </div>
            ))}
          </div>
        </div>
      )}

      <div className="grid grid-cols-1 gap-2 sm:grid-cols-2 lg:grid-cols-4">
        {FULL.map((name, m) => {
          // Undated entries keep the order they were added, after dated ones.
          const list = inYear.filter((e) => e.monthIndex === m).sort((a, b) => (a.from ? a.from.getTime() : Infinity) - (b.from ? b.from.getTime() : Infinity) || 0);
          return (
            <div key={name} className="rounded-lg border border-gray-200 bg-white p-2.5">
              <h5 className="mb-1 text-xs font-semibold text-gray-900">{name}</h5>
              {list.length === 0 && <p className="text-[11px] text-gray-400">Nothing yet</p>}
              <ul className="space-y-1.5">
                {list.map((e) => {
                  const detail = [e.to && `to ${format(e.to, 'd MMM')}`, e.detail].filter(Boolean).join(' · ');
                  return (
                    <li key={e.key} className="flex gap-2">
                      <span className={`w-0.5 shrink-0 rounded ${colour(e.type).bar}`} aria-hidden />
                      <span className={`w-12 shrink-0 text-[11px] font-medium ${e.from ? colour(e.type).text : 'text-gray-500'}`}>{e.from ? format(e.from, 'd MMM') : 'TBC'}</span>
                      <span className="min-w-0">
                        <span className="block text-xs font-medium text-gray-900">{e.item}{e.to && ' starts'}</span>
                        {detail && <span className="block text-[11px] text-gray-500">{detail}</span>}
                      </span>
                    </li>
                  );
                })}
              </ul>
            </div>
          );
        })}
      </div>
      {unplaced.length > 0 && (
        <p className="mt-2 text-xs text-amber-800">
          Not shown (no {year} date or month): {unplaced.map((e) => e.item).join(', ')}
        </p>
      )}
    </div>
  );
}
