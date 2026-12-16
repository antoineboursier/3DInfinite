/* Géométrie des profils : arrondi des angles en 2D, puis extrusion avec arête haute / basse arrondie ou chanfreinée. */
function makeGeom(wasm){
  const {Manifold, CrossSection, Mesh} = wasm;
  const CORNER = 25*Math.PI/180;

  function dedupe(c){
    const out=[]; for(const p of c){ const q=out[out.length-1]; if(!q || Math.hypot(p[0]-q[0],p[1]-q[1])>1e-5) out.push(p); }
    while(out.length>1 && Math.hypot(out[0][0]-out[out.length-1][0],out[0][1]-out[out.length-1][1])<=1e-5) out.pop();
    return out;
  }


  const polyArea=c=>{ let a=0; for(let i=0,n=c.length;i<n;i++){ const p=c[i], q=c[(i+1)%n]; a+=p[0]*q[1]-q[0]*p[1]; } return a/2; };
  /* Nettoyage 2D avant extrusion : points trop proches, simplification (Douglas-Peucker), débris et trous minuscules, filaments.
     Les seuils sont en mm ; opts.open > 0 ajoute une ouverture morphologique (supprime ce qui est plus fin que 2 x open). */
  function cleanPolys(polys, o){
    o=o||{}; const minDist=o.minDist||0, eps=o.eps||0, minArea=o.minArea||0, open=o.open||0;
    let ps=polys.map(c=>{ if(!minDist) return c; const out=[]; for(const p of c){ const q=out[out.length-1]; if(!q||Math.hypot(p[0]-q[0],p[1]-q[1])>=minDist) out.push(p); }
      while(out.length>1&&Math.hypot(out[0][0]-out[out.length-1][0],out[0][1]-out[out.length-1][1])<minDist) out.pop(); return out; }).filter(c=>c.length>2);
    if(!ps.length) return [];
    let cs=new CrossSection(ps,"EvenOdd");
    const step=n=>{ cs.delete(); cs=n; };
    if(open>0){ const e=cs.offset(-open,"Miter",2); step(e.offset(open,"Miter",2)); e.delete(); }
    if(eps>0) step(cs.simplify(eps));
    ps=cs.toPolygons().map(dedupe).filter(c=>c.length>2&&Math.abs(polyArea(c))>=minArea);
    cs.delete(); return ps;
  }

  /* Arrondit les angles vifs d'un contour fermé, façon « rayon d'angle » : les courbes (suites de petits segments) ne sont pas touchées,
     et le rayon se réduit tout seul quand le côté est trop court. */
  function roundContour(c, r){
    /* r : un rayon pour tous les angles, ou une fonction (sommet -> rayon) pour un rayon par angle */
    const rad=typeof r==='function'?r:()=>r;
    const n=c.length; if(n<3 || (typeof r!=='function' && r<=0)) return c;
    const cum=new Float64Array(n+1), turn=new Float64Array(n);
    for(let i=0;i<n;i++){ const a=c[i], b=c[(i+1)%n]; cum[i+1]=cum[i]+Math.hypot(b[0]-a[0],b[1]-a[1]); }
    const L=cum[n], corners=[];
    for(let i=0;i<n;i++){
      const p=c[(i+n-1)%n], q=c[i], s=c[(i+1)%n];
      const ax=q[0]-p[0], ay=q[1]-p[1], bx=s[0]-q[0], by=s[1]-q[1];
      turn[i]=Math.abs(Math.atan2(ax*by-ay*bx, ax*bx+ay*by));
      if(turn[i]>CORNER) corners.push(i);
    }
    if(!corners.length) return c;
    const m=corners.length, t=new Float64Array(m);
    for(let k=0;k<m;k++){
      const i=corners[k], prev=corners[(k+m-1)%m], next=corners[(k+1)%m];
      let lb=cum[i]-cum[prev]; if(lb<=0) lb+=L;
      let lf=cum[next]-cum[i]; if(lf<=0) lf+=L;
      const rr=rad(c[i]), want=rr<=0 ? 0 : turn[i]>3.1 ? Infinity : rr*Math.tan(turn[i]/2);
      t[k]=Math.min(want, lb/2, lf/2); if(t[k]<1e-4) t[k]=0;
    }
    const at=s=>{ s=((s%L)+L)%L; let lo=0, hi=n-1; while(lo<hi){ const mid=(lo+hi+1)>>1; if(cum[mid]<=s) lo=mid; else hi=mid-1; }
      const a=c[lo], b=c[(lo+1)%n], len=cum[lo+1]-cum[lo]||1, u=(s-cum[lo])/len;
      return {p:[a[0]+(b[0]-a[0])*u, a[1]+(b[1]-a[1])*u], d:[(b[0]-a[0])/len,(b[1]-a[1])/len]}; };
    const out=[];
    for(let k=0;k<m;k++){
      const i=corners[k], nk=(k+1)%m, j=corners[nk];
      /* le coin i */
      if(t[k]===0) out.push(c[i]);
      else{
        const A=at(cum[i]-t[k]-1e-9), B=at(cum[i]+t[k]+1e-9);
        const phi=Math.abs(Math.atan2(A.d[0]*B.d[1]-A.d[1]*B.d[0], A.d[0]*B.d[0]+A.d[1]*B.d[1]));
        const chord=Math.hypot(B.p[0]-A.p[0],B.p[1]-A.p[1]);
        out.push(A.p);
        if(phi>1e-3 && chord>1e-6){
          const R=chord/(2*Math.sin(phi/2)), h=4/3*Math.tan(phi/4)*R, N=Math.max(4,Math.ceil(phi/(9*Math.PI/180)));
          const c1=[A.p[0]+A.d[0]*h,A.p[1]+A.d[1]*h], c2=[B.p[0]-B.d[0]*h,B.p[1]-B.d[1]*h];
          for(let s=1;s<N;s++){ const u=s/N, v=1-u, w0=v*v*v, w1=3*v*v*u, w2=3*v*u*u, w3=u*u*u;
            out.push([w0*A.p[0]+w1*c1[0]+w2*c2[0]+w3*B.p[0], w0*A.p[1]+w1*c1[1]+w2*c2[1]+w3*B.p[1]]); }
        }
        out.push(B.p);
      }
      /* les sommets conservés entre ce coin et le suivant */
      let a=cum[i]+t[k], b=cum[j]-t[nk]; if(b<=a-1e-9 || (m===1)) b+=L;
      for(let q=1;q<n;q++){ const v=(i+q)%n; if(v===j) break; let s=cum[v]; if(s<a) s+=L; if(s>a+1e-7 && s<b-1e-7) out.push(c[v]); }
    }
    return dedupe(out);
  }

  /* contours sources -> section propre (angles arrondis, contour évidé éventuel) */
  function buildSection(src, fill, r, outline, ct){
    let cs=new CrossSection(src, fill||'NonZero');
    { const ps=cleanPolys(cs.toPolygons(),{minDist:.005,eps:.001,minArea:.02}); if(ps.length){ cs.delete(); cs=new CrossSection(ps,'EvenOdd'); } }
    /* contour (socle) : la silhouette est agrandie (ou rétrécie) de ct mm, angles arrondis */
    if(ct){ const g=cs.offset(ct,'Round',2,96); cs.delete(); cs=g; if(cs.isEmpty()) return cs; }
    if(typeof r==='function'||r>0){ const polys=cs.toPolygons().map(dedupe).filter(c=>c.length>2).map(c=>roundContour(c,r)); cs.delete(); cs=new CrossSection(polys,'EvenOdd'); }
    if(outline>0){ const inner=cs.offset(-outline,'Miter',4); const ring=cs.subtract(inner); inner.delete(); if(!ring.isEmpty()){ cs.delete(); cs=ring; } else ring.delete(); }
    return cs;
  }

  function insetNormals(c){
    const n=c.length, out=new Array(n);
    for(let i=0;i<n;i++){
      const p=c[(i+n-1)%n], q=c[i], s=c[(i+1)%n];
      let ax=q[0]-p[0], ay=q[1]-p[1], bx=s[0]-q[0], by=s[1]-q[1];
      const la=Math.hypot(ax,ay)||1, lb=Math.hypot(bx,by)||1; ax/=la; ay/=la; bx/=lb; by/=lb;
      /* la matière est à gauche du sens de parcours */
      let nx=-(ay+by), ny=ax+bx; const ln=Math.hypot(nx,ny);
      if(ln<1e-6){ out[i]=[-ay,ax]; continue; }
      nx/=ln; ny/=ln; const cosH=Math.max(.25, nx*-ay+ny*ax);
      out[i]=[nx/cosH, ny/cosH];
    }
    return out;
  }
  function insetInfo(c){
    const n=c.length, info=insetNormals(c).map(nn=>({n:nn,rho:Infinity}));
    const turn=new Float64Array(n), ex=new Float64Array(n), ey=new Float64Array(n), el=new Float64Array(n);
    for(let i=0;i<n;i++){ const q=c[i], s=c[(i+1)%n]; ex[i]=s[0]-q[0]; ey[i]=s[1]-q[1]; el[i]=Math.hypot(ex[i],ey[i])||1e-12; }
    for(let i=0;i<n;i++){ const a=(i+n-1)%n; turn[i]=Math.atan2(ex[a]*ey[i]-ey[a]*ex[i], ex[a]*ex[i]+ey[a]*ey[i]); }
    const isArc=i=>turn[i]>0.005 && turn[i]<=CORNER;
    /* un arc de coin = suite de petits segments entre deux grands côtés droits */
    const lng=i=>el[i]>3*Math.max(el[(i+n-1)%n],el[(i+1)%n]);
    let st=-1; for(let i=0;i<n;i++) if(lng((i+n-1)%n)){ st=i; break; }
    if(st<0) return info;
    for(let q=0;q<n;){
      const v0=(st+q)%n;
      if(!isArc(v0)){ q++; continue; }
      const run=[v0]; q++;
      while(q<n){ const u=(st+q)%n; if(lng((u+n-1)%n)||!isArc(u)) break; run.push(u); q++; }
      let T=0, arc=0; for(let k=0;k<run.length;k++){ T+=turn[run[k]]; if(k<run.length-1) arc+=el[run[k]]; }
      if(T<0.1 || T>Math.PI-0.15) continue;
      const f=run[0], l=run[run.length-1], ef=(f+n-1)%n;
      let dx=-ey[ef]/el[ef]-ey[l]/el[l], dy=ex[ef]/el[ef]+ex[l]/el[l]; const dl=Math.hypot(dx,dy)||1; dx/=dl; dy/=dl;
      const rho=arc/T, k=1/Math.cos(T/2);
      for(const v of run){ info[v].rho=rho; info[v].dir=[dx,dy]; info[v].k=k; }
    }
    return info;
  }
  const insetAt=(f,d)=> d<=f.rho ? [f.n[0]*d, f.n[1]*d] : [f.n[0]*f.rho+f.dir[0]*(d-f.rho)*f.k, f.n[1]*f.rho+f.dir[1]*(d-f.rho)*f.k];
  const area=c=>{ let a=0; for(let i=0,n=c.length;i<n;i++){ const p=c[i], q=c[(i+1)%n]; a+=p[0]*q[1]-q[0]*p[1]; } return a/2; };

  function ringsFor(H, rt, rb, style){
    const N=style==='chamfer'?1:12, rings=[];
    if(rb>0) for(let k=0;k<=N;k++){ const a=k/N*Math.PI/2; rings.push(style==='chamfer' ? [rb*(1-k), rb*k] : [rb*(1-Math.sin(a)), rb*(1-Math.cos(a))]); }
    else rings.push([0,0]);
    const z0=H-rt; if(z0-rings[rings.length-1][1]>1e-6) rings.push([0,z0]);
    if(rt>0){ for(let k=(rings[rings.length-1][1]>=z0-1e-6?1:0);k<=N;k++){ const a=k/N*Math.PI/2; rings.push(style==='chamfer' ? [rt*k, z0+rt*k] : [rt*(1-Math.cos(a)), z0+rt*Math.sin(a)]); } }
    else if(H-rings[rings.length-1][1]>1e-6) rings.push([0,H]);
    return rings;
  }

  /* peau continue : chaque anneau reprend les mêmes sommets, décalés vers l'intérieur */
  function loft(polys, rings){
    const norms=polys.map(insetInfo), starts=[]; let per=0;
    for(const c of polys){ starts.push(per); per+=c.length; }
    const verts=new Float32Array(rings.length*per*3), tris=[];
    rings.forEach(([d,z],ri)=>polys.forEach((c,ci)=>c.forEach((p,i)=>{ const o=(ri*per+starts[ci]+i)*3, nn=norms[ci][i]; const t=insetAt(nn,d); verts[o]=p[0]+t[0]; verts[o+1]=p[1]+t[1]; verts[o+2]=z; })));
    for(let ri=0;ri<rings.length-1;ri++) polys.forEach((c,ci)=>{ const n=c.length, b0=ri*per+starts[ci], b1=b0+per;
      for(let i=0;i<n;i++){ const j=(i+1)%n; tris.push(b0+i,b0+j,b1+j, b0+i,b1+j,b1+i); } });
    const capPolys=ri=>polys.map((c,ci)=>c.map((p,i)=>{ const o=(ri*per+starts[ci]+i)*3; return [verts[o],verts[o+1]]; }));
    const top=rings.length-1;
    for(const tr of wasm.triangulate(capPolys(0))) tris.push(tr[0],tr[2],tr[1]);
    for(const tr of wasm.triangulate(capPolys(top))) tris.push(top*per+tr[0],top*per+tr[1],top*per+tr[2]);
    return {verts, tris:new Uint32Array(tris), capPolys};
  }

  /* repli robuste quand la pièce est trop fine pour le rayon : empilement de tranches décalées */
  function stairs(cs, H, rt, rb, style){
    const parts=[], N=style==='chamfer'?12:24;
    const slab=(d,z0,z1)=>{ const s=d>1e-6?cs.offset(-d,'Miter',4):cs; if(!s.isEmpty()&&z1-z0>1e-6) parts.push(Manifold.extrude(s,z1-z0).translate([0,0,z0])); if(s!==cs) s.delete(); };
    const prof=(R,u)=> style==='chamfer' ? R*(1-u) : R*(1-Math.sqrt(Math.max(0,1-(1-u)*(1-u))));
    for(let k=0;k<N&&rb>0;k++) slab(prof(rb,(k+.5)/N), rb*k/N, rb*(k+1)/N);
    slab(0, rb, H-rt);
    for(let k=0;k<N&&rt>0;k++) slab(prof(rt,(k+.5)/N), H-rt*(k+1)/N, H-rt*k/N);
    if(!parts.length) return Manifold.extrude(cs,H);
    const u=parts.length>1?Manifold.union(parts):parts[0]; if(parts.length>1) parts.forEach(p=>p.delete());
    return u;
  }

  /* Texture de surface. Dalle fermée couvrant [x0,x0+nx*p] x [y0,y0+ny*p] : dessous plat à z=-under, dessus en pyramides
     à 4 faces (base carrée de côté p à z=0, pointe à z=hgt). Sommets partagés, faces orientées vers l'extérieur. */
  function pyramidSlab(x0, y0, nx, ny, p, hgt, under){
    const V=[], T=[], C=(i,j)=>i*(ny+1)+j;
    for(let i=0;i<=nx;i++) for(let j=0;j<=ny;j++) V.push(x0+i*p, y0+j*p, 0);
    const c0=V.length/3;
    for(let i=0;i<nx;i++) for(let j=0;j<ny;j++) V.push(x0+(i+.5)*p, y0+(j+.5)*p, hgt);
    for(let i=0;i<nx;i++) for(let j=0;j<ny;j++){
      const a=C(i,j), b=C(i+1,j), c=C(i+1,j+1), d=C(i,j+1), t=c0+i*ny+j;
      T.push(a,b,t, b,c,t, c,d,t, d,a,t);
    }
    return closeSlab(V, T, C, x0, y0, nx, ny, p, under);
  }
  /* ferme une dalle dont le dessus est une grille (nx+1) x (ny+1) de sommets C(i,j), le bord restant à z=0 et non décalé :
     dessous plat à z=-under, flancs en éventail depuis un coin du dessous */
  function closeSlab(V, T, C, x0, y0, nx, ny, p, under){
    const b0=V.length/3, X1=x0+nx*p, Y1=y0+ny*p;
    V.push(x0,y0,-under, X1,y0,-under, X1,Y1,-under, x0,Y1,-under);
    T.push(b0,b0+2,b0+1, b0,b0+3,b0+2);
    const side=(top,bA,bB)=>{ for(let k=0;k<top.length-1;k++) T.push(bA,top[k+1],top[k]); T.push(bA,bB,top[top.length-1]); };
    const S=[],E=[],N=[],W=[];
    for(let i=0;i<=nx;i++){ S.push(C(i,0)); N.push(C(nx-i,ny)); }
    for(let j=0;j<=ny;j++){ E.push(C(nx,j)); W.push(C(0,ny-j)); }
    side(S,b0,b0+1); side(E,b0+1,b0+2); side(N,b0+2,b0+3); side(W,b0+3,b0);
    return new Manifold(new Mesh({numProp:3, vertProperties:new Float32Array(V), triVerts:new Uint32Array(T)}));
  }
  /* hasard reproductible : même graine, même tirage */
  const hash=(i,j,k,seed)=>{ let h=Math.imul(i,73856093)^Math.imul(j,19349663)^Math.imul(k,83492791)^Math.imul(seed|0,2654435761);
    h=Math.imul(h^(h>>>16),2246822507); h=Math.imul(h^(h>>>13),3266489909); h^=h>>>16; return (h>>>0)/4294967296; };
  /* Facettes et grain : grille aux sommets décalés au hasard (jit = part du pas), hauteurs tirées entre 0 et hgt,
     chaque case coupée par une diagonale tirée au sort. Le pourtour de la grille reste plat (il tombe hors de la pièce). */
  function randomSlab(x0, y0, nx, ny, p, hgt, under, seed, jit){
    const V=[], T=[], C=(i,j)=>i*(ny+1)+j;
    for(let i=0;i<=nx;i++) for(let j=0;j<=ny;j++){
      const edge=i===0||j===0||i===nx||j===ny;
      V.push(x0+i*p+(edge?0:(hash(i,j,1,seed)-.5)*2*jit*p), y0+j*p+(edge?0:(hash(i,j,2,seed)-.5)*2*jit*p), edge?0:hash(i,j,3,seed)*hgt);
    }
    const area=(a,b,c)=>(V[b*3]-V[a*3])*(V[c*3+1]-V[a*3+1])-(V[b*3+1]-V[a*3+1])*(V[c*3]-V[a*3]);
    for(let i=0;i<nx;i++) for(let j=0;j<ny;j++){
      const a=C(i,j), b=C(i+1,j), c=C(i+1,j+1), d=C(i,j+1);
      const okAC=area(a,b,c)>1e-9&&area(a,c,d)>1e-9, okBD=area(a,b,d)>1e-9&&area(b,c,d)>1e-9;
      if(okAC&&(!okBD||hash(i,j,4,seed)<.5)) T.push(a,b,c, a,c,d); else T.push(a,b,d, b,c,d);
    }
    return closeSlab(V, T, C, x0, y0, nx, ny, p, under);
  }
  /* Grain : picots arrondis séparés, un par case (case = cell), placés et dimensionnés au hasard sans jamais se toucher.
     d = diamètre le plus grand. Chaque picot est un petit solide fermé à 6 pans (assez pour une buse de 0,4 ; l'affichage le lisse) :
     fond à z=-under, flanc jusqu'à un anneau à 60 % de la hauteur, puis pointe. inside(x,y) écarte les picots qui déborderaient. */
  const GSEG=6;
  function grainSlab(x0, y0, nx, ny, cell, d, hgt, under, seed, inside){
    const V=[], T=[];
    for(let i=0;i<nx;i++) for(let j=0;j<ny;j++){
      const r=d/2*(.75+.25*hash(i,j,1,seed)), room=Math.max(0,cell/2-r-.05*d);
      const cx=x0+(i+.5)*cell+(hash(i,j,2,seed)-.5)*2*room, cy=y0+(j+.5)*cell+(hash(i,j,3,seed)-.5)*2*room;
      if(!inside(cx,cy)) continue;
      const a0=hash(i,j,4,seed)*Math.PI, o=V.length/3;
      const ring=(rho,z)=>{ for(let k=0;k<GSEG;k++){ const a=a0+2*Math.PI*k/GSEG; V.push(cx+rho*Math.cos(a), cy+rho*Math.sin(a), z); } };
      ring(r,-under); ring(r*.7,hgt*.6); V.push(cx,cy,hgt);
      const B=o, R=o+GSEG, A=o+2*GSEG;
      for(let k=1;k<GSEG-1;k++) T.push(B,B+k+1,B+k);
      for(let k=0;k<GSEG;k++){ const n=(k+1)%GSEG; T.push(B+k,B+n,R+n, B+k,R+n,R+k, R+k,R+n,A); }
    }
    if(!T.length) return null;
    return new Manifold(new Mesh({numProp:3, vertProperties:new Float32Array(V), triVerts:new Uint32Array(T)}));
  }
  /* point dans une section (pair-impair sur tous ses contours) */
  function insideFn(polys){
    return (x,y)=>{ let c=false; for(const q of polys) for(let i=0,n=q.length,j=n-1;i<n;j=i++){ const a=q[i], b=q[j];
      if((a[1]>y)!==(b[1]>y) && x<(b[0]-a[0])*(y-a[1])/(b[1]-a[1])+a[0]) c=!c; } return c; };
  }
  /* motifs : pas (taille) et hauteur proposés quand on choisit le motif ; pmin = taille la plus fine que la buse peut tracer.
     grain : 1 mm de diamètre (au moins 2 x buse de 0,4) et 0,4 mm de haut (2 couches de 0,2) */
  const TEXKINDS={pyr:{p:5,h:1.2,pmin:1}, facet:{p:8,h:1.5,pmin:1,jit:.38,rnd:1}, grain:{p:1,h:.4,pmin:.8,cell:1.6,rnd:1,smooth:1}};
  const MAXCELLS=40000, MAXGRAINS=6000;
  /* hauteur réellement appliquée (en creux, on garde un fond d'au moins 0,4 mm) */
  const texHeight=(tex,H)=>!tex||!tex.k?0:Math.max(0,tex.mode==='creux'?Math.min(tex.h,H-.4):tex.h);
  /* relief ajouté au-dessus du profil (0 en creux) : sert à retrouver l'épaisseur de la pièce à partir de sa hauteur totale */
  const texRelief=(tex,H)=>tex&&tex.k&&tex.mode!=='creux'?texHeight(tex,H):0;
  /* pose la texture sur le dessus de la pièce (base sur z=0, hauteur H, section cs) ; inset = marge + arrondi du haut */
  function applyTexture(man, cs, H, tex, inset){
    const th=texHeight(tex,H); if(th<.05) return man;
    const creux=tex.mode==='creux';
    /* en creux sans marge, la découpe déborde un peu du contour : des parois confondues laisseraient des éclats isolés */
    const zone=inset>1e-6?cs.offset(-inset,'Round'):creux?cs.offset(.5,'Round'):cs;
    if(zone.isEmpty()){ if(zone!==cs) zone.delete(); return man; }
    /* orientation : on construit la grille dans le repère tourné du motif, puis on la ramène */
    const ang=+tex.a||0, rz=Math.abs(ang)>1e-6?zone.rotate(-ang):zone;
    const bb=rz.bounds(), x0=bb.min[0], y0=bb.min[1], x1=bb.max[0], y1=bb.max[1];
    const kd=TEXKINDS[tex.k]||TEXKINDS.pyr, size=Math.max(kd.pmin,tex.p||kd.p);
    /* grain : seuls les picots entiers, posés dans la zone rétrécie de leur rayon (pas de demi-picot au bord) */
    let inside=null;
    if(kd.cell){ const sh=rz.offset(-size/2,'Round'); inside=insideFn(sh.toPolygons()); sh.delete(); }
    if(rz!==zone) rz.delete();
    /* p = côté d'une case de la grille (pour le grain, une case accueille un picot et l'espace autour) */
    let p=size*(kd.cell||1); const maxN=kd.cell?MAXGRAINS:MAXCELLS;
    while(Math.ceil((x1-x0)/p)*Math.ceil((y1-y0)/p)>maxN) p*=1.25;
    const nx=Math.max(1,Math.ceil((x1-x0)/p)), ny=Math.max(1,Math.ceil((y1-y0)/p));
    /* grille centrée : le motif tombe de façon symétrique sur les bords */
    const gx=(x0+x1)/2-nx*p/2, gy=(y0+y1)/2-ny*p/2, under=Math.min(.5,H*.5), seed=tex.s||1;
    /* facettes : une case de plus tout autour, pour que le pourtour plat tombe hors de la pièce */
    if(kd.cell){
      /* les picots tombent déjà dans la zone : pas de découpe, on les pose directement */
      if(zone!==cs) zone.delete();
      let g=grainSlab(gx, gy, nx, ny, p, Math.min(size,p/kd.cell), th, under, seed, inside); if(!g) return man;
      if(creux){ const m=g.mirror([0,0,1]); g.delete(); g=m; }
      if(Math.abs(ang)>1e-6){ const m=g.rotate([0,0,ang]); g.delete(); g=m; }
      const placed=g.translate([0,0,H]); g.delete();
      const out=creux?man.subtract(placed):man.add(placed); placed.delete(); man.delete();
      return out;
    }
    let slab=kd.jit ? randomSlab(gx-p, gy-p, nx+2, ny+2, p, th, under, seed, kd.jit) : pyramidSlab(gx, gy, nx, ny, p, th, under);
    if(creux){ const m=slab.mirror([0,0,1]); slab.delete(); slab=m; }
    if(Math.abs(ang)>1e-6){ const m=slab.rotate([0,0,ang]); slab.delete(); slab=m; }
    const placed=slab.translate([0,0,H]); slab.delete();
    const prism=Manifold.extrude(zone, H+th+2).translate([0,0,-1]);
    const t=placed.intersect(prism); placed.delete(); prism.delete(); if(zone!==cs) zone.delete();
    const out=creux?man.subtract(t):man.add(t); t.delete(); man.delete();
    return out;
  }

  /* Motif des bords : cannelures, joncs ou rainures creusés dans les flancs, le long des contours extérieurs.
     side = {k, p: pas, h: profondeur, mb: marge en bas, mt: marge en haut} (mm). Le motif reste dans la silhouette :
     la pièce garde sa taille, ce qui compte pour emboîter ou empiler. Les marges s'ajoutent aux arrondis haut et bas. */
  const SIDEKINDS={flute:{p:4,h:1}, reed:{p:5,h:1}, slot:{p:4,h:1}};
  const SEG=24;
  /* cercle de rayon R : sa partie qui mord dans la pièce forme la gorge (ou le boudin) */
  function capCircle(cx,cy,R){ const c=[]; for(let k=0;k<SEG;k++){ const a=2*Math.PI*k/SEG; c.push([cx+R*Math.cos(a), cy+R*Math.sin(a)]); } return c; }
  function sideCut(cs, side, wall){
    const kd=SIDEKINDS[side.k]; if(!kd) return null;
    const P=Math.max(1,side.p||kd.p); let h=Math.max(.1,side.h||kd.h);
    /* une paroi (creusée ou traversante) n'est jamais percée : on garde au moins 0,4 mm */
    if(wall>0) h=Math.min(h,wall-.4); if(h<.1) return null;
    const outer=cs.toPolygons().map(dedupe).filter(c=>c.length>2&&area(c)>0);
    const marks=[], cuts=[];
    for(const c of outer){
      const n=c.length, cum=[0]; for(let i=0;i<n;i++){ const a=c[i], b=c[(i+1)%n]; cum.push(cum[i]+Math.hypot(b[0]-a[0],b[1]-a[1])); }
      const L=cum[n], N=Math.floor(L/P); if(N<3) continue;
      const pas=L/N;
      /* départ au milieu du plus grand côté : le motif tombe symétrique sur un rectangle */
      let li=0; for(let i=1;i<n;i++) if(cum[i+1]-cum[i]>cum[li+1]-cum[li]) li=i;
      const s0=(cum[li]+cum[li+1])/2;
      let seg=0;
      const at=s=>{ s=((s%L)+L)%L; while(seg>0&&cum[seg]>s) seg--; while(cum[seg+1]<s) seg++;
        const a=c[seg], b=c[(seg+1)%n], len=cum[seg+1]-cum[seg]||1, u=(s-cum[seg])/len;
        return {x:a[0]+(b[0]-a[0])*u, y:a[1]+(b[1]-a[1])*u}; };
      for(let i=0;i<N;i++){
        const s=s0+(i+.5)*pas; seg=0;
        /* normale sortante lissée sur un pas (sens direct : la matière est à gauche) */
        const A=at(s-pas*.25), B=at(s+pas*.25), m=at(s); let tx=B.x-A.x, ty=B.y-A.y; const tl=Math.hypot(tx,ty)||1; tx/=tl; ty/=tl;
        marks.push({x:m.x, y:m.y, tx, ty, nx:ty, ny:-tx});
      }
      cuts.push(pas);
    }
    if(!marks.length) return null;
    const pas=Math.min(...cuts), polys=[];
    let cut=null;
    if(side.k==='flute'){
      /* cannelure : gorge arrondie de 75 % du pas, profonde de h */
      const w=Math.max(2*h*.6, pas*.75), R=(w*w/4+h*h)/(2*h);
      for(const q of marks) polys.push(capCircle(q.x+q.nx*(R-h), q.y+q.ny*(R-h), R));
      cut=new CrossSection(polys,'NonZero');
    }else if(side.k==='reed'){
      /* joncs : une bande de profondeur h retirée, puis des boudins jointifs qui reviennent jusqu'au bord */
      const w=pas, R=(w*w/4+h*h)/(2*h);
      for(const q of marks) polys.push(capCircle(q.x-q.nx*R, q.y-q.ny*R, R));
      const ribs=new CrossSection(polys,'NonZero'), inner=cs.offset(-h,'Miter',4), band=cs.subtract(inner); inner.delete();
      cut=band.subtract(ribs); band.delete(); ribs.delete();
    }else{
      /* rainures droites : un créneau sur deux */
      const w=pas/2, e=.5;
      for(const q of marks){ const a=w/2;
        polys.push([[q.x-q.tx*a-q.nx*h, q.y-q.ty*a-q.ny*h],[q.x+q.tx*a-q.nx*h, q.y+q.ty*a-q.ny*h],[q.x+q.tx*a+q.nx*e, q.y+q.ty*a+q.ny*e],[q.x-q.tx*a+q.nx*e, q.y-q.ty*a+q.ny*e]]); }
      cut=new CrossSection(polys,'NonZero');
    }
    if(cut.isEmpty()){ cut.delete(); return null; }
    return cut;
  }
  function applySide(man, cs, H, side, rt, rb, wall){
    const z0=rb+Math.max(0,side.mb||0), z1=H-rt-Math.max(0,side.mt||0);
    if(z1-z0<.2) return man;
    const cut=sideCut(cs, side, wall); if(!cut) return man;
    /* hors des marges, la découpe dépasse un peu en haut et en bas quand il n'y a ni marge ni arrondi */
    const lo=z0<1e-6?-1:z0, hi=z1>H-1e-6?H+1:z1;
    const m=Manifold.extrude(cut, hi-lo).translate([0,0,lo]); cut.delete();
    const out=man.subtract(m); m.delete(); man.delete();
    return out;
  }

  /* p = {src, fill, sx, sy, h, r, rt, rb, style, outline, shell, tex, side} -> Manifold posé sur z=0 ; null si le profil est vide
     tex = {k:'pyr'|'facet'|'grain', s: graine du tirage, mode:'relief'|'creux', p: pas, h: hauteur, m: marge au bord, a: orientation en degrés} */
  /* section d'un profil, en millimètres réels (échelle et miroirs appliqués) ; ct = débord du contour */
  function sectionOf(p){
    const sx=(p.sx||1)*(p.mx?-1:1), sy=(p.sy||1)*(p.my?-1:1);
    const src=p.src.map(c=>c.map(q=>[q[0]*sx,q[1]*sy]));
    /* rc = [haut gauche, haut droit, bas droit, bas gauche] : un rayon par angle d'un rectangle (repère du profil, avant les miroirs) */
    let rad=p.r||0;
    if(p.rc){ const gx=sx<0?-1:1, gy=sy<0?-1:1; rad=q=>{ const ux=q[0]*gx, uy=q[1]*gy; return p.rc[ux<0?(uy>0?0:3):(uy>0?1:2)]||0; }; }
    return buildSection(src, p.fill, rad, p.outline||0, p.ct||0);
  }
  /* silhouette pleine d'un profil : contours extérieurs seulement (les trous sont bouchés), en millimètres réels */
  function silhouette(p){
    const cs=sectionOf(p), polys=cs.toPolygons().map(dedupe).filter(c=>c.length>2&&area(c)>0); cs.delete();
    if(!polys.length) return null;
    const u=new CrossSection(polys,'NonZero'), out=u.toPolygons().map(dedupe).filter(c=>c.length>2&&area(c)>0); u.delete();
    return out.length?out:null;
  }
  /* dessus rétréci (tap = retrait du dessus en mm de chaque côté, négatif = dessus plus large) : cône ou pyramide tronqués.
     La pièce pleine est déformée linéairement en hauteur ; le creux est recalculé à part, avec son propre rapport,
     pour que la paroi garde la même épaisseur horizontale du bas jusqu'en haut. */
  function taperSolid(p){
    const d=p.tap, H=Math.max(.05,p.h), wall=p.outline>0?p.outline:p.shell>0?p.shell:0, cup=!(p.outline>0)&&p.shell>0;
    const man=profileSolid({...p, tap:0, _solid:true}); if(!man) return null;
    const cs=sectionOf({...p, outline:0}), b=cs.bounds();
    const cx=(b.min[0]+b.max[0])/2, cy=(b.min[1]+b.max[1])/2, W=b.max[0]-b.min[0], D=b.max[1]-b.min[1];
    const ratio=s=>Math.max(.02,(s-2*d)/s);
    /* t = hauteur relative ; plafonnée pour la pièce (une texture au-dessus du dessus suit le dessus), libre pour le creux qui dépasse */
    const squeeze=(m,kx,ky,clamp)=>m.warp(v=>{ let t=v[2]/H; if(clamp) t=Math.min(1,Math.max(0,t));
      v[0]=cx+(v[0]-cx)*Math.max(.01,1-(1-kx)*t); v[1]=cy+(v[1]-cy)*Math.max(.01,1-(1-ky)*t); });
    let out=squeeze(man,ratio(W),ratio(D),true); if(out!==man) man.delete();
    if(wall>0 && !(cup && H<=wall+.05)){
      const inner=cs.offset(-wall,'Miter',4);
      if(!inner.isEmpty()){
        const ib=inner.bounds(), z0=cup?wall:-1, z1=H+texRelief(p.tex,H)+1;
        const cut=Manifold.extrude(inner,z1-z0).translate([0,0,z0]), sq=squeeze(cut,ratio(ib.max[0]-ib.min[0]),ratio(ib.max[1]-ib.min[1]),false);
        const res=out.subtract(sq); if(sq!==cut) sq.delete(); cut.delete(); out.delete(); out=res;
      }
      inner.delete();
    }
    cs.delete();
    return out;
  }
  function profileSolid(p){
    if(p.tap && Math.abs(p.tap)>1e-6) return taperSolid(p);
    /* _solid : pièce pleine (le creux est fait par l'appelant), mais arrondis et motifs bornés comme si elle était creusée */
    const cs=p._solid?sectionOf({...p, outline:0}):sectionOf(p);
    if(cs.isEmpty()){ cs.delete(); return null; }
    const H=Math.max(.05,p.h); let rt=Math.max(0,p.rt||0), rb=Math.max(0,p.rb||0);
    if(rt+rb>H){ const k=H/(rt+rb); rt*=k; rb*=k; }
    if(p.outline>0){ const w=p.outline*.49; rt=Math.min(rt,w); rb=Math.min(rb,w); }
    let man=null;
    if(rt<1e-6 && rb<1e-6) man=Manifold.extrude(cs,H);
    else{
      /* arrondi lisse : à 100 % le rayon atteint la demi-section et la peau par décalage n'est plus valable.
         Plutôt que de tomber sur les marches, on réduit le rayon de quelques pourcents jusqu'à une peau valable. */
      const tryLoft=(a,b)=>{
        try{
          const polys=cs.toPolygons().map(dedupe).filter(c=>c.length>2), rings=ringsFor(H,a,b,p.style);
          const L=loft(polys,rings), R=Math.max(a,b), ref=cs.offset(-R,'Miter',4), aRef=ref.area(); ref.delete();
          const ri=b>=a?0:rings.length-1, cap=L.capPolys(ri), aLoft=cap.reduce((s,c)=>s+area(c),0);
          const each=cap.every((c,ci)=>Math.sign(area(c))===Math.sign(area(polys[ci])));
          /* Contrôle de la peau : l'aire du contour décalé doit rester proche d'un vrai décalage (les contours courbes denses d'un SVG
             s'écartent de quelques % près des pointes, sans défaut visible), et les boucles inversées doivent rester minuscules.
             Au-delà (rayon proche de la demi-largeur), la peau se replie : on laisse alors le repli par tranches. */
          let ok=false;
          if(each && aRef>1e-9 && Math.abs(aLoft-aRef)<=aRef*.06){
            const pc=new CrossSection(cap,'Positive'), aPos=pc.area(); pc.delete();
            ok=Math.abs(aPos-aRef)<=aRef*.06 && Math.abs(aPos-aLoft)<=aRef*.08;
          }
          if(ok){
            const m=new Manifold(new Mesh({numProp:3,vertProperties:L.verts,triVerts:L.tris}));
            if(m.isEmpty()||m.volume()<=0){ m.delete(); return null; }
            /* le volume doit se loger entre le noyau (section décalée, pleine hauteur) et la pièce non arrondie */
            const v=m.volume(), vMax=cs.area()*H, vMin=aRef*H;
            if(v>vMax*1.001 || v<vMin*.99){ m.delete(); return null; }
            return m;
          }
        }catch(e){}
        return null;
      };
      for(const k of [1,.995,.99,.98,.97,.95,.9]){ man=tryLoft(rt*k,rb*k); if(man) break; }
      if(!man) man=stairs(cs,H,rt,rb,p.style);
    }
    if(p.side&&p.side.k) man=applySide(man, cs, H, p.side, rt, rb, p.shell>0?p.shell:p.outline>0?p.outline:0);
    if(p.tex&&p.tex.k) man=applyTexture(man, cs, H, p.tex, (p.tex.m||0)+rt);
    /* coque : on creuse l'intérieur en gardant un fond de la même épaisseur (la découpe passe au-dessus d'une texture en relief) */
    if(!p._solid && p.shell>0 && H>p.shell+.05){
      const inner=cs.offset(-p.shell,'Miter',4);
      if(!inner.isEmpty()){ const cut=Manifold.extrude(inner,H+texRelief(p.tex,H)+1).translate([0,0,p.shell]), res=man.subtract(cut); cut.delete(); man.delete(); man=res; }
      inner.delete();
    }
    cs.delete();
    return man;
  }
  return {roundContour, buildSection, sectionOf, silhouette, profileSolid, dedupe, cleanPolys, texHeight, TEXKINDS, SIDEKINDS};
}
