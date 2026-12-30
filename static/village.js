// Quaternius houses and creatures (CC0).
(function () {
  if (!THREE.GLTFLoader) return;
  let house;
  window.GenesisHouse = function (group, size) {
    house ||= new Promise((ok, fail) => new THREE.GLTFLoader().load("/static/models/house.glb", ok, undefined, fail));
    house.then(gltf => {
      const model = gltf.scene.clone();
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
      for (let i = 0; i < count; i++) {
        new THREE.FBXLoader().load(`/static/models/creatures/${name}.fbx`, model => {
          const size = new THREE.Box3().setFromObject(model).getSize(new THREE.Vector3());
          model.scale.multiplyScalar(height / (size.y || 1));
          model.traverse(m => { if (m.isMesh) m.frustumCulled = false; });
          const clips = model.animations;
          const clip = ["Flying", "Walk", "Jump", "Idle"].map(n => clips.find(a => a.name.endsWith(n))).find(Boolean) || clips[0];
          const mixer = new THREE.AnimationMixer(model);
          if (clip) mixer.clipAction(clip).play();
          scene.add(model);
          animals.push({ model, mixer, cx: cx + i * 2, cz: cz + i * 1.5, fly, phase: i * 2.1 });
        }, undefined, err => console.warn(name + " failed to load", err));
      }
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
