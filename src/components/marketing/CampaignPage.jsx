import { useState, useEffect } from 'react';
import {
  ChevronLeft, Trash2, MessageSquare, Plus, X, Link2, ExternalLink, Mail, Megaphone, Instagram, Store,
  MessageCircle, Handshake, ClipboardList, Mountain, Wand2,
} from 'lucide-react';
import { addDays, differenceInCalendarDays, parseISO, formatDistanceToNow } from 'date-fns';
import { canEditCampaign, useCampaignNotes } from '../../utils/useCampaigns.js';
import {
  CAMPAIGN_TYPES, CAMPAIGN_STATUSES, TYPE_BY_KEY, CHANNEL_BY_KEY, ADDABLE_CHANNELS, GOAL_METRICS,
  offsetLabel, daysUntil, iso, templateTasks,
} from '../../utils/marketing.js';
import { ROCK_PRIORITIES } from '../../utils/rocks.js';
import { renderFormatted } from '../../utils/richText.js';
import { PlaybookChip, PlaybookPicker } from '../../utils/playbookLink.jsx';
import RichTextField from '../RichTextField.jsx';
import LinkedTaskList from '../LinkedTaskList.jsx';

const CHANNEL_ICON = {
  planning: ClipboardList, email: Mail, paid_ads: Megaphone, organic: Instagram, in_studio: Store,
  sms: MessageCircle, partnerships: Handshake,
};
const fieldClass = 'w-full rounded-md border border-transparent bg-transparent px-1.5 py-1 text-sm text-gray-900 hover:border-gray-200 focus:border-gray-300 focus:outline-none focus:ring-2 focus:ring-emerald-500 disabled:hover:border-transparent disabled:opacity-100';

/**
 * One campaign: its properties, the idea, a section per channel (plan, key
 * message, budget, creative links and that channel's deliverables), notes.
 */
export default function CampaignPage({
  campaign, store, channels, tasks, linked, staff, staffList, rocks, isManager, onOpenRock, onBack, onDeleted,
}) {
  const canEdit = canEditCampaign(campaign, staff, isManager);
  const type = TYPE_BY_KEY[campaign.type];
  const done = tasks.filter((t) => linked.completionFor(t)).length;

  // Moving the dates moves the deliverables server-side — reload them after.
  const update = async (patch) => {
    const saved = await store.updateCampaign(campaign.id, patch);
    if (saved && ('launch_date' in patch || 'end_date' in patch)) await linked.reload();
    return saved;
  };

  // Planning & review also collects deliverables whose channel section was removed.
  const present = new Set(channels.map((c) => c.channel));
  const byChannel = (key) => tasks.filter((t) => (key === 'planning'
    ? !t.campaign_channel || t.campaign_channel === 'planning' || !present.has(t.campaign_channel)
    : t.campaign_channel === key));
  const sorted = [...channels].sort((a, b) => a.position - b.position);
  const unused = ADDABLE_CHANNELS.filter((c) => !channels.some((x) => x.channel === c.key));
  const today = iso(new Date());
  const defaultDue = campaign.launch_date && campaign.launch_date >= today ? campaign.launch_date : today;

  return (
    <div className="space-y-6">
      <button onClick={onBack} className="flex items-center gap-1 text-sm text-gray-500 hover:text-gray-900">
        <ChevronLeft className="h-4 w-4" /> Marketing calendar
      </button>

      <div className="overflow-hidden rounded-2xl border border-gray-200 bg-white">
        <div className={`h-2 ${type?.bar || 'bg-gray-300'}`} />
        <div className="space-y-6 px-5 py-5 sm:px-8">
          <div>
            <TitleField campaign={campaign} canEdit={canEdit} onUpdate={update} />
            <Countdown campaign={campaign} />
          </div>

          <Properties campaign={campaign} staffList={staffList} rocks={rocks} isManager={isManager} canEdit={canEdit}
            progress={{ done, total: tasks.length }} onUpdate={update} onOpenRock={onOpenRock} />

          <Description campaign={campaign} canEdit={canEdit} onUpdate={update} />

          {canEdit && tasks.length === 0 && (
            <TemplatePicker campaign={campaign} templates={store.templates}
              onApply={async (tpl) => { if (await store.applyTemplate(campaign, tpl, staff)) await linked.reload(); }} />
          )}

          <ChannelSection
            channelKey="planning"
            tasks={byChannel('planning')}
            taskProps={{ linked, staff, staffList, isManager, defaultDue, campaign }}
          />
          {sorted.map((ch) => (
            <ChannelSection
              key={ch.id}
              channelKey={ch.channel}
              row={ch}
              tasks={byChannel(ch.channel)}
              taskProps={{ linked, staff, staffList, isManager, defaultDue, campaign }}
              onSave={(patch) => store.updateChannel(ch.id, patch)}
              onRemove={canEdit ? async () => {
                const n = byChannel(ch.channel).length;
                if (!window.confirm(`Remove the ${CHANNEL_BY_KEY[ch.channel].label} section?${n ? ` Its ${n} deliverable${n === 1 ? '' : 's'} move to Planning & review.` : ''}`)) return;
                await store.removeChannel(ch.id);
              } : null}
            />
          ))}

          {canEdit && unused.length > 0 && (
            <div className="flex flex-wrap items-center gap-1.5">
              <span className="text-xs text-gray-500">Add a channel:</span>
              {unused.map((c) => {
                const Icon = CHANNEL_ICON[c.key];
                return (
                  <button key={c.key} onClick={() => store.addChannel(campaign.id, c.key)}
                    className="flex items-center gap-1 rounded-full border border-dashed border-gray-300 px-2.5 py-1 text-xs text-gray-600 hover:border-emerald-400 hover:bg-emerald-50 hover:text-emerald-800">
                    <Plus className="h-3 w-3" /><Icon className="h-3 w-3" /> {c.label}
                  </button>
                );
              })}
            </div>
          )}

          <Notes campaignId={campaign.id} staff={staff} staffList={staffList} isManager={isManager} />

          {isManager && (
            <div className="flex justify-end border-t border-gray-100 pt-3">
              <button
                onClick={async () => {
                  if (!window.confirm(`Delete "${campaign.title}" with all its deliverables and notes?`)) return;
                  if (await store.deleteCampaign(campaign.id)) { await linked.reload(); onDeleted(); }
                }}
                className="flex items-center gap-1.5 text-xs text-gray-400 hover:text-red-600"
              >
                <Trash2 className="h-3.5 w-3.5" /> Delete campaign
              </button>
            </div>
          )}
        </div>
      </div>
    </div>
  );
}

function Countdown({ campaign: c }) {
  if (!c.launch_date || c.status === 'done') return null;
  const until = daysUntil(c.launch_date);
  const endIn = daysUntil(c.end_date || c.launch_date);
  let text;
  if (until > 0) text = `Launches in ${until} day${until === 1 ? '' : 's'} (${Math.floor(until / 7)} wk${Math.floor(until / 7) === 1 ? '' : 's'})`;
  else if (endIn >= 0) text = endIn === 0 ? 'Live — last day today' : `Live now — ${endIn} day${endIn === 1 ? '' : 's'} to go`;
  else text = 'Finished — time for the review';
  return <p className="mt-1 pl-1 text-sm text-gray-500">{text}</p>;
}

function TitleField({ campaign, canEdit, onUpdate }) {
  const [value, setValue] = useState(campaign.title);
  useEffect(() => { setValue(campaign.title); }, [campaign.title]);
  if (!canEdit) return <h1 className="text-2xl font-bold text-gray-900 sm:text-3xl">{campaign.title}</h1>;
  const commit = () => {
    const t = value.trim();
    if (!t) { setValue(campaign.title); return; }
    if (t !== campaign.title) onUpdate({ title: t });
  };
  return (
    <input
      value={value}
      onChange={(e) => setValue(e.target.value)}
      onBlur={commit}
      onKeyDown={(e) => { if (e.key === 'Enter') e.currentTarget.blur(); if (e.key === 'Escape') { setValue(campaign.title); e.currentTarget.blur(); } }}
      aria-label="Campaign name"
      className="w-full rounded-lg border border-transparent bg-transparent px-1 py-0.5 text-2xl font-bold text-gray-900 hover:border-gray-200 focus:border-gray-300 focus:outline-none focus:ring-2 focus:ring-emerald-500 sm:text-3xl"
    />
  );
}

function Properties({ campaign: c, staffList, rocks, isManager, canEdit, progress, onUpdate, onOpenRock }) {
  const pct = progress.total ? Math.round((progress.done / progress.total) * 100) : 0;
  const rockOptions = rocks.filter((r) => r.status !== 'done' || r.id === c.rock_id);
  const rows = [
    ['Type', (
      <select disabled={!canEdit} value={c.type} onChange={(e) => onUpdate({ type: e.target.value })} className={fieldClass}>
        {CAMPAIGN_TYPES.map((t) => <option key={t.key} value={t.key}>{t.single}</option>)}
      </select>
    )],
    ['Status', (
      <select disabled={!canEdit} value={c.status} onChange={(e) => onUpdate({ status: e.target.value })} className={fieldClass}>
        {CAMPAIGN_STATUSES.map((s) => <option key={s.key} value={s.key}>{s.label}</option>)}
      </select>
    )],
    ['Live from', (
      <input type="date" disabled={!canEdit} value={c.launch_date || ''}
        onChange={(e) => {
          const launch = e.target.value || null;
          // Keep the live window the same length when the launch moves.
          const patch = { launch_date: launch };
          if (launch && c.launch_date && c.end_date) {
            patch.end_date = iso(addDays(parseISO(launch), differenceInCalendarDays(parseISO(c.end_date), parseISO(c.launch_date))));
          } else if (launch && c.end_date && c.end_date < launch) patch.end_date = launch;
          onUpdate(patch);
        }}
        className={fieldClass} />
    )],
    ['Live until', (
      <input type="date" disabled={!canEdit} min={c.launch_date || undefined} value={c.end_date || ''}
        onChange={(e) => onUpdate({ end_date: e.target.value && (!c.launch_date || e.target.value >= c.launch_date) ? e.target.value : c.launch_date })}
        className={fieldClass} />
    )],
    ['Owner', (
      <select disabled={!isManager} value={c.owner_staff_id || ''} onChange={(e) => onUpdate({ owner_staff_id: e.target.value || null })} className={fieldClass}>
        <option value="">No owner</option>
        {staffList.map((s) => <option key={s.id} value={s.id}>{s.full_name}</option>)}
      </select>
    )],
    ['Priority', (
      <select disabled={!canEdit} value={c.priority || ''} onChange={(e) => onUpdate({ priority: e.target.value || null })} className={fieldClass}>
        <option value="">Not set</option>
        {ROCK_PRIORITIES.map((p) => <option key={p.key} value={p.key}>{p.label}</option>)}
      </select>
    )],
    ['Goal', <GoalField campaign={c} canEdit={canEdit} onUpdate={onUpdate} />],
    ['Rock', (
      <div className="flex items-center gap-1">
        <select disabled={!canEdit} value={c.rock_id || ''} onChange={(e) => onUpdate({ rock_id: e.target.value || null })} className={fieldClass}>
          <option value="">No rock</option>
          {rockOptions.map((r) => <option key={r.id} value={r.id}>{r.title}</option>)}
        </select>
        {c.rock_id && onOpenRock && (
          <button onClick={() => onOpenRock(c.rock_id)} title="Open rock" className="shrink-0 rounded p-1 text-gray-400 hover:bg-gray-100 hover:text-gray-700">
            <Mountain className="h-3.5 w-3.5" />
          </button>
        )}
      </div>
    )],
    ['How-to', (
      canEdit
        ? <PlaybookPicker value={c.playbook_page_id} onChange={(id) => onUpdate({ playbook_page_id: id })} className={fieldClass} />
        : (c.playbook_page_id ? <div className="px-1.5 py-1"><PlaybookChip pageId={c.playbook_page_id} /></div> : <span className="px-1.5 py-1 text-sm text-gray-400">None</span>)
    )],
    ['Progress', (
      <div className="flex items-center gap-2 px-1.5 py-1">
        <div className="h-1.5 w-32 rounded-full bg-gray-100">
          <div className="h-1.5 rounded-full bg-emerald-500" style={{ width: `${pct}%` }} />
        </div>
        <span className="text-sm text-gray-600">{progress.done}/{progress.total} deliverables</span>
      </div>
    )],
  ];
  return (
    <dl className="grid grid-cols-1 gap-x-8 gap-y-0.5 sm:grid-cols-2">
      {rows.map(([label, control]) => (
        <div key={label} className="grid grid-cols-[6.5rem_1fr] items-center">
          <dt className="text-sm text-gray-500">{label}</dt>
          <dd className="min-w-0">{control}</dd>
        </div>
      ))}
    </dl>
  );
}

function GoalField({ campaign: c, canEdit, onUpdate }) {
  const [value, setValue] = useState(c.goal_value ?? '');
  useEffect(() => { setValue(c.goal_value ?? ''); }, [c.goal_value]);
  const commit = () => {
    const n = value === '' ? null : Math.max(0, Math.round(Number(value)));
    if (n !== (c.goal_value ?? null)) onUpdate({ goal_value: n, goal_metric: n == null ? null : (c.goal_metric || 'leads') });
  };
  return (
    <div className="flex items-center gap-1">
      <input type="number" min="0" disabled={!canEdit} value={value} placeholder="—" aria-label="Goal number"
        onChange={(e) => setValue(e.target.value)} onBlur={commit}
        onKeyDown={(e) => { if (e.key === 'Enter') e.currentTarget.blur(); }}
        className={`${fieldClass} w-20`} />
      <select disabled={!canEdit} value={c.goal_metric || 'leads'} aria-label="Goal measure"
        onChange={(e) => onUpdate({ goal_metric: e.target.value })} className={fieldClass}>
        {GOAL_METRICS.map((m) => <option key={m.key} value={m.key}>{m.label}</option>)}
      </select>
    </div>
  );
}

function Description({ campaign, canEdit, onUpdate }) {
  const [editing, setEditing] = useState(false);
  const [value, setValue]     = useState(campaign.description || '');
  return (
    <section>
      <h2 className="mb-1 text-xs font-semibold uppercase tracking-wide text-gray-500">The idea & offer</h2>
      {editing ? (
        <div>
          <RichTextField value={value} onChange={setValue} multiline autoFocus />
          <div className="mt-1.5 flex gap-2">
            <button onClick={async () => { await onUpdate({ description: value.trim() || null }); setEditing(false); }}
              className="rounded-lg bg-emerald-600 px-2.5 py-1 text-xs font-medium text-white hover:bg-emerald-500">Save</button>
            <button onClick={() => { setValue(campaign.description || ''); setEditing(false); }}
              className="rounded-lg px-2.5 py-1 text-xs text-gray-500 hover:bg-gray-100">Cancel</button>
          </div>
        </div>
      ) : campaign.description ? (
        <p className="whitespace-pre-wrap text-sm text-gray-700">
          {renderFormatted(campaign.description)}
          {canEdit && <button onClick={() => setEditing(true)} className="ml-2 text-xs text-emerald-700 hover:underline">Edit</button>}
        </p>
      ) : canEdit ? (
        <button onClick={() => setEditing(true)} className="text-xs text-emerald-700 hover:underline">Add the idea, offer and who it's for</button>
      ) : (
        <p className="text-xs text-gray-400">Not set.</p>
      )}
    </section>
  );
}

function TemplatePicker({ campaign, templates, onApply }) {
  const [key, setKey] = useState(() => (templates.find((t) => t.type === campaign.type) || templates[0])?.key || '');
  const [busy, setBusy] = useState(false);
  const tpl = templates.find((t) => t.key === key);
  const count = tpl ? templateTasks(tpl, campaign).filter((t) => t.due_date).length : 0;
  if (!templates.length) return null;
  return (
    <div className="flex flex-wrap items-center gap-2 rounded-lg border border-dashed border-emerald-300 bg-emerald-50/50 px-3 py-2.5 text-xs text-gray-700">
      <Wand2 className="h-4 w-4 text-emerald-600" />
      <span>No deliverables yet. Add them from a template:</span>
      <select value={key} onChange={(e) => setKey(e.target.value)} className="rounded-md border border-gray-300 bg-white px-2 py-1 text-xs">
        {templates.map((t) => <option key={t.key} value={t.key}>{t.name}</option>)}
      </select>
      <button
        disabled={busy || !campaign.launch_date || !tpl}
        onClick={async () => { setBusy(true); await onApply(tpl); setBusy(false); }}
        className="rounded-md bg-emerald-600 px-2.5 py-1 font-medium text-white hover:bg-emerald-500 disabled:opacity-50"
      >
        {busy ? 'Adding…' : `Add ${count} deliverables`}
      </button>
      {!campaign.launch_date && <span className="text-amber-700">Set a launch date first.</span>}
    </div>
  );
}

// ── Channel sections ──────────────────────────────────────────────────────

function ChannelSection({ channelKey, row, tasks, taskProps, onSave, onRemove }) {
  const meta = CHANNEL_BY_KEY[channelKey];
  const Icon = CHANNEL_ICON[channelKey] || ClipboardList;
  const { linked, staff, staffList, isManager, defaultDue, campaign } = taskProps;
  const open = tasks.filter((t) => !linked.completionFor(t)).length;

  return (
    <section className="rounded-xl border border-gray-200">
      <header className="flex items-center gap-2 border-b border-gray-100 bg-gray-50/70 px-4 py-2.5">
        <Icon className="h-4 w-4 text-gray-500" />
        <h2 className="text-sm font-semibold text-gray-900">{meta.label}</h2>
        <span className="text-xs text-gray-400">{tasks.length ? `${tasks.length - open}/${tasks.length} done` : meta.hint}</span>
        {onRemove && (
          <button onClick={onRemove} title="Remove this channel" className="ml-auto rounded p-1 text-gray-300 hover:bg-gray-100 hover:text-red-600">
            <X className="h-3.5 w-3.5" />
          </button>
        )}
      </header>
      <div className="space-y-3 px-4 py-3">
        {row && <ChannelFields row={row} meta={meta} onSave={onSave} />}
        <div>
          {row && <h3 className="mb-1 text-[11px] font-semibold uppercase tracking-wide text-gray-400">Deliverables</h3>}
          <LinkedTaskList
            tasks={[...tasks].sort((a, b) => (a.due_date || '').localeCompare(b.due_date || ''))}
            linked={linked}
            staff={staff}
            staffList={staffList}
            isManager={isManager}
            defaultDue={defaultDue}
            defaultAssignee={campaign.owner_staff_id || staff?.id}
            extraFields={{
              campaign_id: campaign.id,
              campaign_channel: channelKey,
              campaign_anchor: campaign.launch_date ? 'launch' : null,
            }}
            emptyText="Nothing here yet."
            addLabel="Add deliverable"
            sourceLabel={offsetLabel}
          />
        </div>
      </div>
    </section>
  );
}

function ChannelFields({ row, meta, onSave }) {
  const [editingPlan, setEditingPlan] = useState(false);
  const [plan, setPlan] = useState(row.plan || '');
  const [message, setMessage] = useState(row.message || '');
  const [budget, setBudget] = useState(row.budget ?? '');
  useEffect(() => { setMessage(row.message || ''); setBudget(row.budget ?? ''); }, [row.message, row.budget]);

  return (
    <div className="space-y-3">
      <div>
        <h3 className="mb-0.5 text-[11px] font-semibold uppercase tracking-wide text-gray-400">{meta.planLabel || 'Plan'}</h3>
        {editingPlan ? (
          <div>
            <RichTextField value={plan} onChange={setPlan} multiline autoFocus />
            <div className="mt-1.5 flex gap-2">
              <button onClick={async () => { await onSave({ plan: plan.trim() || null }); setEditingPlan(false); }}
                className="rounded-lg bg-emerald-600 px-2.5 py-1 text-xs font-medium text-white hover:bg-emerald-500">Save</button>
              <button onClick={() => { setPlan(row.plan || ''); setEditingPlan(false); }}
                className="rounded-lg px-2.5 py-1 text-xs text-gray-500 hover:bg-gray-100">Cancel</button>
            </div>
          </div>
        ) : row.plan ? (
          <p className="whitespace-pre-wrap text-sm text-gray-700">
            {renderFormatted(row.plan)}
            <button onClick={() => setEditingPlan(true)} className="ml-2 text-xs text-emerald-700 hover:underline">Edit</button>
          </p>
        ) : (
          <button onClick={() => setEditingPlan(true)} className="text-xs text-emerald-700 hover:underline">Write the plan</button>
        )}
      </div>

      <div className={`grid gap-3 ${meta.hasBudget ? 'sm:grid-cols-[1fr_10rem]' : ''}`}>
        <label className="block">
          <span className="mb-0.5 block text-[11px] font-semibold uppercase tracking-wide text-gray-400">{meta.messageLabel || 'Key message'}</span>
          <input value={message} onChange={(e) => setMessage(e.target.value)}
            onBlur={() => { if ((message.trim() || null) !== (row.message || null)) onSave({ message: message.trim() || null }); }}
            onKeyDown={(e) => { if (e.key === 'Enter') e.currentTarget.blur(); }}
            placeholder="—"
            className="w-full rounded-md border border-gray-200 px-2 py-1 text-sm text-gray-900 focus:outline-none focus:ring-2 focus:ring-emerald-500" />
        </label>
        {meta.hasBudget && (
          <label className="block">
            <span className="mb-0.5 block text-[11px] font-semibold uppercase tracking-wide text-gray-400">Budget ($)</span>
            <input type="number" min="0" step="1" value={budget} onChange={(e) => setBudget(e.target.value)}
              onBlur={() => { const n = budget === '' ? null : Number(budget); if (n !== (row.budget == null ? null : Number(row.budget))) onSave({ budget: n }); }}
              onKeyDown={(e) => { if (e.key === 'Enter') e.currentTarget.blur(); }}
              placeholder="—"
              className="w-full rounded-md border border-gray-200 px-2 py-1 text-sm text-gray-900 focus:outline-none focus:ring-2 focus:ring-emerald-500" />
          </label>
        )}
      </div>

      <CreativeLinks links={row.links || []} onSave={(links) => onSave({ links })} />
    </div>
  );
}

// Canva designs, Drive folders, ad previews, email drafts…
function CreativeLinks({ links, onSave }) {
  const [adding, setAdding] = useState(false);
  const [label, setLabel] = useState('');
  const [url, setUrl] = useState('');
  const add = async (e) => {
    e.preventDefault();
    let u = url.trim();
    if (!u) return;
    if (!/^https?:\/\//i.test(u)) u = `https://${u}`;
    await onSave([...links, { label: label.trim() || u.replace(/^https?:\/\//, '').slice(0, 40), url: u }]);
    setLabel(''); setUrl(''); setAdding(false);
  };
  return (
    <div>
      <h3 className="mb-1 text-[11px] font-semibold uppercase tracking-wide text-gray-400">Creatives & links</h3>
      <div className="flex flex-wrap items-center gap-1.5">
        {links.map((l, i) => (
          <span key={`${l.url}-${i}`} className="group flex items-center gap-1 rounded-full border border-gray-200 bg-white py-0.5 pl-2 pr-1 text-xs">
            <Link2 className="h-3 w-3 text-gray-400" />
            <a href={l.url} target="_blank" rel="noreferrer" className="max-w-[14rem] truncate text-sky-700 hover:underline">{l.label}</a>
            <ExternalLink className="h-3 w-3 text-gray-300" />
            <button onClick={() => onSave(links.filter((_, j) => j !== i))} title="Remove link" className="rounded-full p-0.5 text-gray-300 hover:text-red-600">
              <X className="h-3 w-3" />
            </button>
          </span>
        ))}
        {!adding && (
          <button onClick={() => setAdding(true)} className="flex items-center gap-1 rounded-full px-2 py-0.5 text-xs font-medium text-emerald-700 hover:bg-emerald-500/10">
            <Plus className="h-3 w-3" /> Add link
          </button>
        )}
      </div>
      {adding && (
        <form onSubmit={add} className="mt-1.5 flex flex-col gap-1.5 sm:flex-row">
          <input autoFocus value={label} onChange={(e) => setLabel(e.target.value)} placeholder="Name (e.g. Canva ad set)"
            className="rounded-lg border border-gray-300 bg-gray-50 px-2.5 py-1.5 text-xs sm:w-48" />
          <input value={url} onChange={(e) => setUrl(e.target.value)} placeholder="Link" aria-label="Link"
            className="min-w-0 flex-1 rounded-lg border border-gray-300 bg-gray-50 px-2.5 py-1.5 text-xs" />
          <div className="flex gap-1.5">
            <button type="submit" disabled={!url.trim()} className="rounded-lg bg-emerald-600 px-2.5 py-1.5 text-xs font-medium text-white disabled:opacity-50">Add</button>
            <button type="button" onClick={() => setAdding(false)} className="rounded-lg p-1.5 text-gray-400 hover:bg-gray-100"><X className="h-3.5 w-3.5" /></button>
          </div>
        </form>
      )}
    </div>
  );
}

function Notes({ campaignId, staff, staffList, isManager }) {
  const { notes, loading, error, addNote, removeNote } = useCampaignNotes(campaignId);
  const [draft, setDraft] = useState('');
  const [busy, setBusy]   = useState(false);
  const nameById = Object.fromEntries(staffList.map((s) => [s.id, s.full_name]));
  const submit = async () => {
    if (!draft.trim()) return;
    setBusy(true);
    const added = await addNote(draft);
    setBusy(false);
    if (added) setDraft('');
  };
  return (
    <section>
      <h2 className="mb-1 flex items-center gap-1.5 text-xs font-semibold uppercase tracking-wide text-gray-500">
        <MessageSquare className="h-3.5 w-3.5" /> Notes & results
      </h2>
      <RichTextField value={draft} onChange={setDraft} placeholder="Add an update…" multiline />
      <div className="mt-1.5 flex justify-end">
        <button onClick={submit} disabled={busy || !draft.trim()}
          className="rounded-lg bg-emerald-600 px-2.5 py-1 text-xs font-medium text-white hover:bg-emerald-500 disabled:opacity-50">Add note</button>
      </div>
      {error && <p className="text-xs text-red-600">{error}</p>}
      {!loading && notes.length > 0 && (
        <ul className="mt-2 space-y-2">
          {notes.map((n) => (
            <li key={n.id} className="group rounded-lg bg-gray-50 px-3 py-2">
              <div className="flex items-center justify-between gap-2 text-[11px] text-gray-500">
                <span>
                  <span className="font-medium text-gray-700">{nameById[n.staff_id] || 'Someone'}</span>
                  {' · '}{formatDistanceToNow(new Date(n.created_at), { addSuffix: true })}
                </span>
                {(isManager || n.staff_id === staff?.id) && (
                  <button onClick={() => removeNote(n.id)} title="Delete note" className="text-gray-400 opacity-0 hover:text-red-600 group-hover:opacity-100">
                    <Trash2 className="h-3 w-3" />
                  </button>
                )}
              </div>
              <p className="mt-0.5 whitespace-pre-wrap text-sm text-gray-800">{renderFormatted(n.body)}</p>
            </li>
          ))}
        </ul>
      )}
    </section>
  );
}
