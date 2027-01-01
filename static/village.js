// Quaternius houses & creatures (CC0), Calcata hill town, unified storm & performance manager.
(function () {
  const heightAt = () => (window.GenesisTerrain ? window.GenesisTerrain.heightAt : () => 0);
  const lerpAngle = (cur, target, t) => {
    let diff = ((target - cur + Math.PI * 3) % (Math.PI * 2)) - Math.PI;
    return cur + diff * Math.min(1, t);
  };

  if (THREE.GLTFLoader) {
    let house;
    const loadKit = () => house ||= new Promise((ok, fail) =>
      new THREE.GLTFLoader().load("/static/models/house.glb", ok, undefined, fail)
    );
    let built = 0;

    window.GenesisProp = function (scene, name, x, z, turn = 0, scale = 1) {
      loadKit().then(gltf => {
        const src = gltf.scene.getObjectByName(name);
        if (!src) return;
        const o = src.clone();
        o.position.set(x, heightAt()(x, z), z);
        o.rotation.y = turn;
        o.scale.setScalar(scale);
        o.traverse(m => { if (m.isMesh) { m.castShadow = true; m.receiveShadow = true; } });
        scene.add(o);
      }).catch(() => {});
    };

    // NOTE: Used strictly for residential cottages & coastal huts so civic landmarks
    // (Town Hall, Clinic, Workshop, School) keep their unique architecture & signage!
    window.GenesisHouse = function (group, size) {
      const n = built++;
      window.GenesisPath?.block(group.position.x, group.position.z, size * 0.58);
      loadKit().then(gltf => {
        const src = gltf.scene.getObjectByName("House" + (n % 4));
        if (!src) return;
        const model = src.clone();
        const tint = [0xffffff, 0xc9b28f, 0x9fb7d0, 0xb7c99a, 0xe0a890][n % 5];
        model.traverse(m => {
          if (!m.isMesh) return;
          m.castShadow = m.receiveShadow = true;
          if (/tile/i.test(m.material?.name || "")) {
            m.material = m.material.clone();
            m.material.color.set(tint);
            m.material.roughness = 0.72;
          } else if (/window|glass/i.test(m.material?.name || "")) {
            m.material = m.material.clone();
            m.material.emissive = new THREE.Color(0xffbe55);
            m.material.emissiveIntensity = window.__genesisNightGlow || 0.08;
            m.material.roughness = 0.18;
            m.material.metalness = 0.25;
            (window.__genesisHouseWindows ||= []).push(m.material);
          }
        });
        model.scale.setScalar(size / 4.2);
        group.children.forEach(o => { o.visible = false; });
        group.add(model);
        // Mark chimney puff position roughly on top of cottage roof
        group.userData.hasGLBHouse = true;
      }).catch(err => console.warn("House model failed to load", err));
    };
  }

  // Farm animals & wildlife driven by unified render loop (no separate rAF!)
  window.GenesisCreatures = function (scene) {
    if (!THREE.FBXLoader) return { update() {} };
    const animals = [];
    const specs = [
      ["Frog", 4, 0.5, -28, 66, 0, 4.5],
      ["Rat", 3, 0.45, 50, 20, 0, 5],
      ["Snake", 2, 0.45, -60, -30, 0, 6],
      ["Spider", 3, 0.55, 58, -15, 0, 5],
      ["Wasp", 6, 0.5, 24, 40, 2.1, 7],
      // Farm animals east of the fields
      ["Cow", 3, 2.0, 50, 36, 0, 7.5],
      ["Horse", 2, 2.4, 64, 30, 0, 9.5],
      ["Pig", 3, 1.1, 42, 48, 0, 6.0],
      ["Sheep", 4, 1.3, 54, 52, 0, 7.0],
      ["Llama", 2, 2.1, 68, 46, 0, 8.0],
      ["Zebra", 2, 2.2, 72, 62, 0, 9.0],
      ["Pug", 2, 0.7, 8, 14, 0, 6.5],
    ];
    const shownScale = (navigator.deviceMemory || 8) <= 4 ? 0.5 : 1;

    specs.forEach(([name, count, height, cx, cz, fly, range]) => {
      new THREE.FBXLoader().load(`/static/models/creatures/${name}.fbx`, source => {
        const size = new THREE.Box3().setFromObject(source).getSize(new THREE.Vector3());
        source.scale.multiplyScalar(height / (size.y || 1));
        source.traverse(m => {
          if (m.isMesh) { m.frustumCulled = false; m.castShadow = height >= 0.9; m.receiveShadow = true; }
        });
        const clips = source.animations;
        const walkClip = ["Flying", "WalkSlow", "Walk", "Jump"].map(n => clips.find(a => a.name.endsWith(n))).find(Boolean);
        const idleClip = ["Idle", "Eating", "Stand"].map(n => clips.find(a => a.name.endsWith(n))).find(Boolean) || clips[0];
        const shown = Math.max(1, Math.ceil(count * shownScale));

        for (let i = 0; i < shown; i++) {
          const model = THREE.SkeletonUtils.clone(source);
          const mixer = new THREE.AnimationMixer(model);
          const walkAct = walkClip ? mixer.clipAction(walkClip) : null;
          const idleAct = idleClip ? mixer.clipAction(idleClip) : null;
          if (walkAct) walkAct.play();
          else if (idleAct) idleAct.play();

          const hx = cx + (i - shown * 0.5) * 3.8;
          const hz = cz + ((i % 2) - 0.5) * 3.2;
          const hy = heightAt()(hx, hz) + fly;
          model.position.set(hx, hy, hz);
          scene.add(model);

          animals.push({
            model, mixer, walkAct, idleAct, activeAct: walkAct || idleAct,
            homeX: cx, homeZ: cz, range, fly,
            tx: hx, tz: hz,
            wait: Math.random() * 4,
            speed: fly ? 2.8 : (height >= 2 ? 1.15 : 0.72),
            phase: i * 1.9 + Math.random() * 3,
          });
        }
      }, undefined, err => console.warn(name + " failed to load", err));
    });

    const hFn = heightAt();
    return {
      update(dt, tSec, highQuality) {
        for (const a of animals) {
          if (!window.GenesisVisible(a.model)) continue;
          const dx = a.tx - a.model.position.x;
          const dz = a.tz - a.model.position.z;
          const dist = Math.hypot(dx, dz);

          if (a.wait > 0 && !a.fly) {
            a.wait -= dt;
            if (a.idleAct && a.activeAct !== a.idleAct) {
              a.idleAct.reset().fadeIn(0.3).play();
              a.activeAct?.fadeOut(0.3);
              a.activeAct = a.idleAct;
            }
          } else if (dist < 0.45) {
            // Pick a new organic waypoint around home pasture
            const ang = Math.random() * Math.PI * 2;
            const r = Math.random() * a.range;
            a.tx = a.homeX + Math.cos(ang) * r;
            a.tz = a.homeZ + Math.sin(ang) * r;
            // Avoid wandering deep into water for land animals
            if (!a.fly && hFn(a.tx, a.tz) < 0.0) {
              a.tx = a.homeX; a.tz = a.homeZ;
            }
            a.wait = a.fly ? 0 : (1.5 + Math.random() * 5.0);
          } else {
            if (a.walkAct && a.activeAct !== a.walkAct) {
              a.walkAct.reset().fadeIn(0.3).play();
              a.activeAct?.fadeOut(0.3);
              a.activeAct = a.walkAct;
            }
            const step = Math.min(dist, a.speed * dt);
            a.model.position.x += (dx / dist) * step;
            a.model.position.z += (dz / dist) * step;
            const targetYaw = Math.atan2(dx, dz);
            a.model.rotation.y = lerpAngle(a.model.rotation.y, targetYaw, dt * 4.5);
          }
          const gy = hFn(a.model.position.x, a.model.position.z);
          a.model.position.y = gy + a.fly + (a.fly ? Math.sin(tSec * 3.8 + a.phase) * 0.35 : 0);
          a.mixer.update(dt);
          if (highQuality === false && a.model.castShadow) a.model.castShadow = false;
        }
      },
    };
  };

  // Distant Hill Town ("Calcata" by LZ-Creation, CGTrader) — enriched with limestone/terracotta PBR shader
  window.GenesisHillTown = function (scene) {
    if (!THREE.GLTFLoader) return;
    new THREE.GLTFLoader().load("/static/models/calcata.glb", gltf => {
      const town = gltf.scene, s = 1.55;
      const tex = window.GenesisTerrain?.createTextures?.();
      town.traverse(m => {
        if (!m.isMesh) return;
        m.castShadow = true;
        m.receiveShadow = true;
        // Replace untextured flat single material with warm cliffside stone & terracotta tint
        m.material = new THREE.MeshStandardMaterial({
          color: 0xd9c5ab,
          map: tex?.plaster?.map || null,
          bumpMap: tex?.stone?.bumpMap || null,
          bumpScale: 0.22,
          roughness: 0.88,
          metalness: 0.02,
        });
      });
      town.scale.setScalar(s);
      const gy = heightAt()(92, -92);
      town.position.set(92 - 2.86 * s, Math.max(-1.5, gy - 2.2), -92 + 1.99 * s);
      scene.add(town);
    }, undefined, err => console.warn("Hill town failed to load", err));
  };

  // Unified Rain & Lightning system (driven by world3d.js main loop — no separate rAF!)
  (function () {
    let rain = null, flash = null, raining = false, storm = false, thunderNow = false;
    let rainFactor = 0, lastFlashTime = -99;
    window.GenesisStorm = function (scene, time, enabled) {
      const day = (time.year || 0) * 365 + (time.day || 0);
      const wet = (day * 37) % 4 === 1;
      const hour = time.hour_float ?? time.hour ?? 0;
      raining = Boolean(enabled && wet && hour >= 8 && hour < 20);
      storm = raining && hour >= 14 && hour < 18;

      if (!rain) {
        const count = 900;
        const points = new Float32Array(count * 6);
        for (let i = 0; i < count; i++) {
          const x = (i * 73.7) % 150 - 75;
          const y = (i * 17.3) % 38;
          const z = (i * 41.9) % 150 - 75;
          points.set([x, y, z, x + 0.18, y + 1.35, z + 0.06], i * 6);
        }
        const geometry = new THREE.BufferGeometry();
        geometry.setAttribute("position", new THREE.BufferAttribute(points, 3));
        rain = new THREE.LineSegments(geometry, new THREE.LineBasicMaterial({ color: 0xc2d8f0, transparent: true, opacity: 0.52 }));
        rain.frustumCulled = false;
        const above = new THREE.LineSegments(geometry, rain.material);
        above.position.y = 38;
        above.frustumCulled = false;
        rain.add(above);
        flash = new THREE.AmbientLight(0xdceaff, 0);
        scene.add(rain, flash);
      }
      rain.visible = raining;
      return { raining, storm };
    };

    window.GenesisStormUpdate = function (dt, tSec) {
      const target = raining ? (storm ? 1.0 : 0.65) : 0.0;
      rainFactor += (target - rainFactor) * Math.min(1, dt * 1.4);
      thunderNow = false;
      if (!rain) return { rainFactor, thunder: false };

      if (raining) {
        rain.position.y -= dt * (storm ? 34 : 26);
        if (rain.position.y < -38) rain.position.y += 38;
        rain.position.x = Math.sin(tSec * 0.4) * 2.5;
        const cycle = (tSec * 1000) % 7800;
        if (storm && cycle < 150) {
          flash.intensity = cycle < 60 ? 1.6 : 0.85;
          if (tSec - lastFlashTime > 4) { lastFlashTime = tSec; thunderNow = true; }
        } else {
          flash.intensity *= Math.max(0, 1 - dt * 12);
        }
      } else {
        flash.intensity = 0;
      }
      return { rainFactor, thunder: thunderNow, raining, storm };
    };
  })();

  // Phone performance monitor: smoothly lowers resolution/shadows only if sustained < 24fps
  (function () {
    let start = 0, frames = 0, level = 0, last = 0, camera = null;
    window.GenesisPerf = function (renderer, cam, ms) {
      camera = cam;
      const gap = ms - last;
      last = ms;
      window.GenesisSeen = performance.now();
      if (!start || gap > 500) { start = ms; frames = 0; return; }
      frames++;
      if (ms - start < 4000) return;
      const fps = frames * 1000 / (ms - start);
      start = ms;
      frames = 0;
      if (fps >= 24 || level >= 3) return;
      level++;
      if (level === 1) renderer.setPixelRatio(1);
      if (level === 2) renderer.shadowMap.enabled = false;
      if (level === 3) renderer.setPixelRatio(0.75);
      renderer.shadowMap.needsUpdate = true;
      console.info(`Slow frames (${fps.toFixed(0)} fps): quality lowered to level ${level}`);
    };
    window.GenesisVisible = object =>
      performance.now() - (window.GenesisSeen || 0) < 600 && (!camera || camera.position.distanceTo(object.position) < 120);
  })();
})();
