/* Essai de lumière : éclaire un mur à travers de vraies pièces 3D.
   Pour chaque point de la surface de la LED, le maillage est projeté sur le plan du mur par la carte graphique ; la moyenne de ces ombres
   donne la pénombre réelle. Ne dépend que de three.js : réutilisable dans 3DInfinite. */
function makeLumiere(THREE, renderer, { w, h, px = 2.4 }) {
  const opt = { depthBuffer: false, minFilter: THREE.LinearFilter, magFilter: THREE.LinearFilter };
  const mask = new THREE.WebGLRenderTarget(w * px, h * px, opt), acc = new THREE.WebGLRenderTarget(w * px, h * px, { ...opt, type: THREE.HalfFloatType });
  const cam = new THREE.Camera(), sc = new THREE.Scene(), qs = new THREE.Scene(), demi = { value: new THREE.Vector2(w / 2, h / 2) };
  const proj = new THREE.ShaderMaterial({ side: THREE.DoubleSide, depthTest: false, depthWrite: false, uniforms: { S: { value: new THREE.Vector3() }, demi, off: { value: 0 } },
    vertexShader: 'uniform vec3 S;uniform vec2 demi;uniform float off;void main(){float w=S.z-(position.z+off);vec2 p=S.xy*w+(position.xy-S.xy)*S.z;gl_Position=vec4(p/demi,.4,w);}',
    fragmentShader: 'void main(){gl_FragColor=vec4(0.,0.,0.,1.);}' });
  const add = new THREE.ShaderMaterial({ depthTest: false, depthWrite: false, transparent: true, blending: THREE.CustomBlending, blendSrc: THREE.OneFactor, blendDst: THREE.OneFactor, uniforms: { t: { value: mask.texture }, k: { value: 1 } },
    vertexShader: 'varying vec2 v;void main(){v=uv;gl_Position=vec4(position.xy,0.,1.);}', fragmentShader: 'uniform sampler2D t;uniform float k;varying vec2 v;void main(){gl_FragColor=vec4(texture2D(t,v).rgb*k,1.);}' });
  const quad = new THREE.Mesh(new THREE.PlaneGeometry(2, 2), add); quad.frustumCulled = false; qs.add(quad);
  const U = { t: { value: acc.texture }, demi, col: { value: new THREE.Color() }, amb: { value: .2 }, on: { value: 1 }, z: { value: 60 } };
  /* éclairement d'une LED lambertienne face au mur : proportionnel à z² / (r² + z²)² */
  const wallMat = new THREE.ShaderMaterial({ uniforms: U, vertexShader: 'varying vec2 p;void main(){p=position.xy;gl_Position=projectionMatrix*modelViewMatrix*vec4(position,1.);}',
    fragmentShader: `uniform sampler2D t;uniform vec2 demi;uniform vec3 col;uniform float amb,on,z;varying vec2 p;
      float n(vec2 q){return fract(sin(dot(floor(q),vec2(12.9898,78.233)))*43758.5453);}
      float s(vec2 q){vec2 f=fract(q);f=f*f*(3.-2.*f);return mix(mix(n(q),n(q+vec2(1,0)),f.x),mix(n(q+vec2(0,1)),n(q+1.),f.x),f.y);}
      void main(){vec2 u=p/demi*.5+.5;float v=all(greaterThan(u,vec2(0.)))&&all(lessThan(u,vec2(1.)))?texture2D(t,u).r:0.;
        float r2=dot(p,p),a=r2+z*z,e=z*z/(a*a)*3.4e4,g=.93+.07*s(p*.9)+.05*s(p*2.7);
        float ao=1.-.45*smoothstep(95.,48.,length(p-vec2(6.,-9.)));
        vec3 c=col*g*(vec3(1.,.98,1.04)*amb*ao+on*vec3(1.,.55,.2)*(v*e*.85+.014*exp(-r2/6e4)));
        c=1.-exp(-c*1.5);gl_FragColor=vec4(pow(c,vec3(1./2.2)),1.);}` });
  return {
    wall: (size) => new THREE.Mesh(new THREE.PlaneGeometry(size, size), wallMat),
    set: (o) => { U.col.value.set(o.color).convertSRGBToLinear(); U.amb.value = o.amb; U.on.value = o.on; U.z.value = o.zs + o.off; },
    /* meshes : pièces dans le repère de la lampe (mur en z = 0, LED sur l'axe) ; off : écart au mur ; size : diamètre de la LED */
    bake(meshes, { zs, off = 0, size }) {
      const N = size > 10 ? 160 : 64, pc = new THREE.Color(), pa = renderer.getClearAlpha(), ac = renderer.autoClear; renderer.getClearColor(pc);
      while (sc.children.length) sc.remove(sc.children[0]);
      for (const m of meshes) { const k = new THREE.Mesh(m.geometry, proj); k.frustumCulled = false; sc.add(k); }
      renderer.autoClear = false; proj.uniforms.off.value = off; add.uniforms.k.value = 1 / N;
      renderer.setRenderTarget(acc); renderer.setClearColor(0, 1); renderer.clear();
      for (let i = 0; i < N; i++) { const r = size / 2 * Math.sqrt((i + .5) / N), a = i * 2.399963; proj.uniforms.S.value.set(r * Math.cos(a), r * Math.sin(a), zs + off);
        renderer.setRenderTarget(mask); renderer.setClearColor(0xffffff, 1); renderer.clear(); renderer.render(sc, cam);
        renderer.setRenderTarget(acc); renderer.render(qs, cam); }
      renderer.setRenderTarget(null); renderer.setClearColor(pc, pa); renderer.autoClear = ac;
    },
  };
}
