// Quaternius houses and creatures (CC0).
(function () {
  if (!THREE.GLTFLoader) return;
  let house;
  const loadKit = () => house ||= new Promise((ok, fail) => new THREE.GLTFLoader().load("/static/models/house.glb", ok, undefined, fail));
  let built = 0;
  window.GenesisProp = function (scene, name, x, z, turn = 0, scale = 1) {
    loadKit().then(gltf => {
      const o = gltf.scene.getObjectByName(name).clone();
      o.position.set(x, 0, z);
      o.rotation.y = turn;
      o.scale.setScalar(scale);
      scene.add(o);
    });
  };
  window.GenesisHouse = function (group, size) {
    const n = built++;
    window.GenesisPath?.block(group.position.x, group.position.z, size * 0.55);
    loadKit().then(gltf => {
      const model = gltf.scene.getObjectByName("House" + (n % 4)).clone();
      const tint = [0xffffff, 0xc9b28f, 0x9fb7d0, 0xb7c99a, 0xe0a890][n % 5]; // roof colour
      model.traverse(m => {
        if (m.isMesh && /tile/i.test(m.material.name)) { m.material = m.material.clone(); m.material.color.set(tint); }
      });
      model.scale.setScalar(size / 4.2);
      model.traverse(m => { m.castShadow = m.receiveShadow = true; });
      group.children.forEach(o => { o.visible = false; });
      group.add(model);
    }).catch(err => console.warn("House model failed to load", err));
  };

  window.GenesisCreatures = function (scene) {
    if (!THREE.FBXLoader) return;
    const clock = new THREE.Clock(), animals = [];
    // [file, how many, height, centre x, centre z, flying height]
    [["Frog", 4, 0.5, -28, 66, 0], ["Rat", 3, 0.45, 50, 20, 0], ["Snake", 2, 0.45, -60, -30, 0],
     ["Spider", 3, 0.55, 58, -15, 0], ["Wasp", 6, 0.5, 24, 40, 2],
     // farm animals, east of the fields
     ["Cow", 3, 2.0, 50, 36, 0], ["Horse", 2, 2.4, 64, 30, 0], ["Pig", 3, 1.1, 42, 48, 0], ["Sheep", 4, 1.3, 54, 52, 0],
     ["Llama", 2, 2.1, 68, 46, 0], ["Zebra", 2, 2.2, 72, 62, 0], ["Pug", 2, 0.7, 8, 14, 0]].forEach(([name, count, height, cx, cz, fly]) => {
      // download and parse each species once, then clone it
      new THREE.FBXLoader().load(`/static/models/creatures/${name}.fbx`, source => {
        const size = new THREE.Box3().setFromObject(source).getSize(new THREE.Vector3());
        source.scale.multiplyScalar(height / (size.y || 1));
        source.traverse(m => { if (m.isMesh) m.frustumCulled = false; });
        const clips = source.animations;
        const clip = ["Flying", "WalkSlow", "Walk", "Idle", "Jump"].map(n => clips.find(a => a.name.endsWith(n))).find(Boolean) || clips[0];
        // phones with 4 GB memory or less get half the animals
        const shown = (navigator.deviceMemory || 8) <= 4 ? Math.ceil(count / 2) : count;
        for (let i = 0; i < shown; i++) {
          const model = THREE.SkeletonUtils.clone(source);
          const mixer = new THREE.AnimationMixer(model);
          if (clip) mixer.clipAction(clip).play();
          scene.add(model);
          const moves = !!clip && !/Idle$/.test(clip.name); // no walk clip: stand in place
          animals.push({ model, mixer, moves, cx: cx + i * 3.5, cz: cz + i * 2.5, fly, phase: i * 2.1 });
        }
      }, undefined, err => console.warn(name + " failed to load", err));
    });
    (function loop() {
      requestAnimationFrame(loop);
      const dt = Math.min(clock.getDelta(), 0.1), t = clock.elapsedTime;
      animals.forEach(a => {
        const k = (a.moves ? t * (a.fly ? 0.6 : 0.15) : 0) + a.phase;
        a.model.position.set(a.cx + Math.cos(k) * 3, a.fly + (a.fly ? Math.sin(k * 3) * 0.3 : 0), a.cz + Math.sin(k) * 3);
        a.model.rotation.y = -k; // face the way it is moving
        if (window.GenesisVisible(a.model)) a.mixer.update(dt);
      });
    })();
  };
})();

// Hill town: "Calcata" by LZ-Creation (CGTrader), simplified for phones.
window.GenesisHillTown = function (scene) {
  if (!THREE.GLTFLoader) return;
  new THREE.GLTFLoader().load("/static/models/calcata.glb", gltf => {
    const town = gltf.scene, s = 1.5;
    town.scale.setScalar(s);
    town.position.set(92 - 2.86 * s, -1.5, -92 + 1.99 * s); // its own rock is the hill; skirt sunk into the ground
    scene.add(town);
  }, undefined, err => console.warn("Hill town failed to load", err));
};

// Rain and lightning. Picked from the sim date, so every viewer sees the same weather.
(function () {
  let rain, flash, raining = false;
  window.GenesisStorm = function (scene, time, enabled) {
    const day = (time.year || 0) * 365 + (time.day || 0);
    const wet = (day * 37) % 4 === 1;                 // about one day in four
    const hour = time.hour || 0;
    raining = enabled && wet && hour >= 8 && hour < 20;
    const storm = raining && hour >= 14 && hour < 18; // afternoon thunder
    if (!rain) {
      const points = new Float32Array(900 * 6);
      for (let i = 0; i < 900; i++) {
        const x = (i * 73.7) % 140 - 70, y = (i * 17.3) % 35, z = (i * 41.9) % 140 - 70;
        points.set([x, y, z, x, y + 1.1, z], i * 6);
      }
      const geometry = new THREE.BufferGeometry();
      geometry.setAttribute("position", new THREE.BufferAttribute(points, 3));
      rain = new THREE.LineSegments(geometry, new THREE.LineBasicMaterial({ color: 0xbcd4ee, transparent: true, opacity: 0.55 }));
      rain.frustumCulled = false;
      flash = new THREE.AmbientLight(0xdfe8ff, 0);
      scene.add(rain, flash);
      let last = 0;
      (function fall(ms) {
        requestAnimationFrame(fall);
        const dt = Math.min((ms - last) / 1000 || 0, 0.1);
        last = ms;
        if (!raining) { flash.intensity = 0; return; }
        rain.position.y -= dt * 28;
        if (rain.position.y < -35) rain.position.y += 35;
        flash.intensity = rain.userData.storm && ms % 7000 < 160 ? 1.4 : 0;
      })(0);
      // a second copy above the first, so the loop has no gap
      const above = new THREE.LineSegments(geometry, rain.material);
      above.position.y = 35;
      above.frustumCulled = false;
      rain.add(above);
    }
    rain.visible = raining;
    rain.userData.storm = storm;
    if (raining && scene.fog) scene.fog.density = 0.009;
  };
})();

// Phone performance: if frames stay slow, lower sharpness first, then shadows.
(function () {
  let start = 0, frames = 0, level = 0, last = 0, camera = null;
  window.GenesisPerf = function (renderer, cam, ms) {
    camera = cam;
    const gap = ms - last;
    last = ms;
    window.GenesisSeen = performance.now();
    if (!start || gap > 500) { start = ms; frames = 0; return; } // first frame, or back from another tab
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
  // Animals only animate while the 3D view is drawing and they are near enough to see
  window.GenesisVisible = object =>
    performance.now() - (window.GenesisSeen || 0) < 500 && (!camera || camera.position.distanceTo(object.position) < 110);
})();
