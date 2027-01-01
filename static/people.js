// Quaternius rigged characters & animations (CC0) with hand-bone job tools,
// smooth indoor door transitions & in-place job switching (no GLB re-clone glitch).
(function () {
  const C = window.GenesisCharacters;
  if (!C || !THREE.GLTFLoader || !THREE.SkeletonUtils) return;
  const loader = new THREE.GLTFLoader(), cache = {};
  const load = sex => cache[sex] ||= new Promise((ok, fail) =>
    loader.load(`/static/models/${sex}.glb`, ok, undefined, fail)
  );
  const create = C.createFigure, animate = C.animateFigure;

  const pick = (c, salt, list) => {
    let h = 2166136261;
    for (const ch of String(c.id) + salt) h = Math.imul(h ^ ch.charCodeAt(0), 16777619);
    return list[(h >>> 0) % list.length];
  };

  function makeHandTool(job) {
    if (!job) return null;
    const g = new THREE.Group();
    const wood = new THREE.MeshStandardMaterial({ color: 0x7c5332, roughness: 0.88 });
    const metal = new THREE.MeshStandardMaterial({ color: 0x9aa5b1, metalness: 0.68, roughness: 0.28 });
    const add = (geo, mat, x, y, z, rx = 0, ry = 0, rz = 0) => {
      const m = new THREE.Mesh(geo, mat);
      m.position.set(x, y, z); m.rotation.set(rx, ry, rz);
      m.castShadow = true;
      g.add(m);
      return m;
    };
    if (job === "farmer") {
      add(new THREE.CylinderGeometry(0.018, 0.018, 0.85, 6), wood, 0, 0.25, 0.04, 0.2, 0, 0);
      add(new THREE.BoxGeometry(0.18, 0.035, 0.09), metal, 0, 0.64, 0.14, 0.2, 0, 0);
    } else if (job === "builder" || job === "engineer") {
      add(new THREE.CylinderGeometry(0.016, 0.016, 0.34, 6), wood, 0, 0.11, 0.02);
      add(new THREE.BoxGeometry(0.13, 0.08, 0.065), metal, 0, 0.26, 0.02);
    } else if (job === "craftsman") {
      add(new THREE.CylinderGeometry(0.015, 0.015, 0.30, 6), wood, 0, 0.1, 0.02);
      add(new THREE.CylinderGeometry(0.045, 0.045, 0.12, 8), new THREE.MeshStandardMaterial({ color: 0x5c3a21, roughness: 0.8 }), 0, 0.24, 0.02, 0, 0, Math.PI / 2);
    } else if (job === "teacher") {
      add(new THREE.BoxGeometry(0.18, 0.22, 0.045), new THREE.MeshStandardMaterial({ color: 0x16a34a, roughness: 0.7 }), 0, 0.08, 0.05, -0.35, 0, 0);
    } else if (job === "scientist" || job === "researcher") {
      add(new THREE.ConeGeometry(0.065, 0.16, 10), new THREE.MeshStandardMaterial({ color: 0x2dd4bf, transparent: true, opacity: 0.85, roughness: 0.12 }), 0, 0.08, 0.04);
    } else if (job === "doctor") {
      const white = new THREE.MeshStandardMaterial({ color: 0xf8fafc, roughness: 0.5 });
      const red = new THREE.MeshStandardMaterial({ color: 0xdc2626, roughness: 0.5 });
      add(new THREE.BoxGeometry(0.18, 0.13, 0.07), white, 0, -0.05, 0.04);
      add(new THREE.BoxGeometry(0.07, 0.02, 0.075), red, 0, -0.05, 0.04);
      add(new THREE.BoxGeometry(0.02, 0.07, 0.075), red, 0, -0.05, 0.04);
    } else if (job === "merchant") {
      add(new THREE.CylinderGeometry(0.032, 0.032, 0.24, 8), new THREE.MeshStandardMaterial({ color: 0xfef3c7, roughness: 0.8 }), 0, 0.06, 0.04, 0, 0, Math.PI / 2);
    } else {
      return null;
    }
    return g;
  }

  function attachJobTool(p) {
    if (!p.handBone) return;
    if (p.handTool) { p.handBone.remove(p.handTool); p.handTool = null; }
    const tool = makeHandTool(p.data?.job);
    if (tool) {
      tool.scale.setScalar(1 / (p.modelScale || 1.25));
      p.handBone.add(tool);
      p.handTool = tool;
    }
    p.jobRendered = p.data?.job || null;
  }

  function dress(model, c) {
    const female = c.gender === "female";
    const outfit = pick(c, "o", ["Peasant", "Ranger"]);
    const hair = pick(c, "h", female ? ["Hair_Long", "Hair_Buns", "Hair_BuzzedFemale"] : ["Hair_SimpleParted", "Hair_Buzzed"]);
    const beard = !female && c.age >= 25 && pick(c, "b", [true, false, false]);
    const skin = pick(c, "s", [0xffffff, 0xe8cbb0, 0xc99f80, 0xa87a5c]);
    const cloth = pick(c, "c", [0xffffff, 0xd98b7a, 0x8fb0d9, 0xa9c78a, 0xd9c27a, 0xc09ad0, 0x8fc4bd]);
    const hairColour = c.age >= 60 ? 0xd2d6dc : pick(c, "k", [0x15100d, 0x2a1b12, 0x4a2e1a, 0x6b4423]);

    let handBone = null;
    model.traverse(o => {
      if (o.isBone && o.name === "hand_r") handBone = o;
      const part = o.name.split("__")[0];
      if (/_(Peasant|Ranger)$/.test(part)) o.visible = part.endsWith(outfit) && !/Hood/i.test(o.name);
      if (part.startsWith("Hair_")) o.visible = part === hair || (beard && part === "Hair_Beard");
      if (!o.isMesh) return;
      const names = o.name + " " + (o.parent?.name || "");
      const colour = /Hair_|Eyebrow/i.test(names) ? hairColour
        : /_(Peasant|Ranger)__/.test(names) ? cloth
        : /__Superhero/i.test(names) ? skin : null;
      if (colour === null) return;
      o.material = o.material.clone();
      o.material.color.set(colour);
      o.material.roughness = /Hair_/i.test(names) ? 0.85 : 0.72;
    });
    const scale = 1.25 * pick(c, "t", [0.94, 0.97, 1, 1.03, 1.06]);
    model.scale.setScalar(scale);
    return { handBone, modelScale: scale };
  }

  C.createFigure = function (c) {
    const p = create(c);
    p.indoorFade = 1;
    load(c.gender === "female" ? "female" : "male").then(gltf => {
      const model = THREE.SkeletonUtils.clone(gltf.scene);
      model.traverse(m => {
        if (m.isMesh) { m.castShadow = true; m.receiveShadow = true; m.frustumCulled = false; }
      });
      const { handBone, modelScale } = dress(model, c);
      p.handBone = handBone;
      p.modelScale = modelScale;
      p.body.children.forEach(o => { o.visible = false; });
      p.body.add(model);
      p.mixer = new THREE.AnimationMixer(model);
      p.actions = {};
      gltf.animations.forEach(a => { p.actions[a.name] = p.mixer.clipAction(a); });
      attachJobTool(p);
    }).catch(err => console.warn("Character model failed to load", err));
    return p;
  };

  C.updateJobProp = function (p) {
    if (p.handBone) attachJobTool(p);
  };

  C.animateFigure = function (p, ms, walking, running, dtArg) {
    animate(p, ms, walking, running);
    const dt = dtArg != null ? Math.min(dtArg, 0.1) : Math.min((ms - (p.last ?? ms)) / 1000, 0.1);
    p.last = ms;

    // Smooth enter/exit scale transition when going indoors (sleeping or eating)
    const indoors = !walking && (p.data.activity === "sleep" || p.data.activity === "eat");
    const targetFade = indoors ? 0 : 1;
    p.indoorFade = (p.indoorFade ?? 1) + (targetFade - (p.indoorFade ?? 1)) * Math.min(1, dt * 6);
    p.body.visible = p.indoorFade > 0.04;
    if (p.body.scale) {
      const fs = Math.max(0.01, p.indoorFade);
      const base = p.baseBodyScale || { x: p.body.scale.x, y: p.body.scale.y, z: p.body.scale.z };
      if (!p.baseBodyScale && p.indoorFade > 0.99) p.baseBodyScale = { x: p.body.scale.x, y: p.body.scale.y, z: p.body.scale.z };
      if (p.baseBodyScale) p.body.scale.set(p.baseBodyScale.x * fs, p.baseBodyScale.y * fs, p.baseBodyScale.z * fs);
      else void base;
    }

    if (!p.mixer) return;
    const a = p.data.activity;
    const WORK = {
      farmer: "PickUp_Table", builder: "Fixing_Kneeling", craftsman: "Fixing_Kneeling",
      engineer: "Fixing_Kneeling", doctor: "Interact", merchant: "Interact",
      scientist: "Interact", researcher: "Interact", teacher: "Idle_Talking_Loop",
    };
    const name = walking ? "Walk_Loop"
      : a === "work" && WORK[p.data.job] ? WORK[p.data.job]
      : a === "socialize" || p.data.talk_with ? "Idle_Talking_Loop"
      : a === "eat" || a === "study" ? "Sitting_Idle_Loop"
      : "Idle_Loop";

    if (p.handTool) p.handTool.visible = walking || a === "work";

    const next = p.actions[name];
    if (next && next !== p.current) {
      next.reset().fadeIn(0.28).play();
      p.current?.fadeOut(0.28);
      p.current = next;
    }
    p.mixer.update(dt * (running ? 1.55 : 1));
  };
})();
