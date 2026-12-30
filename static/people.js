// Quaternius characters and animations (CC0). The old figure stays until the model loads.
(function () {
  const C = window.GenesisCharacters;
  if (!C || !THREE.GLTFLoader || !THREE.SkeletonUtils) return;
  const loader = new THREE.GLTFLoader(), cache = {};
  const load = sex => cache[sex] ||= new Promise((ok, fail) => loader.load(`/static/models/${sex}.glb`, ok, undefined, fail));
  const create = C.createFigure, animate = C.animateFigure;

  C.createFigure = function (c) {
    const p = create(c);
    load(c.gender === "female" ? "female" : "male").then(gltf => {
      const model = THREE.SkeletonUtils.clone(gltf.scene);
      model.scale.setScalar(1.25);
      model.traverse(m => {
        if (!m.isMesh) return;
        m.castShadow = true;
        m.frustumCulled = false;
        if (/hair|eyebrow/i.test(m.name + m.parent.name)) {
          m.material = m.material.clone();
          m.material.color.set(c.age >= 60 ? 0xd2d6dc : 0x2a1b12);
        }
      });
      p.body.children.forEach(o => { o.visible = false; });
      p.body.add(model);
      p.mixer = new THREE.AnimationMixer(model);
      p.actions = {};
      gltf.animations.forEach(a => { p.actions[a.name] = p.mixer.clipAction(a); });
    }).catch(err => console.warn("Character model failed to load", err));
    return p;
  };

  C.animateFigure = function (p, ms, walking, running) {
    animate(p, ms, walking, running);
    if (!p.mixer) return;
    const a = p.data.activity;
    const name = walking ? "Walk_Loop" : a === "socialize" ? "Idle_Talking_Loop"
      : a === "eat" || a === "study" ? "Sitting_Idle_Loop" : "Idle_Loop";
    const next = p.actions[name];
    if (next && next !== p.current) {
      next.reset().fadeIn(0.25).play();
      p.current?.fadeOut(0.25);
      p.current = next;
    }
    p.mixer.update(Math.min((ms - (p.last ?? ms)) / 1000, 0.1) * (running ? 1.6 : 1));
    p.last = ms;
  };
})();
