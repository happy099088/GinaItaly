#!/usr/bin/env node
// Rewrites Wikimedia "Special:FilePath" / thumb.wikimedia.org image links in the
// guide pages to direct upload.wikimedia.org thumbnail URLs.
//
// Why: Special:FilePath is a redirect endpoint that gets rate-limited (HTTP 429)
// when a page loads dozens of photos at once, which leaves blank photo boxes on
// phones. Direct CDN thumbnails load faster, are smaller, and are not throttled.
//
// Usage:  node tools/resolve-wikimedia.cjs [--dry]
// Files whose Commons page does not exist are left untouched and reported, so
// the page's own fallback chain still handles them.

const fs = require('fs');
const path = require('path');

const ROOT = path.resolve(__dirname, '..');
const PAGES = ['Roma.html', 'PalazzoDucale.html', 'VaticanMuseums.html'];
const THUMB_WIDTH = 960; // a standard Wikimedia thumbnail step; sharp on 3x phones
const DRY = process.argv.includes('--dry');
const UA = 'GinaItalyGuide/1.0 (static travel guide; image link resolver)';

const URL_RE = /https:\/\/(?:commons\.wikimedia\.org\/wiki\/Special:FilePath\/|(?:thumb|upload)\.wikimedia\.org\/wikipedia\/commons\/(?:thumb\/)?[0-9a-f]\/[0-9a-f]{2}\/)([^"'`\s?\/]+)[^"'`\s]*/g;

function fileNameOf(raw) {
  let name = raw;
  try { name = decodeURIComponent(raw); } catch { /* keep raw */ }
  return name.replace(/ /g, '_');
}

// Standard thumbnail steps served by thumb.wikimedia.org without throttling.
const STEPS = [250, 330, 500, 960];

function thumbUrlFor(info) {
  // upload.wikimedia.org/wikipedia/commons/a/ab/Name.jpg
  const m = info.url.match(/^https:\/\/upload\.wikimedia\.org\/wikipedia\/commons\/([0-9a-f])\/([0-9a-f]{2})\/([^?]+)/);
  if (!m) return (info.thumburl || info.url).split('?')[0];
  const step = STEPS.filter(s => s < info.width).pop() || STEPS[0];
  const name = m[3];
  // SVG/TIFF/PDF thumbnails are rendered as PNG/JPG.
  const suffix = /\.svg$/i.test(name) ? '.png' : /\.(tiff?|pdf)$/i.test(name) ? '.jpg' : '';
  return `https://thumb.wikimedia.org/wikipedia/commons/thumb/${m[1]}/${m[2]}/${name}/${step}px-${name}${suffix}`;
}

async function queryBatch(names) {
  const params = new URLSearchParams({
    action: 'query', format: 'json', formatversion: '2', redirects: '1',
    prop: 'imageinfo', iiprop: 'url|size', iiurlwidth: String(THUMB_WIDTH),
    titles: names.map(n => 'File:' + n).join('|'),
  });
  for (let attempt = 0; attempt < 5; attempt++) {
    const r = await fetch('https://commons.wikimedia.org/w/api.php?' + params, { headers: { 'User-Agent': UA } });
    if (r.status === 429 || r.status >= 500) { await new Promise(s => setTimeout(s, 3000 * (attempt + 1))); continue; }
    return r.json();
  }
  throw new Error('Commons API kept failing');
}

(async () => {
  const texts = Object.fromEntries(PAGES.map(p => [p, fs.readFileSync(path.join(ROOT, p), 'utf8')]));
  const names = new Set();
  for (const t of Object.values(texts)) for (const m of t.matchAll(URL_RE)) names.add(fileNameOf(m[1]));

  // title as sent -> resolved thumb url
  const resolved = new Map();
  const missing = [];
  const list = [...names];
  for (let i = 0; i < list.length; i += 40) {
    const batch = list.slice(i, i + 40);
    const data = await queryBatch(batch);
    const alias = new Map(); // final title -> original title
    for (const n of batch) alias.set('File:' + n.replace(/_/g, ' '), 'File:' + n.replace(/_/g, ' '));
    for (const k of ['normalized', 'redirects']) {
      for (const x of (data.query && data.query[k]) || []) {
        const orig = alias.get(x.from) || x.from;
        alias.delete(x.from);
        alias.set(x.to, orig);
      }
    }
    for (const page of (data.query && data.query.pages) || []) {
      const orig = (alias.get(page.title) || page.title).slice(5).replace(/ /g, '_');
      const info = page.imageinfo && page.imageinfo[0];
      if (page.missing || !info) { missing.push(orig); continue; }
      resolved.set(orig, thumbUrlFor(info));
    }
    await new Promise(s => setTimeout(s, 400));
  }

  let total = 0;
  for (const p of PAGES) {
    let count = 0;
    const out = texts[p].replace(URL_RE, (whole, raw) => {
      const url = resolved.get(fileNameOf(raw));
      if (!url) return whole;
      count++;
      return url;
    });
    total += count;
    console.log(`${p}: ${count} links rewritten`);
    if (!DRY) fs.writeFileSync(path.join(ROOT, p), out);
  }
  console.log(`resolved ${resolved.size}/${names.size} files, ${total} links rewritten`);
  if (missing.length) console.log('Not on Commons (left as-is, page fallbacks handle them):\n  ' + missing.join('\n  '));
})();
