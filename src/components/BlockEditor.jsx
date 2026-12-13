import { ArrowUp, ArrowDown, Plus, X } from 'lucide-react';

const input = 'w-full rounded-lg border border-gray-300 bg-gray-50 px-2.5 py-1.5 text-sm text-gray-900 focus:outline-none focus:ring-2 focus:ring-emerald-500';
const iconBtn = 'rounded-md p-1.5 text-gray-500 hover:bg-gray-100 hover:text-gray-800 disabled:opacity-30 disabled:hover:bg-transparent';
const addBtn = 'flex items-center gap-1 text-xs font-medium text-emerald-700 hover:underline';
const check = 'flex items-center gap-2 text-xs text-gray-700';

const newKey = () => `k${crypto.randomUUID().slice(0, 7)}`;
const toLines = (list) => (list || []).join('\n');
const fromLines = (text) => text.split('\n');
const clean = (list) => (list || []).map((s) => s.trim()).filter(Boolean);
const move = (list, i, j) => { const next = [...list]; [next[i], next[j]] = [next[j], next[i]]; return next; };

const COLUMN_TYPES = [
  { key: 'text',   label: 'Text' },
  { key: 'select', label: 'Dropdown' },
  { key: 'person', label: 'Person' },
  { key: 'date',   label: 'Date' },
];

/**
 * Saved cells are matched to a fixed row by its key, which used to be its
 * position ('r0', 'r1'…). Spell the keys out before editing, so adding,
 * removing or reordering rows never moves someone's entries to another row.
 */
const withRowKeys = (rows) => (rows || []).map((r, i) => ({ ...r, key: r.key || `r${i}` }));

/** Drop the blanks left behind while editing. Run on save. */
export function cleanBlockConfig(config) {
  const next = { ...config };
  if (next.prompts) {
    next.prompts = next.prompts
      .map((p) => ({ ...p, title: p.title.trim(), bullets: clean(p.bullets) }))
      .filter((p) => p.title || p.bullets.length);
  }
  if (next.tables) {
    next.tables = next.tables.map((t) => {
      const columns = t.columns
        .map((c) => ({ ...c, label: c.label.trim(), ...(c.type === 'select' ? { options: clean(c.options) } : {}) }))
        .filter((c) => c.label);
      const labelled = columns.some((c) => c.fixed);
      const rows = withRowKeys(t.rows).filter((r) => !labelled || r.label?.trim());
      return { ...t, title: t.title?.trim() || '', hint: t.hint?.trim() || undefined, columns, rows };
    }).filter((t) => t.columns.length);
  }
  if (next.todos) next.todos = { ...next.todos, suggestions: clean(next.todos.suggestions) };
  if (next.rocks) next.rocks = { ...next.rocks, suggestions: clean(next.rocks.suggestions) };
  return next;
}

/** Everything a custom (planning) block can hold, apart from its sub-lists. */
export default function BlockEditor({ config, onChange, quarterly }) {
  const set = (patch) => onChange({ ...config, ...patch });

  return (
    <>
      <PromptsEditor prompts={config.prompts || []} onChange={(prompts) => set({ prompts })} />
      <TablesEditor tables={config.tables || []} onChange={(tables) => set({ tables })} quarterly={quarterly} />

      <fieldset className="space-y-2 rounded-lg border border-gray-200 p-2.5">
        <legend className="px-1 text-xs font-medium text-gray-600">Rocks and tasks</legend>
        <label className={check}>
          <input type="checkbox" checked={!!config.rocks} onChange={(e) => set({ rocks: e.target.checked ? { due: '', suggestions: [] } : undefined })} />
          Set rocks in this block (they show in the Rocks tab)
        </label>
        {config.rocks && (
          <div className="space-y-2 pl-5">
            <label className="flex flex-wrap items-center gap-2 text-xs text-gray-700">
              Due date
              <input type="date" value={config.rocks.due || ''} onChange={(e) => set({ rocks: { ...config.rocks, due: e.target.value } })} className={`${input} !w-auto`} />
              {quarterly && <span className="text-gray-500">Blank = end of the next quarter</span>}
            </label>
            <label className={check}>
              <input type="checkbox" checked={!!config.rocks.details} onChange={(e) => set({ rocks: { ...config.rocks, details: e.target.checked } })} />
              Show “Linked priority” and “Measure of done” columns
            </label>
            <LinesField
              label="Suggested rocks, one per line. Add an owner with “Rock | Owner”."
              value={config.rocks.suggestions}
              onChange={(suggestions) => set({ rocks: { ...config.rocks, suggestions } })}
            />
          </div>
        )}
        <label className={check}>
          <input type="checkbox" checked={!!config.todos} onChange={(e) => set({ todos: e.target.checked ? { label: 'Add task' } : undefined })} />
          Tasks list in this block (they land on each assignee's Home checklist)
        </label>
        {config.todos && (
          <div className="pl-5">
            <LinesField label="Suggested tasks, one per line" value={config.todos.suggestions} onChange={(suggestions) => set({ todos: { ...config.todos, suggestions } })} />
          </div>
        )}
      </fieldset>

      {quarterly && (
        <>
          <label className={check}>
            <input type="checkbox" checked={!config.unnumbered} onChange={(e) => set({ unnumbered: e.target.checked ? undefined : true })} />
            Number this section and list it in the agenda
          </label>
          <p className="rounded-lg bg-gray-50 px-2.5 py-2 text-[11px] text-gray-600">
            Type {'{this quarter}'}, {'{next quarter}'}, {'{next quarter end}'} or {'{plan year}'} in any text and it fills itself in each
            quarter, e.g. Q4 2026, Q1 2027, 31 Mar 2027, 2027.
          </p>
        </>
      )}
    </>
  );
}

function LinesField({ label, value, onChange, rows = 3 }) {
  return (
    <label className="block text-xs text-gray-600">
      {label}
      <textarea value={toLines(value)} onChange={(e) => onChange(fromLines(e.target.value))} rows={Math.max(rows, (value || []).length)} className={`${input} mt-1`} />
    </label>
  );
}

function Order({ i, count, what, onMove, onRemove, removeDisabled }) {
  return (
    <span className="flex shrink-0 items-center">
      <button type="button" onClick={() => onMove(i, i - 1)} disabled={i === 0} title={`Move ${what} up`} className={iconBtn}><ArrowUp className="h-3.5 w-3.5" /></button>
      <button type="button" onClick={() => onMove(i, i + 1)} disabled={i === count - 1} title={`Move ${what} down`} className={iconBtn}><ArrowDown className="h-3.5 w-3.5" /></button>
      <button type="button" onClick={onRemove} disabled={removeDisabled} title={`Remove ${what}`} className={`${iconBtn} hover:text-red-600`}><X className="h-3.5 w-3.5" /></button>
    </span>
  );
}

function PromptsEditor({ prompts, onChange }) {
  const patch = (i, p) => onChange(prompts.map((x, j) => (j === i ? { ...x, ...p } : x)));
  return (
    <fieldset className="space-y-2 rounded-lg border border-gray-200 p-2.5">
      <legend className="px-1 text-xs font-medium text-gray-600">Discussion notes</legend>
      {prompts.length === 0 && <p className="text-xs text-gray-500">None. Add a box of talking points shown at the top of the section.</p>}
      {prompts.map((p, i) => (
        <div key={i} className="space-y-1.5 rounded-lg bg-gray-50 p-2">
          <div className="flex items-center gap-1">
            <input value={p.title} onChange={(e) => patch(i, { title: e.target.value })} placeholder="Box title" aria-label={`Note ${i + 1} title`} className={input} />
            <Order i={i} count={prompts.length} what="note" onMove={(a, b) => onChange(move(prompts, a, b))} onRemove={() => onChange(prompts.filter((_, j) => j !== i))} />
          </div>
          <LinesField label="Points, one per line" value={p.bullets} onChange={(bullets) => patch(i, { bullets })} />
        </div>
      ))}
      <button type="button" onClick={() => onChange([...prompts, { title: '', bullets: [] }])} className={addBtn}><Plus className="h-3.5 w-3.5" /> Add notes</button>
    </fieldset>
  );
}

function TablesEditor({ tables, onChange, quarterly }) {
  const patch = (i, t) => onChange(tables.map((x, j) => (j === i ? { ...x, ...t } : x)));
  const remove = (i) => {
    if (window.confirm(`Remove the table "${tables[i].title || 'Untitled'}"?\n\nAnything typed into it for the current meeting won't show any more.`)) onChange(tables.filter((_, j) => j !== i));
  };
  const add = () => onChange([...tables, {
    key: newKey(), title: '', add_rows: true, rows: [],
    columns: [{ key: newKey(), label: 'Item' }, { key: newKey(), label: 'Notes' }],
  }]);

  return (
    <fieldset className="space-y-2 rounded-lg border border-gray-200 p-2.5">
      <legend className="px-1 text-xs font-medium text-gray-600">Tables</legend>
      {tables.length === 0 && <p className="text-xs text-gray-500">None.</p>}
      {tables.map((t, i) => (
        <details key={t.key} open={!t.title} className="rounded-lg bg-gray-50 p-2">
          <summary className="cursor-pointer text-sm font-medium text-gray-900">
            {t.title || 'New table'} <span className="font-normal text-gray-500">· {t.columns.length} columns{t.rows?.length ? `, ${t.rows.length} set rows` : ''}</span>
          </summary>
          <div className="mt-2 space-y-2">
            <div className="flex items-center gap-1">
              <input value={t.title || ''} onChange={(e) => patch(i, { title: e.target.value })} placeholder="Table title" aria-label={`Table ${i + 1} title`} className={input} />
              <Order i={i} count={tables.length} what="table" onMove={(a, b) => onChange(move(tables, a, b))} onRemove={() => remove(i)} />
            </div>
            <input value={t.hint || ''} onChange={(e) => patch(i, { hint: e.target.value })} placeholder="Guidance above the table (optional)" aria-label={`Table ${i + 1} guidance`} className={input} />
            <ColumnsEditor table={t} onChange={(p) => patch(i, p)} />
            <RowsEditor table={t} onChange={(rows) => patch(i, { rows })} />
            <label className={check}>
              <input type="checkbox" checked={!!t.add_rows} onChange={(e) => patch(i, { add_rows: e.target.checked })} />
              People can add their own rows
            </label>
            {quarterly && (
              <label className={check}>
                <input type="checkbox" checked={!!t.carry} onChange={(e) => patch(i, { carry: e.target.checked })} />
                Offer to start from last quarter's rows
              </label>
            )}
          </div>
        </details>
      ))}
      <button type="button" onClick={add} className={addBtn}><Plus className="h-3.5 w-3.5" /> Add table</button>
    </fieldset>
  );
}

function ColumnsEditor({ table, onChange }) {
  const { columns } = table;
  // The calendar picture reads its columns by key, so those can be renamed
  // but not removed or changed to another type.
  const locked = table.view === 'calendar';
  const set = (next) => onChange({ columns: next });
  const patch = (i, c) => set(columns.map((x, j) => (j === i ? { ...x, ...c } : x)));

  return (
    <div className="space-y-1.5">
      <p className="text-xs font-medium text-gray-600">Columns</p>
      {columns.map((c, i) => (
        <div key={c.key} className="space-y-1">
          <div className="flex items-center gap-1">
            <input value={c.label} onChange={(e) => patch(i, { label: e.target.value })} placeholder="Column name" aria-label={`Column ${i + 1} name`} className={input} />
            {c.fixed ? (
              <span className="w-28 shrink-0 px-2 text-xs text-gray-500">Row names</span>
            ) : (
              <select
                value={c.type || 'text'}
                disabled={locked}
                onChange={(e) => patch(i, { type: e.target.value === 'text' ? undefined : e.target.value, options: e.target.value === 'select' ? (c.options || []) : undefined })}
                aria-label={`Column ${i + 1} type`}
                className={`${input} !w-28 shrink-0 disabled:opacity-60`}
              >
                {COLUMN_TYPES.map((t) => <option key={t.key} value={t.key}>{t.label}</option>)}
              </select>
            )}
            <Order i={i} count={columns.length} what="column" onMove={(a, b) => set(move(columns, a, b))} onRemove={() => set(columns.filter((_, j) => j !== i))} removeDisabled={locked || c.fixed || columns.length === 1} />
          </div>
          {c.type === 'select' && !(locked && c.key === 'month') && (
            <div className="pl-3">
              <LinesField label={`Choices for ${c.label || 'this column'}, one per line`} value={c.options} onChange={(options) => patch(i, { options })} rows={2} />
            </div>
          )}
        </div>
      ))}
      {!locked && (
        <button type="button" onClick={() => set([...columns, { key: newKey(), label: '' }])} className={addBtn}><Plus className="h-3.5 w-3.5" /> Add column</button>
      )}
    </div>
  );
}

function RowsEditor({ table, onChange }) {
  const rows = withRowKeys(table.rows);
  const labelled = table.columns.some((c) => c.fixed);
  if (table.view === 'calendar') return null;

  if (!labelled) {
    const setCount = (n) => onChange(n <= rows.length ? rows.slice(0, n) : [...rows, ...Array.from({ length: n - rows.length }, () => ({ key: newKey() }))]);
    return (
      <label className="flex items-center gap-2 text-xs text-gray-700">
        Rows to start with
        <input type="number" min="0" max="50" value={rows.length} onChange={(e) => setCount(Math.max(0, Math.min(50, Number(e.target.value) || 0)))} className={`${input} !w-20`} />
      </label>
    );
  }
  return (
    <div className="space-y-1.5">
      <p className="text-xs font-medium text-gray-600">Rows</p>
      {rows.map((r, i) => (
        <div key={r.key} className="flex items-center gap-1">
          <input value={r.label || ''} onChange={(e) => onChange(rows.map((x, j) => (j === i ? { ...x, label: e.target.value } : x)))} placeholder="Row name" aria-label={`Row ${i + 1} name`} className={input} />
          <Order i={i} count={rows.length} what="row" onMove={(a, b) => onChange(move(rows, a, b))} onRemove={() => onChange(rows.filter((_, j) => j !== i))} />
        </div>
      ))}
      <button type="button" onClick={() => onChange([...rows, { key: newKey(), label: '' }])} className={addBtn}><Plus className="h-3.5 w-3.5" /> Add row</button>
    </div>
  );
}
