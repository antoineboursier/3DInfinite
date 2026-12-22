/* Lampe à projection de texte, bâtie autour du spot IKEA KAPPLAKE.
   Repère : le mur est le plan z = 0, on le regarde depuis z > 0 (x à droite, y en haut) ; le tube est posé contre le mur,
   la LED est sur l'axe à la hauteur zs et éclaire vers le mur. Un rayon qui touche le mur au rayon r traverse la face
   extérieure du tube à la hauteur z = zs (1 - R / r) : chaque lettre du mur devient donc un cône de pointe LED, soustrait au tube.
   Fonctionne tel quel dans Node, dans l'artefact et dans l'appli (il suffit de lui passer le module Manifold). */
function makeLampe({ Manifold, CrossSection, triangulate }) {
  const TAU = Math.PI * 2, D = Math.PI / 180;
  /* spots connus. lampD : diamètre ; grip : épaisseur tenue par les clips ; ledDepth : de la façade intérieure à la source ;
     led : diamètre de la source ; btn : on allume en appuyant sur le spot, il faut donc un bouton en façade.
     KAPPLAKE sans son capot : diamètre IKEA, le reste estimé. Kit Bambu Lab 001 : 59 x 8 mm d'après la boutique, source estimée, interrupteur séparé. */
  const SPOTS = {
    kapplake: { name: 'IKEA KAPPLAKE', lampD: 35, grip: 6.6, ledDepth: 3.6, led: 3, btn: true },
    bambu: { name: 'Bambu Lab LED Lamp Kit 001', lampD: 59, grip: 8, ledDepth: 8, led: 45, btn: false },
  };
  const DEF = {
    lines: ['TEXTE'], W: 320, h: 84, gap: 10, track: 4, justify: false, dx: 0, dy: 0,
    R: 50, wall: 2, H: 66, plate: 2.4,
    ledDepth: 3.6,                 // LED sous la face intérieure de la façade
    zMin: 7, rMax: 212,            // bande découpée : anneau plein côté mur, et limite au-delà de laquelle clips et connecteur feraient de l'ombre
    minF: 0.8, post: 1.6, cablePost: 4, posts: true,
    lampD: 35, fit: 0.3, grip: 6.6, lip: 1.2, leg: 1.3, legArc: 26,
    insert: 1, ledge: 1.2, jeu: .2, sep: true, btnD: 28, btn: true, hang: true, baseFit: .25, cable: true,   // hang : socle mural ; sep : lettres de façade imprimées à part puis collées (jeu : retrait sur leur contour), sinon incrustées pour une impression multicolore
    colBody: '#1f2a52', colLetters: '#f6f3ff',
  };
  const circle = (r, n = 192) => Array.from({ length: n }, (_, i) => [r * Math.cos(i / n * TAU), r * Math.sin(i / n * TAU)]);
  const disc = (r, n) => new CrossSection([circle(r, n)]);
  const ring = (a, b, n) => a > 0 ? disc(b, n).subtract(disc(a, n)) : disc(b, n);
  const rect = (x0, y0, x1, y1) => new CrossSection([[[x0, y0], [x1, y0], [x1, y1], [x0, y1]]]);
  const cyl = (r, z0, z1, n = 256) => Manifold.extrude([circle(r, n)], z1 - z0).translate([0, 0, z0]);
  const slab = (cs, z0, z1) => cs.extrude(z1 - z0).translate([0, 0, z0]);
  const revolved = (pts) => new CrossSection([pts], 'NonZero').revolve(256);
  const sector = (a0, a1, r = 80) => new CrossSection([[[0, 0], ...Array.from({ length: 9 }, (_, i) => { const a = (a0 + (a1 - a0) * i / 8) * D; return [r * Math.cos(a), r * Math.sin(a)]; })]], 'NonZero');
  const parts = (cs) => cs.decompose();
  const memo = {}, once = (name, key, f) => { const k = JSON.stringify(key), c = memo[name]; return c && c.k === k ? c.v : (memo[name] = { k, v: f() }).v; };   // garde le dernier résultat : les pièces qui ne changent pas ne sont pas recalculées
  const morph = (cs, d) => cs.offset(d, 'Miter', 2).offset(-d, 'Miter', 2);   // d < 0 : retire les filaments ; d > 0 : bouche les fentes
  const densify = (c, step) => { const o = []; for (let i = 0; i < c.length; i++) { const a = c[i], b = c[(i + 1) % c.length], n = Math.max(1, Math.ceil(Math.hypot(b[0] - a[0], b[1] - a[1]) / step)); for (let k = 0; k < n; k++) o.push([a[0] + (b[0] - a[0]) * k / n, a[1] + (b[1] - a[1]) * k / n]); } return o; };

  /* ---------- texte ---------- */
  function glyphPolys(font, str, size, track) {
    const polys = []; let x = 0;
    for (const g of font.stringToGlyphs(str)) {
      let cur = null, px = 0, py = 0;
      const push = () => { if (cur && cur.length > 2) polys.push(cur); cur = null; };
      for (const c of g.getPath(x, 0, size).commands) {
        if (c.type === 'M') { push(); cur = [[c.x, -c.y]]; }
        else if (c.type === 'L') cur.push([c.x, -c.y]);
        else if (c.type === 'Q') for (let i = 1; i <= 14; i++) { const u = i / 14, v = 1 - u; cur.push([v * v * px + 2 * v * u * c.x1 + u * u * c.x, -(v * v * py + 2 * v * u * c.y1 + u * u * c.y)]); }
        else if (c.type === 'C') for (let i = 1; i <= 18; i++) { const u = i / 18, v = 1 - u; cur.push([v * v * v * px + 3 * v * v * u * c.x1 + 3 * v * u * u * c.x2 + u * u * u * c.x, -(v * v * v * py + 3 * v * v * u * c.y1 + 3 * v * u * u * c.y2 + u * u * u * c.y)]); }
        if (c.x !== undefined) { px = c.x; py = c.y; }
      }
      push(); x += (g.advanceWidth || 0) / font.unitsPerEm * size + track;
    }
    return polys;
  }
  /* place disponible sur le mur. rGeo : au-delà, les clips et la prise font de l'ombre ; rLed : au-delà, la LED éclaire trop peu
     (éclairement en z² / (r² + z²)², seuil réglé pour 200 mm avec la LED à 60 mm du mur, estimation à revoir avec le vrai spot).
     Le texte tient dans une boîte W x T inscrite dans ce cercle : aucun réglage ne peut donc couper un coin. */
  const zsOf = (p) => p.H - p.plate - p.ledDepth;
  const rGeo = (p) => { const zs = zsOf(p); return Math.max(DEF.rMax * zs / 60, Math.min(300, 1.15 * zs * p.lampD / 2 / (p.grip + 2.7 - p.ledDepth))); };
  const rLed = (zs) => Math.sqrt(Math.max(1, 726.7 * zs - zs * zs));
  /* pourcentages de l'interface -> millimètres. pw, ph : part de la largeur et de la hauteur possibles ; pg : interligne en part de la hauteur des lettres */
  function sizes(o, pw, ph, pg) {
    const p = { ...DEF, ...o }, n = Math.max(1, p.lines.filter((s) => s.trim()).length), r = Math.min(rGeo(p), rLed(zsOf(p))) - 1, k = n + (n - 1) * pg;
    let W = 1.6 * r * pw, h = Math.min(1.2 * r / k, .6 * r) * ph, s = 1; const dx = Math.abs(p.dx), dy = Math.abs(p.dy);
    while (s > .3 && Math.hypot(dx + s * W / 2, dy + s * h * k / 2) > r) s -= .01;   // texte décalé : il rétrécit un peu plutôt que de sortir du cercle
    W *= s; h *= s; return { W, h, gap: h * pg };
  }
  /* mise en page : hauteur de capitale h, la ligne la plus large occupe W ; justify étire chaque ligne à W */
  /* contours des lignes : seule étape qui a besoin de la police, le reste peut tourner en arrière-plan */
  function outline(font, p) {
    const cap = font.charToGlyph('H').getBoundingBox(), size = p.h / (((cap.y2 - cap.y1) || font.unitsPerEm * .7) / font.unitsPerEm);
    return p.lines.map((s) => s.trim()).filter(Boolean).map((s) => glyphPolys(font, s, size, p.track ?? DEF.track)).filter((q) => q.length);
  }
  function layout(art, p) {
    const cs = art.map((q) => new CrossSection(q, 'NonZero')).filter((c) => c.area() > 0);
    if (!cs.length) return null;
    const w = cs.map((c) => { const b = c.bounds(); return b.max[0] - b.min[0]; }), wm = Math.max(...w), n = cs.length, total = n * p.h + (n - 1) * p.gap;
    return CrossSection.union(cs.map((c, i) => { const b = c.bounds(), sx = p.W / (p.justify ? w[i] : wm);
      return c.translate([-(b.min[0] + b.max[0]) / 2, 0]).scale([sx, 1]).translate([p.dx, p.dy + total / 2 - p.h - i * (p.h + p.gap)]); }));
  }

  /* ---------- découpes du tube, dans le tube déroulé (u = angle x R, z) ---------- */
  function openings(text, p, zs, info) {
    const R = p.R, L = Math.PI * R, rOf = (z) => R * zs / (zs - z), zOf = (r) => zs * (1 - R / r), rMin = rOf(p.zMin), B = 2000;
    const art = text.intersect(ring(rMin, p.rMax, 360)), polys = [];
    for (const s of [1, -1]) for (const c of art.intersect(s > 0 ? rect(-B, 0, B, B) : rect(-B, -B, B, 0)).toPolygons())
      polys.push(densify(c, .6).map(([x, y]) => [(Math.abs(y) < 1e-7 ? (x > 0 ? 0 : s * Math.PI) : Math.atan2(y, x)) * R, zOf(Math.hypot(x, y))]));
    if (!polys.length) return null;
    const half = CrossSection.union(polys.length ? [new CrossSection(polys, 'NonZero')] : []);
    let O = CrossSection.union([half, half.translate([2 * L, 0]), half.translate([-2 * L, 0])]).intersect(rect(-L - 14, 0, L + 14, zs));
    O = morph(morph(O.simplify(.012), -p.minF / 2), p.minF / 2).simplify(.01);
    O = CrossSection.union(parts(O).filter((c) => c.area() > 1.5));
    const q = .2, nu = Math.round(2 * L / q), zTop = zOf(p.rMax) + 1, nz = Math.ceil(zTop / q), bars = [];
    const uOf = (i) => (i + .5) * q - L, mod = (i) => ((i % nu) + nu) % nu;
    /* image du tube déroulé (1 = plein) : le tube s'imprime façade en bas, donc du haut de la bande (zTop) vers le mur (z = 0) */
    const m = new Uint8Array(nu * nz).fill(1), rows = Array.from({ length: nz }, () => []);
    for (const c of O.toPolygons()) for (let i = 0; i < c.length; i++) { const a = c[i], b = c[(i + 1) % c.length], lo = Math.min(a[1], b[1]), hi = Math.max(a[1], b[1]);
      for (let j = Math.max(0, Math.ceil((zTop - hi) / q - .5)); j < nz; j++) { const z = zTop - (j + .5) * q; if (z < lo) break; if ((a[1] > z) !== (b[1] > z)) rows[j].push(a[0] + (z - a[1]) / (b[1] - a[1]) * (b[0] - a[0])); } }
    rows.forEach((xs, j) => { xs.sort((a, b) => a - b); for (let k = 0; k + 1 < xs.length; k += 2) { const e = Math.min(nu, Math.ceil((xs[k + 1] + L) / q - .5)), d = Math.max(0, Math.ceil((xs[k] + L) / q - .5)); if (e > d) m.fill(0, j * nu + d, j * nu + e); } });
    /* une tige : ajoutée tout de suite à l'image, retirée des découpes à la fin, d'un seul coup */
    const postAt = (u, w, z0, z1) => { for (const k of [-1, 0, 1]) bars.push(rect(u + k * 2 * L - w / 2, z0, u + k * 2 * L + w / 2, z1));
      const i0 = Math.ceil((u - w / 2 + L) / q - .5), i1 = Math.ceil((u + w / 2 + L) / q - .5);
      for (let j = Math.max(0, Math.ceil((zTop - z1) / q - .5)); j < nz && zTop - (j + .5) * q > z0; j++) for (let i = i0; i < i1; i++) m[j * nu + mod(i)] = 1; };
    if (p.cable) postAt(-L / 2, p.cablePost, 0, zs);   // le câble descend en bas : sa tige cache son ombre
    const runs = (m, j) => { const r = []; let s0 = 0; while (s0 < nu && m[j * nu + s0]) s0++; if (s0 === nu) return [[0, nu]];
      for (let k = 1; k <= nu; k++) if (m[j * nu + mod(s0 + k)]) { const a = k; while (k <= nu && m[j * nu + mod(s0 + k)]) k++; r.push([s0 + a, k - a]); } return r; };
    let n = 0;
    if (p.posts) {
      /* 1. îlots (contreforme des O, A, D...) : une tige traversante */
      const lab = new Int32Array(nu * nz), isl = [], queue = new Int32Array(nu * nz);
      for (let s = 0, id = 0; s < lab.length; s++) if (m[s] && !lab[s]) {
        id++; lab[s] = id; queue[0] = s; let edge = false, end = 1;
        const go = (d) => { if (d >= 0 && d < lab.length && m[d] && !lab[d]) { lab[d] = id; queue[end++] = d; } };
        for (let h = 0; h < end; h++) { const c = queue[h], i = c % nu; if (c < nu || c >= lab.length - nu) edge = true;
          go(i === nu - 1 ? c - i : c + 1); go(i ? c - 1 : c + nu - 1); go(c + nu); go(c - nu); }
        if (edge || end * q * q < .6) continue;
        const cells = Array.from(queue.subarray(0, end));
        let j0 = Infinity, j1 = 0; for (const c of cells) { const j = (c / nu) | 0; j0 = Math.min(j0, j); j1 = Math.max(j1, j); }
        /* la tige part du point le plus bas à l'impression : une seule suffit alors pour tout l'îlot */
        const low = cells.filter((c) => ((c / nu) | 0) === Math.min(j1, j0 + 3)), i0 = low[0] % nu; let a = 0, b = 0; for (const c of low) { let d = c % nu - i0; if (d > nu / 2) d -= nu; if (d < -nu / 2) d += nu; a = Math.min(a, d); b = Math.max(b, d); }
        const i = mod(i0 + Math.round((a + b) / 2));
        while (j0 > 0 && !(m[j0 * nu + i] && lab[j0 * nu + i] !== id)) j0--; while (j1 < nz - 1 && !(m[j1 * nu + i] && lab[j1 * nu + i] !== id)) j1++;
        isl.push([uOf(i), p.post, zTop - (j1 + 1) * q, zTop - j0 * q]);
      }
      for (const t of isl) { postAt(...t); n++; }   // après coup : une tige posée pendant le repérage passerait pour un îlot
      /* 2. matière qui commencerait dans le vide à l'impression (creux du U, pointe du Y...) : une tige dessous */
      /* un départ qui rejoint une matière déjà soutenue en moins de 1,2 mm n'a pas besoin de tige */
      const joins = (m, j, a, w) => { let cur = [a, w]; for (let jj = j + 1; jj <= Math.min(nz - 1, j + 6); jj++) {
        const nx = runs(m, jj).find((r) => mod(cur[0] - r[0]) < r[1] || mod(r[0] - cur[0]) < cur[1]); if (!nx) return false;
        for (const r of runs(m, jj - 1)) if (mod(r[0] - cur[0]) !== 0 && (mod(r[0] - nx[0]) < nx[1] || mod(nx[0] - r[0]) < r[1])) return true;
        cur = nx; } return false; };
      const seen = new Set();
      let from = 1; for (let pass = 0; pass < 60; pass++) { let hit = false;
        for (let j = from; j < nz && !hit; j++) for (const [a, w] of runs(m, j)) { let ok = false; for (let k = 0; k < w && !ok; k++) ok = !!m[(j - 1) * nu + mod(a + k)];
          if (ok || joins(m, j, a, w)) continue;
          /* tige au milieu de la matière 0,8 mm plus loin ; si cela n'a pas suffi, pile sur le point de départ */
          const key = j + '/' + (mod(a) >> 3); let wide = [a, w];
          if (!seen.has(key)) for (let jj = j; jj < Math.min(nz, j + 4); jj++) for (const r of runs(m, jj)) if (mod(a - r[0]) < r[1] && r[1] < 80) wide = r;
          seen.add(key);
          const i = mod(wide[0] + (wide[1] >> 1)); let up = j; while (up > 0 && !m[(up - 1) * nu + i]) up--;
          postAt(uOf(i), p.post, zTop - (j + 5) * q, zTop - up * q + q); from = Math.max(1, up - 7); n++; hit = true; break; }
        if (!hit) break; }
    }
    if (bars.length) O = O.subtract(CrossSection.union(bars));
    info.posts = n;
    return O;
  }
  /* un angle sur deux de la bande déroulée : les morceaux restent petits, donc rapides à découper et presque plats une fois enroulés */
  const comb = (L, n, odd, over, zs) => CrossSection.union(Array.from({ length: n / 2 }, (_, i) => { const d = 2 * L / n, u = -L + (2 * i + odd) * d; return rect(u - over, 0, u + d + over, zs); }));
  /* découpes enroulées autour du tube : chaque point suit son rayon de lumière, de l'intérieur vers l'extérieur */
  function cutters(O, p, zs) {
    const R = p.R, n = 24, a = R - 7, b = (R + 1) / Math.cos(Math.PI / n);
    return [0, 1].map((odd) => O.intersect(comb(Math.PI * R, n, odd, .02, zs))).filter((c) => c.area() > .01).map((c) => c.extrude(1).warp((v) => { const r = v[2] < .5 ? a : b, t = v[0] / R; v[2] = zs - (zs - v[1]) * r / R; v[0] = r * Math.cos(t); v[1] = r * Math.sin(t); }));
  }
  /* paroi percée, en simple maillage d'affichage (pas un volume) : ce que l'on voit et ce qui fait l'ombre pendant les réglages */
  function wallMesh(O, p, zs) {
    const R = p.R, ri = R - p.wall, L = Math.PI * R, n = 64, d = 2 * L / n, S = O ? rect(-L, 0, L, p.H - .5).subtract(O) : rect(-L, 0, L, p.H - .5), V = [], T = [], edge = (u) => Math.abs((u + L) / d - Math.round((u + L) / d)) < 1e-4;
    for (const odd of [0, 1]) {
      const P = S.intersect(comb(L, n, odd, 0, p.H)).toPolygons(), base = V.length / 6, pts = P.flat();
      for (const [u, z] of pts) { const t = u / R, c = Math.cos(t), e = Math.sin(t); V.push(R * c, R * e, z, ri * c, ri * e, zs - (zs - z) * ri / R); }
      for (const [a, b, c] of triangulate(P)) T.push(2 * (base + a), 2 * (base + b), 2 * (base + c), 2 * (base + a) + 1, 2 * (base + c) + 1, 2 * (base + b) + 1);
      let i0 = base; for (const c of P) { for (let i = 0; i < c.length; i++) { const j = (i + 1) % c.length; if (edge(c[i][0]) && Math.abs(c[i][0] - c[j][0]) < 1e-4) continue; const a = 2 * (i0 + i), b = 2 * (i0 + j); T.push(a, a + 1, b, b, a + 1, b + 1); } i0 += c.length; }
    }
    return { verts: new Float32Array(V), tris: new Uint32Array(T) };
  }

  /* ---------- clips du spot, communs à la lampe et à la pièce d'essai ---------- */
  const clips = (p, zi) => once('clips', [p.lampD, p.fit, p.grip, p.lip, p.leg, p.legArc], () => clipsAt0(p)).translate([0, 0, zi + .01]);
  function clipsAt0(p) {
    const r = p.lampD / 2 + p.fit, g = p.grip, l = p.lip;
    const prof = [[r, 0], [r + p.leg + .8, 0], [r + p.leg, .8], [r + p.leg, g + 2 * l + .3], [r + .5, g + 2 * l + .3], [r, g + 2 * l], [r - l, g + l + .2], [r - l, g + l], [r, g]].map(([a, b]) => [a, b]);
    const full = new CrossSection([prof], 'NonZero').revolve(192);
    const wedge = (a) => { const h = p.legArc / 2 * D; return new CrossSection([[[0, 0], ...[-1, -.5, 0, .5, 1].map((k) => [40 * Math.cos(a * D + k * h), 40 * Math.sin(a * D + k * h)])]]).extrude(40).translate([0, 0, -10]); };
    return full.intersect(Manifold.union([-90, -232, -308].map(wedge))).rotate([180, 0, 0]);   // un clip en haut, deux en bas de part et d'autre du connecteur, loin des coins du texte (là où les rayons sont les plus rasants)
  }
  const btnHole = (p) => p.btnD / 2 + .4, cbR = (p) => p.btnD / 2 + 2.5, inner = (p) => p.btn ? cbR(p) + 1 : 0;   // inner : rayon à partir duquel la façade peut porter des lettres
  const drill = (p, H) => cyl(btnHole(p), H - 10, H + 1, 128).add(cyl(cbR(p), H - p.plate - 1, H - p.plate / 2, 128));

  /* partie commune à l'aperçu et à la pièce : cotes, texte, découpes, lettres de façade */
  function plan(art, opt) {
    const p = { ...DEF, ...opt }, R = p.R, zs = zsOf(p), info = { zs };
    if (!opt.rMax) p.rMax = rGeo(p);   // l'ombre des clips recule quand la boîte s'allonge
    const text = layout(art, p); if (!text) return null;
    /* façade : lettres à l'échelle 1 incrustées, qui prolongent celles du mur */
    let F = text.intersect(ring(inner(p), R - 2.4)); F = morph(morph(F, -p.minF / 2), p.minF / 2);
    F = F.intersect(ring(inner(p), R - 2.4));
    F = CrossSection.union([rect(0, 0, 0, 0), ...parts(F).filter((c) => c.area() > 15 && c.offset(-.6, 'Miter', 2).area() > 1)]);   // pas d'éclats de lettres en façade
    return { p, opt, info, text, O: openings(text, p, zs, info), F: F.area() > 2 ? F : null };
  }
  const buttonOf = (p) => { const zb = p.H - p.plate; return !p.btn ? null : once('btn', [p.btnD, p.plate], () => Manifold.union([cyl(p.btnD / 2 + 2, 0, .8, 128), cyl(p.btnD / 2, 0, p.plate + .8, 128), Manifold.cylinder(.4, p.btnD / 2, p.btnD / 2 - .4, 128).translate([0, 0, p.plate + .8])])).translate([0, 0, zb]); };   // collerette côté spot, il dépasse de 1,2 mm de la façade
  const plateOf = (p) => Manifold.union([cyl(p.R, 0, p.plate - .6), Manifold.cylinder(.6, p.R, p.R - .6, 256).translate([0, 0, p.plate - .6])]);
  /* aperçu : tout ce qu'il faut pour voir la boîte et sa lumière, sans calculer le volume à imprimer */
  function preview(art, opt = {}) {
    const q = plan(art, opt); if (!q) return null; const { p, F, O, info } = q, zi = p.H - p.plate;
    const plate = once('face', [p.R, p.plate, p.btn && p.btnD], () => p.btn ? plateOf(p).subtract(cyl(btnHole(p), -1, p.plate + 1, 128)) : plateOf(p)).translate([0, 0, zi]);
    const Rb = p.R - p.wall - p.baseFit, foot = !p.hang ? null : once('foot', Rb, () => cyl(Rb, 0, 3, 96).add(slab(ring(Rb - 1.6, Rb, 96), 0, 8)));   // socle simplifié
    return { p, opt, info, O, F, base: foot, wall: wallMesh(O, p, info.zs), plate, clips: clips(p, zi), letters: F && slab(F, p.H - p.insert, p.H + .05), button: buttonOf(p) };
  }

  function build(art, opt = {}) {
    const q = plan(art, opt); if (!q) return null;
    const { p, info, text, O, F } = q, R = p.R, ri = R - p.wall, H = p.H, zi = H - p.plate, zs = info.zs, hasF = !!F;
    let shell = cyl(R, 0, H - 1).subtract(cyl(ri, -1, H + 1));
    if (p.hang) shell = shell.subtract(revolved([[ri - .5, 3.6], [ri, 4], [ri + .8, 4.7], [ri + .8, 5.3], [ri, 6], [ri - .5, 6.4]]));   // gorge où s'accrochent les languettes du socle
    if (p.cable) {
      const rib = new CrossSection([[[-(R - 1), 0], [-(R - 6), 0], [-(R - 6), 5], [-(R - 1), 10]]].map((c) => c.reverse()), 'NonZero').extrude(1.2).rotate([90, 0, 90]);
      shell = shell.add(rib.translate([1.5, 0, 0])).add(rib.translate([-2.7, 0, 0]));
      shell = shell.subtract(Manifold.union([Manifold.cube([3, 10, 4], true).translate([0, -R, .2]), Manifold.cylinder(10, 1.5, 1.5, 48, true).rotate([90, 0, 0]).translate([0, -R, 2.2])]));
    }
    if (O) for (const c of cutters(O, p, zs)) shell = shell.subtract(c);

    /* derrière les lettres de façade, un évidement laisse passer la lumière */
    let plate = plateOf(p).translate([0, 0, zi]);
    if (hasF) {
      const back = morph(F.offset(-p.ledge, 'Miter', 2).intersect(ring(p.lampD / 2 + p.fit + p.leg + 2.4, R + 10)), -.5);
      let keep = disc(R).subtract(back);
      for (let k = 0; k < 20; k++) { const q = parts(keep); if (q.length < 2) break; q.sort((a, b) => b.area() - a.area()); const b = q[q.length - 1].bounds(), x = (b.min[0] + b.max[0]) / 2; keep = keep.add(rect(x - .8, -R, x + .8, R).intersect(disc(R - 1))); }
      plate = plate.subtract(slab(disc(R).subtract(keep), zi - 1, H - p.insert + .01)).subtract(slab(F, H - p.insert, H + 1));
    }
    const body = (p.btn ? shell.add(plate).subtract(drill(p, H)) : shell.add(plate)).add(clips(p, zi));
    const letters = hasF ? slab(p.jeu > 0 ? F.offset(-p.jeu, 'Miter', 2) : F, H - p.insert, H) : null;
    Object.assign(info, { bodies: body.decompose().length, volume: body.volume(), rText: Math.max(...text.toPolygons().flat().map(([x, y]) => Math.hypot(x, y))) });
    return { p, opt, info, text, O, body, letters, button: buttonOf(p), base: p.hang ? once('base', [R, p.wall, p.baseFit], () => base(p)) : null };
  }

  /* socle mural : il se loge dans le tube, contre le mur. Tout ce qui reste sous 9 mm de haut dans le tube est hors des rayons projetés,
     il ne cache donc rien. Quatre languettes s'accrochent dans la gorge du tube ; l'échancrure du bas laisse passer le câble et bloque la rotation. */
  function base(p) {
    const Rb = p.R - p.wall - p.baseFit, t = 1.6, h = 8;
    let b = cyl(Rb, 0, 3).add(slab(ring(Rb - t, Rb, 256), 0, h));
    const bump = revolved([[Rb - .5, 4.3], [Rb, 4.3], [Rb + .7, 5], [Rb, 5.7], [Rb - .5, 5.7]]);
    for (const a of [30, 130, 200, 320]) {
      const cut = sector(a, a + 18.5).intersect(ring(Rb - t - 1.5, Rb - t, 256)).add(sector(a + 17, a + 18.5).intersect(ring(Rb - t - 1.5, Rb + 1, 256)));
      b = b.subtract(slab(cut, -1, h + 1)).add(bump.intersect(slab(sector(a + 9, a + 17), 0, h)));
    }
    const hole = (x, s) => Manifold.hull([cyl(2.2, -1, 5, 48).translate([x, -s, 0]), cyl(2.2, -1, 5, 48).translate([x, s, 0])]);
    return b.subtract(hole(-28, 0)).subtract(hole(28, 3)).subtract(slab(rect(-3.1, -p.R - 10, 3.1, 10 - p.R), -1, h + 1));   // trou rond à gauche, fente à droite pour régler le niveau
  }

  /* pièce d'essai : la façade réduite, le bouton et les clips, pour vérifier le logement du spot avant la grande impression */
  function testPiece(opt = {}) { const p = { ...DEF, ...opt }, H = p.H; const c = cyl(p.lampD / 2 + 6.5, H - p.plate, H, 128); return (p.btn ? c.subtract(drill(p, H)) : c).add(clips(p, H - p.plate)); }

  /* ---------- projet 3DInfinite ---------- */
  const toPrint = (m, H) => m.rotate([180, 0, 0]).translate([0, 0, H]);     // façade sur le plateau
  function meshOf(m) {
    const g = m.getMesh(), n = g.numProp, N = g.vertProperties.length / n, v = new Float32Array(N * 3), mn = [1e9, 1e9, 1e9], mx = [-1e9, -1e9, -1e9];
    for (let i = 0; i < N; i++) for (let k = 0; k < 3; k++) { const x = v[i * 3 + k] = g.vertProperties[i * n + k]; if (x < mn[k]) mn[k] = x; if (x > mx[k]) mx[k] = x; }
    return { verts: v, tris: new Uint32Array(g.triVerts), min: mn, max: mx };
  }
  const b64 = (a) => { const u = new Uint8Array(a.buffer, a.byteOffset, a.byteLength); let s = ''; for (let i = 0; i < u.length; i += 0x8000) s += String.fromCharCode.apply(null, u.subarray(i, i + 0x8000)); return btoa(s); };
  function doc(items, notes = []) {
    const r = (x) => Math.round(x * 100) / 100, bases = [], objs = items.map(({ name, color, man, at, role }, i) => {
      const m = meshOf(man), c = m.min.map((a, k) => (a + m.max[k]) / 2), s = m.min.map((a, k) => m.max[k] - a);
      for (let k = 0; k < m.verts.length; k++) m.verts[k] -= c[k % 3];
      bases.push({ v: b64(m.verts), t: b64(m.tris), s });
      return { id: i + 1, name, kind: 'import', hole: false, color, base: i, pos: [r(c[0] + at[0]), r(c[1] + at[1]), r(c[2])], rot: [0, 0, 0], size: s.map(r), children: null, ...(role ? { lampe: { role, ...(role === 'let' ? { off: [r(c[0]), r(c[1])] } : {}) } } : {}) };
    });
    return { app: '3DInfinite', version: 1, plate: [256, 256, 256], printer: 0, unit: 'mm', snap: 1, sym: 0, nextId: items.length + notes.length + 1, count: {}, objs,
      notes: notes.map((n, i) => ({ id: items.length + 1 + i, text: n.text, host: null, p: n.p })), bases };
  }
  function toDoc(L) {
    /* rangées de deux : corps et socle derrière, lettres et bouton devant */
    const { p } = L, a = 124 - p.R, b = 132 + p.R, sep = p.sep && L.letters, note = (x, y, text) => ({ p: [x, y - p.R * .8, .01], text }), it = [{ name: 'Corps de lampe', color: p.colBody, man: toPrint(L.body, p.H), at: [a, b], role: 'body' }];
    if (L.letters) it.push({ name: 'Lettres de façade', color: p.colLetters, man: toPrint(L.letters, p.H), at: sep ? [a, a] : [a, b], role: 'let' });
    if (L.button) it.push({ name: 'Bouton', color: p.colBody, man: L.button.translate([0, 0, p.plate - p.H]), at: [b, a], role: 'btn' });
    if (L.base) it.push({ name: 'Socle mural', color: p.colLetters, man: L.base, at: [b, b], role: 'base' });
    const d = doc(it, [note(a, b, 'Façade sur le plateau. Couches de 0,12 mm conseillées sur la bande des lettres. Filament foncé et opaque pour le corps.'), ...(sep ? [note(a, a, 'Lettres : à imprimer à part, dans une autre couleur, puis à coller dans les creux de la façade.')] : []), ...(L.button ? [note(b, a, 'Bouton : à glisser par l\'intérieur, collerette côté spot, avant de clipser le KAPPLAKE sans son diffuseur. Démonte le spot débranché, et ne regarde jamais la LED en face.')] : []), ...(L.base ? [note(b, b, 'Socle : à visser ou à coller au mur, échancrure en bas. La lampe se clipse dessus.')] : [])]);
    d.objs[0].lampe.set = { ...L.opt };   // réglages gardés dans le corps : la lampe reste modifiable après enregistrement dans 3DInfinite
    return d;
  }
  /* essai : le logement du spot et le bouton, plus le socle définitif et une tranche de 9 mm du bas du tube pour vérifier le clipsage */
  const toTestDoc = (p0, L) => { const p = { ...DEF, ...p0 }, it = [{ name: 'Essai du logement', color: p.colBody, man: toPrint(testPiece(p), p.H), at: [40, 50] }, ...(p.btn ? [{ name: 'Bouton', color: p.colBody, man: buttonOf(p).translate([0, 0, p.plate - p.H]), at: [96, 50] }] : [])];
    if (L && L.base) it.push({ name: 'Essai du tube', color: p.colBody, man: L.body.intersect(cyl(p.R + 10, -1, 9)).rotate([180, 0, 0]).translate([0, 0, 9]), at: [120 - p.R, 150] }, { name: 'Socle mural', color: p.colLetters, man: L.base, at: [134 + p.R, 150] });
    return doc(it); };

  /* demande complète, en données simples : se lance aussi bien dans la page que dans un fil à part */
  function run({ kind, art, opt }) {
    const L = kind === 'build' ? build(art, opt) : preview(art, opt); if (!L || !L.O) return null;
    const out = { p: L.p, info: L.info, parts: [] }, half = (m) => meshOf(m.trimByPlane([-1, 0, 0], 0));
    if (kind !== 'build') out.parts.push({ role: 'wall', mesh: L.wall });
    for (const [role, m] of [['plate', L.plate], ['clips', L.clips], ['body', L.body], ['let', L.letters], ['btn', L.button], ['base', L.base]]) if (m) out.parts.push({ role, mesh: meshOf(m), half: kind === 'build' ? half(m) : null });
    if (kind === 'build') Object.assign(out, { doc: toDoc(L), test: toTestDoc(opt, L) });
    return out;
  }
  return { DEF, SPOTS, run, outline, build, preview, sizes, testPiece, toDoc, toTestDoc, meshOf, layout };
}
if (typeof module !== 'undefined') module.exports = makeLampe;
