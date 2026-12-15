import { useState, useEffect, useCallback } from 'react';
import { supabase } from '../lib/supabaseClient.js';
import { templateTasks } from './marketing.js';

/**
 * Marketing calendar campaigns, their channel sections and the templates
 * they can be built from. All small tables, loaded whole. RLS: every staff
 * member reads; managers create/delete campaigns; managers or the owner edit
 * a campaign; anyone fills in a channel section. Deliverables are
 * task_templates rows (campaign_id) — load those with
 * useLinkedTasks('campaign_id', …).
 */
export function useCampaigns() {
  const [campaigns, setCampaigns] = useState([]);
  const [channels, setChannels]   = useState([]);
  const [templates, setTemplates] = useState([]);
  const [loading, setLoading]     = useState(true);
  const [error, setError]         = useState(null);

  const load = useCallback(async () => {
    setLoading(true);
    const [c, ch, t] = await Promise.all([
      supabase.from('campaigns').select('*').order('launch_date', { ascending: true, nullsFirst: false }).order('created_at'),
      supabase.from('campaign_channels').select('*').order('position'),
      supabase.from('campaign_templates').select('*').order('position'),
    ]);
    const err = c.error || ch.error || t.error;
    if (err) setError(err.message);
    else {
      setCampaigns(c.data || []);
      setChannels(ch.data || []);
      setTemplates(t.data || []);
      setError(null);
    }
    setLoading(false);
  }, []);

  useEffect(() => { load(); }, [load]);

  /**
   * Creates a campaign, its channel sections and (from a template) its
   * deliverables, assigned to the owner. `taskOwner` is the signed-in staff
   * member (task_templates.owner_staff_id must be them).
   */
  const createCampaign = useCallback(async ({ fields, template, channelKeys, taskOwner }) => {
    const { data: campaign, error: err } = await supabase.from('campaigns')
      .insert({ ...fields, template_key: template?.key || null }).select().single();
    if (err) { setError(err.message); return null; }

    const keys = channelKeys || template?.channels || [];
    let newChannels = [];
    if (keys.length) {
      const { data, error: chErr } = await supabase.from('campaign_channels')
        .insert(keys.map((channel, i) => ({ campaign_id: campaign.id, channel, position: i }))).select();
      if (chErr) setError(chErr.message);
      newChannels = data || [];
    }

    if (template && taskOwner) {
      const res = await insertTemplateTasks(template, campaign, taskOwner);
      if (res.error) setError(`Campaign created, but its deliverables weren't: ${res.error}`);
    }

    setCampaigns((prev) => [...prev, campaign]);
    setChannels((prev) => [...prev, ...newChannels]);
    return campaign;
  }, []);

  const updateCampaign = useCallback(async (id, patch) => {
    const { data, error: err } = await supabase.from('campaigns').update(patch).eq('id', id).select().single();
    if (err) { setError(err.message); return null; }
    setCampaigns((prev) => prev.map((c) => (c.id === id ? data : c)));
    return data;
  }, []);

  const deleteCampaign = useCallback(async (id) => {
    const { error: err } = await supabase.from('campaigns').delete().eq('id', id);
    if (err) { setError(err.message); return false; }
    setCampaigns((prev) => prev.filter((c) => c.id !== id));
    setChannels((prev) => prev.filter((c) => c.campaign_id !== id));
    return true;
  }, []);

  const addChannel = useCallback(async (campaignId, channel) => {
    const position = channels.filter((c) => c.campaign_id === campaignId).length;
    const { data, error: err } = await supabase.from('campaign_channels')
      .insert({ campaign_id: campaignId, channel, position }).select().single();
    if (err) { setError(err.message); return null; }
    setChannels((prev) => [...prev, data]);
    return data;
  }, [channels]);

  const updateChannel = useCallback(async (id, patch) => {
    const { data, error: err } = await supabase.from('campaign_channels')
      .update({ ...patch, updated_at: new Date().toISOString() }).eq('id', id).select().single();
    if (err) { setError(err.message); return null; }
    setChannels((prev) => prev.map((c) => (c.id === id ? data : c)));
    return data;
  }, []);

  const removeChannel = useCallback(async (id) => {
    const { error: err } = await supabase.from('campaign_channels').delete().eq('id', id);
    if (err) { setError(err.message); return false; }
    setChannels((prev) => prev.filter((c) => c.id !== id));
    return true;
  }, []);

  /** Adds a template's deliverables (and any missing channels) to an existing campaign. */
  const applyTemplate = useCallback(async (campaign, template, taskOwner) => {
    const have = new Set(channels.filter((c) => c.campaign_id === campaign.id).map((c) => c.channel));
    const missing = (template.channels || []).filter((k) => !have.has(k));
    if (missing.length) {
      const { data, error: chErr } = await supabase.from('campaign_channels')
        .insert(missing.map((channel, i) => ({ campaign_id: campaign.id, channel, position: have.size + i }))).select();
      if (chErr) { setError(chErr.message); return false; }
      setChannels((prev) => [...prev, ...(data || [])]);
    }
    const res = await insertTemplateTasks(template, campaign, taskOwner);
    if (res.error) { setError(res.error); return false; }
    if (!campaign.template_key) await supabase.from('campaigns').update({ template_key: template.key }).eq('id', campaign.id);
    return true;
  }, [channels]);

  return {
    campaigns, channels, templates, loading, error,
    createCampaign, applyTemplate, updateCampaign, deleteCampaign, addChannel, updateChannel, removeChannel, reload: load,
  };
}

export function canEditCampaign(campaign, staff, isManager) {
  return isManager || (!!staff && campaign.owner_staff_id === staff.id);
}

/** A campaign's running update log, newest first. Anyone can add a note. */
export function useCampaignNotes(campaignId) {
  const [notes, setNotes]     = useState([]);
  const [loading, setLoading] = useState(true);
  const [error, setError]     = useState(null);

  const load = useCallback(async () => {
    if (!campaignId) return;
    setLoading(true);
    const { data, error: err } = await supabase
      .from('campaign_notes').select('*').eq('campaign_id', campaignId).order('created_at', { ascending: false });
    if (err) setError(err.message);
    else setNotes(data || []);
    setLoading(false);
  }, [campaignId]);

  useEffect(() => { load(); }, [load]);

  const addNote = useCallback(async (body) => {
    if (!body?.trim()) return null;
    const { data, error: err } = await supabase
      .from('campaign_notes').insert({ campaign_id: campaignId, body: body.trim() }).select().single();
    if (err) { setError(err.message); return null; }
    setNotes((prev) => [data, ...prev]);
    return data;
  }, [campaignId]);

  const removeNote = useCallback(async (id) => {
    const { error: err } = await supabase.from('campaign_notes').delete().eq('id', id);
    if (err) { setError(err.message); return; }
    setNotes((prev) => prev.filter((n) => n.id !== id));
  }, []);

  return { notes, loading, error, addNote, removeNote };
}

async function insertTemplateTasks(template, campaign, taskOwner) {
  const stamp = Date.now();
  const rows = templateTasks(template, campaign)
    .filter((t) => t.due_date)
    .map((t) => ({
      key:               `campaign-${campaign.id}-${stamp}-${t.order}`,
      label:             t.label,
      scope:             'individual',
      cadence:           'once',
      due_date:          t.due_date,
      owner_staff_id:    taskOwner.id,
      assigned_staff_id: campaign.owner_staff_id || null,
      campaign_id:       campaign.id,
      campaign_channel:  t.channel,
      campaign_anchor:   t.anchor,
    }));
  if (!rows.length) return { count: 0 };
  const { error } = await supabase.from('task_templates').insert(rows);
  return error ? { error: error.message } : { count: rows.length };
}

/** id → title for every campaign (Home checklist tags). */
export function useCampaignTitles() {
  const [titles, setTitles] = useState({});
  useEffect(() => {
    let live = true;
    supabase.from('campaigns').select('id, title').then(({ data }) => {
      if (live) setTitles(Object.fromEntries((data || []).map((c) => [c.id, c.title])));
    });
    return () => { live = false; };
  }, []);
  return titles;
}
