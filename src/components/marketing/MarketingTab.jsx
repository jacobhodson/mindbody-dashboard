import { useState, useMemo, useEffect } from 'react';
import { Plus, LayoutGrid, CalendarRange, GanttChartSquare, CalendarDays, AlertCircle } from 'lucide-react';
import { addDays, format, parseISO } from 'date-fns';
import { useCampaigns } from '../../utils/useCampaigns.js';
import { useLinkedTasks } from '../../utils/useLinkedTasks.js';
import { useAllStaff } from '../../utils/useAllStaff.js';
import { useRocks } from '../../utils/useRocks.js';
import { usePublicHolidays } from '../../utils/usePublicHolidays.js';
import { useLeave } from '../../utils/useLeave.js';
import { CAMPAIGN_TYPES, CHANNEL_BY_KEY, TYPE_BY_KEY, iso } from '../../utils/marketing.js';
import CampaignBoard from './CampaignBoard.jsx';
import CampaignPage from './CampaignPage.jsx';
import YearView from './YearView.jsx';
import TimelineView from './TimelineView.jsx';
import CalendarView from './CalendarView.jsx';
import NewCampaignForm from './NewCampaignForm.jsx';

const VIEWS = [
  { key: 'board',    label: 'Board',    Icon: LayoutGrid },
  { key: 'year',     label: 'Year',     Icon: CalendarRange },
  { key: 'timeline', label: 'Timeline', Icon: GanttChartSquare },
  { key: 'calendar', label: 'Calendar', Icon: CalendarDays },
];
const VIEW_KEY = 'marketing-view';

/**
 * Marketing calendar — events, challenges, organic lead pushes and paid ads
 * campaigns (replaces Notion's Marketing / Event Initiatives). Each campaign
 * has a live window, channel sections (email, ads, organic, in studio…) and
 * deliverables that work back from the launch date. Deliverables are normal
 * tasks, so they also show on the assignee's Home checklist.
 *
 * `openCampaignId` is lifted to Dashboard so notifications and Back work.
 */
export default function MarketingTab({ staff, isManager, openCampaignId, onOpenCampaignChange, onOpenRock }) {
  const store = useCampaigns();
  const { campaigns, channels, templates, loading, error } = store;
  const { staffList } = useAllStaff();
  const { rocks } = useRocks();
  const { byDate: holidays } = usePublicHolidays();
  const { requests: leave } = useLeave();
  const campaignIds = useMemo(() => campaigns.map((c) => c.id), [campaigns]);
  const linked = useLinkedTasks('campaign_id', campaignIds, staff, isManager);

  const [view, setView] = useState(() => {
    try { return VIEWS.some((v) => v.key === localStorage.getItem(VIEW_KEY)) ? localStorage.getItem(VIEW_KEY) : 'board'; } catch { return 'board'; }
  });
  const chooseView = (v) => { setView(v); try { localStorage.setItem(VIEW_KEY, v); } catch { /* ignore */ } };
  const [types, setTypes] = useState([]); // empty = all
  const [creating, setCreating] = useState(false);

  const nameById = useMemo(() => Object.fromEntries(staffList.map((s) => [s.id, s.full_name])), [staffList]);
  const tasksByCampaign = useMemo(() => {
    const m = {};
    for (const t of linked.tasks) (m[t.campaign_id] ||= []).push(t);
    return m;
  }, [linked.tasks]);

  const openCampaign = openCampaignId ? campaigns.find((c) => c.id === openCampaignId) : null;
  useEffect(() => { window.scrollTo({ top: 0 }); }, [openCampaignId]);

  if (openCampaign) {
    return (
      <CampaignPage
        campaign={openCampaign}
        store={store}
        channels={channels.filter((c) => c.campaign_id === openCampaign.id)}
        tasks={tasksByCampaign[openCampaign.id] || []}
        linked={linked}
        staff={staff}
        staffList={staffList}
        rocks={rocks}
        isManager={isManager}
        onOpenRock={onOpenRock}
        onBack={() => onOpenCampaignChange(null)}
        onDeleted={() => onOpenCampaignChange(null)}
      />
    );
  }

  const visible = types.length ? campaigns.filter((c) => types.includes(c.type)) : campaigns;
  const toggleType = (key) => setTypes((prev) => (prev.includes(key) ? prev.filter((k) => k !== key) : [...prev, key]));
  const shared = {
    campaigns: visible, tasksByCampaign, completionFor: linked.completionFor, nameById, holidays, leave,
    onOpen: onOpenCampaignChange,
  };

  return (
    <div className="space-y-6">
      <div className="flex flex-wrap items-start justify-between gap-3">
        <div>
          <h1 className="text-lg font-semibold text-gray-900">Marketing calendar</h1>
          <p className="text-sm text-gray-500">
            Events, challenges, organic lead pushes and paid ads. Deadlines work back from each launch date.
          </p>
        </div>
        {isManager && (
          <button
            onClick={() => setCreating(true)}
            className="flex items-center gap-1.5 rounded-lg bg-emerald-600 px-3 py-1.5 text-sm font-medium text-white hover:bg-emerald-500"
          >
            <Plus className="h-4 w-4" /> New campaign
          </button>
        )}
      </div>

      {creating && (
        <NewCampaignForm
          templates={templates}
          staff={staff}
          staffList={staffList}
          onCancel={() => setCreating(false)}
          onCreate={async (payload) => {
            const created = await store.createCampaign({ ...payload, taskOwner: staff });
            if (created) {
              setCreating(false);
              await linked.reload();
              onOpenCampaignChange(created.id);
            }
          }}
        />
      )}

      <ComingUp tasks={linked.tasks} campaigns={campaigns} completionFor={linked.completionFor} nameById={nameById} onOpen={onOpenCampaignChange} />

      <div className="flex flex-wrap items-center justify-between gap-3">
        <div className="flex gap-1 rounded-lg border border-gray-200 bg-white p-1">
          {VIEWS.map(({ key, label, Icon }) => (
            <button
              key={key}
              onClick={() => chooseView(key)}
              aria-pressed={view === key}
              className={`flex items-center gap-1.5 rounded-md px-3 py-1.5 text-xs font-medium transition-colors ${
                view === key ? 'bg-emerald-600 text-white' : 'text-gray-600 hover:bg-gray-100'
              }`}
            >
              <Icon className="h-3.5 w-3.5" /> {label}
            </button>
          ))}
        </div>
        <div className="flex flex-wrap gap-1.5">
          {CAMPAIGN_TYPES.map((t) => {
            const on = types.length === 0 || types.includes(t.key);
            return (
              <button
                key={t.key}
                onClick={() => toggleType(t.key)}
                aria-pressed={types.includes(t.key)}
                className={`flex items-center gap-1.5 rounded-full border px-2.5 py-1 text-xs font-medium transition ${
                  on ? t.chip : 'border-gray-200 bg-white text-gray-400'
                }`}
              >
                <span className={`h-2 w-2 rounded-full ${on ? t.bar : 'bg-gray-300'}`} /> {t.label}
              </button>
            );
          })}
          {types.length > 0 && (
            <button onClick={() => setTypes([])} className="px-1.5 text-xs text-gray-500 hover:text-gray-900">Show all</button>
          )}
        </div>
      </div>

      {(error || linked.error) && <p className="text-xs text-red-600">{error || linked.error}</p>}
      {loading ? (
        <p className="text-sm text-gray-500">Loading…</p>
      ) : view === 'year' ? (
        <YearView {...shared} />
      ) : view === 'timeline' ? (
        <TimelineView {...shared} />
      ) : view === 'calendar' ? (
        <CalendarView {...shared} tasks={linked.tasks.filter((t) => visible.some((c) => c.id === t.campaign_id))} staffList={staffList} />
      ) : (
        <CampaignBoard {...shared} />
      )}
    </div>
  );
}

// Overdue and next-14-days deliverables across every campaign.
function ComingUp({ tasks, campaigns, completionFor, nameById, onOpen }) {
  const today = iso(new Date());
  const horizon = iso(addDays(new Date(), 14));
  const byId = Object.fromEntries(campaigns.map((c) => [c.id, c]));
  const open = tasks
    .filter((t) => t.due_date && t.due_date <= horizon && !completionFor(t) && byId[t.campaign_id]?.status !== 'done')
    .sort((a, b) => a.due_date.localeCompare(b.due_date));
  if (!open.length) return null;
  const overdue = open.filter((t) => t.due_date < today).length;

  return (
    <section className="rounded-xl border border-gray-200 bg-white p-4">
      <h2 className="mb-2 flex items-center gap-2 text-xs font-semibold uppercase tracking-wide text-gray-500">
        Due in the next 2 weeks
        {overdue > 0 && (
          <span className="flex items-center gap-1 rounded-full bg-red-50 px-2 py-0.5 text-[11px] font-medium normal-case tracking-normal text-red-700">
            <AlertCircle className="h-3 w-3" /> {overdue} overdue
          </span>
        )}
      </h2>
      <ul className="max-h-64 divide-y divide-gray-100 overflow-y-auto">
        {open.map((t) => {
          const c = byId[t.campaign_id];
          const late = t.due_date < today;
          return (
            <li key={t.id}>
              <button onClick={() => onOpen(t.campaign_id)} className="flex w-full items-center gap-3 py-1.5 text-left hover:bg-gray-50">
                <span className={`w-[5.5rem] shrink-0 whitespace-nowrap text-xs ${late ? 'font-semibold text-red-600' : 'text-gray-500'}`}>
                  {format(parseISO(t.due_date), 'EEE d MMM')}
                </span>
                <span className={`h-2 w-2 shrink-0 rounded-full ${TYPE_BY_KEY[c?.type]?.bar || 'bg-gray-300'}`} />
                <span className="min-w-0 flex-1 truncate text-sm text-gray-800">{t.label}</span>
                <span className="hidden shrink-0 text-xs text-gray-500 sm:inline">
                  {c?.title} · {CHANNEL_BY_KEY[t.campaign_channel]?.label || 'General'}
                </span>
                <span className="w-16 shrink-0 truncate text-right text-xs text-gray-400">{nameById[t.assigned_staff_id] || 'Unassigned'}</span>
              </button>
            </li>
          );
        })}
      </ul>
    </section>
  );
}
