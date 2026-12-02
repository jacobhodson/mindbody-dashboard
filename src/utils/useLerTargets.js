import { useState, useEffect, useCallback } from 'react';
import { supabase } from '../lib/supabaseClient.js';

/**
 * Manager-only per-person LER colour targets (staff_ler_targets):
 * staffId -> { greenAt, orangeAt }. No entry = the default bands, see
 * lerTone() in teamMetrics.js. Only affects colours, never the LER itself.
 */
export function useLerTargets(isManager) {
  const [targets, setTargets] = useState({});

  const load = useCallback(async () => {
    const { data, error } = await supabase.from('staff_ler_targets').select('staff_id, green_at, orange_at');
    if (error) return;
    setTargets(Object.fromEntries((data || []).map((r) => [
      r.staff_id, { greenAt: Number(r.green_at), orangeAt: Number(r.orange_at) },
    ])));
  }, []);

  useEffect(() => { if (isManager) load(); }, [isManager, load]);

  const setTarget = useCallback(async (staffId, greenAt, orangeAt, updatedBy) => {
    const { error } = await supabase.from('staff_ler_targets').upsert({
      staff_id: staffId, green_at: greenAt, orange_at: orangeAt,
      updated_by: updatedBy || null, updated_at: new Date().toISOString(),
    }, { onConflict: 'staff_id' });
    if (!error) await load();
    return !error;
  }, [load]);

  const clearTarget = useCallback(async (staffId) => {
    const { error } = await supabase.from('staff_ler_targets').delete().eq('staff_id', staffId);
    if (!error) await load();
    return !error;
  }, [load]);

  return { targets, setTarget, clearTarget };
}
