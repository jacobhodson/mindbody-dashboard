/**
 * GHL cancellation form → cancellation notices (2026-12-07).
 *
 * The GHL cancellation form's workflow emails staff ("Cancellation Request |
 * <name>") but never called /api/ghl-cancellation, so no GHL notice ever
 * reached the dashboard and every termination landed in the review queue.
 * scheduled-ghl-sync now reads the form's submissions itself: each new one is
 * a notice on the (Sydney) day it was submitted. The webhook stays as a
 * second route; recordNotice marks whichever arrives second as a repeat.
 *
 * Forms: any whose name mentions "cancel", or GHL_CANCELLATION_FORM_IDS
 * (comma-separated) to pin them. Needs the forms.readonly scope on GHL_TOKEN.
 */
import { ghlFetch, LOCATION_ID } from './ghl.js';
import { selectAll, sydneyDate, METRIC_FROM, recordNotice } from './metric-sync.js';

const str = (v) => (typeof v === 'string' && v.trim() ? v.trim() : null);

async function cancellationForms() {
  const pinned = (process.env.GHL_CANCELLATION_FORM_IDS || '').split(',').map((s) => s.trim()).filter(Boolean);
  if (pinned.length) return pinned.map((id) => ({ id, name: id }));
  const forms = [];
  for (let skip = 0; skip < 1000; skip += 50) {
    const data = await ghlFetch('/forms/', { query: { locationId: LOCATION_ID, limit: 50, skip } });
    const rows = data?.forms || [];
    forms.push(...rows);
    if (rows.length < 50) break;
  }
  return forms.filter((f) => /cancel/i.test(f.name || ''));
}

async function submissionsOf(formId, startAt) {
  const all = [];
  for (let page = 1; page <= 50; page++) {
    const data = await ghlFetch('/forms/submissions', {
      query: { locationId: LOCATION_ID, formId, startAt, limit: 100, page },
    });
    const rows = data?.submissions || [];
    all.push(...rows);
    if (rows.length < 100 || !data?.meta?.nextPage) break;
  }
  return all;
}

// Form answers arrive keyed by field key, question label, or (custom
// fields) a bare 20-character GHL field id — the Newstrength form's free-text
// "why are you cancelling" answer is one of those.
const GHL_FIELD_ID = /^[A-Za-z0-9]{20}$/;
function reasonOf(others) {
  const entries = Object.entries(others || {});
  for (const [k, v] of entries) if (/reason|why/i.test(k) && str(v)) return str(v);
  for (const [k, v] of entries) if (GHL_FIELD_ID.test(k) && str(v)) return str(v);
  return null;
}

export async function syncCancellationForms(supabase) {
  const forms = await cancellationForms();
  if (!forms.length) return { forms: 0, note: 'No GHL form with "cancel" in its name' };

  const known = new Set((await selectAll(() => supabase.from('cancellations')
    .select('ghl_submission_id').not('ghl_submission_id', 'is', null).order('id')))
    .map((r) => r.ghl_submission_id));

  let fetched = 0, added = 0, repeats = 0;
  for (const form of forms) {
    const subs = await submissionsOf(form.id, METRIC_FROM.churn);
    fetched += subs.length;
    // Oldest first, so the first notice for a person is the one counted.
    subs.sort((a, b) => String(a.createdAt).localeCompare(String(b.createdAt)));
    for (const s of subs) {
      if (!s?.id || known.has(s.id) || !s.createdAt) continue;
      const others = s.others || {};
      const email = str(s.email) || str(others.email);
      const phone = str(others.phone) || str(s.phone);
      const name = str(s.name) || str(others.full_name)
        || [str(others.first_name), str(others.last_name)].filter(Boolean).join(' ') || null;
      if (!s.contactId && !email && !phone) continue;
      const notice = await recordNotice(supabase, {
        noticeDate: sydneyDate(s.createdAt), source: 'ghl', ghlSubmissionId: s.id,
        ghlContactId: str(s.contactId), name, email: email?.toLowerCase(), phone,
        reason: reasonOf(others), payload: { form: { id: form.id, name: form.name }, submission: s },
      });
      known.add(s.id);
      added++;
      if (notice.duplicate_of) repeats++;
    }
  }
  return { forms: forms.map((f) => f.name), fetched, added, repeats };
}
