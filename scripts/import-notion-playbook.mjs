#!/usr/bin/env node
/**
 * One-off importer: Notion "THE NEWSTRENGTH PLAYBOOK" → playbook_pages.
 *
 * Input is a folder of Notion-flavoured-markdown snapshots (as returned by the
 * Notion connector's fetch), one file per page:
 *
 *   ---
 *   id: 1b11eae4c6d58084b7fcfbafd353c284
 *   parent: ROOT | <notion id>
 *   title: SALES PLAYBOOK
 *   icon: 🤑
 *   ---
 *   <the page's <content> body, verbatim>
 *
 * Optional <id>.files.json maps notion-file-block:// refs → signed download
 * URLs; those files are re-hosted in the public playbook-media bucket.
 *
 * The dashboard page id IS the Notion id (32 hex = a valid uuid), so re-runs
 * upsert in place. Child order follows the <page> tags in the parent's body.
 *
 *   node scripts/import-notion-playbook.mjs <dir> [--dry] [--only id,id]
 */
import fs from 'node:fs';
import path from 'node:path';
import crypto from 'node:crypto';
import { marked } from 'marked';
import { parseHTML } from 'linkedom';
import { generateJSON } from '@tiptap/html';
import { createClient } from '@supabase/supabase-js';
import { playbookExtensions } from '../src/components/playbook/extensions.js';
import { toEmbedUrl } from '../src/components/playbook/embedNode.js';

const args = process.argv.slice(2);
const dir = args.find((a) => !a.startsWith('--'));
const DRY = args.includes('--dry');
const onlyIdx = args.indexOf('--only');
const ONLY = onlyIdx >= 0 ? new Set(args[onlyIdx + 1].split(',').map(normId)) : null;
if (!dir) { console.error('usage: import-notion-playbook.mjs <dir> [--dry] [--only ids]'); process.exit(1); }

const env = Object.fromEntries(fs.readFileSync(new URL('../.env', import.meta.url), 'utf8')
  .split('\n').filter((l) => /^\w+=/.test(l)).map((l) => [l.slice(0, l.indexOf('=')), l.slice(l.indexOf('=') + 1).trim()]));
const supabase = createClient(env.VITE_SUPABASE_URL, env.SUPABASE_SERVICE_ROLE_KEY, { auth: { persistSession: false } });
const EXT = playbookExtensions({ editable: false });

function normId(s) { return (s.match(/[0-9a-f]{32}/i)?.[0] || s.replace(/-/g, '')).toLowerCase(); }
function toUuid(id) { const h = normId(id); return `${h.slice(0, 8)}-${h.slice(8, 12)}-${h.slice(12, 16)}-${h.slice(16, 20)}-${h.slice(20)}`; }
const esc = (s) => String(s).replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;').replace(/"/g, '&quot;');

// ---------- read snapshots ----------
const pages = new Map();
for (const f of fs.readdirSync(dir).filter((n) => n.endsWith('.md'))) {
  const raw = fs.readFileSync(path.join(dir, f), 'utf8');
  const m = raw.match(/^---\n([\s\S]*?)\n---\n?([\s\S]*)$/);
  if (!m) { console.warn('skip (no header):', f); continue; }
  const meta = Object.fromEntries(m[1].split('\n').map((l) => [l.slice(0, l.indexOf(':')).trim(), l.slice(l.indexOf(':') + 1).trim()]));
  const id = meta.id === 'ROOT' ? 'ROOT' : normId(meta.id);
  const filesPath = path.join(dir, `${meta.id}.files.json`);
  pages.set(id, {
    id,
    parent: meta.parent === 'ROOT' ? 'ROOT' : (meta.parent ? normId(meta.parent) : null),
    title: meta.title, icon: meta.icon || null, body: m[2],
    files: fs.existsSync(filesPath) ? JSON.parse(fs.readFileSync(filesPath, 'utf8')) : {},
  });
}

// Optional shared ref → signed-URL map for every page (_files.json).
const sharedFiles = fs.existsSync(path.join(dir, '_files.json')) ? JSON.parse(fs.readFileSync(path.join(dir, '_files.json'), 'utf8')) : {};
for (const p of pages.values()) p.files = { ...sharedFiles, ...p.files };

// Child order = order of <page url> tags in the parent body.
const childOrder = new Map();
for (const p of pages.values()) {
  const ids = [...p.body.matchAll(/<page url="[^"]*?([0-9a-f]{32})[^"]*"/g)].map((x) => x[1]);
  childOrder.set(p.id, ids);
}

// ---------- assets ----------
async function rehost(url, hint = 'file') {
  const res = await fetch(url);
  if (!res.ok) throw new Error(`download ${res.status}`);
  const buf = Buffer.from(await res.arrayBuffer());
  const type = res.headers.get('content-type') || 'application/octet-stream';
  const ext = (new URL(url).pathname.match(/\.(\w{2,5})$/)?.[1] || type.split('/')[1] || 'bin').toLowerCase();
  const key = `notion/${crypto.createHash('sha1').update(buf).digest('hex').slice(0, 20)}.${ext}`;
  if (!DRY) {
    const { error } = await supabase.storage.from('playbook-media').upload(key, buf, { contentType: type, upsert: true });
    if (error) throw error;
  }
  return supabase.storage.from('playbook-media').getPublicUrl(key).data.publicUrl;
}

// ---------- Notion markdown → HTML ----------
async function toHtml(page, warnings) {
  let s = page.body.replace(/\r/g, '');
  const known = (id) => pages.has(id);

  // Child pages are tree nodes, not body content; databases aren't migrated.
  s = s.replace(/<page url="[^"]*"[^>]*>[\s\S]*?<\/page>/g, '');
  s = s.replace(/<database url="([^"]*)"[^>]*>([\s\S]*?)<\/database>/g, (_, u, t) => `\n\n<p><em>Notion database “${t.replace(/<[^>]+>/g, '').trim()}” — not migrated:</em> <a href="${u}">open in Notion</a></p>\n\n`);

  // Mentions
  s = s.replace(/<mention-(?:user|person)?[^>]*>([\s\S]*?)<\/mention(?:-user|-person)?>/g, '$1');
  s = s.replace(/<mention url="user:[^"]*">([\s\S]*?)<\/mention>/g, '$1');
  s = s.replace(/<mention url="([^"]*)"[^>]*>([\s\S]*?)<\/mention>/g, (_, u, t) => (known(normId(u)) ? `<strong>${t}</strong>` : `<a href="${u}">${t}</a>`));
  s = s.replace(/<mention-page url="([^"]*)"[^>]*>([\s\S]*?)<\/mention-page>/g, (_, u, t) => (known(normId(u)) ? `<strong>${t}</strong>` : `<a href="${u}">${t}</a>`));
  s = s.replace(/<mention-page url="([^"]*)"\s*\/>/g, (_, u) => (pages.get(normId(u)) ? `<strong>${esc(pages.get(normId(u)).title)}</strong>` : `<a href="${u}">Notion page</a>`));
  s = s.replace(/<mention-date start="([^"]*)"[^>]*\/>/g, '$1');
  s = s.replace(/<mention-[a-z]+[^>]*>([\s\S]*?)<\/mention-[a-z]+>/g, '$1');
  s = s.replace(/<mention-[a-z]+[^>]*\/>/g, '');

  // Noise
  s = s.replace(/<image\s*\/>/g, '');
  s = s.replace(/<unknown[^>]*\/>/g, '').replace(/<empty-block\s*\/>/g, '').replace(/<p\s*\/>/g, '');
  s = s.replace(/<\/?span[^>]*>/g, '').replace(/<\/?columns?>/g, '\n\n').replace(/<\/?colgroup>|<col[^>]*\/>/g, '');
  s = s.replace(/ (?:color|width)="[^"]*"/g, '');
  s = s.replace(/\s*\{toggle="true"\}/g, '').replace(/\s*\{color="[^"]*"\}/g, '');
  s = s.replace(/<table-of-contents[^>]*\/>/g, '');

  // Callouts → quote; toggles → bold lead-in + body.
  s = s.replace(/<callout(?: icon="([^"]*)")?[^>]*>/g, (_, ic) => `\n\n<blockquote>\n\n${ic && ic !== "♟️" && !/^https?:/.test(ic) ? `${ic} ` : ''}`);
  s = s.replace(/<\/callout>/g, '\n\n</blockquote>\n\n');
  s = s.replace(/<details[^>]*>\s*<summary>([\s\S]*?)<\/summary>/g, (_, t) => `\n\n<p><strong>${t.trim()}</strong></p>\n\n`);
  s = s.replace(/<\/details>/g, '\n\n');
  s = s.replace(/<toggle(?: heading="h(\d)")?[^>]*>\s*([^\n]*)/g, (_, h, t) => (h ? `\n\n${h <= 2 ? '##' : '###'} ${t}\n\n` : `\n\n<p><strong>${t}</strong></p>\n\n`));
  s = s.replace(/<\/toggle>/g, '\n\n');
  s = s.replace(/<quote>/g, '\n\n<blockquote>\n\n').replace(/<\/quote>/g, '\n\n</blockquote>\n\n');
  // Relative Notion links → absolute.
  s = s.replace(/\]\(\/(?:p\/)?([0-9a-f]{32})[^)]*\)/g, '](https://app.notion.com/p/$1)');

  // HTML headings → markdown headings (dashboard only has h2/h3).
  s = s.replace(/<h([1-6])[^>]*>\s*([\s\S]*?)\s*<\/h\1>/g, (_, l, t) => {
    // Notion sometimes nests whole blocks inside a heading: first paragraph is the heading.
    const [head, ...rest] = t.split(/\n\s*\n/);
    return `\n\n${Number(l) <= 2 ? '##' : '###'} ${head.replace(/\n+/g, ' ')}\n\n${rest.join('\n\n')}\n\n`;
  });
  s = s.replace(/^(#{1,6}) /gm, (_, h) => (h.length <= 2 ? '## ' : '### '));

  // Media
  const media = [];
  const mediaToken = (html) => { media.push(html); return `\n\nMEDIATOKEN${media.length - 1}X\n\n`; };
  const resolve = async (src) => {
    if (page.files[src]?.includes('/playbook-media/')) return page.files[src]; // already re-hosted
    if (src.startsWith('notion-file-block://') || /amazonaws\.com|notion-static|file\.notion\.so|notionusercontent/.test(src)) {
      const signed = page.files[src] || page.files[src.replace(/%20/g, ' ')] || (src.startsWith('http') ? src : null);
      if (!signed) throw new Error(`no download url for ${src}`);
      return rehost(signed);
    }
    // Other hosts (Google Docs image links etc.) expire too — copy when we can.
    if (/^https?:/.test(src)) return rehost(src).catch(() => src);
    return src;
  };
  const jobs = [];
  const image = (alt, src) => {
    const i = media.length; media.push(null);
    jobs.push(resolve(src).then((u) => { media[i] = `<p><img src="${esc(u)}" alt="${esc(alt)}"></p>`; })
      .catch((e) => { warnings.push(`image: ${e.message}`); media[i] = `<p><em>[Image from Notion could not be migrated${alt ? `: ${esc(alt)}` : ''}]</em></p>`; }));
    return `\n\nMEDIATOKEN${i}X\n\n`;
  };
  s = s.replace(/<image source="([^"]*)"[^>]*>([\s\S]*?)<\/image>/g, (_, u, c) => image(c.trim(), u));
  s = s.replace(/<image source="([^"]*)"[^>]*\/>/g, (_, u) => image('', u));
  s = s.replace(/!\[([^\]]*)\]\(<([^>]+)>\)/g, (_, a, u) => image(a, u));
  s = s.replace(/!\[([^\]]*)\]\(([^)\s]+)\)/g, (_, a, u) => image(a, u));
  s = s.replace(/<(video|embed|audio|file|pdf)\s+(?:source|src)="([^"]*)"[^>]*>([\s\S]*?)<\/\1>|<(video|embed|audio|file|pdf)\s+(?:source|src)="([^"]*)"[^>]*\/>/g, (all, t1, u1, cap, t2, u2) => {
    const src = u1 || u2; const caption = (cap || '').replace(/<[^>]+>/g, '').trim();
    const embed = /^https?:/.test(src) ? toEmbedUrl(src) : null;
    if (embed) return mediaToken(`<p>EMBED::${esc(embed)}</p>${caption ? `<p><em>${esc(caption)}</em></p>` : ''}`);
    const i = media.length; media.push(null);
    jobs.push(resolve(src).then((u) => { media[i] = `<p>📎 <a href="${esc(u)}">${esc(caption || decodeURIComponent(u.split('/').pop().split('?')[0]))}</a></p>`; })
      .catch((e) => { warnings.push(`file: ${e.message}`); media[i] = `<p><em>[Attachment from Notion could not be migrated${caption ? `: ${esc(caption)}` : ''}]</em></p>`; }));
    return `\n\nMEDIATOKEN${i}X\n\n`;
  });
  // Bookmarks / bare embeds of supported video hosts on their own line.
  s = s.replace(/^\s*(https?:\/\/(?:www\.)?(?:youtube\.com|youtu\.be|loom\.com|vimeo\.com)\S*)\s*$/gm, (_, u) => (toEmbedUrl(u) ? mediaToken(`<p>EMBED::${esc(toEmbedUrl(u))}</p>`) : u));

  // Block-level HTML tags on their own lines get blank lines around them so
  // the markdown inside (lists, bold, links) is still parsed. <p> wrappers
  // just become paragraph breaks.
  s = s.replace(/^[ \t]*<\/?p>[ \t]*$/gm, '\n');
  s = s.replace(/<p>([\s\S]*?)<\/p>/g, '\n\n$1\n\n');
  s = s.replace(/^[ \t]*(<\/?(?:table|tr|td|th|thead|tbody|ul|ol|li|blockquote)\b[^>]*>)[ \t]*$/gm, '\n\n$1\n\n');

  // Notion indents block children with tabs. Under list items that's nesting
  // (keep); anywhere else (toggle headings, quotes) it would turn into a code
  // block, so dedent.
  const out = []; let inList = false; let inFence = false;
  for (const line of s.split('\n')) {
    if (/^\s*```/.test(line)) inFence = !inFence;
    if (inFence) { out.push(line); continue; }
    if (!/^\s/.test(line) && line.trim()) inList = /^([-*+]|\d+\.)\s/.test(line);
    out.push(/^\t/.test(line) && !inList ? line.replace(/^\t+/, '') : line.replace(/\t/g, '    '));
  }
  s = out.join('\n');

  let html = marked.parse(s, { gfm: true, breaks: false });
  await Promise.all(jobs);
  html = html.replace(/<p>\s*MEDIATOKEN(\d+)X\s*<\/p>|MEDIATOKEN(\d+)X/g, (_, a, b) => media[Number(a ?? b)] || '');
  return html;
}

function postProcess(html, page) {
  const { document } = parseHTML(`<!doctype html><html><body>${html}</body></html>`);
  // GFM task lists → Tiptap taskList markup.
  for (const ul of document.querySelectorAll('ul')) {
    const items = [...ul.children].filter((c) => c.tagName === 'LI');
    if (!items.length || !items.every((li) => li.querySelector(':scope > input[type=checkbox], :scope > p > input[type=checkbox]'))) continue;
    ul.setAttribute('data-type', 'taskList');
    for (const li of items) {
      const box = li.querySelector('input[type=checkbox]');
      li.setAttribute('data-type', 'taskItem');
      li.setAttribute('data-checked', box.hasAttribute('checked') ? 'true' : 'false');
      box.remove();
    }
  }
  // header-row tables: first row cells become <th>.
  for (const t of document.querySelectorAll('table')) {
    const first = t.querySelector('tr');
    if (t.getAttribute('header-row') === 'true' && first) {
      for (const td of [...first.children].filter((c) => c.tagName === 'TD')) {
        const th = document.createElement('th'); th.innerHTML = td.innerHTML; td.replaceWith(th);
      }
    }
  }
  // Notion page links that we imported → keep text only (it's in the tree now).
  for (const a of document.querySelectorAll('a[href]')) {
    const href = a.getAttribute('href');
    if (/notion\.(so|com)/.test(href) && pages.has(normId(href))) {
      const st = document.createElement('strong'); st.textContent = a.textContent || pages.get(normId(href)).title; a.replaceWith(st);
    }
  }
  return document.body.innerHTML;
}

// The Node HTML parser can't match the embed node's descendant selector, so
// embeds travel as "EMBED::<src>" paragraphs and are swapped in here.
function swapEmbeds(node) {
  if (!node.content) return node;
  node.content = node.content.map((c) => {
    const t = c.type === 'paragraph' && c.content?.length === 1 && c.content[0].text?.startsWith('EMBED::') ? c.content[0].text.slice(7) : null;
    return t ? { type: 'embed', attrs: { src: t } } : swapEmbeds(c);
  });
  return node;
}

function tidy(doc) {
  swapEmbeds(doc);
  const blank = (n) => n.type === 'paragraph' && !(n.content || []).some((c) => c.type !== 'hardBreak' && (c.text || '').trim());
  let c = (doc.content || []).filter((n, i, arr) => !(blank(n) && i > 0 && blank(arr[i - 1])));
  while (c.length && (blank(c[0]) || c[0].type === 'horizontalRule')) c.shift();
  while (c.length && (blank(c[c.length - 1]) || c[c.length - 1].type === 'horizontalRule')) c.pop();
  return c.length ? { type: 'doc', content: c } : null;
}

function textOf(node) {
  if (!node) return '';
  if (node.type === 'text') return node.text;
  if (node.type === 'hardBreak') return '\n';
  const inner = (node.content || []).map(textOf).join(node.type === 'doc' || node.type.endsWith('List') || node.type === 'table' || node.type === 'tableRow' ? '\n' : '');
  return ['paragraph', 'heading', 'listItem', 'taskItem', 'tableCell', 'tableHeader'].includes(node.type) ? `${inner}\n` : inner;
}

// ---------- run ----------
const rows = []; const report = [];
for (const p of pages.values()) {
  if (p.id === 'ROOT') continue;
  if (ONLY && !ONLY.has(p.id)) continue;
  const warnings = [];
  const html = postProcess(await toHtml(p, warnings), p);
  const content = tidy(generateJSON(html, EXT));
  const parentKey = p.parent || 'ROOT';
  const siblings = childOrder.get(parentKey) || [];
  const idx = siblings.indexOf(p.id);
  rows.push({
    id: toUuid(p.id),
    parent_id: p.parent && p.parent !== 'ROOT' ? toUuid(p.parent) : null,
    title: p.title.replace(/<[^>]+>/g, '').replace(/\s+/g, ' ').trim() || 'Untitled',
    icon: p.icon && !/^https?:/.test(p.icon) ? p.icon : null,
    content,
    content_text: textOf(content).replace(/\n{2,}/g, '\n').trim(),
    visibility: 'all',
    sort_order: idx >= 0 ? idx : 1000,
  });
  report.push(`${rows.at(-1).title}: ${content ? content.content.length : 0} blocks${warnings.length ? ` ⚠ ${warnings.join('; ')}` : ''}`);
}

// Parents before children so the FK holds.
const depth = (r) => { let d = 0; let cur = pages.get(normId(r.id)); while (cur?.parent && cur.parent !== 'ROOT') { d++; cur = pages.get(cur.parent); } return d; };
rows.sort((a, b) => depth(a) - depth(b));
console.log(report.join('\n'));
if (DRY) {
  fs.writeFileSync(path.join(dir, '_dry.json'), JSON.stringify(rows, null, 1));
  console.log(`\n[dry] ${rows.length} pages → ${path.join(dir, '_dry.json')}`);
} else {
  for (let i = 0; i < rows.length; i += 50) {
    const { error } = await supabase.from('playbook_pages').upsert(rows.slice(i, i + 50), { onConflict: 'id' });
    if (error) { console.error(error); process.exit(1); }
  }
  console.log(`\nupserted ${rows.length} pages`);
}
