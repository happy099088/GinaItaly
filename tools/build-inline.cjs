#!/usr/bin/env node
// Copies assets/guide-mobile.css and assets/guide-enhance.js inline into each
// guide page, between gx markers. Inline (not <link>/<script src>) so the
// pages' "download offline single file" export keeps working without the
// assets folder. Re-run after editing either asset:  node tools/build-inline.cjs
const fs = require('fs');
const path = require('path');

const ROOT = path.resolve(__dirname, '..');
const PAGES = ['Roma.html', 'PalazzoDucale.html', 'VaticanMuseums.html'];
const css = fs.readFileSync(path.join(ROOT, 'assets/guide-mobile.css'), 'utf8').trim();
const js = fs.readFileSync(path.join(ROOT, 'assets/guide-enhance.js'), 'utf8').trim();

const HEAD = `<!-- gx:mobile:start (generated from assets/guide-mobile.css by tools/build-inline.cjs) -->
  <meta name="theme-color" content="#5c1a14" />
  <style id="gx-mobile">
${css}
  </style>
  <!-- gx:mobile:end -->`;
const BODY = `<!-- gx:enhance:start (generated from assets/guide-enhance.js by tools/build-inline.cjs) -->
  <script id="gx-enhance">
${js}
  </script>
  <!-- gx:enhance:end -->`;

function upsert(text, name, block, anchor) {
  const re = new RegExp(`<!-- gx:${name}:start[\\s\\S]*?<!-- gx:${name}:end -->`);
  if (re.test(text)) return text.replace(re, () => block);
  const i = text.lastIndexOf(anchor);
  if (i < 0) throw new Error('anchor not found: ' + anchor);
  return text.slice(0, i) + block + '\n' + text.slice(i);
}

for (const p of PAGES) {
  const file = path.join(ROOT, p);
  let t = fs.readFileSync(file, 'utf8');
  t = upsert(t, 'mobile', HEAD, '</head>');
  t = upsert(t, 'enhance', BODY, '</body>');
  fs.writeFileSync(file, t);
  console.log('updated', p);
}
