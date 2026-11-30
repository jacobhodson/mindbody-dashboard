import { useMemo, useState } from 'react';
import { CalendarHeart, ChevronDown, ChevronRight, Plus, Trash2 } from 'lucide-react';
import { format, parseISO } from 'date-fns';
import { todayIso } from '../../utils/leave.js';

const input = 'rounded-lg border border-gray-300 bg-gray-50 px-2 py-1 text-xs text-gray-900 focus:outline-none focus:ring-2 focus:ring-emerald-500';

/**
 * Public holidays list under the Leave Planner, grouped by year. Everyone
 * sees it; managers can add or remove days (RLS enforces that too). Seeded
 * with NSW 2026 and 2027.
 */
export default function PublicHolidays({ holidays, error, addHoliday, deleteHoliday, isManager }) {
  const [open, setOpen] = useState(false);
  const [date, setDate] = useState('');
  const [name, setName] = useState('');
  const [saving, setSaving] = useState(false);
  const today = todayIso();

  const years = useMemo(() => {
    const out = {};
    for (const h of holidays) (out[h.holiday_date.slice(0, 4)] ||= []).push(h);
    return Object.entries(out).sort(([a], [b]) => a.localeCompare(b));
  }, [holidays]);

  const next = holidays.find((h) => h.holiday_date >= today);

  const add = async (e) => {
    e.preventDefault();
    if (!date || !name.trim()) return;
    setSaving(true);
    const ok = await addHoliday({ holiday_date: date, name });
    setSaving(false);
    if (ok) { setDate(''); setName(''); }
  };

  return (
    <div className="rounded-xl border border-gray-200 bg-white">
      <button onClick={() => setOpen((o) => !o)} className="flex w-full items-center gap-2 px-4 py-3 text-left">
        {open ? <ChevronDown className="h-4 w-4 text-gray-400" /> : <ChevronRight className="h-4 w-4 text-gray-400" />}
        <CalendarHeart className="h-4 w-4 text-violet-600" />
        <h2 className="text-sm font-semibold text-gray-900">Public holidays</h2>
        <span className="text-xs text-gray-500">
          {holidays.length} day{holidays.length === 1 ? '' : 's'}
          {next && ` · next: ${next.name}, ${format(parseISO(next.holiday_date), 'EEE d MMM')}`}
        </span>
      </button>

      {open && (
        <div className="space-y-4 border-t border-gray-100 px-4 py-3">
          <p className="text-xs text-gray-500">
            Shaded purple in the planner and left out of a request's auto work-day count.
          </p>

          {isManager && (
            <form onSubmit={add} className="flex flex-wrap items-center gap-2">
              <input type="date" value={date} onChange={(e) => setDate(e.target.value)} className={input} required />
              <input value={name} onChange={(e) => setName(e.target.value)} placeholder="Holiday name" className={`${input} w-56`} required />
              <button
                type="submit" disabled={saving}
                className="flex items-center gap-1 rounded-lg bg-emerald-600 px-2.5 py-1 text-xs font-medium text-white hover:bg-emerald-500 disabled:opacity-50"
              >
                <Plus className="h-3.5 w-3.5" /> Add holiday
              </button>
            </form>
          )}
          {error && <p className="text-xs text-red-600">{error}</p>}

          {years.length === 0 ? (
            <p className="text-sm text-gray-500">No public holidays added yet.</p>
          ) : (
            <div className="grid gap-4 sm:grid-cols-2">
              {years.map(([year, list]) => (
                <div key={year}>
                  <h3 className="mb-1.5 text-xs font-semibold uppercase tracking-wide text-gray-500">{year}</h3>
                  <ul className="divide-y divide-gray-100 rounded-lg border border-gray-200">
                    {list.map((h) => (
                      <li key={h.id} className={`flex items-center gap-3 px-3 py-1.5 text-sm ${h.holiday_date < today ? 'text-gray-400' : 'text-gray-800'}`}>
                        <span className="w-28 shrink-0 text-xs tabular-nums">{format(parseISO(h.holiday_date), 'EEE d MMM')}</span>
                        <span className="min-w-0 flex-1 truncate">{h.name}</span>
                        {isManager && (
                          <button
                            onClick={() => { if (window.confirm(`Remove ${h.name} (${format(parseISO(h.holiday_date), 'd MMM yyyy')})?`)) deleteHoliday(h.id); }}
                            className="rounded p-1 text-gray-400 hover:bg-gray-100 hover:text-red-600"
                            aria-label={`Remove ${h.name}`}
                          >
                            <Trash2 className="h-3.5 w-3.5" />
                          </button>
                        )}
                      </li>
                    ))}
                  </ul>
                </div>
              ))}
            </div>
          )}
        </div>
      )}
    </div>
  );
}
