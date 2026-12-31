// Quaternius characters and animations (CC0). The old figure stays until the model loads.
(function () {
  const C = window.GenesisCharacters;
  if (!C || !THREE.GLTFLoader || !THREE.SkeletonUtils) return;
  const loader = new THREE.GLTFLoader(), cache = {};
  const load = sex => cache[sex] ||= new Promise((ok, fail) => loader.load(`/static/models/${sex}.glb`, ok, undefined, fail));
  const create = C.createFigure, animate = C.animateFigure;

  // Same citizen id always gives the same look
  const pick = (c, salt, list) => {
    let h = 2166136261;
    for (const ch of String(c.id) + salt) h = Math.imul(h ^ ch.charCodeAt(0), 16777619);
    return list[(h >>> 0) % list.length];
  };
  function dress(model, c) {
    const female = c.gender === "female";
    const outfit = pick(c, "o", ["Peasant", "Ranger"]);
    const hair = pick(c, "h", female ? ["Hair_Long", "Hair_Buns", "Hair_BuzzedFemale"] : ["Hair_SimpleParted", "Hair_Buzzed"]);
    const beard = !female && c.age >= 25 && pick(c, "b", [true, false, false]);
    const skin = pick(c, "s", [0xffffff, 0xe8cbb0, 0xc99f80, 0xa87a5c]);
    const cloth = pick(c, "c", [0xffffff, 0xd98b7a, 0x8fb0d9, 0xa9c78a, 0xd9c27a, 0xc09ad0, 0x8fc4bd]);
    const hairColour = c.age >= 60 ? 0xd2d6dc : pick(c, "k", [0x15100d, 0x2a1b12, 0x4a2e1a, 0x6b4423]);

    model.traverse(o => {
      const part = o.name.split("__")[0]; // source file of the piece
      if (/_(Peasant|Ranger)$/.test(part)) o.visible = part.endsWith(outfit) && !/Hood/i.test(o.name);
      if (part.startsWith("Hair_")) o.visible = part === hair || (beard && part === "Hair_Beard");
      if (!o.isMesh) return;
      const names = o.name + " " + o.parent.name;
      const colour = /Hair_|Eyebrow/i.test(names) ? hairColour
        : /_(Peasant|Ranger)__/.test(names) ? cloth
        : /__Superhero/i.test(names) ? skin : null;
      if (colour === null) return;
      o.material = o.material.clone();
      o.material.color.set(colour);
    });
    model.scale.setScalar(1.25 * pick(c, "t", [0.94, 0.97, 1, 1.03, 1.06]));
  }

  C.createFigure = function (c) {
    const p = create(c);
    load(c.gender === "female" ? "female" : "male").then(gltf => {
      const model = THREE.SkeletonUtils.clone(gltf.scene);
      model.traverse(m => {
        if (m.isMesh) { m.castShadow = true; m.frustumCulled = false; }
      });
      dress(model, c);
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
    // Sleeping and eating happen at home: once they arrive they are indoors (the name label stays)
    p.body.visible = walking || !(p.data.activity === "sleep" || p.data.activity === "eat");
    if (!p.mixer) return;
    const a = p.data.activity;
    // A movement for each job
    const WORK = { farmer: "PickUp_Table", builder: "Fixing_Kneeling", craftsman: "Fixing_Kneeling",
      engineer: "Fixing_Kneeling", doctor: "Interact", merchant: "Interact", scientist: "Interact",
      researcher: "Interact", teacher: "Idle_Talking_Loop" };
    const name = walking ? "Walk_Loop" : a === "work" && WORK[p.data.job] ? WORK[p.data.job] : a === "socialize" || p.data.talk_with ? "Idle_Talking_Loop"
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
