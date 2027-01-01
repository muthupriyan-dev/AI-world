/* GENESIS — Realistic Stylized 3D Village World
   - Procedural heightmap terrain, PBR surface textures & GLSL Fresnel water shader
   - Dynamic continuous sky dome, sun/moon shadow arc, clouds, stars, PMREM IBL & glow halos
   - Unique civic landmarks (Town Hall w/ live clock & fluttering flag, Clinic, Workshop, School, Barn, Windmill, Market)
   - Swaying instanced wheat/paddy fields, chimney smoke, fountain water arcs, birds, butterflies, fireflies
   - Unified delta-time loop, smooth steering, soft citizen separation, ambient Web Audio soundscape */

window.GenesisWorld3D = (function () {
  const ACTIVITY_META = {
    sleep: { color: "#6366f1", label: "Sleeping" },
    eat: { color: "#f59e0b", label: "Eating" },
    socialize: { color: "#16a34a", label: "Talking" },
    explore: { color: "#0284c7", label: "Walking" },
    create: { color: "#db2777", label: "Creating" },
    work: { color: "#d97706", label: "Working" },
    study: { color: "#0ea5e9", label: "Learning" },
    idle: { color: "#64748b", label: "Idle" },
  };

  function activityDisplay(c) {
    if (c.activity === "work" && c.job === "farmer") return { color: "#16a34a", label: "Farming" };
    if (c.activity === "work" && c.job === "builder") return { color: "#d97706", label: "Building" };
    if (c.activity === "work" && c.job === "doctor") return { color: "#e11d48", label: "Treating" };
    if (c.activity === "work" && c.job === "teacher") return { color: "#0284c7", label: "Teaching" };
    if (c.activity === "work" && c.job === "merchant") return { color: "#a21caf", label: "Trading" };
    if (c.activity === "work" && c.job) return { color: "#d97706", label: c.job[0].toUpperCase() + c.job.slice(1) };
    return ACTIVITY_META[c.activity] || ACTIVITY_META.idle;
  }

  const lerpAngle = (cur, target, t) => {
    const diff = ((target - cur + Math.PI * 3) % (Math.PI * 2)) - Math.PI;
    return cur + diff * Math.min(1, t);
  };

  function create(container, labelsLayer, callbacks) {
    if (typeof THREE === "undefined") {
      container.innerHTML = `<div class="empty-state" style="margin:2rem"><h3>3D Engine Unavailable</h3><p>Three.js could not be loaded (offline or blocked CDN). You can still explore every view across the dashboard.</p></div>`;
      return null;
    }

    const isMobile = /Android|iPhone|iPad|Mobile/i.test(navigator.userAgent) || innerWidth < 768;
    let prefs = Object.assign({
      showCitizenLabels: true,
      showBuildingLabels: true,
      showActivity: true,
      highQuality: !isMobile,
      weather: true,
    }, callbacks.getPrefs ? callbacks.getPrefs() : {});

    const T = window.GenesisTerrain;
    const heightAt = T ? T.heightAt : () => 0;
    const tex = T ? T.createTextures() : null;

    const scene = new THREE.Scene();
    scene.background = new THREE.Color(0x93d1ff);
    scene.fog = new THREE.FogExp2(0xbde0fa, 0.0036);

    const camera = new THREE.PerspectiveCamera(45, 1, 0.6, 1200);
    const renderer = new THREE.WebGLRenderer({ antialias: true, powerPreference: isMobile ? "low-power" : "high-performance" });
    renderer.setPixelRatio(Math.min(window.devicePixelRatio || 1, prefs.highQuality ? 2 : 1.35));
    renderer.shadowMap.enabled = prefs.highQuality;
    renderer.shadowMap.type = THREE.PCFSoftShadowMap;
    renderer.outputEncoding = THREE.sRGBEncoding;
    renderer.toneMapping = THREE.ACESFilmicToneMapping;
    renderer.toneMappingExposure = 1.0;
    container.insertBefore(renderer.domElement, container.firstChild);

    // Lighting rig (sun/moon directional + hemisphere + warm night plaza & village lanterns)
    const hemi = new THREE.HemisphereLight(0xeef7ff, 0x457335, 0.56);
    const sun = new THREE.DirectionalLight(0xfff5dc, 1.25);
    sun.position.set(42, 64, 34);
    sun.castShadow = prefs.highQuality;
    sun.shadow.mapSize.width = isMobile ? 1024 : 2048;
    sun.shadow.mapSize.height = isMobile ? 1024 : 2048;
    sun.shadow.camera.near = 12;
    sun.shadow.camera.far = 260;
    const sd = 74;
    sun.shadow.camera.left = -sd;
    sun.shadow.camera.right = sd;
    sun.shadow.camera.top = sd;
    sun.shadow.camera.bottom = -sd;
    sun.shadow.bias = -0.00045;
    sun.shadow.normalBias = 0.04;

    const plazaLight = new THREE.PointLight(0xffc970, 0, 34, 1.4);
    plazaLight.position.set(0, 5.2, 0);
    const streetLightA = new THREE.PointLight(0xffc168, 0, 26, 1.5);
    streetLightA.position.set(0, 4.5, -18);
    const streetLightB = new THREE.PointLight(0xffc168, 0, 26, 1.5);
    streetLightB.position.set(20, 4.2, -8);
    scene.add(hemi, sun, plazaLight, streetLightA, streetLightB);

    // Dynamic atmospheric sky dome, clouds, stars, IBL, smoke, fountain spray, birds, fireflies
    const atmosphere = window.GenesisAtmosphere?.createAtmosphere(scene, renderer, isMobile) || null;
    const glowHalos = [];

    const makeMat = (color, opts = {}) => new THREE.MeshStandardMaterial(Object.assign({ color, roughness: 0.84, metalness: 0.03 }, opts));
    const cobbleMat = makeMat(0xffffff, {
      map: tex?.cobble?.map || null, bumpMap: tex?.cobble?.bumpMap || null, bumpScale: 0.12,
      roughnessMap: tex?.cobble?.roughnessMap || null, roughness: 0.88,
    });
    const stoneMat = makeMat(0xd4d2cc, {
      map: tex?.stone?.map || null, bumpMap: tex?.stone?.bumpMap || null, bumpScale: 0.14, roughness: 0.82,
    });
    const plasterMat = makeMat(0xf5efe2, {
      map: tex?.plaster?.map || null, bumpMap: tex?.plaster?.bumpMap || null, bumpScale: 0.06, roughness: 0.86,
    });
    const woodMat = makeMat(0xc5a888, {
      map: tex?.wood?.map || null, bumpMap: tex?.wood?.bumpMap || null, bumpScale: 0.1, roughness: 0.82,
    });
    const darkWoodMat = makeMat(0x5c3a21, { roughness: 0.8 });
    const roofTileMat = (tint) => makeMat(tint, {
      map: tex?.roof?.map || null, bumpMap: tex?.roof?.bumpMap || null, bumpScale: 0.16, roughness: 0.68,
    });
    const curbMat = makeMat(0xa89b82, { roughness: 0.9 });
    const windowMat = new THREE.MeshStandardMaterial({
      color: 0xdff0ff, emissive: 0xffbe55, emissiveIntensity: 0.08, roughness: 0.16, metalness: 0.3,
    });
    const lanternGlassMat = new THREE.MeshStandardMaterial({
      color: 0xfff2c2, emissive: 0xffc65c, emissiveIntensity: 0.18, roughness: 0.2,
    });

    function addMesh(geo, mat, x, y, z, parent = scene, cast = false, receive = true) {
      const m = new THREE.Mesh(geo, mat);
      m.position.set(x, y, z);
      m.castShadow = cast;
      m.receiveShadow = receive;
      parent.add(m);
      return m;
    }
    function addLantern(x, z, poleH = 3.2) {
      const gy = heightAt(x, z);
      addMesh(new THREE.CylinderGeometry(0.08, 0.13, poleH, 8), makeMat(0x28322c, { metalness: 0.45, roughness: 0.5 }), x, gy + poleH / 2, z, scene, true);
      addMesh(new THREE.BoxGeometry(0.46, 0.08, 0.46), makeMat(0x28322c, { metalness: 0.45 }), x, gy + poleH + 0.25, z, scene, false);
      addMesh(new THREE.OctahedronGeometry(0.24, 0), lanternGlassMat, x, gy + poleH + 0.02, z, scene, false, false);
      if (atmosphere) {
        const sp = atmosphere.makeGlowSprite(0xffc966, 2.8, 0);
        sp.position.set(x, gy + poleH + 0.04, z);
        scene.add(sp);
        glowHalos.push(sp);
      }
    }
    const box = (w, h, d) => new THREE.BoxGeometry(w, h, d);

    // ===== PROCEDURAL HEIGHTMAP TERRAIN & GLSL WATER =====
    let terrainObj = null, watersObj = null;
    if (T) {
      terrainObj = T.buildTerrain(scene, tex, isMobile);
      watersObj = T.buildWaters(scene);
    } else {
      addMesh(box(240, 2.4, 260), makeMat(0x5ea84f, { roughness: 0.94 }), 0, -1.2, 0);
    }
    const { forest } = window.GenesisScenery(THREE, scene);

    // Lily pads & shoreline boulders on lake
    const lilyMat = makeMat(0x2f8541, { roughness: 0.65 });
    [[-24, 45], [-21, 52], [-34, 44], [-31, 56], [-27, 41]].forEach(([lx, lz]) => {
      addMesh(new THREE.CylinderGeometry(0.95, 0.95, 0.06, 12), lilyMat, lx, (T?.WATER_Y ?? 0) + 0.04, lz, scene, false, true);
    });
    const rockMat = makeMat(0x888f94, { bumpMap: tex?.stone?.bumpMap || null, bumpScale: 0.2, roughness: 0.92 });
    [[-40, 34, 1.3], [-14, 42, 1.1], [-12, 54, 1.5], [-42, 58, 1.6], [-37, 30, 0.95]].forEach(([rx, rz, rs]) => {
      addMesh(new THREE.DodecahedronGeometry(rs, 1), rockMat, rx, Math.max(-0.2, heightAt(rx, rz)) + rs * 0.35, rz, scene, true, true);
    });

    // Paved Cobblestone Road Network
    const roadEW = cobbleMat.clone();
    if (tex?.cobble?.map) {
      roadEW.map = tex.cobble.map.clone(); roadEW.map.repeat.set(24, 1.5); roadEW.map.needsUpdate = true;
      roadEW.bumpMap = tex.cobble.bumpMap.clone(); roadEW.bumpMap.repeat.set(24, 1.5); roadEW.bumpMap.needsUpdate = true;
    }
    const roadNS = cobbleMat.clone();
    if (tex?.cobble?.map) {
      roadNS.map = tex.cobble.map.clone(); roadNS.map.repeat.set(1.5, 24); roadNS.map.needsUpdate = true;
      roadNS.bumpMap = tex.cobble.bumpMap.clone(); roadNS.bumpMap.repeat.set(1.5, 24); roadNS.bumpMap.needsUpdate = true;
    }
    // Split E-W road cleanly around carved river bridge at x=-48
    addMesh(box(100, 0.08, 4.4), roadEW, 14, 0.03, 0);
    addMesh(box(24, 0.08, 4.4), roadEW, -70, 0.03, 0);
    addMesh(box(4.4, 0.08, 148), roadNS, 0, 0.038, -4);
    // Secondary ring road around central village
    addMesh(box(64, 0.075, 3.0), roadEW, 0, 0.025, 24);
    addMesh(box(64, 0.075, 3.0), roadEW, 0, 0.025, -24);
    addMesh(box(3.0, 0.075, 51), roadNS, -32, 0.025, 0);
    addMesh(box(3.0, 0.075, 51), roadNS, 32, 0.025, 0);
    addMesh(box(98, 0.11, 0.32), curbMat, 14, 0.05, 2.3);
    addMesh(box(98, 0.11, 0.32), curbMat, 14, 0.05, -2.3);

    // Arched Wooden Footbridge crossing the carved river at z=0
    (function buildMainBridge() {
      const cx = T ? T.riverX(0) : -48;
      const segs = 9, span = 22;
      for (let i = 0; i < segs; i++) {
        const t = i / (segs - 1) - 0.5;
        const sx = cx + t * span;
        const archY = 0.25 + Math.cos(t * Math.PI) * 1.1;
        addMesh(box(span / segs + 0.3, 0.34, 5.2), woodMat, sx, archY, 0, scene, true, true);
        if (i % 2 === 0) {
          addMesh(box(0.28, 1.25, 0.28), darkWoodMat, sx, archY + 0.72, 2.42, scene, true);
          addMesh(box(0.28, 1.25, 0.28), darkWoodMat, sx, archY + 0.72, -2.42, scene, true);
        }
        addMesh(box(span / segs + 0.3, 0.2, 0.22), woodMat, sx, archY + 1.25, 2.42, scene, true);
        addMesh(box(span / segs + 0.3, 0.2, 0.22), woodMat, sx, archY + 1.25, -2.42, scene, true);
      }
      addLantern(cx - span / 2 + 0.8, 2.7, 2.6);
      addLantern(cx + span / 2 - 0.8, -2.7, 2.6);
    })();

    // ===== GRAND COMMUNITY PLAZA & FOUNTAIN =====
    addMesh(new THREE.CylinderGeometry(8.6, 9.2, 0.16, 40), stoneMat, 0, 0.08, 0);
    addMesh(new THREE.CylinderGeometry(6.6, 6.7, 0.2, 40), plasterMat, 0, 0.1, 0);
    addMesh(new THREE.CylinderGeometry(2.65, 2.95, 0.68, 24), stoneMat, 0, 0.44, 0, scene, true, true);
    // Animated fountain basin water using custom shader
    const fWaterMat = T ? T.createWaterMaterial({ circular: true, deepColor: 0x1d7ea3, shallowColor: 0x5bcbe0, flowSpeed: 0.3 }).mat : makeMat(0x3b9be0);
    addMesh(new THREE.CylinderGeometry(2.3, 2.3, 0.14, 24), fWaterMat, 0, 0.74, 0, scene, false, false);
    addMesh(new THREE.CylinderGeometry(0.45, 0.65, 1.85, 14), stoneMat, 0, 1.28, 0, scene, true);
    addMesh(new THREE.CylinderGeometry(1.18, 0.45, 0.38, 16), stoneMat, 0, 2.02, 0, scene, true);
    addMesh(new THREE.SphereGeometry(0.18, 10, 10), stoneMat, 0, 2.28, 0, scene, true);

    // Park benches & glowing plaza lanterns
    for (let i = 0; i < 4; i++) {
      const ang = i * (Math.PI / 2) + Math.PI / 4;
      const bx = Math.cos(ang) * 5.2, bz = Math.sin(ang) * 5.2;
      const bench = new THREE.Group();
      addMesh(box(2.1, 0.16, 0.65), woodMat, 0, 0.44, 0, bench, true);
      addMesh(box(2.1, 0.45, 0.12), woodMat, 0, 0.72, -0.26, bench, true);
      [-0.85, 0.85].forEach(lx => addMesh(box(0.14, 0.44, 0.55), darkWoodMat, lx, 0.22, 0, bench, true));
      bench.position.set(bx, 0, bz);
      bench.rotation.y = -ang + Math.PI / 2;
      scene.add(bench);
      addLantern(Math.cos(ang) * 7.6, Math.sin(ang) * 7.6, 3.0);
    }

    // ===== RESIDENTIAL COTTAGES (uses house.glb) =====
    function makeCottage(x, z, wallColor, roofColor, size = 3.9, style = 0) {
      const g = new THREE.Group();
      const wh = 2.6 + (style % 2) * 0.45;
      addMesh(box(size + 0.5, 0.3, size + 0.5), stoneMat, 0, 0.15, 0, g);
      addMesh(box(size, wh, size), makeMat(wallColor, { roughness: 0.85 }), 0, 0.3 + wh / 2, 0, g, true, true);
      const roof = addMesh(new THREE.ConeGeometry(size * 0.84, 2.2, 4), roofTileMat(roofColor), 0, 0.3 + wh + 1.05, 0, g, true, true);
      roof.rotation.y = Math.PI / 4;
      addMesh(box(0.85, 1.45, 0.14), darkWoodMat, 0, 0.3 + 0.72, size / 2 + 0.04, g);
      addMesh(box(0.62, 1.6, 0.62), stoneMat, size * 0.28, wh + 1.1, -size * 0.22, g, true);
      [-size * 0.29, size * 0.29].forEach(wx => {
        addMesh(box(0.64, 0.72, 0.1), windowMat, wx, 0.3 + wh * 0.56, size / 2 + 0.04, g, false, false);
      });
      g.position.set(x, heightAt(x, z), z);
      scene.add(g);
      window.GenesisHouse?.(g, size);
      // Register subtle smoke puff above roof
      if (style % 2 === 0) atmosphere?.registerChimney(x + size * 0.22, heightAt(x, z) + wh + 2.4, z - size * 0.15);
      return g;
    }

    // ===== DISTINCT CIVIC LANDMARKS (NO GenesisHouse override!) =====
    let clockHourHand = null, clockMinHand = null, hallFlag = null;
    (function buildTownHall() {
      const g = new THREE.Group();
      addMesh(box(11.8, 0.55, 9.2), stoneMat, 0, 0.275, 0, g, true, true);
      addMesh(box(10.6, 0.26, 8.2), stoneMat, 0, 0.62, 0.4, g, true, true);
      addMesh(box(10.2, 4.6, 7.2), plasterMat, 0, 2.95, 0, g, true, true);
      const roof = addMesh(new THREE.ConeGeometry(7.9, 3.4, 4), roofTileMat(0x2d6a4f), 0, 6.85, 0, g, true, true);
      roof.rotation.y = Math.PI / 4;
      roof.scale.set(1.18, 1, 0.88);
      // Classical portico columns + pediment
      [-3.4, -1.2, 1.2, 3.4].forEach(px => addMesh(new THREE.CylinderGeometry(0.28, 0.34, 4.2, 12), plasterMat, px, 2.75, 4.15, g, true));
      addMesh(box(8.8, 0.48, 1.8), makeMat(0x1f5f42, { roughness: 0.72 }), 0, 4.95, 4.05, g, true);
      // Front double doors & framed windows
      addMesh(box(1.9, 2.6, 0.18), darkWoodMat, 0, 1.9, 3.64, g);
      [-3.4, 3.4].forEach(wx => {
        addMesh(box(1.25, 1.45, 0.14), windowMat, wx, 2.85, 3.64, g, false, false);
        addMesh(box(1.4, 0.12, 0.22), stoneMat, wx, 2.08, 3.7, g);
      });
      // Clock turret with live hands
      addMesh(box(2.2, 1.4, 2.2), plasterMat, 0, 7.9, 0.6, g, true);
      addMesh(new THREE.CylinderGeometry(0.9, 0.9, 0.18, 24), makeMat(0xfcfbf7, { roughness: 0.4 }), 0, 5.85, 3.62, g).rotation.x = Math.PI / 2;
      addMesh(new THREE.TorusGeometry(0.92, 0.08, 8, 24), darkWoodMat, 0, 5.85, 3.66, g);
      clockHourHand = addMesh(box(0.08, 0.48, 0.08), makeMat(0x1e293b), 0, 5.85, 3.74, g);
      clockMinHand = addMesh(box(0.055, 0.66, 0.06), makeMat(0xdc2626), 0, 5.85, 3.77, g);
      // Flagpole with animated fluttering flag
      addMesh(new THREE.CylinderGeometry(0.055, 0.08, 4.2, 8), makeMat(0x64748b, { metalness: 0.6 }), 0, 9.8, 0.6, g, true);
      const flagGeo = new THREE.PlaneGeometry(1.85, 0.95, 8, 2);
      flagGeo.translate(0.92, 0, 0);
      hallFlag = addMesh(flagGeo, makeMat(0x16a34a, { side: THREE.DoubleSide, roughness: 0.78 }), 0.04, 11.3, 0.6, g, true);
      g.position.set(0, 0, -14.5);
      scene.add(g);
      window.GenesisPath?.block(0, -14.5, 6.2);
    })();

    (function buildHospital() {
      const g = new THREE.Group();
      addMesh(box(10.0, 0.4, 8.0), stoneMat, 0, 0.2, 0, g, true, true);
      addMesh(box(9.0, 4.2, 7.0), plasterMat, 0, 2.5, 0, g, true, true);
      addMesh(box(9.5, 0.5, 7.5), makeMat(0x0f766e, { roughness: 0.62 }), 0, 4.78, 0, g, true);
      addMesh(box(5.6, 0.36, 2.0), makeMat(0x115e59), 0, 2.95, 4.05, g, true);
      [-2.4, 2.4].forEach(px => addMesh(new THREE.CylinderGeometry(0.14, 0.14, 2.6, 8), plasterMat, px, 1.55, 4.75, g, true));
      // Glowing Red Cross emblem
      const redMat = new THREE.MeshStandardMaterial({ color: 0xdc2626, emissive: 0xdc2626, emissiveIntensity: 0.25, roughness: 0.35 });
      addMesh(box(1.9, 0.55, 0.22), redMat, 0, 3.85, 3.55, g, false, false);
      addMesh(box(0.55, 1.9, 0.22), redMat, 0, 3.85, 3.55, g, false, false);
      if (atmosphere) {
        const glow = atmosphere.makeGlowSprite(0xff5a5a, 3.2, 0.22);
        glow.position.set(0, 3.85, 3.9);
        g.add(glow);
      }
      addMesh(box(1.7, 2.35, 0.16), windowMat, 0, 1.55, 3.52, g);
      [-2.9, 2.9].forEach(wx => addMesh(box(1.15, 1.05, 0.14), windowMat, wx, 2.6, 3.52, g, false, false));
      g.position.set(-19, 0, 14);
      scene.add(g);
      window.GenesisPath?.block(-19, 14, 5.6);
      addLantern(-15.2, 18.8, 2.8);
    })();

    (function buildWorkshop() {
      const g = new THREE.Group();
      addMesh(box(10.0, 0.28, 8.4), stoneMat, 0, 0.14, 0, g, true, true);
      addMesh(box(6.6, 3.2, 5.4), makeMat(0x9a7552, { map: tex?.wood?.map || null, bumpMap: tex?.wood?.bumpMap || null, bumpScale: 0.12, roughness: 0.88 }), -1.2, 1.88, -0.6, g, true, true);
      const wr = addMesh(new THREE.BoxGeometry(7.4, 0.36, 6.2), roofTileMat(0x4f5a67), -1.2, 3.65, -0.6, g, true);
      wr.rotation.z = -0.05;
      // Brick chimney with rising smoke
      addMesh(box(0.95, 2.8, 0.95), stoneMat, -3.4, 4.9, -2.0, g, true);
      atmosphere?.registerChimney(-25.4, 6.5, -16.0);
      // Workbench + anvil + lumber logs
      addMesh(box(2.0, 0.9, 0.8), woodMat, 2.8, 0.72, 2.0, g, true);
      addMesh(box(0.55, 0.42, 0.35), makeMat(0x3f4752, { metalness: 0.72, roughness: 0.35 }), 2.8, 1.38, 2.0, g, true);
      for (let i = 0; i < 5; i++) {
        const log = addMesh(new THREE.CylinderGeometry(0.32, 0.32, 4.4, 8), woodMat, 2.8, 0.56 + (i > 2 ? 0.52 : 0), -1.6 + (i % 3) * 0.72 + (i > 2 ? 0.36 : 0), g, true);
        log.rotation.x = Math.PI / 2;
      }
      g.position.set(-22, 0, -14);
      scene.add(g);
      window.GenesisPath?.block(-22, -14, 5.5);
    })();

    // ===== EXPANDED FARMLANDS WITH SWAYING INSTANCED WHEAT + BARN + WINDMILL =====
    let windmillBlades = null;
    let wheatMesh = null;
    const wheatBase = [];
    (function buildFarm() {
      // Tilled soil bed
      addMesh(box(24, 0.16, 20), makeMat(0x6e4f2d, { bumpMap: tex?.grass?.bumpMap || null, bumpScale: 0.2, roughness: 0.98 }), 24, 0.08, 16, scene, false, true);
      // Split-rail wooden fence around farm border
      for (let x = 12; x <= 36; x += 4) {
        addMesh(box(0.18, 0.95, 0.18), darkWoodMat, x, 0.48, 6.2, scene, true);
        addMesh(box(0.18, 0.95, 0.18), darkWoodMat, x, 0.48, 25.8, scene, true);
      }
      addMesh(box(24.2, 0.12, 0.12), woodMat, 24, 0.72, 6.2);
      addMesh(box(24.2, 0.12, 0.12), woodMat, 24, 0.72, 25.8);

      // Instanced swaying wheat/paddy tufts (replaces solid rectangular bars!)
      const rows = 9, perRow = isMobile ? 16 : 26;
      const total = rows * perRow;
      const tuftGeo = new THREE.ConeGeometry(0.24, 0.95, 5);
      tuftGeo.translate(0, 0.475, 0);
      const wheatMat = makeMat(0xffffff, { roughness: 0.85 });
      wheatMesh = new THREE.InstancedMesh(tuftGeo, wheatMat, total);
      wheatMesh.castShadow = !isMobile;
      wheatMesh.receiveShadow = true;
      const dummy = new THREE.Object3D();
      const goldCol = new THREE.Color(0xe6be45), greenCol = new THREE.Color(0x4b9e3e);
      let idx = 0;
      for (let r = 0; r < rows; r++) {
        for (let c = 0; c < perRow; c++) {
          const wx = 13.8 + (c / (perRow - 1)) * 20.4 + Math.sin(r * 3 + c) * 0.18;
          const wz = 8.2 + r * 1.9 + Math.cos(c * 2.1 + r) * 0.14;
          const sc = 0.85 + ((r * 7 + c * 11) % 5) * 0.1;
          wheatBase.push({ x: wx, z: wz, sc, ph: wx * 0.35 + wz * 0.25 });
          dummy.position.set(wx, 0.12, wz);
          dummy.scale.set(1.05 * sc, sc, 1.05 * sc);
          dummy.rotation.set(0, (r + c) * 0.7, 0);
          dummy.updateMatrix();
          wheatMesh.setMatrixAt(idx, dummy.matrix);
          wheatMesh.setColorAt(idx, r < 5 ? goldCol : greenCol);
          idx++;
        }
      }
      if (wheatMesh.instanceColor) wheatMesh.instanceColor.needsUpdate = true;
      wheatMesh.frustumCulled = false;
      scene.add(wheatMesh);

      // Barn
      const barn = new THREE.Group();
      addMesh(box(6.8, 3.9, 5.6), makeMat(0xab3c2e, { map: tex?.wood?.map || null, bumpMap: tex?.wood?.bumpMap || null, bumpScale: 0.14, roughness: 0.85 }), 0, 1.95, 0, barn, true, true);
      const br = addMesh(new THREE.ConeGeometry(5.2, 2.7, 4), roofTileMat(0x523c31), 0, 5.15, 0, barn, true);
      br.rotation.y = Math.PI / 4;
      addMesh(box(2.1, 2.5, 0.18), makeMat(0xfef3c7), 0, 1.25, 2.84, barn);
      barn.position.set(39, heightAt(39, 14), 14);
      scene.add(barn);
      window.GenesisPath?.block(39, 14, 4.4);

      // Windmill
      const mill = new THREE.Group();
      addMesh(new THREE.CylinderGeometry(1.4, 2.65, 8.8, 12), plasterMat, 0, 4.4, 0, mill, true, true);
      addMesh(new THREE.ConeGeometry(1.8, 2.3, 12), roofTileMat(0x9a3412), 0, 9.8, 0, mill, true);
      windmillBlades = new THREE.Group();
      windmillBlades.position.set(0, 7.7, 1.72);
      for (let i = 0; i < 4; i++) {
        const arm = new THREE.Group();
        arm.rotation.z = i * (Math.PI / 2);
        addMesh(box(0.24, 5.4, 0.12), darkWoodMat, 0, 2.7, 0, arm, true);
        addMesh(box(1.18, 3.7, 0.06), makeMat(0xf8f6f0, { roughness: 0.8 }), 0.64, 3.2, 0.07, arm, true);
        windmillBlades.add(arm);
      }
      mill.add(windmillBlades);
      mill.position.set(38, heightAt(38, 24), 24);
      scene.add(mill);
      window.GenesisPath?.block(38, 24, 3.2);
    })();

    // Market Stalls
    const marketAnchor = { x: 18, z: -8 };
    const marketStallColors = [0xdc2626, 0x16a34a, 0x2563eb, 0xd97706, 0x9333ea, 0x0d9488];
    let stallsBuilt = 0;
    function addMarketStall(i) {
      const g = new THREE.Group();
      const x = marketAnchor.x + (i % 3) * 5.2;
      const z = marketAnchor.z - Math.floor(i / 3) * 5.2;
      addMesh(box(3.8, 0.9, 2.2), woodMat, 0, 0.45, 0, g, true, true);
      [[-1.7, -0.9], [1.7, -0.9], [-1.7, 0.9], [1.7, 0.9]].forEach(([px, pz]) => addMesh(box(0.18, 2.8, 0.18), darkWoodMat, px, 1.4, pz, g, true));
      const awning = addMesh(box(4.3, 0.22, 2.9), makeMat(marketStallColors[i % marketStallColors.length], { roughness: 0.78 }), 0, 2.9, 0.15, g, true);
      awning.rotation.x = 0.2;
      addMesh(box(0.8, 0.5, 0.8), makeMat(0xe5c749), -1.0, 1.15, 0.1, g, true);
      addMesh(box(0.8, 0.5, 0.8), makeMat(0x22c55e), 0.1, 1.15, 0.1, g, true);
      addMesh(box(0.8, 0.5, 0.8), makeMat(0xf97316), 1.1, 1.15, 0.1, g, true);
      g.position.set(x, heightAt(x, z), z);
      scene.add(g);
    }
    while (stallsBuilt < 2) addMarketStall(stallsBuilt++);
    addLantern(15.5, -5.0, 3.0);

    // School (construction site or completed bell-tower school)
    let schoolBuilt = false;
    const schoolFrame = new THREE.Group();
    addMesh(box(10, 0.24, 8), stoneMat, 0, 0.12, 0, schoolFrame, false, true);
    for (const [fx, fz] of [[-4.5, -3.5], [4.5, -3.5], [-4.5, 3.5], [4.5, 3.5]]) addMesh(box(0.32, 2.8, 0.32), darkWoodMat, fx, 1.4, fz, schoolFrame, true);
    schoolFrame.position.set(19, heightAt(19, -24), -24);
    scene.add(schoolFrame);

    function buildRealSchool() {
      scene.remove(schoolFrame);
      const g = new THREE.Group();
      addMesh(box(11, 0.4, 8.8), stoneMat, 0, 0.2, 0, g, true, true);
      addMesh(box(9.8, 3.9, 7.2), plasterMat, 0, 2.35, 0, g, true, true);
      const roof = addMesh(new THREE.ConeGeometry(7.3, 2.9, 4), roofTileMat(0x26548a), 0, 5.65, 0, g, true);
      roof.rotation.y = Math.PI / 4;
      roof.scale.set(1.15, 1, 0.85);
      addMesh(box(1.9, 2.2, 1.9), plasterMat, 0, 6.3, 0, g, true);
      addMesh(new THREE.ConeGeometry(1.6, 1.6, 4), roofTileMat(0x1e3f6e), 0, 8.1, 0, g, true).rotation.y = Math.PI / 4;
      addMesh(box(1.6, 2.2, 0.16), darkWoodMat, 0, 1.5, 3.65, g);
      [-3.0, 3.0].forEach(wx => addMesh(box(1.2, 1.1, 0.12), windowMat, wx, 2.3, 3.65, g, false, false));
      g.position.set(19, heightAt(19, -24), -24);
      scene.add(g);
      window.GenesisPath?.block(19, -24, 5.8);
    }

    // Dynamic Village Homes Cluster
    const homePalette = [
      [0xfbf3e4, 0xc25438],
      [0xf2efe9, 0x3f6e8c],
      [0xf7f1e3, 0x5c7c40],
      [0xfaece2, 0xa84a3b],
    ];
    const homeAt = i => {
      const col = i % 5;
      const row = Math.floor(i / 5);
      return { x: -12 - col * 6.8 + (row % 2) * 1.2, z: -28 - row * 7.4 };
    };
    let housesBuilt = 0;

    // Placeholder trees (replaced smoothly by nature.glb with wind sway!)
    const trunkMat = makeMat(0x6b4628, { roughness: 0.94 });
    const pineMats = [makeMat(0x286e37), makeMat(0x318040), makeMat(0x1f5c2d)];
    const leafyMats = [makeMat(0x4a9e45), makeMat(0x62b04d)];
    const blocked = (tx, tz) => {
      if (Math.abs(tx) < 16 || Math.abs(tz) < 10) return true;
      if (Math.abs(Math.abs(tz) - 24) < 3.4 && Math.abs(tx) < 35) return true;
      if (Math.abs(Math.abs(tx) - 32) < 3.4 && Math.abs(tz) < 28) return true;
      if (Math.abs(tx - (T ? T.riverX(tz) : -48)) < 11) return true;
      if (Math.hypot(tx + 28, tz - 48) < 23) return true;
      if (tx > 8 && tx < 44 && tz > 3 && tz < 30) return true;
      if (tx > -48 && tx < -4 && tz < -22 && tz > -54) return true;
      if (Math.hypot(tx - 19, tz + 24) < 10) return true;
      if (Math.hypot(tx + 19, tz - 14) < 9) return true;
      if (Math.hypot(tx - 20, tz + 10) < 11) return true;
      if (tx > 14 && tx < 62 && tz > -66 && tz < -34) return true;
      return false;
    };
    const treeSpots = [], oldTrees = [];
    for (let i = 0; i < 110; i++) {
      const angle = (i * 2.39996) % (Math.PI * 2);
      const rad = 28 + ((i * 19) % 44);
      const tx = Math.cos(angle) * rad * 1.1;
      const tz = Math.sin(angle) * rad * 1.05;
      if (blocked(tx, tz)) continue;
      const gy = heightAt(tx, tz);
      if (gy < -0.1) continue;
      const hs = 0.85 + (i % 5) * 0.16;
      const tree = new THREE.Group();
      addMesh(new THREE.CylinderGeometry(0.22 * hs, 0.34 * hs, 1.9 * hs, 7), trunkMat, 0, 0.95 * hs, 0, tree, true, false);
      if (i % 2 === 0) addMesh(new THREE.DodecahedronGeometry(1.75 * hs, 1), leafyMats[i % leafyMats.length], 0, 2.75 * hs, 0, tree, true, false);
      else {
        addMesh(new THREE.ConeGeometry(1.65 * hs, 2.8 * hs, 7), pineMats[i % pineMats.length], 0, 2.5 * hs, 0, tree, true, false);
        addMesh(new THREE.ConeGeometry(1.2 * hs, 2.3 * hs, 7), pineMats[(i + 1) % pineMats.length], 0, 3.8 * hs, 0, tree, true, false);
      }
      tree.position.set(tx, gy, tz);
      scene.add(tree);
      oldTrees.push(tree);
      treeSpots.push([tx, tz, hs]);
    }

    // Village street cottages, props, fences & well
    [[27, -50, 0.4], [50, -50, 2.8], [-10, 20, 1.2]].forEach(([x, z, r]) => window.GenesisProp?.(scene, "Prop_Wagon", x, z, r));
    [[25, -54], [26, -53.2], [41, -54], [48, -46], [49, -46], [-21, 9]].forEach(([x, z]) => window.GenesisProp?.(scene, "Prop_Crate", x, z, x));
    [22, 32, 44, 54].forEach(x => [-3, -1, 1].forEach(d => window.GenesisProp?.(scene, "Prop_WoodenFence_Single", x + d * 2, -39.5)));
    [20, 30, 40, 52].forEach(x => addLantern(x, -47.8, 2.65));

    addMesh(box(44, 0.08, 3), cobbleMat, 38, 0.04, -50);
    addMesh(box(3, 0.08, 48), roadNS, 46, 0.035, -26);
    [22, 32, 44, 54].forEach((x, i) => {
      makeCottage(x, -57, [0xf1e3c6, 0xe8c9a0, 0xf4ead8, 0xdfc4a4][i], [0xa4452f, 0x8a5a32, 0xb4652e, 0x7a3b2e][i], 3.9, i);
      makeCottage(x + 2, -43, [0xe8c9a0, 0xf4ead8, 0xdfc4a4, 0xf1e3c6][i], [0x8a5a32, 0xa4452f, 0x7a3b2e, 0xb4652e][i], 3.5, i + 1);
    });
    for (let x = 16; x <= 60; x += 2) [-64, -36].forEach(z => {
      addMesh(box(0.25, 1, 0.25), darkWoodMat, x, 0.5, z);
      if (x < 60) addMesh(box(2, 0.15, 0.12), woodMat, x + 1, 0.75, z);
    });
    addMesh(new THREE.CylinderGeometry(1.2, 1.32, 1, 16), stoneMat, 38, 0.5, -50, scene, true);
    addMesh(new THREE.CylinderGeometry(0.92, 0.92, 0.06, 16), fWaterMat, 38, 1.03, -50);
    [-1.05, 1.05].forEach(d => addMesh(box(0.2, 2.4, 0.2), darkWoodMat, 38 + d, 1.2, -50, scene, true));
    addMesh(new THREE.ConeGeometry(1.85, 0.95, 4), roofTileMat(0xa4452f), 38, 2.8, -50, scene, true).rotation.y = Math.PI / 4;

    // Hill town, creatures & nature (creatures updated in unified loop!)
    window.GenesisHillTown?.(scene);
    const creatures = window.GenesisCreatures?.(scene) || { update() {} };
    const clear = forest.filter(([x, z]) => Math.abs(x) > 6 && Math.abs(z) > 6 && !(Math.abs(Math.abs(z) - 24) < 4 && Math.abs(x) < 36));
    forest.length = 0; forest.push(...clear);
    treeSpots.concat(forest).forEach(([x, z]) => window.GenesisPath?.block(x, z, 0.8));
    window.GenesisNature?.(THREE, scene, treeSpots.concat(forest), oldTrees, blocked);

    // Landmark Labels
    const buildingLabels = [
      { id: "plaza", text: "Community Plaza", pos: new THREE.Vector3(0, 4.6, 0) },
      { id: "hall", text: "Town Hall", pos: new THREE.Vector3(0, 12.2, -14.5) },
      { id: "hospital", text: "Clinic", pos: new THREE.Vector3(-19, 6.2, 14) },
      { id: "workshop", text: "Workshop", pos: new THREE.Vector3(-22, 6.4, -14) },
      { id: "farm", text: "Farmlands", pos: new THREE.Vector3(24, 3.0, 16) },
      { id: "market", text: "Market", pos: new THREE.Vector3(21, 5.2, -8) },
      { id: "lake", text: "Lake", pos: new THREE.Vector3(-28, 2.2, 48) },
      { id: "homes", text: "Village Homes", pos: new THREE.Vector3(-16, 6.2, -28) },
      { id: "school", text: "School Site", pos: new THREE.Vector3(19, 6.2, -24) },
    ];
    const buildingLabelEls = new Map();
    function syncBuildingLabels() {
      buildingLabels.forEach(b => {
        let el = buildingLabelEls.get(b.id);
        if (!el) {
          el = document.createElement("div");
          el.className = "w-building-label";
          labelsLayer.appendChild(el);
          buildingLabelEls.set(b.id, el);
        }
        el.textContent = b.text;
      });
    }
    syncBuildingLabels();

    // Selection Ring
    const selectRing = new THREE.Mesh(
      new THREE.RingGeometry(0.85, 1.15, 32),
      new THREE.MeshBasicMaterial({ color: 0x16a34a, side: THREE.DoubleSide, transparent: true, opacity: 0.92 })
    );
    selectRing.rotation.x = -Math.PI / 2;
    selectRing.position.y = 0.14;
    selectRing.visible = false;
    scene.add(selectRing);

    const people = new Map();
    const labelEls = new Map();

    function spawnCitizen(c) {
      const p = window.GenesisCharacters
        ? window.GenesisCharacters.createFigure(c)
        : { g: new THREE.Group(), target: new THREE.Vector3(), data: c };
      scene.add(p.g);
      const labelEl = document.createElement("button");
      labelEl.type = "button";
      labelEl.className = "w-label";
      labelEl.addEventListener("click", ev => { ev.stopPropagation(); selectCitizen(c.id, false); });
      labelsLayer.appendChild(labelEl);
      labelEls.set(c.id, labelEl);
      return p;
    }

    function placeTarget(c, hour) {
      const spread = ((c.id % 5) - 2) * 1.65;
      const home = homeAt((c.id - 1) % Math.max(housesBuilt, 1));
      if (c.activity === "sleep" || c.activity === "eat") return [home.x + spread * 0.45, home.z + 3.4];
      if (c.activity === "work" && c.job === "farmer") return [22 + spread * 1.8, 15 + ((c.id % 3) - 1) * 3.0];
      if (c.activity === "work" && (c.job === "builder" || c.job === "craftsman" || c.job === "engineer")) return [-20 + spread * 0.9, -11 + ((c.id % 3) - 1) * 1.8];
      if (c.activity === "work" && c.job === "doctor") return [-19 + spread * 0.7, 19];
      if (c.activity === "work" && c.job === "merchant") return [19 + spread * 1.2, -5.5];
      if (c.activity === "work" && (c.job === "teacher" || c.job === "scientist" || c.job === "researcher")) return [19 + spread * 0.8, schoolBuilt ? -19 : -11];
      if (c.activity === "study") return [19 + spread * 0.7, -18.5];
      if (c.activity === "explore") return [((c.id * 17 + hour * 9) % 52) - 26, ((c.id * 11 + hour * 13) % 44) - 20];
      if (c.talk_with) {
        const pair = Math.min(c.id, c.talk_with), side = c.id === pair ? -0.82 : 0.82;
        const a = (pair * 1.15) % (Math.PI * 2);
        const [x, z] = c.place === "river" ? [-36, 12 + ((pair % 3) - 1) * 2.2] : [Math.cos(a) * 4.8, Math.sin(a) * 4.8];
        return [x + side, z];
      }
      if (c.place === "river") return [-36 + spread * 1.4, 12 + ((c.id % 3) - 1) * 2.2];
      const ang = (c.id * 1.15) % (Math.PI * 2);
      return [Math.cos(ang) * 4.5, Math.sin(ang) * 4.5];
    }

    // Camera state
    let yaw = 0.62, pitch = 0.52, dist = isMobile ? 64 : 58;
    let panMode = false;
    const lookTarget = new THREE.Vector3(0, 1.5, -2);
    const desiredTarget = new THREE.Vector3(0, 1.5, -2);
    let selectedId = null, following = false, pausedLoop = false;
    let currentSeason = "Spring", currentHourFloat = 10.5, timePreview = null;
    let lastTimeObj = { year: 1, day: 1, hour: 10, season: "Spring", is_night: false };
    let rafId = null, prevMs = 0, simSec = 0;

    function resetCamera() {
      yaw = 0.62; pitch = 0.52; dist = isMobile ? 64 : 58;
      following = false;
      desiredTarget.set(0, 1.5, -2);
      callbacks.onFollowChange?.(false);
    }
    function setPanMode(on) { panMode = Boolean(on); }
    function zoomBy(f) { dist = Math.max(9, Math.min(220, dist * f)); }
    function setTimePreview(hourVal) { timePreview = hourVal == null ? null : Number(hourVal); }
    function setAudioEnabled(on) { window.GenesisAudio?.setEnabled(on); return Boolean(window.GenesisAudio?.isEnabled()); }
    function isAudioEnabled() { return Boolean(window.GenesisAudio?.isEnabled()); }

    function selectCitizen(id, autoFollow = false) {
      selectedId = id;
      if (id == null) following = false;
      else if (autoFollow) following = true;
      const p = id != null ? people.get(id) : null;
      callbacks.onSelectCitizen?.(p ? p.data : null, following);
      callbacks.onFollowChange?.(following);
    }
    function setFollow(on) {
      following = Boolean(on && selectedId != null && people.has(selectedId));
      callbacks.onFollowChange?.(following);
    }

    // Pointer controls
    const touches = new Map();
    const ray = new THREE.Raycaster();
    const canvas = renderer.domElement;
    let moved = 0, pinched = false;
    const gap = () => {
      const [a, b] = [...touches.values()];
      return Math.hypot(a.clientX - b.clientX, a.clientY - b.clientY);
    };
    canvas.addEventListener("contextmenu", e => e.preventDefault());
    canvas.addEventListener("pointerdown", ev => {
      if (!touches.size) { moved = 0; pinched = false; }
      touches.set(ev.pointerId, ev);
      canvas.setPointerCapture(ev.pointerId);
    });
    canvas.addEventListener("pointermove", ev => {
      const old = touches.get(ev.pointerId);
      if (!old) return;
      if (touches.size === 2) {
        pinched = true;
        const before = gap();
        touches.set(ev.pointerId, ev);
        zoomBy(before / Math.max(gap(), 1));
        return;
      }
      const dx = ev.clientX - old.clientX, dy = ev.clientY - old.clientY;
      if (panMode || ev.buttons === 2 || ev.shiftKey) {
        following = false;
        callbacks.onFollowChange?.(false);
        const panScale = dist * 0.0014;
        desiredTarget.addScaledVector(new THREE.Vector3(Math.cos(yaw), 0, -Math.sin(yaw)), -dx * panScale);
        desiredTarget.addScaledVector(new THREE.Vector3(Math.sin(yaw), 0, Math.cos(yaw)), -dy * panScale);
        desiredTarget.x = Math.max(-76, Math.min(76, desiredTarget.x));
        desiredTarget.z = Math.max(-76, Math.min(76, desiredTarget.z));
      } else {
        yaw -= dx * 0.007;
        pitch = Math.max(0.18, Math.min(1.28, pitch + dy * 0.006));
      }
      moved += Math.abs(dx) + Math.abs(dy);
      touches.set(ev.pointerId, ev);
    });
    canvas.addEventListener("pointercancel", ev => touches.delete(ev.pointerId));
    canvas.addEventListener("pointerup", ev => {
      touches.delete(ev.pointerId);
      if (moved > 8 || pinched) return;
      const rect = canvas.getBoundingClientRect();
      ray.setFromCamera({ x: ((ev.clientX - rect.left) / rect.width) * 2 - 1, y: -((ev.clientY - rect.top) / rect.height) * 2 + 1 }, camera);
      const hit = [...people.values()].find(p => ray.intersectObject(p.g, true).length);
      selectCitizen(hit ? hit.data.id : null, false);
    });
    canvas.addEventListener("wheel", ev => { ev.preventDefault(); zoomBy(ev.deltaY > 0 ? 1.1 : 0.91); }, { passive: false });

    function resize() {
      const w = container.clientWidth || innerWidth;
      const h = container.clientHeight || innerHeight;
      renderer.setSize(w, h, false);
      camera.aspect = Math.max(w / Math.max(h, 1), 0.1);
      camera.updateProjectionMatrix();
    }
    const ro = new ResizeObserver(resize);
    ro.observe(container);
    resize();

    function updateState(worldData, economyData, communityData) {
      if (!worldData || !economyData) return;
      const t = worldData.time;
      lastTimeObj = t;
      currentSeason = t.season;
      currentHourFloat = t.hour_float != null ? t.hour_float : (t.hour ?? 10);

      window.GenesisStorm?.(scene, t, prefs.weather);
      window.GenesisEvents?.(scene, t, Array.from(people.values(), p => p.data));

      if (terrainObj) {
        terrainObj.mat.color.setHex(currentSeason === "Winter" ? 0xdbe6ef : currentSeason === "Autumn" ? 0xc2b688 : 0xffffff);
      }

      while (housesBuilt < economyData.houses) {
        const idx = housesBuilt++;
        const h = homeAt(idx);
        const pal = homePalette[idx % homePalette.length];
        makeCottage(h.x, h.z, pal[0], pal[1], 3.9, idx);
      }
      const targetStalls = Math.min(6, Math.max(2, (communityData?.businesses?.length || 0)));
      while (stallsBuilt < targetStalls) addMarketStall(stallsBuilt++);
      if (communityData?.school && !schoolBuilt) {
        schoolBuilt = true;
        buildRealSchool();
        const sl = buildingLabels.find(b => b.id === "school");
        if (sl) { sl.text = "Village School"; sl.pos.y = 9.4; }
        syncBuildingLabels();
      }

      const alive = worldData.citizens.filter(c => c.stage !== "deceased");
      for (const c of alive) {
        let p = people.get(c.id);
        let isNew = false;
        if (!p) {
          p = spawnCitizen(c);
          people.set(c.id, p);
          isNew = true;
        }
        p.data = c;
        // In-place job prop swap (no expensive GLB re-cloning!)
        if (p.jobRendered !== (c.job || null) && window.GenesisCharacters?.updateJobProp) {
          window.GenesisCharacters.updateJobProp(p);
        }
        const [tx, tz] = placeTarget(c, t.hour);
        p.target.set(tx, heightAt(tx, tz), tz);
        if (isNew) p.g.position.set(tx, heightAt(tx, tz), tz);

        const el = labelEls.get(c.id);
        const act = activityDisplay(c);
        el.innerHTML = `${prefs.showActivity ? `<span class="w-dot" style="background:${act.color}"></span>` : ""}<span>${escapeHtml(c.name)}</span>${prefs.showActivity ? `<span style="opacity:.68;font-weight:500">· ${escapeHtml(c.recharging && c.activity === "sleep" ? "Recharging" : c.activity === "work" && c.job ? act.label + " · " + c.job : act.label)}</span>` : ""}`;
        el.classList.toggle("selected", c.id === selectedId);
      }
      for (const [id, p] of people) {
        if (!alive.some(c => c.id === id)) {
          scene.remove(p.g);
          people.delete(id);
          labelEls.get(id)?.remove();
          labelEls.delete(id);
          if (selectedId === id) selectCitizen(null, false);
        }
      }
      if (selectedId != null && people.has(selectedId)) callbacks.onSelectCitizen?.(people.get(selectedId).data, following);
    }

    function escapeHtml(s) {
      return String(s).replace(/[&<>"']/g, ch => ({ "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;", "'": "&#39;" }[ch]));
    }

    const projVec = new THREE.Vector3();
    function projectBuilding(el, worldPos, show) {
      if (!show) { el.style.display = "none"; return; }
      projVec.copy(worldPos).project(camera);
      if (projVec.z < -1 || projVec.z > 1) { el.style.display = "none"; return; }
      const w = container.clientWidth, h = container.clientHeight;
      const sx = (projVec.x * 0.5 + 0.5) * w, sy = (-projVec.y * 0.5 + 0.5) * h;
      if (sx < -80 || sx > w + 80 || sy < -40 || sy > h + 40) { el.style.display = "none"; return; }
      el.style.display = "inline-flex";
      el.style.transform = `translate(${sx.toFixed(1)}px, ${sy.toFixed(1)}px) translate(-50%, -100%)`;
    }

    function setPrefs(next) {
      prefs = Object.assign({}, prefs, next);
      renderer.setPixelRatio(Math.min(window.devicePixelRatio || 1, prefs.highQuality ? 2 : 1.35));
      renderer.shadowMap.enabled = prefs.highQuality;
      sun.castShadow = prefs.highQuality;
      window.GenesisStorm?.(scene, lastTimeObj, prefs.weather);
    }

    function setActive(active) {
      pausedLoop = !active;
      if (active) {
        prevMs = 0;
        resize();
        if (!rafId) rafId = requestAnimationFrame(animate);
      } else if (window.GenesisAudio?.isEnabled()) {
        window.GenesisAudio.update(0.016, { rain: 0, night: 0, waterProx: 0 });
      }
    }

    const wheatDummy = new THREE.Object3D();
    function animate(ms) {
      if (pausedLoop) { rafId = null; return; }
      rafId = requestAnimationFrame(animate);
      const dt = prevMs ? Math.min((ms - prevMs) / 1000, 0.08) : 0.016;
      prevMs = ms;
      simSec += dt;

      // Update storm & rain wetness
      const stormState = window.GenesisStormUpdate ? window.GenesisStormUpdate(dt, simSec) : { rainFactor: 0, thunder: false };
      const rainF = stormState.rainFactor || 0;

      // Continuous sky, sun/moon arc, clouds, stars, smoke, fountain, birds & fireflies
      const activeHour = timePreview != null ? timePreview : currentHourFloat;
      if (atmosphere) {
        const sky = atmosphere.update(dt, simSec, activeHour, currentSeason, rainF);
        scene.fog.color.copy(sky.hor);
        scene.fog.density = sky.fogDensity;
        sun.color.copy(sky.sunCol);
        sun.intensity = sky.sunInt;
        sun.position.copy(sky.sunDir).multiplyScalar(92);
        hemi.color.copy(sky.ambCol);
        hemi.groundColor.copy(sky.gndCol);
        hemi.intensity = sky.ambInt;
        renderer.toneMappingExposure = sky.exposure;

        // Warm night lights & window/lantern bloom halos
        const glowAmt = sky.nightAmt;
        plazaLight.intensity = glowAmt * 2.8;
        streetLightA.intensity = glowAmt * 2.2;
        streetLightB.intensity = glowAmt * 2.2;
        windowMat.emissiveIntensity = 0.08 + glowAmt * 1.45;
        lanternGlassMat.emissiveIntensity = 0.16 + glowAmt * 1.9;
        window.__genesisNightGlow = windowMat.emissiveIntensity;
        if (window.__genesisHouseWindows) {
          for (const wm of window.__genesisHouseWindows) wm.emissiveIntensity = windowMat.emissiveIntensity;
        }
        for (const sp of glowHalos) sp.material.opacity = glowAmt * 0.68;

        // Wet specular sheen on terrain & cobblestone roads when raining
        if (terrainObj) terrainObj.mat.roughness = 0.92 - rainF * 0.42;
        roadEW.roughness = 0.88 - rainF * 0.5;
        roadNS.roughness = 0.88 - rainF * 0.5;

        // Feed live sky & sun vectors to GLSL water shader
        watersObj?.update(dt, simSec, {
          sunDir: sky.sunDir, sunColor: sky.sunCol, skyTop: sky.top, skyHorizon: sky.hor,
          fogColor: sky.hor, fogDensity: sky.fogDensity, rain: rainF,
        });
        if (fWaterMat.uniforms) {
          fWaterMat.uniforms.uTime.value = simSec;
          fWaterMat.uniforms.uSunDir.value.copy(sky.sunDir);
          fWaterMat.uniforms.uSunColor.value.copy(sky.sunCol);
          fWaterMat.uniforms.uSkyHorizon.value.copy(sky.hor);
          fWaterMat.uniforms.uSkyTop.value.copy(sky.top);
          fWaterMat.uniforms.uFogColor.value.copy(sky.hor);
          fWaterMat.uniforms.uFogDensity.value = sky.fogDensity;
          fWaterMat.uniforms.uRain.value = rainF;
        }

        // Ambient Web Audio soundscape
        const rx = T ? T.riverX(camera.position.z) : -48;
        const riverDist = Math.abs(camera.position.x - rx);
        const lakeDist = Math.hypot(camera.position.x + 28, camera.position.z - 48);
        const fountainDist = Math.hypot(camera.position.x, camera.position.z);
        const waterProx = Math.max(0, 1 - Math.min(riverDist, lakeDist, fountainDist) / 48);
        window.GenesisAudio?.update(dt, { rain: rainF, night: sky.nightAmt, waterProx, thunder: stormState.thunder });
      }

      // Live Town Hall clock hands & fluttering cloth flag
      if (clockHourHand && clockMinHand) {
        clockHourHand.rotation.z = -((activeHour % 12) / 12) * Math.PI * 2;
        clockMinHand.rotation.z = -((activeHour % 1) * Math.PI * 2);
      }
      if (hallFlag) {
        const fPos = hallFlag.geometry.attributes.position;
        for (let i = 0; i < fPos.count; i++) {
          const x = fPos.getX(i);
          fPos.setZ(i, Math.sin(simSec * (3.6 + rainF * 3) - x * 2.5) * 0.14 * (x / 1.85));
        }
        fPos.needsUpdate = true;
      }

      // GPU tree/grass wind sway & swaying wheat field
      const windAmp = 1.0 + rainF * 1.4;
      window.GenesisWindUpdate?.(simSec, windAmp);
      if (wheatMesh) {
        for (let i = 0; i < wheatBase.length; i++) {
          const wb = wheatBase[i];
          const sway = Math.sin(simSec * 1.9 + wb.ph) * 0.12 * windAmp;
          wheatDummy.position.set(wb.x, 0.12, wb.z);
          wheatDummy.rotation.set(sway * 0.6, wb.ph, sway);
          wheatDummy.scale.set(1.05 * wb.sc, wb.sc, 1.05 * wb.sc);
          wheatDummy.updateMatrix();
          wheatMesh.setMatrixAt(i, wheatDummy.matrix);
        }
        wheatMesh.instanceMatrix.needsUpdate = true;
      }

      // Rotate windmill blades smoothly by dt
      if (windmillBlades) windmillBlades.rotation.z -= dt * (0.48 + rainF * 0.65);

      // Update farm animals & wildlife
      creatures.update(dt, simSec, prefs.highQuality);

      // Update citizens with dt, smooth steering & soft crowd separation
      const arr = [...people.values()];
      for (const p of arr) {
        const way = window.GenesisPath?.next(p);
        const step = p.target.clone();
        if (way) step.set(way[0], 0, way[1]);
        step.sub(p.g.position);
        step.y = 0;
        const dLeft = step.length();
        const walking = dLeft > 0.18;
        const running = walking && (p.g.position.distanceTo(p.target) > 12 || p.data.activity === "explore");

        // Soft separation from nearby citizens so nobody stacks inside another
        let sepX = 0, sepZ = 0;
        for (const o of arr) {
          if (o === p) continue;
          const dx = p.g.position.x - o.g.position.x;
          const dz = p.g.position.z - o.g.position.z;
          const d = Math.hypot(dx, dz);
          if (d > 0.01 && d < 1.15) {
            const push = (1.15 - d) * 0.9;
            sepX += (dx / d) * push;
            sepZ += (dz / d) * push;
          }
        }

        if (walking) {
          const speed = Math.min(dLeft, (running ? 6.2 : 3.6) * dt);
          const vx = (step.x / dLeft) * speed + sepX * dt;
          const vz = (step.z / dLeft) * speed + sepZ * dt;
          p.g.position.x += vx;
          p.g.position.z += vz;
          const targetYaw = Math.atan2(step.x, step.z);
          p.g.rotation.y = lerpAngle(p.g.rotation.y, targetYaw, dt * 8.0);
        } else {
          p.g.position.x += sepX * dt * 0.5;
          p.g.position.z += sepZ * dt * 0.5;
          const friend = p.data.talk_with && people.get(p.data.talk_with);
          if (friend) {
            const targetYaw = Math.atan2(friend.g.position.x - p.g.position.x, friend.g.position.z - p.g.position.z);
            p.g.rotation.y = lerpAngle(p.g.rotation.y, targetYaw, dt * 6.0);
          }
        }
        p.g.position.y = Math.max(-0.1, heightAt(p.g.position.x, p.g.position.z));
        window.GenesisCharacters?.animateFigure(p, ms, walking, running, dt);
      }

      // Selection ring + Follow camera
      const selected = selectedId != null ? people.get(selectedId) : null;
      if (selected) {
        selectRing.visible = true;
        selectRing.position.set(selected.g.position.x, selected.g.position.y + 0.12, selected.g.position.z);
        const pulse = 1 + Math.sin(simSec * 3.8) * 0.11;
        selectRing.scale.set(pulse, pulse, 1);
        if (following) desiredTarget.set(selected.g.position.x, selected.g.position.y + 1.5, selected.g.position.z);
      } else {
        selectRing.visible = false;
      }
      lookTarget.lerp(desiredTarget, Math.min(1, dt * 5.5));
      camera.position.set(
        lookTarget.x + Math.sin(yaw) * Math.cos(pitch) * dist,
        lookTarget.y + Math.sin(pitch) * dist,
        lookTarget.z + Math.cos(yaw) * Math.cos(pitch) * dist
      );
      camera.lookAt(lookTarget);

      window.GenesisPerf?.(renderer, camera, ms);
      renderer.render(scene, camera);

      // LOD projected labels with de-overlapping
      const w = container.clientWidth, h = container.clientHeight;
      const projected = [];
      for (const [id, p] of people) {
        const el = labelEls.get(id);
        if (!el) continue;
        if (!prefs.showCitizenLabels) { el.style.display = "none"; continue; }
        const camDist = camera.position.distanceTo(p.g.position);
        if (camDist > 125 && id !== selectedId) { el.style.display = "none"; continue; }
        const headY = 2.95 * (p.baseScale || 1);
        projVec.set(p.g.position.x, p.g.position.y + headY, p.g.position.z).project(camera);
        if (projVec.z < -1 || projVec.z > 1) { el.style.display = "none"; continue; }
        const sx = (projVec.x * 0.5 + 0.5) * w, sy = (-projVec.y * 0.5 + 0.5) * h;
        if (sx < -60 || sx > w + 60 || sy < -30 || sy > h + 30) { el.style.display = "none"; continue; }
        projected.push({ el, sx, sy, selected: id === selectedId });
      }
      projected.sort((a, b) => (b.selected ? 1 : 0) - (a.selected ? 1 : 0) || b.sy - a.sy);
      const placed = [];
      for (const item of projected) {
        let y = item.sy;
        for (let tries = 0; tries < 7; tries++) {
          const hit = placed.find(o => Math.abs(o.x - item.sx) < 96 && Math.abs(o.y - y) < 25);
          if (!hit) break;
          y = hit.y - 26;
        }
        placed.push({ x: item.sx, y });
        item.el.style.display = "inline-flex";
        item.el.style.transform = `translate(${item.sx.toFixed(1)}px, ${y.toFixed(1)}px) translate(-50%, -100%)`;
      }
      for (const b of buildingLabels) {
        const el = buildingLabelEls.get(b.id);
        if (el) projectBuilding(el, b.pos, prefs.showBuildingLabels);
      }
    }

    rafId = requestAnimationFrame(animate);
    return { updateState, selectCitizen, setFollow, setPanMode, zoomBy, resetCamera, setPrefs, setActive, setTimePreview, setAudioEnabled, isAudioEnabled };
  }

  return { create, activityDisplay };
})();
