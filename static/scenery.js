// Original low-poly landscape: winding river, beach, huts, palms. Drawn around the village.
window.GenesisScenery = function (THREE, scene) {
  const mat = c => new THREE.MeshStandardMaterial({ color: c, roughness: 0.9 });
  const sand = mat(0xe3cd96), water = mat(0x25b8c9), wood = mat(0x8a5a35), thatch = mat(0xc99a45),
    leaf = mat(0x2f9444), dirt = mat(0xc7a86a), stone = mat(0xb9b4a4);
  // Same shape + colour is drawn in one batch, so phones handle hundreds of pieces.
  const shapes = {}, batches = new Map();
  const shape = (Type, ...args) => (shapes[Type + args] ||= new THREE[Type](...args));
  const add = (geo, m, x, y, z) => {
    const o = new THREE.Object3D(); o.position.set(x, y, z);
    if (!batches.has(geo)) batches.set(geo, new Map());
    if (!batches.get(geo).has(m)) batches.get(geo).set(m, []);
    batches.get(geo).get(m).push(o);
    return o;
  };
  const box = (w, h, d) => shape("BoxGeometry", w, h, d);
  const disc = (r, h) => shape("CylinderGeometry", r, r, h, 20);
  const riverX = z => -48 + Math.sin(z / 17) * 4;
  for (let z = -118; z <= 104; z += 3) {          // overlapping discs make smooth curving banks
    add(disc(8.6, 0.1), sand, riverX(z), 0.01, z);
    add(disc(6.4, 0.14), water, riverX(z), 0.06 + (z % 2) * 0.001, z);
  }
  add(box(240, 0.2, 22), sand, 0, 0.02, 104);     // beach
  add(box(240, 0.2, 16), water, 0, 0.09, 122);    // sea
  const hut = (x, z) => {
    const g = new THREE.Group(); g.position.set(x, 0, z); scene.add(g);
    window.GenesisHouse?.(g, 4.5);
  };
  [[-63, 40], [-33, 82], [-62, 92], [-30, 100], [50, 98], [74, 96]].forEach(p => hut(p[0], p[1]));
  const forest = [];
  for (let z = -105; z <= 95; z += 14) forest.push([riverX(z) - 11, z, 1], [riverX(z + 7) + 11, z + 7, 0.9]); // river trees
  for (let i = 0; i < 110; i++) {                 // forest belt around the outer edge
    const a = i * 2.39996, r = 88 + (i * 13) % 26, x = Math.cos(a) * r, z = Math.sin(a) * r;
    if (z > 90 || Math.abs(x - riverX(z)) < 12 || Math.abs(x) > 116 || z < -116) continue;
    if (Math.hypot(x - 92, z + 92) < 40) continue; // keep the hill town clear
    forest.push([x, z, 1.1 + (i % 3) * 0.2]);
    add(shape("DodecahedronGeometry", 2.4 + (i % 3) * 0.7, 0), leaf, x, 2.6, z);
    add(shape("CylinderGeometry", 0.4, 0.5, 2, 6), wood, x, 1, z);
  }
  [-62, 62].forEach(z => {                        // stone bridges
    add(box(20, 0.5, 4.5), stone, riverX(z), 0.45, z);
    [-2.1, 2.1].forEach(d => add(box(20, 0.9, 0.3), stone, riverX(z), 1.1, z + d));
  });
  batches.forEach((byColour, geo) => byColour.forEach((items, m) => {
    const mesh = new THREE.InstancedMesh(geo, m, items.length);
    items.forEach((o, i) => { o.updateMatrix(); mesh.setMatrixAt(i, o.matrix); });
    mesh.frustumCulled = false; // bounds of one piece do not cover the whole batch
    scene.add(mesh);
  }));
  return { riverX, forest };
};
