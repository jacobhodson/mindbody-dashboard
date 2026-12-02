import { useState } from 'react';
import { Settings2 } from 'lucide-react';
import { LER_GREEN_AT, LER_ORANGE_AT, lerKeyText } from '../../utils/teamMetrics.js';

const inputClass = 'w-20 rounded-lg border border-gray-300 bg-white px-2 py-1 text-xs text-gray-900';

// The LER colour key for one coach, with an editor for that coach's own
// targets. `target` is undefined while they're on the default bands.
export default function LerTargetEditor({ coach, target, onSave, onClear }) {
  const [open, setOpen] = useState(false);
  const [green, setGreen] = useState('');
  const [orange, setOrange] = useState('');
  const [saving, setSaving] = useState(false);
  const [error, setError] = useState('');

  const toggle = () => {
    setGreen(String(target?.greenAt ?? LER_GREEN_AT));
    setOrange(String(target?.orangeAt ?? LER_ORANGE_AT));
    setError('');
    setOpen(!open);
  };

  const run = async (action) => {
    setSaving(true);
    setError('');
    const ok = await action();
    setSaving(false);
    if (ok) setOpen(false);
    else setError("Couldn't save — try again.");
  };
  const save = () => {
    const g = Number(green), o = Number(orange);
    if (!(o > 0) || !(g > o)) { setError('Both need a number above 0, with green higher than orange.'); return; }
    run(() => onSave(coach.id, g, o));
  };

  return (
    <div className="border-t border-gray-100 px-5 py-2.5 text-[11px] text-gray-400">
      <div className="flex flex-wrap items-center justify-between gap-2">
        <span>{lerKeyText(target)}{target ? ` Set for ${coach.full_name}.` : ' Default targets.'}</span>
        <button onClick={toggle} className="flex items-center gap-1 font-medium text-emerald-700 hover:underline">
          <Settings2 className="h-3 w-3" /> {open ? 'Cancel' : 'Edit LER targets'}
        </button>
      </div>
      {open && (
        <div className="mt-2 flex flex-wrap items-center gap-2 text-xs text-gray-600">
          <label className="flex items-center gap-1.5">
            <span className="text-emerald-600">Green from</span>
            <input type="number" min="0" step="0.1" value={green} onChange={(e) => setGreen(e.target.value)} className={inputClass} />
          </label>
          <label className="flex items-center gap-1.5">
            <span className="text-orange-600">Orange from</span>
            <input type="number" min="0" step="0.1" value={orange} onChange={(e) => setOrange(e.target.value)} className={inputClass} />
          </label>
          <span className="text-red-600">Red below that</span>
          <button disabled={saving} onClick={save} className="rounded-lg bg-emerald-600 px-3 py-1.5 font-medium text-white hover:bg-emerald-500 disabled:opacity-50">
            {saving ? 'Saving…' : 'Save'}
          </button>
          {target && (
            <button disabled={saving} onClick={() => run(() => onClear(coach.id))} className="rounded-lg border border-gray-300 bg-white px-3 py-1.5 font-medium text-gray-600 hover:bg-gray-50 disabled:opacity-50">
              Use default
            </button>
          )}
          {error && <span className="text-red-600">{error}</span>}
        </div>
      )}
    </div>
  );
}
