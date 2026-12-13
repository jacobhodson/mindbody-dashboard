import { useState, useEffect, useCallback } from 'react';
import { supabase } from '../lib/supabaseClient.js';
import { MEETING_TYPES } from './meetingAgendas.js';

/**
 * Which meeting types this person can see, and which are open right now
 * (meeting_type_settings, 20261213010000_meeting_visibility.sql). RLS
 * enforces the same rules; this only decides which tabs to show. Until the
 * settings load, coaches see just the Team Meeting.
 */
export function useMeetingAccess(isManager) {
  const [settings, setSettings] = useState({});
  const [loading, setLoading]   = useState(true);
  const [error, setError]       = useState(null);

  useEffect(() => {
    let cancelled = false;
    supabase.from('meeting_type_settings').select('*').then(({ data, error: err }) => {
      if (cancelled) return;
      if (err) setError(err.message);
      else setSettings(Object.fromEntries((data || []).map((s) => [s.meeting_type, s])));
      setLoading(false);
    });
    return () => { cancelled = true; };
  }, []);

  const isOpen = (type) => settings[type]?.is_open ?? true;
  const forTeam = (type) => (settings[type] ? settings[type].audience === 'team' : type === 'team');
  const canSee = (type) => isManager || (forTeam(type) && isOpen(type));

  const setOpen = useCallback(async (type, open) => {
    const { data, error: err } = await supabase.from('meeting_type_settings')
      .update({ is_open: open, updated_at: new Date().toISOString() }).eq('meeting_type', type).select().single();
    if (err) { setError(err.message); return; }
    setError(null);
    setSettings((prev) => ({ ...prev, [type]: data }));
  }, []);

  return { loading, error, isOpen, forTeam, setOpen, visible: Object.keys(MEETING_TYPES).filter(canSee) };
}
