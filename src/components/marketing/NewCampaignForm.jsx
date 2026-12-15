import { useState, useMemo } from 'react';
import { X, AlertTriangle } from 'lucide-react';
import { addDays, format, parseISO } from 'date-fns';
import {
  CAMPAIGN_TYPES, ADDABLE_CHANNELS, GOAL_METRICS, CHANNEL_BY_KEY, iso, templateTasks,
} from '../../utils/marketing.js';

const inputClass = 'w-full rounded-lg border border-gray-300 bg-gray-50 px-2.5 py-1.5 text-sm text-gray-900 focus:outline-none focus:ring-2 focus:ring-emerald-500';
const DEFAULT_CHANNELS = { event: ['email', 'organic', 'in_studio'], challenge: ['email', 'paid_ads', 'organic', 'in_studio'], organic: ['organic', 'email'], paid_ads: ['paid_ads', 'email'] };

/**
 * New campaign: pick a type and (optionally) a template, set the launch
 * date, and the template's deliverables are dated back from it.
 */
export default function NewCampaignForm({ templates, staff, staffList, onCreate, onCancel }) {
  const [title, setTitle]   = useState('');
  const [type, setType]     = useState('event');
  const forType = useMemo(() => templates.filter((t) => t.type === type), [templates, type]);
  const [templateKey, setTemplateKey] = useState(() => templates.find((t) => t.type === 'event')?.key || '');
  const template = templates.find((t) => t.key === templateKey) || null;
  const [launch, setLaunch] = useState(iso(addDays(new Date(), 56)));
  const [end, setEnd]       = useState('');
  const [owner, setOwner]   = useState(staff?.id || '');
  const [goalMetric, setGoalMetric] = useState('leads');
  const [goalValue, setGoalValue]   = useState('');
  const [channelKeys, setChannelKeys] = useState(() => templates.find((t) => t.type === 'event')?.channels || DEFAULT_CHANNELS.event);
  const [busy, setBusy] = useState(false);

  // The end date follows the template's usual length until it's set by hand.
  const [endTouched, setEndTouched] = useState(false);
  const autoEnd = launch ? iso(addDays(parseISO(launch), (template?.live_days || 1) - 1)) : '';
  const endDate = endTouched ? end : autoEnd;

  const pickType = (t) => {
    setType(t);
    const first = templates.find((x) => x.type === t);
    setTemplateKey(first?.key || '');
    setChannelKeys(first?.channels || DEFAULT_CHANNELS[t]);
    setGoalMetric(t === 'event' ? 'attendees' : t === 'challenge' ? 'signups' : 'leads');
    setEndTouched(false);
  };
  const pickTemplate = (key) => {
    setTemplateKey(key);
    const tpl = templates.find((x) => x.key === key);
    if (tpl) setChannelKeys(tpl.channels);
    setEndTouched(false);
  };
  const toggleChannel = (k) => setChannelKeys((prev) => (prev.includes(k) ? prev.filter((x) => x !== k) : [...prev, k]));

  const preview = useMemo(
    () => (template && launch ? templateTasks(template, { launch_date: launch, end_date: endDate || launch }) : []),
    [template, launch, endDate],
  );
  const today = iso(new Date());
  const pastDue = preview.filter((t) => t.due_date < today).length;
  const firstDue = preview.map((t) => t.due_date).sort()[0];

  const submit = async (e) => {
    e.preventDefault();
    if (!title.trim()) return;
    setBusy(true);
    await onCreate({
      fields: {
        title: title.trim(),
        type,
        status: 'planned',
        owner_staff_id: owner || null,
        launch_date: launch || null,
        end_date: launch ? (endDate && endDate >= launch ? endDate : launch) : null,
        goal_metric: goalValue ? goalMetric : null,
        goal_value: goalValue ? Number(goalValue) : null,
      },
      template,
      channelKeys,
    });
    setBusy(false);
  };

  return (
    <form onSubmit={submit} className="space-y-4 rounded-xl border border-emerald-200 bg-white p-4 shadow-sm">
      <div className="flex items-center justify-between">
        <h2 className="text-sm font-semibold text-gray-900">New campaign</h2>
        <button type="button" onClick={onCancel} className="rounded p-1 text-gray-400 hover:bg-gray-100 hover:text-gray-700"><X className="h-4 w-4" /></button>
      </div>

      <div className="grid gap-3 sm:grid-cols-2">
        <label className="block sm:col-span-2">
          <span className="mb-1 block text-xs font-medium text-gray-600">Name</span>
          <input autoFocus value={title} onChange={(e) => setTitle(e.target.value)} placeholder="e.g. Open Week — March" className={inputClass} />
        </label>

        <div className="sm:col-span-2">
          <span className="mb-1 block text-xs font-medium text-gray-600">Type</span>
          <div className="flex flex-wrap gap-1.5">
            {CAMPAIGN_TYPES.map((t) => (
              <button
                type="button"
                key={t.key}
                onClick={() => pickType(t.key)}
                aria-pressed={type === t.key}
                className={`flex items-center gap-1.5 rounded-full border px-3 py-1 text-xs font-medium ${type === t.key ? t.chip : 'border-gray-200 text-gray-500 hover:bg-gray-50'}`}
              >
                <span className={`h-2 w-2 rounded-full ${t.bar}`} /> {t.single}
              </button>
            ))}
          </div>
        </div>

        <label className="block">
          <span className="mb-1 block text-xs font-medium text-gray-600">Template</span>
          <select value={templateKey} onChange={(e) => pickTemplate(e.target.value)} className={inputClass}>
            {forType.map((t) => <option key={t.key} value={t.key}>{t.name} ({t.items.length} deliverables)</option>)}
            {templates.filter((t) => t.type !== type).map((t) => <option key={t.key} value={t.key}>{t.name} ({t.items.length} deliverables)</option>)}
            <option value="">Blank — no deliverables</option>
          </select>
        </label>

        <label className="block">
          <span className="mb-1 block text-xs font-medium text-gray-600">Owner</span>
          <select value={owner} onChange={(e) => setOwner(e.target.value)} className={inputClass}>
            <option value="">No owner</option>
            {staffList.map((s) => <option key={s.id} value={s.id}>{s.full_name}</option>)}
          </select>
        </label>

        <label className="block">
          <span className="mb-1 block text-xs font-medium text-gray-600">Launch / live from</span>
          <input type="date" value={launch} onChange={(e) => setLaunch(e.target.value)} className={inputClass} />
        </label>
        <label className="block">
          <span className="mb-1 block text-xs font-medium text-gray-600">Live until</span>
          <input type="date" value={endDate} min={launch || undefined} onChange={(e) => { setEnd(e.target.value); setEndTouched(true); }} className={inputClass} />
        </label>

        <div className="block">
          <span className="mb-1 block text-xs font-medium text-gray-600">Goal</span>
          <div className="flex gap-1.5">
            <input type="number" min="0" value={goalValue} onChange={(e) => setGoalValue(e.target.value)} placeholder="e.g. 30" className={`${inputClass} w-24`} />
            <select value={goalMetric} onChange={(e) => setGoalMetric(e.target.value)} className={inputClass}>
              {GOAL_METRICS.map((m) => <option key={m.key} value={m.key}>{m.label}</option>)}
            </select>
          </div>
        </div>

        <div>
          <span className="mb-1 block text-xs font-medium text-gray-600">Channels</span>
          <div className="flex flex-wrap gap-1.5">
            {ADDABLE_CHANNELS.map((c) => (
              <label key={c.key} className={`flex cursor-pointer items-center gap-1 rounded-md border px-2 py-1 text-xs ${channelKeys.includes(c.key) ? 'border-emerald-300 bg-emerald-50 text-emerald-800' : 'border-gray-200 text-gray-500'}`}>
                <input type="checkbox" checked={channelKeys.includes(c.key)} onChange={() => toggleChannel(c.key)} className="h-3 w-3 accent-emerald-600" />
                {c.label}
              </label>
            ))}
          </div>
        </div>
      </div>

      {template && preview.length > 0 && (
        <div className="rounded-lg bg-gray-50 p-3 text-xs text-gray-600">
          <p>
            Adds <b>{preview.length}</b> deliverables, assigned to the owner, starting{' '}
            <b>{firstDue ? format(parseISO(firstDue), 'd MMM yyyy') : '—'}</b>
            {' '}({[...new Set(preview.map((t) => CHANNEL_BY_KEY[t.channel]?.label))].join(', ')}).
            Dates move if you change the launch date later.
          </p>
          {pastDue > 0 && (
            <p className="mt-1 flex items-center gap-1 font-medium text-amber-700">
              <AlertTriangle className="h-3.5 w-3.5" /> {pastDue} of them would already be overdue: this launch date leaves less lead time than the template allows.
            </p>
          )}
        </div>
      )}

      <div className="flex justify-end gap-2">
        <button type="button" onClick={onCancel} className="rounded-lg px-3 py-1.5 text-sm text-gray-600 hover:bg-gray-100">Cancel</button>
        <button type="submit" disabled={busy || !title.trim()} className="rounded-lg bg-emerald-600 px-3 py-1.5 text-sm font-medium text-white hover:bg-emerald-500 disabled:opacity-50">
          {busy ? 'Creating…' : 'Create campaign'}
        </button>
      </div>
    </form>
  );
}
