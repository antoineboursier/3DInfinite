// Pilotage en direct d'un projet 3DI par Claude. L'appli (bureau) suit toujours le projet ouvert ; le voile, le rechargement
// et le voyant étincelle de la barre du haut ne se déclenchent que pendant que ce module tient le verrou.
// L'appli suit le fichier .3di et un fichier verrou "<projet>.3di.travail". Ce module écrit les deux :
//   const live = new Live('C:/.../Mon projet.3di');
//   await live.begin();                            // pose le verrou : l'appli affiche le voile « Claude travaille »
//   live.step(doc => { live.add(doc, {...}); });   // lit le projet, applique la modification, l'enregistre (l'appli se met à jour)
//   live.end();                                    // retire le verrou : l'utilisateur reprend la main
import fs from 'node:fs';

const wait = (ms) => new Promise((r) => setTimeout(r, ms));
const b64 = (a) => Buffer.from(a.buffer, a.byteOffset, a.byteLength).toString('base64');

export class Live {
  constructor(file) { this.file = file; this.lock = file + '.travail'; }

  /* projet vide, pour partir de zéro */
  static create(file, plate = [256, 256, 256]) {
    const doc = { app: '3DInfinite', version: 1, plate, printer: 0, unit: 'mm', snap: 1, sym: 0, nextId: 1, count: {}, objs: [], bases: [] };
    fs.writeFileSync(file, JSON.stringify(doc));
    return new Live(file);
  }

  doc() { return JSON.parse(fs.readFileSync(this.file, 'utf8')); }
  async begin() { this.beat(); await wait(1500); }                 // laisse à l'appli le temps d'afficher le voile et d'enregistrer les modifications en cours
  beat() { fs.writeFileSync(this.lock, String(Date.now())); }        // le verrou périme au bout de 10 min : on le rafraîchit à chaque étape
  end() { try { fs.unlinkSync(this.lock); } catch (e) { /* déjà retiré */ } }

  /* enregistre de façon atomique (fichier temporaire puis renommage) : l'appli ne lit jamais un fichier à moitié écrit */
  save(doc) {
    const tmp = this.file + '.tmp';
    fs.writeFileSync(tmp, JSON.stringify(doc));
    for (let i = 0; ; i++) {
      try { fs.renameSync(tmp, this.file); break; }
      catch (e) { if (i > 20) throw e; Atomics.wait(new Int32Array(new SharedArrayBuffer(4)), 0, 0, 100); }
    }
    this.beat();
  }

  /* une étape visible : modifie le projet puis laisse le temps de la voir */
  async step(fn, pause = 1400) { const d = this.doc(); await fn(d); this.save(d); await wait(pause); }

  /* maillage d'un objet Manifold : sommets centrés sur l'origine, plus le centre (position de l'objet) et la taille */
  static fromManifold(m) {
    const g = m.getMesh(), n = g.numProp, v = new Float32Array(g.vertProperties.length / n * 3);
    for (let i = 0, j = 0; i < g.vertProperties.length; i += n, j += 3) for (let k = 0; k < 3; k++) v[j + k] = g.vertProperties[i + k];
    const b = m.boundingBox(), c = [0, 1, 2].map((k) => (b.min[k] + b.max[k]) / 2);
    for (let i = 0; i < v.length; i++) v[i] -= c[i % 3];
    return { verts: v, tris: new Uint32Array(g.triVerts), size: [0, 1, 2].map((k) => b.max[k] - b.min[k]), center: c };
  }

  /* ajoute un objet à partir d'un maillage de Live.fromManifold ; pos = centre dans le monde (par défaut, là où le maillage a été construit) */
  add(doc, { name, color = '#ff9a52', mesh, pos, rot = [0, 0, 0], hole = false }) {
    doc.bases.push({ v: b64(mesh.verts), t: b64(mesh.tris), s: mesh.size });
    const o = { id: doc.nextId++, name, kind: 'shape', hole, color, base: doc.bases.length - 1, pos: pos || mesh.center, rot, size: [...mesh.size], children: null };
    doc.objs.push(o);
    return o;
  }
  find(doc, name) { return doc.objs.find((o) => o.name === name); }
}
export { wait };
