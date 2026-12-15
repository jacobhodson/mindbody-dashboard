import { useState } from 'react';
import { ChevronDown, ChevronRight, CalendarDays, User, Target } from 'lucide-react';
import { format, parseISO } from 'date-fns';
import { STATUS_BY_KEY, TYPE_BY_KEY, GOAL_METRICS, daysUntil, iso } from '../../utils/marketing.js';

const ACTIVE = ['live', 'in_production', 'planned', 'idea', 'on_hold'];

/** Cards grouped by status, like the Rocks gallery. Done ones sit in a collapsed group at the end. */
export default function CampaignBoard({ campaigns, tasksByCampaign, completionFor, nameById, onOpen }) {
  const groups = [...ACTIVE, 'done'].map((key) => ({
    key,
    items: campaigns.filter((c) => c.status === key)
      .sort((a, b) => (key === 'done' ? (b.launch_date || '').localeCompare(a.launch_date || '') : (a.launch_date || '9').localeCompare(b.launch_date || '9'))),
  })).filter((g) => g.items.length);

  if (!campaigns.length) return <p className="text-sm text-gray-500">No campaigns yet.</p>;

  return (
    <div className="space-y-6">
      {groups.map((g) => (
        <StatusGroup key={g.key} statusKey={g.key} startOpen={g.key !== 'done'}>
          {g.items.map((c) => (
            <CampaignCard
              key={c.id}
              campaign={c}
              tasks={tasksByCampaign[c.id] || []}
              completionFor={completionFor}
              ownerName={nameById[c.owner_staff_id]}
              onOpen={() => onOpen(c.id)}
            />
          ))}
        </StatusGroup>
      ))}
    </div>
  );
}

function StatusGroup({ statusKey, startOpen, children }) {
  const [open, setOpen] = useState(startOpen);
  const s = STATUS_BY_KEY[statusKey];
  return (
    <section>
      <button onClick={() => setOpen((o) => !o)} aria-expanded={open} className="mb-3 flex items-center gap-2">
        {open ? <ChevronDown className="h-4 w-4 text-gray-500" /> : <ChevronRight className="h-4 w-4 text-gray-500" />}
        <span className={`flex items-center gap-1.5 rounded-full border px-2.5 py-0.5 text-xs font-medium ${s.badge}`}>
          <span className={`h-1.5 w-1.5 rounded-full ${s.dot}`} /> {s.label}
        </span>
        <span className="text-sm text-gray-400">{children.length}</span>
      </button>
      {open && <div className="grid grid-cols-1 gap-4 sm:grid-cols-2 lg:grid-cols-3">{children}</div>}
    </section>
  );
}

export function CampaignCard({ campaign: c, tasks, completionFor, ownerName, onOpen }) {
  const type = TYPE_BY_KEY[c.type];
  const done = tasks.filter((t) => completionFor(t)).length;
  const pct = tasks.length ? Math.round((done / tasks.length) * 100) : 0;
  const today = iso(new Date());
  const open = tasks.filter((t) => !completionFor(t)).sort((a, b) => (a.due_date || '').localeCompare(b.due_date || ''));
  const next = open[0];
  const overdue = open.filter((t) => t.due_date && t.due_date < today).length;
  const until = daysUntil(c.launch_date);
  const metric = GOAL_METRICS.find((m) => m.key === c.goal_metric);

  let when = null;
  if (c.status !== 'done' && c.launch_date) {
    if (until > 0) when = `Launches in ${until} day${until === 1 ? '' : 's'}`;
    else if (!c.end_date || c.end_date >= today) when = 'Live now';
  }

  return (
    <button
      onClick={onOpen}
      className="group flex flex-col overflow-hidden rounded-xl border border-gray-200 bg-white text-left shadow-sm transition hover:-translate-y-0.5 hover:shadow-md"
    >
      <div className={`h-1.5 w-full ${type?.bar || 'bg-gray-300'}`} />
      <div className="flex flex-1 flex-col gap-2 p-3.5">
        <div className="flex items-start justify-between gap-2">
          <p className="text-sm font-semibold leading-snug text-gray-900">{c.title}</p>
          <span className={`shrink-0 rounded-full border px-2 py-0.5 text-[10px] font-medium ${type?.chip}`}>{type?.single}</span>
        </div>
        <div className="flex flex-wrap items-center gap-x-3 gap-y-1 text-xs text-gray-500">
          <span className="flex items-center gap-1"><User className="h-3 w-3" /> {ownerName || 'No owner'}</span>
          {c.launch_date && (
            <span className="flex items-center gap-1">
              <CalendarDays className="h-3 w-3" />
              {format(parseISO(c.launch_date), 'd MMM')}
              {c.end_date && c.end_date !== c.launch_date && ` – ${format(parseISO(c.end_date), 'd MMM yyyy')}`}
              {(!c.end_date || c.end_date === c.launch_date) && format(parseISO(c.launch_date), ' yyyy')}
            </span>
          )}
          {c.goal_value != null && (
            <span className="flex items-center gap-1"><Target className="h-3 w-3" /> {c.goal_value} {metric?.label.toLowerCase()}</span>
          )}
        </div>
        <div className="flex flex-wrap gap-1.5 text-[11px]">
          {when && <span className="rounded-full bg-gray-100 px-2 py-0.5 font-medium text-gray-700">{when}</span>}
          {overdue > 0 && <span className="rounded-full bg-red-50 px-2 py-0.5 font-medium text-red-700">{overdue} overdue</span>}
        </div>
        {next && c.status !== 'done' && (
          <p className="truncate text-xs text-gray-600">
            <span className="text-gray-400">Next: </span>{next.label}
            {next.due_date && <span className={next.due_date < today ? 'text-red-600' : 'text-gray-400'}> · {format(parseISO(next.due_date), 'd MMM')}</span>}
          </p>
        )}
        {tasks.length > 0 && (
          <div className="mt-auto pt-1">
            <div className="h-1.5 rounded-full bg-gray-100">
              <div className="h-1.5 rounded-full bg-emerald-500" style={{ width: `${pct}%` }} />
            </div>
            <p className="mt-1 text-[11px] text-gray-500">{done}/{tasks.length} deliverables done</p>
          </div>
        )}
      </div>
    </button>
  );
}
