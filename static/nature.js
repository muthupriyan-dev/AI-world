// Quaternius "Stylized Nature MegaKit" (CC0) models with heightmap grounding, shadows & GPU wind sway.
window.GenesisNature = function (THREE, scene, spots, oldTrees, blocked) {
  const heightAt = window.GenesisTerrain ? window.GenesisTerrain.heightAt : () => 0;
  const windUniforms = [];

  // Shared wind updater called from world3d.js unified loop
  window.GenesisWindUpdate = (tSec, strength = 1) => {
    for (const u of windUniforms) {
      u.uWindTime.value = tSec;
      u.uWindAmp.value = strength;
    }
  };

  function applyWindShader(mat, amp = 0.08) {
    if (!mat || mat.userData._windPatched) return mat;
    const cloned = mat.clone();
    cloned.userData._windPatched = true;
    const u = { uWindTime: { value: 0 }, uWindAmp: { value: 1.0 } };
    windUniforms.push(u);
    cloned.onBeforeCompile = shader => {
      shader.uniforms.uWindTime = u.uWindTime;
      shader.uniforms.uWindAmp = u.uWindAmp;
      shader.vertexShader =
        "uniform float uWindTime;\nuniform float uWindAmp;\n" +
        shader.vertexShader.replace(
          "#include <begin_vertex>",
          `#include <begin_vertex>
          float swayMask = clamp(position.y * 0.35, 0.0, 1.5);
          #ifdef USE_INSTANCING
            vec4 wpSeed = instanceMatrix * vec4(0.0, 0.0, 0.0, 1.0);
            float phase = wpSeed.x * 0.37 + wpSeed.z * 0.29;
          #else
            float phase = position.x * 0.5 + position.z * 0.5;
          #endif
          float gust = sin(uWindTime * 1.45 + phase) * 0.7 + sin(uWindTime * 2.7 + phase * 1.9) * 0.3;
          transformed.x += gust * ${amp.toFixed(3)} * swayMask * uWindAmp;
          transformed.z += cos(uWindTime * 1.2 + phase * 0.8) * ${(amp * 0.6).toFixed(3)} * swayMask * uWindAmp;`
        );
    };
    return cloned;
  }

  if (!THREE.GLTFLoader) return;
  new THREE.GLTFLoader().load("/static/models/nature.glb", gltf => {
    gltf.scene.updateMatrixWorld(true);
    const matCache = new Map();

    const getMat = (raw) => {
      if (matCache.has(raw.uuid)) return matCache.get(raw.uuid);
      const isFoliage = /Leaves|Grass|Flower|Bush/i.test(raw.name || "");
      const amp = /Grass|Flower/i.test(raw.name || "") ? 0.12 : 0.065;
      const m = isFoliage ? applyWindShader(raw, amp) : raw;
      matCache.set(raw.uuid, m);
      return m;
    };

    const place = (name, list, castShadow, receiveShadow = true) => {
      const node = gltf.scene.getObjectByName(name);
      if (!node || !list.length) return;
      node.traverse(part => {
        if (!part.isMesh) return;
        const geo = part.geometry.clone().applyMatrix4(part.matrixWorld);
        const mesh = new THREE.InstancedMesh(geo, getMat(part.material), list.length);
        const o = new THREE.Object3D();
        list.forEach(([x, z, s], i) => {
          const gy = heightAt(x, z);
          o.position.set(x, gy - 0.04, z);
          o.rotation.y = i * 2.4;
          o.scale.setScalar(s);
          o.updateMatrix();
          mesh.setMatrixAt(i, o.matrix);
        });
        mesh.castShadow = castShadow;
        mesh.receiveShadow = receiveShadow;
        mesh.frustumCulled = false;
        mesh.userData.isNatureGLB = true;
        scene.add(mesh);
      });
    };

    const validSpots = spots.filter(([x, z]) => heightAt(x, z) > -0.15);
    const trees = ["CommonTree_3", "Pine_4", "CommonTree_4", "Pine_5", "CommonTree_5"];
    trees.forEach((name, k) => place(
      name,
      validSpots.filter((_, i) => i % trees.length === k).map(([x, z, s]) => [x, z, s * 0.68]),
      true,
      true
    ));

    // Ground cover scatter on dry terrain
    [
      ["Bush_Common_Flowers", 42, 1.1],
      ["Rock_Medium_1", 16, 0.78],
      ["Rock_Medium_3", 14, 0.75],
      ["Grass_Common_Tall", 220, 0.68],
      ["Flower_3_Group", 38, 0.62],
      ["Flower_4_Group", 38, 0.58],
      ["Fern_1", 36, 0.58],
      ["Mushroom_Common", 22, 1.0],
    ].forEach(([name, count, scale], k) => {
      const list = [];
      for (let i = 0; list.length < count && i < count * 8; i++) {
        const a = i * 2.39996 + k, r = 13 + ((i * 37 + k * 11) % 78);
        const x = Math.cos(a) * r, z = Math.sin(a) * r;
        if (!blocked(x, z) && heightAt(x, z) > 0.0) {
          list.push([x, z, scale * (0.78 + (i % 5) * 0.11)]);
        }
      }
      place(name, list, /Rock|Bush/i.test(name), true);
    });

    // Drop only placeholder tree geometry from scenery.js (keep bridges, reeds, etc.)
    scene.children
      .filter(m => m.isInstancedMesh && !m.userData.isNatureGLB &&
        (m.geometry.type === "DodecahedronGeometry" || m.geometry.parameters?.radiusTop === 0.4))
      .forEach(m => scene.remove(m));
    oldTrees.forEach(t => scene.remove(t));
  }, undefined, err => console.warn("Nature models failed to load", err));
};
