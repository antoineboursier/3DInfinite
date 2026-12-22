// Assemble le module Lumière (essai de lumière et lampe à message) en une seule page.
//  - appli : tools/build-app.mjs appelle assemble({ app: true }) -> app/lampe.html, bibliothèques locales (hors ligne)
//  - artefact : node src/lampe/build.mjs -> release/atelier.html (hors de l'appli), bibliothèques depuis un CDN
import { readFileSync, writeFileSync } from 'node:fs';
import { dirname, join } from 'node:path';
import { fileURLToPath } from 'node:url';
const here = dirname(fileURLToPath(import.meta.url)), root = join(here, '../..'), nm = join(root, 'node_modules'), rd = (f) => readFileSync(join(here, f), 'utf8');
const F = { Rubik: 'rubik/files/rubik-latin-800-normal', 'League Spartan': 'league-spartan/files/league-spartan-latin-900-normal', 'Archivo Black': 'archivo-black/files/archivo-black-latin-400-normal', 'Barlow Condensed': 'barlow-condensed/files/barlow-condensed-latin-800-normal', Anton: 'anton/files/anton-latin-400-normal', 'Titan One': 'titan-one/files/titan-one-latin-400-normal' };
export function assemble({ app = false } = {}) {
  const fonts = Object.fromEntries(Object.entries(F).map(([n, f]) => [n, readFileSync(join(nm, '@fontsource', f + '.woff')).toString('base64')]));
  const put = { '/*__LAMPE_JS__*/': rd('lampe.js'), '/*__LUMIERE_JS__*/': rd('lumiere.js'), '/*__VARFONT_JS__*/': rd('../varfont.js'), __HB_B64__: readFileSync(join(nm, 'harfbuzzjs/dist/harfbuzz-subset.wasm')).toString('base64'), '/*__EN__*/{}': JSON.stringify(JSON.parse(rd('en.json'))),
    '/*__MANIFOLD_JS__*/': readFileSync(join(nm, 'manifold-3d/manifold.js'), 'utf8').replace('export default Module;', ''), __WASM_B64__: readFileSync(join(nm, 'manifold-3d/manifold.wasm')).toString('base64'),
    '/*__FONTS__*/{}': JSON.stringify(fonts), '<!--__HOT__-->': app ? '' : rd('reprise.html') };
  if (app) Object.assign(put, { 'https://cdnjs.cloudflare.com/ajax/libs/three.js/r128/three.min.js': 'vendor/three.min.js', 'https://cdn.jsdelivr.net/npm/three@0.128.0/examples/js/controls/OrbitControls.js': 'vendor/OrbitControls.js',
    'https://cdnjs.cloudflare.com/ajax/libs/opentype.js/1.3.4/opentype.min.js': 'vendor/opentype.min.js', 'https://fonts.googleapis.com/css2?family=Outfit:wght@400;500;600;700&display=swap': 'fonts/outfit.css' });
  let s = rd('page.html');
  for (const [k, v] of Object.entries(put)) { if (!s.includes(k)) throw new Error('motif introuvable : ' + k); s = s.replace(k, () => v); }
  return s;
}
if (process.argv[1] && fileURLToPath(import.meta.url) === join(process.argv[1])) { const out = process.argv[2] || join(root, 'release/atelier.html'); writeFileSync(out, assemble()); console.log(out); }
