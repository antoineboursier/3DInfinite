/* Polices variables : lit les axes d'un fichier (épaisseur, largeur...) et fabrique une police ordinaire à la valeur voulue.
   Le moteur est HarfBuzz (hb-subset) : contours, largeurs d'avance et crénage sont exacts, et opentype.js lit le résultat comme n'importe quelle police.
   HarfBuzz et harfbuzzjs : licence MIT, https://github.com/harfbuzz
   Partagé par l'outil texte (src/app.html) et la boîte à lumière (src/lampe/page.html). */
function makeVarFont(wasmBytes) {
  const tagOf = (s) => [...s].reduce((a, c) => (a << 8) + c.charCodeAt(0), 0) >>> 0;
  let hb = null;
  const engine = () => hb || (hb = WebAssembly.instantiate(wasmBytes()).then(({ instance }) => { instance.exports._initialize(); return instance.exports; }));

  /* { axes: [{tag, min, def, max}], inst: [{name, at: {tag: valeur}}] } ou null si la police n'est pas variable */
  function info(buf) {
    const d = new DataView(buf), T = {}; if (buf.byteLength < 12 || ![0x00010000, 0x4f54544f, 0x74727565].includes(d.getUint32(0))) return null;
    for (let i = 0, n = d.getUint16(4); i < n; i++) { const p = 12 + i * 16; T[String.fromCharCode(d.getUint8(p), d.getUint8(p + 1), d.getUint8(p + 2), d.getUint8(p + 3))] = d.getUint32(p + 8); }
    const f = T.fvar; if (!f || !(T.gvar || T.CFF2)) return null;
    const names = {}, nt = T.name;
    if (nt) for (let i = 0, n = d.getUint16(nt + 2), st = nt + d.getUint16(nt + 4); i < n; i++) { const p = nt + 6 + i * 12, id = d.getUint16(p + 6); if (d.getUint16(p) !== 3) continue; if (names[id] && d.getUint16(p + 4) !== 0x409) continue;
      let s = ''; for (let k = 0, l = d.getUint16(p + 8), o = st + d.getUint16(p + 10); k < l; k += 2) s += String.fromCharCode(d.getUint16(o + k)); names[id] = s; }
    const fx = (p) => Math.round(d.getInt32(p) / 65536 * 1000) / 1000, n = d.getUint16(f + 8), as = d.getUint16(f + 10), ni = d.getUint16(f + 12), is = d.getUint16(f + 14), a0 = f + d.getUint16(f + 4), axes = [], inst = [];
    for (let i = 0; i < n; i++) { const p = a0 + i * as; axes.push({ tag: String.fromCharCode(d.getUint8(p), d.getUint8(p + 1), d.getUint8(p + 2), d.getUint8(p + 3)), min: fx(p + 4), def: fx(p + 8), max: fx(p + 12) }); }
    for (let i = 0; i < ni; i++) { const p = a0 + n * as + i * is, at = {}; axes.forEach((x, k) => { at[x.tag] = fx(p + 4 + k * 4); }); inst.push({ name: names[d.getUint16(p)] || '', at }); }
    return { axes, inst };
  }
  /* valeurs d'axes d'un style annoncé par le système (« 14pt ExtraBold ») : l'instance du même nom, sinon le sens des mots */
  const WG = [['extralight|ultralight', 200], ['semilight|demilight', 350], ['semibold|demibold|demi', 600], ['extrabold|ultrabold', 800], ['extrablack|ultrablack', 950], ['thin|hairline', 100], ['light', 300], ['medium', 500], ['black|heavy', 900], ['bold', 700]];
  const WD = [['ultracondensed', 50], ['extracondensed', 62.5], ['semicondensed', 87.5], ['condensed', 75], ['semiexpanded', 112.5], ['extraexpanded', 150], ['expanded', 125]];
  function styleAt(v, style, family = '') {
    const norm = (s) => s.toLowerCase().replace(/\b(regular|normal|roman)\b/g, '').replace(/[^a-z0-9]/g, ''), s = norm(style), bare = s.replace(/^\d+pt/, ''), at = {};
    for (const a of v.axes) at[a.tag] = a.def;
    const hit = v.inst.find((i) => norm(i.name) === s) || v.inst.find((i) => norm(i.name) === bare);
    if (hit) Object.assign(at, hit.at);
    else { const w = WG.find(([r]) => new RegExp(r).test(s)), d = WD.find(([r]) => new RegExp(r).test(s)); at.wght = w ? w[1] : 400; at.wdth = d ? d[1] : 100; if (/italic|oblique/.test(s)) { at.ital = 1; at.slnt = -90; } }
    const pt = /(\d+)\s*pt\b/i.exec(style + ' ' + family); if (pt) at.opsz = +pt[1];
    return clamp(v, at);
  }
  const clamp = (v, at) => Object.fromEntries(v.axes.map((a) => [a.tag, Math.min(a.max, Math.max(a.min, at[a.tag] ?? a.def))]));

  /* police ordinaire (ArrayBuffer) aux valeurs d'axes données */
  async function make(buf, v, at) {
    const x = await engine(), mem = () => new Uint8Array(x.memory.buffer), src = new Uint8Array(buf), p = x.malloc(src.length); mem().set(src, p);
    const blob = x.hb_blob_create(p, src.length, 2, 0, 0), face = x.hb_face_create(blob, 0), inp = x.hb_subset_input_create_or_fail(); x.hb_blob_destroy(blob);
    let out = 0;
    try {
      const all = (s) => { x.hb_set_clear(s); x.hb_set_invert(s); };
      all(x.hb_subset_input_set(inp, 6)); all(x.hb_subset_input_unicode_set(inp));   // toutes les fonctions OpenType, tous les caractères
      x.hb_subset_input_set_flags(inp, 1 | 0x200);                                   // sans hinting (inutile en 3D), sans fermeture par les ligatures
      for (const [t, k] of Object.entries(clamp(v, at))) x.hb_subset_input_pin_axis_location(inp, face, tagOf(t), k);
      out = x.hb_subset_or_fail(face, inp); if (!out) throw new Error('police variable');
      const r = x.hb_face_reference_blob(out), n = x.hb_blob_get_length(r), o = x.hb_blob_get_data(r, 0); if (!n) throw new Error('police variable');
      const res = mem().slice(o, o + n).buffer; x.hb_blob_destroy(r); return res;
    } finally { if (out) x.hb_face_destroy(out); x.hb_subset_input_destroy(inp); x.hb_face_destroy(face); x.free(p); }
  }
  /* crénage par paires (GPOS), y compris rangé en « extension », qu'opentype.js 1.3 ignore : (gauche, droite) -> unités */
  function kerning(buf) {
    const d = new DataView(buf), u = (p) => d.getUint16(p); let G = 0;
    for (let i = 0, n = u(4); i < n; i++) if (d.getUint32(12 + i * 16) === tagOf('GPOS')) G = d.getUint32(12 + i * 16 + 8);
    if (!G) return null;
    const S = G + u(G + 4), F = G + u(G + 6), L = G + u(G + 8), tag = (p) => String.fromCharCode(d.getUint8(p), d.getUint8(p + 1), d.getUint8(p + 2), d.getUint8(p + 3)), scr = {}, look = new Set();
    for (let i = 0; i < u(S); i++) scr[tag(S + 2 + i * 6)] = S + u(S + 6 + i * 6);
    const s = scr.latn || scr.DFLT || Object.values(scr)[0], ls = s && u(s) ? s + u(s) : 0; if (!ls) return null;
    for (let i = 0; i < u(ls + 4); i++) { const p = F + 2 + u(ls + 6 + i * 2) * 6; if (tag(p) === 'kern') { const q = F + u(p + 4); for (let k = 0; k < u(q + 2); k++) look.add(u(q + 4 + k * 2)); } }
    const cover = (p, g) => { const n = u(p + 2); if (u(p) === 1) { for (let a = 0, b = n - 1; a <= b;) { const m = (a + b) >> 1, x = u(p + 4 + m * 2); if (x === g) return m; if (x < g) a = m + 1; else b = m - 1; } return -1; }
      for (let i = 0; i < n; i++) { const q = p + 4 + i * 6; if (g >= u(q) && g <= u(q + 2)) return u(q + 4) + g - u(q); } return -1; };
    const cls = (p, g) => { if (u(p) === 1) { const a = u(p + 2); return g >= a && g < a + u(p + 4) ? u(p + 6 + (g - a) * 2) : 0; } for (let i = 0, n = u(p + 2); i < n; i++) { const q = p + 4 + i * 6; if (g >= u(q) && g <= u(q + 2)) return u(q + 4); } return 0; };
    const bits = (x) => { let n = 0; for (; x; x &= x - 1) n++; return n; }, adv = (p, fm) => fm & 4 ? d.getInt16(p + bits(fm & 3) * 2) : 0, tables = [];
    for (const i of [...look].sort((a, b) => a - b)) { const l = L + u(L + 2 + i * 2), sub = []; for (let k = 0; k < u(l + 4); k++) { let p = l + u(l + 6 + k * 2), t = u(l); if (t === 9) { t = u(p + 2); p += d.getUint32(p + 4); } if (t === 2) sub.push(p); } tables.push(sub); }
    return (a, b) => { let sum = 0;
      for (const sub of tables) for (const p of sub) { const c = cover(p + u(p + 2), a); if (c < 0) continue; const f1 = u(p + 4), f2 = u(p + 6), sz = (bits(f1) + bits(f2)) * 2;
        if (u(p) === 1) { const q = p + u(p + 10 + c * 2); let hit = false; for (let i = 0, n = u(q); i < n; i++) if (u(q + 2 + i * (2 + sz)) === b) { sum += adv(q + 4 + i * (2 + sz), f1); hit = true; break; } if (hit) break; }
        else { sum += adv(p + 16 + (cls(p + u(p + 8), a) * u(p + 14) + cls(p + u(p + 10), b)) * sz, f1); break; } }
      return sum; };
  }
  /* police opentype.js prête à dessiner, aux valeurs d'axes données */
  async function open(buf, v, at) {
    const raw = await make(buf, v, at), font = opentype.parse(raw), k = kerning(raw);
    if (k) { font.position.getKerningTables = () => undefined; font.getKerningValue = (a, b) => k(a.index ?? a, b.index ?? b); }
    return font;
  }
  return { info, styleAt, clamp, open };
}
