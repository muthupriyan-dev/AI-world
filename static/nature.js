// Quaternius "Stylized Nature MegaKit" (CC0) models. Simple trees stay on screen if loading fails.
window.GenesisNature = function (THREE, scene, spots, oldTrees, blocked) {
  if (!THREE.GLTFLoader) return;
  new THREE.GLTFLoader().load("/static/models/nature.glb", gltf => {
    gltf.scene.updateMatrixWorld(true);
    const place = (name, list, shadow) => {
      const node = gltf.scene.getObjectByName(name);
      if (!node || !list.length) return;
      node.traverse(part => {
        if (!part.isMesh) return;
        const mesh = new THREE.InstancedMesh(part.geometry.clone().applyMatrix4(part.matrixWorld), part.material, list.length);
        const o = new THREE.Object3D();
        list.forEach(([x, z, s], i) => {
          o.position.set(x, 0, z);
          o.rotation.y = i * 2.4;
          o.scale.setScalar(s);
          o.updateMatrix();
          mesh.setMatrixAt(i, o.matrix);
        });
        mesh.castShadow = shadow;
        mesh.frustumCulled = false;
        scene.add(mesh);
      });
    };

    const trees = ["CommonTree_3", "Pine_4", "CommonTree_4", "Pine_5", "CommonTree_5"];
    trees.forEach((name, k) => place(name, spots.filter((_, i) => i % trees.length === k).map(([x, z, s]) => [x, z, s * 0.65]), true));

    // [model, count, scale]
    [["Bush_Common_Flowers", 35, 1.1], ["Rock_Medium_1", 10, 0.7], ["Rock_Medium_3", 10, 0.7],
     ["Grass_Common_Tall", 140, 0.6], ["Flower_3_Group", 30, 0.6], ["Flower_4_Group", 30, 0.55], ["Fern_1", 30, 0.55],
     ["Mushroom_Common", 20, 1]].forEach(([name, count, scale], k) => {
      const list = [];
      for (let i = 0; list.length < count && i < count * 6; i++) {
        const a = i * 2.39996 + k, r = 14 + ((i * 37 + k * 11) % 66);
        const x = Math.cos(a) * r, z = Math.sin(a) * r;
        if (!blocked(x, z)) list.push([x, z, scale * (0.8 + (i % 5) * 0.1)]);
      }
      place(name, list, false);
    });
    // Drop the angular placeholder forest drawn by scenery.js
    scene.children.filter(m => m.isInstancedMesh && (m.geometry.type === "DodecahedronGeometry" || m.geometry.parameters?.radiusTop === 0.4))
      .forEach(m => scene.remove(m));
    oldTrees.forEach(t => scene.remove(t));
  }, undefined, err => console.warn("Nature models failed to load", err));
};
