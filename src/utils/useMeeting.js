import { useState, useEffect, useCallback } from 'react';
import { supabase } from '../lib/supabaseClient.js';
import { periodStartFor } from './periods.js';
import { meetingCadence } from './meetingAgendas.js';

/**
 * One meeting of a given type (see MEETING_TYPES), keyed by
 * the first day of its period (that week's Monday, the quarter's 1st…). The current (or a future) meeting
 * is created the first time anyone opens it — replacing Notion's weekly auto-created page —
 * so there's no cron job. Past periods that never had a meeting stay empty.
 *
 * Also loads the meeting's items and ratings, and the ids of earlier
 * meetings of the same type (for "Last week's to-dos").
 */
export function useMeeting(type, meetingDate) {
  const [meeting, setMeeting]       = useState(null);
  const [items, setItems]           = useState([]);
  const [ratings, setRatings]       = useState([]);
  const [pastMeetings, setPast]     = useState([]);
  const [loading, setLoading]       = useState(true);
  const [error, setError]           = useState(null);

  const load = useCallback(async () => {
    setLoading(true);
    setError(null);
    try {
      let { data: m, error: mErr } = await supabase
        .from('meetings').select('*').eq('meeting_type', type).eq('meeting_date', meetingDate).maybeSingle();
      if (mErr) throw mErr;

      if (!m && meetingDate >= periodStartFor(meetingCadence(type))) {
        // Two people opening it at once both upsert; ignoreDuplicates makes
        // the loser a no-op, then both read the same row back.
        const { error: insErr } = await supabase
          .from('meetings').upsert({ meeting_type: type, meeting_date: meetingDate }, { onConflict: 'meeting_type,meeting_date', ignoreDuplicates: true });
        if (insErr) throw insErr;
        ({ data: m, error: mErr } = await supabase
          .from('meetings').select('*').eq('meeting_type', type).eq('meeting_date', meetingDate).maybeSingle());
        if (mErr) throw mErr;
      }
      setMeeting(m || null);

      // Up to ~3 months of earlier meetings — enough to catch to-dos that
      // are still open from a few weeks back.
      const { data: past, error: pErr } = await supabase
        .from('meetings').select('id, meeting_date').eq('meeting_type', type)
        .lt('meeting_date', meetingDate).order('meeting_date', { ascending: false }).limit(12);
      if (pErr) throw pErr;
      setPast(past || []);

      if (m) {
        const [{ data: its, error: iErr }, { data: rts, error: rErr }] = await Promise.all([
          supabase.from('meeting_items').select('*').eq('meeting_id', m.id).order('created_at'),
          supabase.from('meeting_ratings').select('*').eq('meeting_id', m.id).order('created_at'),
        ]);
        if (iErr) throw iErr;
        if (rErr) throw rErr;
        setItems(its || []);
        setRatings(rts || []);
      } else {
        setItems([]);
        setRatings([]);
      }
    } catch (e) {
      setError(e.message);
    } finally {
      setLoading(false);
    }
  }, [type, meetingDate]);

  useEffect(() => { load(); }, [load]);

  const updateMeeting = useCallback(async (patch) => {
    if (!meeting) return;
    const { data, error: err } = await supabase.from('meetings').update(patch).eq('id', meeting.id).select().single();
    if (err) { setError(err.message); return; }
    setMeeting(data);
  }, [meeting]);

  const addItem = useCallback(async (section, body) => {
    if (!meeting || !body?.trim()) return null;
    const { data, error: err } = await supabase
      .from('meeting_items').insert({ meeting_id: meeting.id, section, body: body.trim() }).select().single();
    if (err) { setError(err.message); return null; }
    setItems((prev) => [...prev, data]);
    return data;
  }, [meeting]);

  /** Copy one list's entries from an earlier meeting. Returns how many. */
  const copyItems = useCallback(async (fromMeetingId, section) => {
    if (!meeting) return null;
    const { data: source, error: readErr } = await supabase
      .from('meeting_items').select('body').eq('meeting_id', fromMeetingId).eq('section', section).order('created_at');
    if (readErr) { setError(readErr.message); return null; }
    // One insert would stamp every row with the same created_at and lose the
    // order, so space them out.
    const now = Date.now();
    if (!source.length) return 0;
    const { data, error: err } = await supabase.from('meeting_items')
      .insert(source.map((s, i) => ({ meeting_id: meeting.id, section, body: s.body, created_at: new Date(now + i).toISOString() }))).select();
    if (err) { setError(err.message); return null; }
    setItems((prev) => [...prev, ...data.sort((a, b) => a.created_at.localeCompare(b.created_at))]);
    return data.length;
  }, [meeting]);

  const removeItem = useCallback(async (id) => {
    const { error: err } = await supabase.from('meeting_items').delete().eq('id', id);
    if (err) { setError(err.message); return; }
    setItems((prev) => prev.filter((i) => i.id !== id));
  }, []);

  // One rating per person per meeting — re-rating overwrites.
  const saveRating = useCallback(async (staffId, rating, suggestion) => {
    if (!meeting) return;
    const { data, error: err } = await supabase
      .from('meeting_ratings')
      .upsert({ meeting_id: meeting.id, staff_id: staffId, rating, suggestion: suggestion?.trim() || null }, { onConflict: 'meeting_id,staff_id' })
      .select().single();
    if (err) { setError(err.message); return; }
    setRatings((prev) => [...prev.filter((r) => r.staff_id !== staffId), data]);
  }, [meeting]);

  return { meeting, items, ratings, pastMeetings, loading, error, updateMeeting, addItem, copyItems, removeItem, saveRating, reload: load };
}

/** Entries in `section` of an earlier meeting — what was carried from it. */
export function useCarriedItems(meetingId, section) {
  const [items, setItems] = useState([]);
  useEffect(() => {
    if (!meetingId) { setItems([]); return undefined; }
    let cancelled = false;
    supabase.from('meeting_items').select('*').eq('meeting_id', meetingId).eq('section', section).order('created_at')
      .then(({ data, error }) => { if (!cancelled && !error) setItems(data || []); });
    return () => { cancelled = true; };
  }, [meetingId, section]);
  return items;
}

/** The Leadership Huddle's cascade for a week, readable by all staff. */
export function useLeadershipCascade(meetingDate, enabled) {
  const [items, setItems] = useState([]);
  useEffect(() => {
    if (!enabled) return;
    let cancelled = false;
    supabase.rpc('leadership_cascade', { p_meeting_date: meetingDate })
      .then(({ data, error }) => { if (!cancelled && !error) setItems(data || []); });
    return () => { cancelled = true; };
  }, [meetingDate, enabled]);
  return items;
}
