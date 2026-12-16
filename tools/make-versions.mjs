// Génère la page « Versions » du site (site/versions/index.html) à partir de CHANGELOG.md.
// CHANGELOG.md est la seule source : une section `## X.Y.Z` par version, une liste de puces par section.
// La date de chaque version est celle du commit « Version X.Y.Z : … » (git). À relancer à chaque nouvelle version : npm run versions
import { readFileSync, writeFileSync, mkdirSync } from 'node:fs';
import { execFileSync } from 'node:child_process';
import { dirname, join } from 'node:path';
import { fileURLToPath } from 'node:url';

const root = join(dirname(fileURLToPath(import.meta.url)), '..');
const SITE = 'https://3dinfinite.vercel.app/';
const GH = 'https://github.com/antoineboursier/3DInfinite/releases';

const esc = (s) => s.replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;').replace(/"/g, '&quot;');

/* versions et puces */
const md = readFileSync(join(root, 'CHANGELOG.md'), 'utf8').replace(/\r\n/g, '\n');
const versions = [];
for (const m of md.matchAll(/^## (\d+\.\d+\.\d+)[^\n]*\n([\s\S]*?)(?=^## |\s*$(?![\s\S]))/gm)) {
  const items = m[2].split('\n').filter((l) => /^\s*- /.test(l)).map((l) => l.replace(/^\s*- /, '').trim());
  if (items.length) versions.push({ v: m[1], items });
}
if (!versions.length) throw new Error('Aucune version trouvée dans CHANGELOG.md');

/* dates : commit « Version X.Y.Z » */
const dates = {};
try {
  const log = execFileSync('git', ['log', '--format=%ad|%s', '--date=short'], { cwd: root, encoding: 'utf8' });
  for (const line of log.split('\n')) {
    const m = /^(\d{4}-\d{2}-\d{2})\|Version (\d+\.\d+\.\d+)\b/.exec(line);
    if (m && !dates[m[2]]) dates[m[2]] = m[1];
  }
} catch (e) { console.warn('git indisponible : pages sans dates'); }
const fr = (iso) => new Date(iso + 'T12:00:00').toLocaleDateString('fr-FR', { day: 'numeric', month: 'long', year: 'numeric' });
const anchor = (v) => 'v' + v.replace(/\./g, '-');

const cards = versions.map((x, i) => `
    <article class="ver" id="${anchor(x.v)}">
      <header>
        <h2>Version ${x.v}</h2>
        ${i === 0 ? '<span class="tag">Dernière version</span>' : ''}
        ${dates[x.v] ? `<time datetime="${dates[x.v]}">${fr(dates[x.v])}</time>` : ''}
      </header>
      <ul>
${x.items.map((t) => `        <li>${esc(t)}</li>`).join('\n')}
      </ul>
    </article>`).join('\n');

const latest = versions[0].v;
const html = `<!doctype html>
<html lang="fr">
<head>
<meta charset="utf-8">
<meta name="viewport" content="width=device-width,initial-scale=1">
<title>Versions de 3DInfinite : historique des modifications</title>
<meta name="description" content="Toutes les versions de 3DInfinite et ce qui a changé à chaque fois. Dernière version : ${latest}.">
<link rel="canonical" href="${SITE}versions/">
<meta name="theme-color" content="#0c0a22">
<link rel="icon" href="/img/favicon.svg" type="image/svg+xml">
<link rel="preload" href="/fonts/outfit-latin-600-normal.woff2" as="font" type="font/woff2" crossorigin>
<style>
@font-face{font-family:"Outfit";font-weight:400;font-display:swap;src:url(/fonts/outfit-latin-400-normal.woff2) format("woff2")}
@font-face{font-family:"Outfit";font-weight:500;font-display:swap;src:url(/fonts/outfit-latin-500-normal.woff2) format("woff2")}
@font-face{font-family:"Outfit";font-weight:600;font-display:swap;src:url(/fonts/outfit-latin-600-normal.woff2) format("woff2")}
@font-face{font-family:"Outfit";font-weight:700;font-display:swap;src:url(/fonts/outfit-latin-700-normal.woff2) format("woff2")}
:root{--bg:#0c0a22;--panel:#211c4e;--panel-2:#2c2568;--line:rgba(168,158,255,.22);--fg:#f3f1ff;--muted:#b9b3e6;--accent:#a394ff;--warm:#ff8468;--warm-fg:#2a0f34;--select:#5ee6d8;color-scheme:dark}
*{box-sizing:border-box}
html{scroll-behavior:smooth;scroll-padding-top:84px}
@media (prefers-reduced-motion:reduce){html{scroll-behavior:auto}*{transition:none!important}}
body{margin:0;background:radial-gradient(1000px 600px at 10% -10%,rgba(120,90,255,.34),transparent 70%),radial-gradient(800px 520px at 100% 30%,rgba(255,97,144,.12),transparent 70%),var(--bg);background-repeat:no-repeat;
  color:var(--fg);font:400 17px/1.6 "Outfit",system-ui,-apple-system,"Segoe UI",sans-serif}
img{max-width:100%;height:auto;display:block}
a{color:var(--select)}
:focus-visible{outline:3px solid var(--select);outline-offset:3px;border-radius:6px}
.wrap{max-width:860px;margin:0 auto;padding-left:max(20px,env(safe-area-inset-left));padding-right:max(20px,env(safe-area-inset-right))}
header.top{position:sticky;top:0;z-index:10;background:rgba(12,10,34,.82);backdrop-filter:blur(12px);border-bottom:1px solid var(--line)}
header.top .wrap{display:flex;align-items:center;gap:20px;min-height:68px}
header.top img{height:40px;width:auto}
nav{margin-left:auto;display:flex;gap:6px;align-items:center}
nav a{color:var(--fg);text-decoration:none;padding:8px 12px;border-radius:10px;font-weight:500}
nav a:hover{background:rgba(255,255,255,.09)}
nav a.cta{background:linear-gradient(135deg,#ffab5e,#ff6190);color:var(--warm-fg)}
h1,h2{line-height:1.15;text-wrap:balance;margin:0}
h1{font-size:clamp(2rem,5vw,3.2rem);font-weight:700;letter-spacing:-.01em}
h2{font-size:1.5rem;font-weight:600}
main{padding:56px 0 40px}
.lead{color:var(--muted);margin:16px 0 36px;max-width:42rem}
.ver{background:linear-gradient(160deg,rgba(44,37,104,.9),rgba(33,28,78,.9));border:1px solid var(--line);border-radius:22px;padding:24px 26px;margin-bottom:16px}
.ver header{display:flex;align-items:baseline;flex-wrap:wrap;gap:6px 14px}
.ver:target{border-color:var(--select);box-shadow:0 0 0 3px rgba(94,230,216,.18)}
.tag{background:rgba(94,230,216,.14);color:var(--select);border-radius:99px;padding:2px 12px;font-size:.85rem;font-weight:600}
time{color:var(--muted);font-size:.95rem;margin-left:auto}
.ver ul{margin:14px 0 0;padding-left:22px;color:var(--fg)}
.ver li{margin:7px 0}
.ver li::marker{color:var(--accent)}
footer{border-top:1px solid var(--line);padding:28px 0 44px;color:var(--muted);font-size:.95rem}
footer .wrap{display:flex;gap:16px;flex-wrap:wrap;justify-content:space-between}
@media (max-width:640px){nav a:not(.cta){display:none}main{padding-top:36px}time{margin-left:0;width:100%}}
</style>
</head>
<body>
<header class="top">
  <div class="wrap">
    <a href="/" aria-label="3DInfinite, accueil"><img src="/img/logo.svg" alt="3DInfinite" width="330" height="80"></a>
    <nav aria-label="Navigation principale">
      <a href="/">Accueil</a>
      <a class="cta" href="/#telecharger">Télécharger</a>
    </nav>
  </div>
</header>
<main class="wrap" id="contenu">
  <h1>Versions de 3DInfinite</h1>
  <p class="lead">Tout ce qui a changé, version après version. La plus récente est en haut. Vous utilisez 3DInfinite : le numéro de version s'affiche sur la page d'accueil du logiciel.</p>
${cards}
</main>
<footer>
  <div class="wrap">
    <span>3DInfinite, conçu par Antoine Boursier</span>
    <span><a href="/">Accueil</a> · <a href="${GH}">Téléchargements sur GitHub</a></span>
  </div>
</footer>
</body>
</html>
`;

mkdirSync(join(root, 'site/versions'), { recursive: true });
writeFileSync(join(root, 'site/versions/index.html'), html);
console.log(`site/versions/index.html : ${versions.length} versions (dernière ${latest})`);
