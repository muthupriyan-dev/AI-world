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
     ["Spider", 3, 0.55, 58, -15, 0], ["Wasp", 6, 0.5, 24, 40, 2]].forEach(([name, count, height, cx, cz, fly]) => {
      // download and parse each species once, then clone it
      new THREE.FBXLoader().load(`/static/models/creatures/${name}.fbx`, source => {
        const size = new THREE.Box3().setFromObject(source).getSize(new THREE.Vector3());
        source.scale.multiplyScalar(height / (size.y || 1));
        source.traverse(m => { if (m.isMesh) m.frustumCulled = false; });
        const clips = source.animations;
        const clip = ["Flying", "Walk", "Jump", "Idle"].map(n => clips.find(a => a.name.endsWith(n))).find(Boolean) || clips[0];
        for (let i = 0; i < count; i++) {
          const model = THREE.SkeletonUtils.clone(source);
          const mixer = new THREE.AnimationMixer(model);
          if (clip) mixer.clipAction(clip).play();
          scene.add(model);
          animals.push({ model, mixer, cx: cx + i * 2, cz: cz + i * 1.5, fly, phase: i * 2.1 });
        }
      }, undefined, err => console.warn(name + " failed to load", err));
    });
    (function loop() {
      requestAnimationFrame(loop);
      const dt = Math.min(clock.getDelta(), 0.1), t = clock.elapsedTime;
      animals.forEach(a => {
        const k = t * (a.fly ? 0.6 : 0.15) + a.phase;
        a.model.position.set(a.cx + Math.cos(k) * 3, a.fly + (a.fly ? Math.sin(k * 3) * 0.3 : 0), a.cz + Math.sin(k) * 3);
        a.model.rotation.y = -k; // face the way it is moving
        a.mixer.update(dt);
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
