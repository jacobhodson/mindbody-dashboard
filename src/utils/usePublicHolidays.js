import { useState, useEffect, useCallback, useMemo } from 'react';
import { supabase } from '../lib/supabaseClient.js';

/**
 * Public holidays (HR → Leave Planner). Everyone reads; RLS only lets
 * managers add/remove. `byDate` maps ISO date → holiday name so the planner
 * views can shade those days and the leave form can skip them when counting
 * work days.
 */
export function usePublicHolidays() {
  const [holidays, setHolidays] = useState([]);
  const [error, setError]       = useState(null);

  const load = useCallback(async () => {
    const { data, error: err } = await supabase
      .from('public_holidays').select('*').order('holiday_date');
    if (err) setError(err.message);
    else { setHolidays(data || []); setError(null); }
  }, []);

  useEffect(() => { load(); }, [load]);

  const byDate = useMemo(
    () => Object.fromEntries(holidays.map((h) => [h.holiday_date, h.name])),
    [holidays],
  );

  const addHoliday = useCallback(async ({ holiday_date, name }) => {
    const { data, error: err } = await supabase
      .from('public_holidays').insert({ holiday_date, name: name.trim() }).select().single();
    if (err) {
      setError(err.code === '23505' ? 'There is already a holiday on that date.' : err.message);
      return null;
    }
    setHolidays((prev) => [...prev, data].sort((a, b) => a.holiday_date.localeCompare(b.holiday_date)));
    setError(null);
    return data;
  }, []);

  const deleteHoliday = useCallback(async (id) => {
    const { error: err } = await supabase.from('public_holidays').delete().eq('id', id);
    if (err) { setError(err.message); return false; }
    setHolidays((prev) => prev.filter((h) => h.id !== id));
    return true;
  }, []);

  return { holidays, byDate, error, addHoliday, deleteHoliday };
}
