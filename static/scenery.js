// Grounded surrounding landscape: arched stone bridges, coastal huts, river reeds, forest spots.
// Terrain heightmap & continuous water bodies are built by GenesisTerrain.
window.GenesisScenery = function (THREE, scene) {
  const T = window.GenesisTerrain;
  const riverX = T ? T.riverX : z => -48 + Math.sin(z / 17) * 4;
  const heightAt = T ? T.heightAt : () => 0;

  const mat = c => new THREE.MeshStandardMaterial({ color: c, roughness: 0.9 });
  const wood = mat(0x8a5a35), leaf = mat(0x2f9444), stone = mat(0xa8a499);
  const shapes = {}, batches = new Map();
  const shape = (Type, ...args) => (shapes[Type + args] ||= new THREE[Type](...args));
  const add = (geo, m, x, y, z, ry = 0) => {
    const o = new THREE.Object3D();
    o.position.set(x, y, z);
    o.rotation.y = ry;
    if (!batches.has(geo)) batches.set(geo, new Map());
    if (!batches.get(geo).has(m)) batches.get(geo).set(m, []);
    batches.get(geo).get(m).push(o);
    return o;
  };
  const box = (w, h, d) => shape("BoxGeometry", w, h, d);

  // Fallback river/sea meshes only if GenesisTerrain failed to load
  if (!T) {
    const sand = mat(0xe3cd96), water = mat(0x25b8c9);
    const disc = (r, h) => shape("CylinderGeometry", r, r, h, 20);
    for (let z = -118; z <= 104; z += 3) {
      add(disc(8.6, 0.1), sand, riverX(z), 0.01, z);
      add(disc(6.4, 0.14), water, riverX(z), 0.06 + (z % 2) * 0.001, z);
    }
    add(box(240, 0.2, 22), sand, 0, 0.02, 104);
    add(box(240, 0.2, 16), water, 0, 0.09, 122);
  }

  // Coastal huts seated on terrain height
  const hut = (x, z) => {
    const g = new THREE.Group();
    g.position.set(x, Math.max(0, heightAt(x, z)), z);
    scene.add(g);
    window.GenesisHouse?.(g, 4.5);
  };
  [[-63, 40], [-33, 82], [-62, 92], [-30, 96], [50, 94], [74, 92]].forEach(p => hut(p[0], p[1]));

  // Riverbank reeds & forest spots (excluding beach, river, hill town)
  const forest = [];
  for (let z = -105; z <= 92; z += 13) {
    const rx = riverX(z);
    forest.push([rx - 12.5, z, 1.05], [riverX(z + 6.5) + 12.5, z + 6.5, 0.95]);
  }
  for (let i = 0; i < 120; i++) {
    const a = i * 2.39996, r = 82 + (i * 13) % 34;
    const x = Math.cos(a) * r, z = Math.sin(a) * r;
    if (z > 88 || Math.abs(x - riverX(z)) < 12 || Math.abs(x) > 122 || z < -122) continue;
    if (Math.hypot(x - 92, z + 92) < 38) continue;
    forest.push([x, z, 1.1 + (i % 3) * 0.22]);
    const gy = heightAt(x, z);
    add(shape("DodecahedronGeometry", 2.4 + (i % 3) * 0.7, 0), leaf, x, gy + 2.6, z);
    add(shape("CylinderGeometry", 0.4, 0.5, 2, 6), wood, x, gy + 1, z);
  }

  // Arched stone bridges spanning cleanly over the carved river channel
  [-62, 62].forEach(z => {
    const cx = riverX(z);
    const segs = 7, span = 22;
    for (let i = 0; i < segs; i++) {
      const t = i / (segs - 1) - 0.5;
      const sx = cx + t * span;
      const archY = 0.28 + Math.cos(t * Math.PI) * 0.95;
      add(box(span / segs + 0.35, 0.46, 4.8), stone, sx, archY, z);
      [-2.25, 2.25].forEach(d => add(box(span / segs + 0.25, 0.85, 0.34), stone, sx, archY + 0.62, z + d));
    }
    // Bridge abutment pillars
    [-span / 2, span / 2].forEach(dx => [-2.25, 2.25].forEach(dz => {
      add(box(0.7, 1.9, 0.7), stone, cx + dx, 0.5, z + dz);
    }));
  });

  // Cattail reeds hugging river & lake edge
  const reedMat = mat(0x4b7f36), tipMat = mat(0x633b22);
  const reedStem = shape("CylinderGeometry", 0.04, 0.055, 1.4, 5);
  const reedTip = shape("CylinderGeometry", 0.075, 0.075, 0.28, 5);
  for (let z = -98; z <= 86; z += 4.5) {
    const rx = riverX(z);
    [-1, 1].forEach(side => {
      const x = rx + side * (7.2 + ((z * 13) % 3) * 0.4);
      const y = heightAt(x, z);
      if (y > -0.35 && y < 0.35) {
        add(reedStem, reedMat, x, y + 0.6, z);
        add(reedTip, tipMat, x, y + 1.15, z);
      }
    });
  }
  for (let i = 0; i < 24; i++) {
    const a = (i / 24) * Math.PI * 2;
    const x = -28 + Math.cos(a) * 18.2, z = 48 + Math.sin(a) * 18.2;
    const y = heightAt(x, z);
    if (y > -0.4 && y < 0.45) {
      add(reedStem, reedMat, x, y + 0.65, z);
      add(reedTip, tipMat, x, y + 1.2, z);
    }
  }

  batches.forEach((byColour, geo) => byColour.forEach((items, m) => {
    const mesh = new THREE.InstancedMesh(geo, m, items.length);
    mesh.castShadow = geo.parameters?.width > 1 || geo.type === "DodecahedronGeometry";
    mesh.receiveShadow = true;
    items.forEach((o, i) => { o.updateMatrix(); mesh.setMatrixAt(i, o.matrix); });
    mesh.frustumCulled = false;
    scene.add(mesh);
  }));

  return { riverX, forest };
};
