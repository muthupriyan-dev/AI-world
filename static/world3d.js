/* GENESIS — Large Scalable Stylized 3D Village World
   Integrates GenesisCharacters expressive cartoon villagers with a rich 160x160 living island:
   - Town Hall, Hospital/Clinic, School (with construction site state), Market & Shops, Workshop, Timber Yard
   - Expanded Farmlands with Barn & spinning Windmill, winding River flowing into a scenic Lake with lily pads
   - Community Plaza with animated tiered fountain, benches, flowerbeds & lanterns
   - Orbit, Pan (right-drag / Shift+drag / mobile Pan toggle), Zoom, Reset, Follow Citizen, LOD labels */

window.GenesisWorld3D = (function () {
  const SKY = {
    Spring: { bg: 0x93d1ff, fog: 0xaadbf9, sun: 0xfff6e0, amb: 0xe6f4ff, hemiGround: 0x457335, sunInt: 1.15, ambInt: 0.56 },
    Summer: { bg: 0x74c2ff, fog: 0x9fd6fc, sun: 0xfff3cb, amb: 0xeef7ff, hemiGround: 0x4d7d36, sunInt: 1.24, ambInt: 0.58 },
    Autumn: { bg: 0x99abc2, fog: 0xa8b8cc, sun: 0xffd7ab, amb: 0xd9e1ec, hemiGround: 0x6b5632, sunInt: 0.85, ambInt: 0.52 },
    Winter: { bg: 0xc2d4e6, fog: 0xd2e0ee, sun: 0xf4f8ff, amb: 0xe4eef8, hemiGround: 0x8ea0b2, sunInt: 0.96, ambInt: 0.62 },
  };
  const NIGHT_SKY = { bg: 0x0b1730, fog: 0x102040, sun: 0x9bc0ff, amb: 0x334d7a, hemiGround: 0x142622, sunInt: 0.35, ambInt: 0.36 };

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

    const scene = new THREE.Scene();
    scene.fog = new THREE.FogExp2(0x9fd6fc, 0.0042);

    const camera = new THREE.PerspectiveCamera(46, 1, 0.6, 560);
    const renderer = new THREE.WebGLRenderer({ antialias: true, powerPreference: isMobile ? "low-power" : "high-performance" });
    renderer.setPixelRatio(Math.min(window.devicePixelRatio || 1, prefs.highQuality ? 2 : 1.35));
    renderer.shadowMap.enabled = prefs.highQuality;
    renderer.shadowMap.type = THREE.PCFSoftShadowMap;
    renderer.outputEncoding = THREE.sRGBEncoding;
    renderer.toneMapping = THREE.ACESFilmicToneMapping;
    renderer.toneMappingExposure = 0.98;
    container.insertBefore(renderer.domElement, container.firstChild);

    // Lighting
    const hemi = new THREE.HemisphereLight(0xeef7ff, 0x457335, 0.56);
    const sun = new THREE.DirectionalLight(0xfff5dc, 1.15);
    sun.position.set(42, 64, 34);
    sun.castShadow = prefs.highQuality;
    sun.shadow.mapSize.width = isMobile ? 1024 : 2048;
    sun.shadow.mapSize.height = isMobile ? 1024 : 2048;
    sun.shadow.camera.near = 10;
    sun.shadow.camera.far = 220;
    const sd = 78;
    sun.shadow.camera.left = -sd;
    sun.shadow.camera.right = sd;
    sun.shadow.camera.top = sd;
    sun.shadow.camera.bottom = -sd;
    sun.shadow.bias = -0.0005;

    const plazaLight = new THREE.PointLight(0xffcb78, 0, 32, 1.4);
    plazaLight.position.set(0, 6, 0);
    scene.add(hemi, sun, plazaLight);

    const makeMat = (color, opts = {}) => new THREE.MeshStandardMaterial(Object.assign({ color, roughness: 0.85, metalness: 0.03 }, opts));
    const windowMat = new THREE.MeshStandardMaterial({ color: 0xfff0b3, emissive: 0xffc45e, emissiveIntensity: 0.08, roughness: 0.2 });

    function addMesh(geo, mat, x, y, z, parent = scene, cast = false, receive = true) {
      const m = new THREE.Mesh(geo, mat);
      m.position.set(x, y, z);
      m.castShadow = cast;
      m.receiveShadow = receive;
      parent.add(m);
      return m;
    }
    const box = (w, h, d) => new THREE.BoxGeometry(w, h, d);

    // ===== EXPANSIVE 160x160 VILLAGE TERRAIN =====
    const groundMat = makeMat(0x5ea84f, { roughness: 0.94 });
    addMesh(box(240, 2.4, 260), groundMat, 0, -1.2, 0);
    const { forest } = window.GenesisScenery(THREE, scene);
    // Gentle distant rolling hills around the island border for scale & horizon beauty
    const hillMat = makeMat(0x478c41, { roughness: 0.96 });
    [[-108, -112, 26, 9], [118, 20, 22, 8], [-116, 60, 25, 9], [-40, -124, 24, 8]].forEach(([hx, hz, r, h]) => {
      const hill = addMesh(new THREE.SphereGeometry(r, 32, 12, 0, Math.PI * 2, 0, Math.PI / 2), hillMat, hx, -1.5, hz, scene, false, true);
      hill.scale.set(1.3, (h / r) * 0.7, 1.0);
    });

    // Paved Cobblestone Road Network
    const roadMat = makeMat(0xcbbca0, { roughness: 0.94 });
    const curbMat = makeMat(0xa89b82, { roughness: 0.92 });
    addMesh(box(138, 0.09, 4.4), roadMat, 0, 0.03, 0);
    addMesh(box(4.4, 0.09, 138), roadMat, 0, 0.04, 0);
    // Secondary ring road around central village
    addMesh(box(64, 0.08, 3.0), roadMat, 0, 0.028, 24);
    addMesh(box(64, 0.08, 3.0), roadMat, 0, 0.028, -24);
    addMesh(box(3.0, 0.08, 51), roadMat, -32, 0.028, 0);
    addMesh(box(3.0, 0.08, 51), roadMat, 32, 0.028, 0);
    addMesh(box(138, 0.1, 0.3), curbMat, 0, 0.05, 2.3);
    addMesh(box(138, 0.1, 0.3), curbMat, 0, 0.05, -2.3);

    // ===== WINDING RIVER + SCENIC LAKE =====
    const sandMat = makeMat(0xd6c396, { roughness: 0.95 });
    const waterMat = new THREE.MeshStandardMaterial({ color: 0x3b9be0, roughness: 0.16, metalness: 0.25, transparent: true, opacity: 0.9 });
    // Scenic Lake connected on south-west / south
    addMesh(new THREE.CylinderGeometry(20, 21, 0.14, 28), sandMat, -28, -0.02, 48);
    const lakeWater = addMesh(new THREE.CylinderGeometry(17.5, 17.5, 0.18, 28), waterMat, -28, 0.06, 48);
    // Lily pads & shoreline rocks
    const lilyMat = makeMat(0x2f8541);
    [[-24, 45], [-21, 52], [-34, 44], [-31, 56]].forEach(([lx, lz]) => {
      addMesh(new THREE.CylinderGeometry(0.9, 0.9, 0.06, 10), lilyMat, lx, 0.16, lz, scene, false, false);
    });
    const rockMat = makeMat(0x8c969c, { roughness: 0.95 });
    [[-40, 34, 1.3], [-14, 42, 1.1], [-12, 54, 1.5], [-42, 58, 1.6]].forEach(([rx, rz, rs]) => {
      addMesh(new THREE.DodecahedronGeometry(rs, 0), rockMat, rx, rs * 0.45, rz, scene, true, true);
    });

    // Arched Wooden Footbridge crossing the river
    const woodMat = makeMat(0x805a39, { roughness: 0.88 });
    addMesh(box(20, 0.32, 5.2), woodMat, -48, 0.42, 0, scene, true, true);
    for (let bx = -56; bx <= -40; bx += 4) {
      addMesh(box(0.32, 1.25, 0.32), woodMat, bx, 1.0, 2.4, scene, true);
      addMesh(box(0.32, 1.25, 0.32), woodMat, bx, 1.0, -2.4, scene, true);
    }
    addMesh(box(20, 0.22, 0.22), woodMat, -48, 1.55, 2.4);
    addMesh(box(20, 0.22, 0.22), woodMat, -48, 1.55, -2.4);

    // ===== GRAND COMMUNITY PLAZA & ANIMATED FOUNTAIN =====
    addMesh(new THREE.CylinderGeometry(8.5, 9.0, 0.16, 36), makeMat(0xd1c7b4, { roughness: 0.9 }), 0, 0.08, 0);
    addMesh(new THREE.CylinderGeometry(6.6, 6.6, 0.2, 36), makeMat(0xe5ddd0, { roughness: 0.88 }), 0, 0.1, 0);
    // Tiered Fountain
    const stoneMat = makeMat(0xbac2c7, { roughness: 0.72 });
    addMesh(new THREE.CylinderGeometry(2.6, 2.9, 0.65, 20), stoneMat, 0, 0.42, 0, scene, true, true);
    addMesh(new THREE.CylinderGeometry(2.25, 2.25, 0.18, 20), waterMat, 0, 0.68, 0, scene, false, false);
    addMesh(new THREE.CylinderGeometry(0.45, 0.65, 1.8, 12), stoneMat, 0, 1.25, 0, scene, true);
    addMesh(new THREE.CylinderGeometry(1.15, 0.45, 0.35, 14), stoneMat, 0, 2.0, 0, scene, true);
    const fountainJet = addMesh(new THREE.ConeGeometry(0.42, 1.25, 10), new THREE.MeshStandardMaterial({ color: 0xbfe6ff, transparent: true, opacity: 0.78 }), 0, 2.75, 0, scene, false, false);
    // Park benches & lamps around plaza
    for (let i = 0; i < 4; i++) {
      const ang = i * (Math.PI / 2) + Math.PI / 4;
      const bx = Math.cos(ang) * 5.2, bz = Math.sin(ang) * 5.2;
      const bench = new THREE.Group();
      addMesh(box(2.0, 0.16, 0.65), woodMat, 0, 0.42, 0, bench, true);
      addMesh(box(2.0, 0.45, 0.12), woodMat, 0, 0.7, -0.26, bench, true);
      bench.position.set(bx, 0, bz);
      bench.rotation.y = -ang + Math.PI / 2;
      scene.add(bench);
      // Corner lantern post
      const lx = Math.cos(ang) * 7.6, lz = Math.sin(ang) * 7.6;
      addMesh(new THREE.CylinderGeometry(0.08, 0.12, 3.0, 8), makeMat(0x2a3730), lx, 1.5, lz, scene, true);
      addMesh(new THREE.OctahedronGeometry(0.28, 0), windowMat, lx, 3.15, lz, scene, false, false);
    }

    // ===== BUILDING HELPERS =====
    function makeCottage(x, z, wallColor, roofColor, size = 3.9, style = 0) {
      const g = new THREE.Group();
      const wh = 2.6 + (style % 2) * 0.45;
      addMesh(box(size + 0.5, 0.3, size + 0.5), makeMat(0x9ca3a8), 0, 0.15, 0, g);
      addMesh(box(size, wh, size), makeMat(wallColor, { roughness: 0.85 }), 0, 0.3 + wh / 2, 0, g, true, true);
      const roof = addMesh(new THREE.ConeGeometry(size * 0.84, 2.2, 4), makeMat(roofColor, { roughness: 0.72 }), 0, 0.3 + wh + 1.05, 0, g, true, true);
      roof.rotation.y = Math.PI / 4;
      // Door + tiny awning
      addMesh(box(0.85, 1.45, 0.14), makeMat(0x5c3a21), 0, 0.3 + 0.72, size / 2 + 0.04, g);
      addMesh(box(1.25, 0.16, 0.55), makeMat(roofColor), 0, 0.3 + 1.58, size / 2 + 0.25, g, true);
      // Chimney
      addMesh(box(0.62, 1.6, 0.62), makeMat(0x8a7d72), size * 0.28, wh + 1.1, -size * 0.22, g, true);
      // Windows + flower box
      [-size * 0.29, size * 0.29].forEach(wx => {
        addMesh(box(0.64, 0.72, 0.1), windowMat, wx, 0.3 + wh * 0.56, size / 2 + 0.04, g, false, false);
        addMesh(box(0.76, 0.2, 0.28), makeMat(0x705136), wx, 0.3 + wh * 0.38, size / 2 + 0.16, g);
        addMesh(box(0.64, 0.16, 0.18), makeMat(style % 2 ? 0xf43f5e : 0xfacc15), wx, 0.3 + wh * 0.45, size / 2 + 0.16, g, false, false);
      });
      addMesh(box(0.1, 0.72, 0.68), windowMat, size / 2 + 0.04, 0.3 + wh * 0.56, 0, g, false, false);
      g.position.set(x, 0, z);
      scene.add(g);
      window.GenesisHouse?.(g, size);
      return g;
    }

    // ===== CIVIC LANDMARKS =====
    // 1. Town Hall / Community Hall (North of Plaza)
    (function buildTownHall() {
      const g = new THREE.Group();
      addMesh(box(11, 0.5, 8.5), stoneMat, 0, 0.25, 0, g);
      addMesh(box(10, 4.4, 7.2), makeMat(0xf5f0e6), 0, 2.7, 0, g, true, true);
      const roof = addMesh(new THREE.ConeGeometry(7.6, 3.2, 4), makeMat(0x166534, { roughness: 0.7 }), 0, 6.4, 0, g, true);
      roof.rotation.y = Math.PI / 4;
      roof.scale.set(1.15, 1, 0.85);
      // Pillars at entrance
      [-3.2, -1.2, 1.2, 3.2].forEach(px => addMesh(new THREE.CylinderGeometry(0.28, 0.32, 4.0, 10), makeMat(0xe5e0d6), px, 2.5, 4.0, g, true));
      addMesh(box(8.2, 0.5, 1.6), makeMat(0x15803d), 0, 4.65, 3.9, g, true);
      addMesh(box(1.7, 2.4, 0.18), makeMat(0x5c3a21), 0, 1.7, 3.65, g);
      // Clock face
      addMesh(new THREE.CylinderGeometry(0.85, 0.85, 0.16, 16), makeMat(0xffffff), 0, 5.65, 3.5, g).rotation.x = Math.PI / 2;
      // Flagpole
      addMesh(new THREE.CylinderGeometry(0.06, 0.08, 4.0, 8), makeMat(0x64748b), 0, 8.8, 0, g, true);
      addMesh(box(1.6, 0.85, 0.08), makeMat(0x16a34a), 0.82, 10.2, 0, g, true);
      g.position.set(0, 0, -14.5);
      scene.add(g);
      window.GenesisHouse?.(g, 7.5);
    })();

    // 2. Village Clinic / Hospital (West-North)
    (function buildHospital() {
      const g = new THREE.Group();
      addMesh(box(9.6, 0.35, 7.6), stoneMat, 0, 0.17, 0, g);
      addMesh(box(8.8, 4.0, 6.8), makeMat(0xffffff), 0, 2.35, 0, g, true, true);
      addMesh(box(9.2, 0.55, 7.2), makeMat(0x0f766e), 0, 4.55, 0, g, true);
      // Prominent red cross sign
      const red = makeMat(0xdc2626);
      addMesh(box(1.9, 0.55, 0.2), red, 0, 3.4, 3.48, g, false, false);
      addMesh(box(0.55, 1.9, 0.2), red, 0, 3.4, 3.48, g, false, false);
      addMesh(box(1.6, 2.2, 0.16), makeMat(0xbae6fd), 0, 1.45, 3.45, g);
      [-2.8, 2.8].forEach(wx => addMesh(box(1.1, 1.0, 0.12), windowMat, wx, 2.4, 3.45, g, false, false));
      g.position.set(-19, 0, 14);
      scene.add(g);
      window.GenesisHouse?.(g, 6);
    })();

    // 3. Craft Workshop & Timber Yard (South-West of square)
    (function buildWorkshop() {
      const g = new THREE.Group();
      addMesh(box(9.5, 0.25, 8), makeMat(0x9e8c72), 0, 0.12, 0, g);
      addMesh(box(6.4, 3.1, 5.2), makeMat(0x7c5a3c), -1.1, 1.8, -0.6, g, true, true);
      addMesh(box(7.2, 0.35, 6.0), makeMat(0x475569), -1.1, 3.5, -0.6, g, true);
      addMesh(box(0.85, 2.4, 0.85), makeMat(0x52525b), -3.2, 4.6, -2.0, g, true);
      // Stacked lumber logs
      for (let i = 0; i < 4; i++) {
        const log = addMesh(new THREE.CylinderGeometry(0.32, 0.32, 4.2, 8), woodMat, 2.8, 0.52 + (i > 1 ? 0.52 : 0), -1.0 + (i % 2) * 0.78 + (i > 1 ? 0.36 : 0), g, true);
        log.rotation.x = Math.PI / 2;
      }
      g.position.set(-22, 0, -14);
      scene.add(g);
      window.GenesisHouse?.(g, 5);
    })();

    // 4. Expanded Farmlands + Barn + Spinning Windmill (East-South)
    let windmillBlades = null;
    (function buildFarm() {
      addMesh(box(24, 0.16, 20), makeMat(0x73522c, { roughness: 0.98 }), 24, 0.08, 16);
      const wheatMat = makeMat(0xe5c749, { roughness: 0.85 });
      const greenCropMat = makeMat(0x499c3c, { roughness: 0.85 });
      for (let i = 0; i < 9; i++) {
        addMesh(box(19.5, 0.62, 0.72), i < 5 ? wheatMat : greenCropMat, 24, 0.42, 8.2 + i * 1.9, scene, true, true);
      }
      // Barn
      const barn = new THREE.Group();
      addMesh(box(6.6, 3.8, 5.4), makeMat(0xb44132), 0, 1.9, 0, barn, true, true);
      const br = addMesh(new THREE.ConeGeometry(5.1, 2.6, 4), makeMat(0x523c31), 0, 5.0, 0, barn, true);
      br.rotation.y = Math.PI / 4;
      addMesh(box(2.0, 2.4, 0.15), makeMat(0xfef3c7), 0, 1.2, 2.75, barn);
      barn.position.set(39, 0, 14);
      scene.add(barn);
      // Windmill
      const mill = new THREE.Group();
      addMesh(new THREE.CylinderGeometry(1.4, 2.6, 8.6, 10), makeMat(0xede6d6), 0, 4.3, 0, mill, true);
      addMesh(new THREE.ConeGeometry(1.75, 2.2, 10), makeMat(0x9a3412), 0, 9.6, 0, mill, true);
      windmillBlades = new THREE.Group();
      windmillBlades.position.set(0, 7.6, 1.65);
      for (let i = 0; i < 4; i++) {
        const arm = new THREE.Group();
        arm.rotation.z = i * (Math.PI / 2);
        addMesh(box(0.24, 5.2, 0.12), woodMat, 0, 2.6, 0, arm, true);
        addMesh(box(1.15, 3.6, 0.06), makeMat(0xf8fafc), 0.62, 3.1, 0.06, arm, true);
        windmillBlades.add(arm);
      }
      mill.add(windmillBlades);
      mill.position.set(38, 0, 24);
      scene.add(mill);
    })();

    // 5. Market / Shops (East of plaza, grows dynamically as businesses emerge!)
    const marketAnchor = { x: 18, z: -8 };
    const marketStallColors = [0xdc2626, 0x16a34a, 0x2563eb, 0xd97706, 0x9333ea, 0x0d9488];
    let stallsBuilt = 0;
    function addMarketStall(i) {
      const g = new THREE.Group();
      const x = marketAnchor.x + (i % 3) * 5.2;
      const z = marketAnchor.z - Math.floor(i / 3) * 5.2;
      addMesh(box(3.8, 0.9, 2.2), woodMat, 0, 0.45, 0, g, true);
      [[-1.7, -0.9], [1.7, -0.9], [-1.7, 0.9], [1.7, 0.9]].forEach(([px, pz]) => {
        addMesh(box(0.18, 2.8, 0.18), woodMat, px, 1.4, pz, g, true);
      });
      const awning = addMesh(box(4.2, 0.25, 2.8), makeMat(marketStallColors[i % marketStallColors.length]), 0, 2.9, 0.15, g, true);
      awning.rotation.x = 0.18;
      // Crates of produce
      addMesh(box(0.8, 0.5, 0.8), makeMat(0xe5c749), -1.0, 1.15, 0.1, g);
      addMesh(box(0.8, 0.5, 0.8), makeMat(0x22c55e), 0.1, 1.15, 0.1, g);
      addMesh(box(0.8, 0.5, 0.8), makeMat(0xf97316), 1.1, 1.15, 0.1, g);
      g.position.set(x, 0, z);
      scene.add(g);
    }
    // Always display at least 2 charming village market stalls
    while (stallsBuilt < 2) addMarketStall(stallsBuilt++);

    // 6. School (Built or Pending construction frame)
    let schoolBuilt = false;
    let schoolFrame = new THREE.Group();
    addMesh(box(10, 0.22, 8), makeMat(0x9ca3a8), 0, 0.11, 0, schoolFrame);
    for (const [fx, fz] of [[-4.5, -3.5], [4.5, -3.5], [-4.5, 3.5], [4.5, 3.5]]) {
      addMesh(box(0.32, 2.8, 0.32), woodMat, fx, 1.4, fz, schoolFrame, true);
    }
    schoolFrame.position.set(19, 0, -24);
    scene.add(schoolFrame);

    function buildRealSchool() {
      scene.remove(schoolFrame);
      const g = new THREE.Group();
      addMesh(box(11, 0.38, 8.8), stoneMat, 0, 0.19, 0, g);
      addMesh(box(9.8, 3.8, 7.2), makeMat(0xf5ead2), 0, 2.28, 0, g, true, true);
      const roof = addMesh(new THREE.ConeGeometry(7.2, 2.8, 4), makeMat(0x1d4ed8), 0, 5.5, 0, g, true);
      roof.rotation.y = Math.PI / 4;
      roof.scale.set(1.15, 1, 0.85);
      addMesh(box(1.9, 2.2, 1.9), makeMat(0xf5ead2), 0, 6.2, 0, g, true);
      addMesh(new THREE.ConeGeometry(1.6, 1.6, 4), makeMat(0x1e40af), 0, 8.0, 0, g, true).rotation.y = Math.PI / 4;
      addMesh(box(1.6, 2.2, 0.16), makeMat(0x713f12), 0, 1.5, 3.65, g);
      [-3.0, 3.0].forEach(wx => addMesh(box(1.2, 1.1, 0.12), windowMat, wx, 2.3, 3.65, g, false, false));
      g.position.set(19, 0, -24);
      scene.add(g);
    }

    // Dynamic Village Homes Cluster (scales cleanly with population!)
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

    // Lush Forest Trees (avoiding roads, plaza, lake, farm, buildings)
    const trunkMat = makeMat(0x6b4628, { roughness: 0.94 });
    const pineMats = [makeMat(0x286e37), makeMat(0x318040), makeMat(0x1f5c2d)];
    const leafyMats = [makeMat(0x4a9e45), makeMat(0x62b04d)];
    const blocked = (tx, tz) => {
      if (Math.abs(tx) < 16 || Math.abs(tz) < 10) return true;
      if (Math.abs(Math.abs(tz) - 24) < 3 && Math.abs(tx) < 34) return true; // ring road
      if (Math.abs(Math.abs(tx) - 32) < 3 && Math.abs(tz) < 28) return true;
      if (tx < -37 && tx > -60) return true; // river
      if (Math.hypot(tx + 28, tz - 48) < 23) return true; // lake
      if (tx > 8 && tx < 44 && tz > 3 && tz < 30) return true; // farm
      if (tx > -48 && tx < -4 && tz < -22 && tz > -54) return true; // homes
      if (Math.hypot(tx - 19, tz + 24) < 10) return true; // school
      if (Math.hypot(tx + 19, tz - 14) < 9) return true; // hospital
      if (Math.hypot(tx - 20, tz + 10) < 11) return true; // market

      if (tx > 14 && tx < 62 && tz > -66 && tz < -34) return true; // village
      return false;
    };
    const treeSpots = [], oldTrees = [];
    for (let i = 0; i < 110; i++) {
      const angle = (i * 2.39996) % (Math.PI * 2);
      const rad = 28 + ((i * 19) % 44);
      const tx = Math.cos(angle) * rad * 1.1;
      const tz = Math.sin(angle) * rad * 1.05;
      // Exclude roads, lake, river, farm, town
      if (blocked(tx, tz)) continue;

      const hs = 0.85 + (i % 5) * 0.16;
      const tree = new THREE.Group();
      addMesh(new THREE.CylinderGeometry(0.22 * hs, 0.34 * hs, 1.9 * hs, 7), trunkMat, 0, 0.95 * hs, 0, tree, true, false);
      if (i % 2 === 0) {
        addMesh(new THREE.DodecahedronGeometry(1.75 * hs, 1), leafyMats[i % leafyMats.length], 0, 2.75 * hs, 0, tree, true, false);
      } else {
        addMesh(new THREE.ConeGeometry(1.65 * hs, 2.8 * hs, 7), pineMats[i % pineMats.length], 0, 2.5 * hs, 0, tree, true, false);
        addMesh(new THREE.ConeGeometry(1.2 * hs, 2.3 * hs, 7), pineMats[(i + 1) % pineMats.length], 0, 3.8 * hs, 0, tree, true, false);
      }
      tree.position.set(tx, 0, tz);
      scene.add(tree);
      oldTrees.push(tree);
      treeSpots.push([tx, tz, hs]);
    }

    // Realistic ground: speckled grass and dirt textures drawn on a canvas
    // Pixels live in a normal array, so the phone cannot drop them the way it can drop a canvas
    const speckle = (base, tones, repeat) => {
      const rgb = hex => [1, 3, 5].map(i => parseInt(hex.slice(i, i + 2), 16));
      const size = 256, data = new Uint8Array(size * size * 4);
      const dot = (x, y, c) => data.set([...c, 255], ((y % size) * size + (x % size)) * 4);
      const back = rgb(base), shades = tones.map(rgb);
      for (let y = 0; y < size; y++) for (let x = 0; x < size; x++) dot(x, y, back);
      for (let i = 0; i < 9000; i++) {
        const x = Math.floor((i * 97.3) % size), y = Math.floor((i * i * 0.731) % size);
        for (let w = 0; w <= i % 3; w++) for (let h = 0; h < 2 + (i % 4); h++) dot(x + w, y + h, shades[i % shades.length]);
      }
      const t = new THREE.DataTexture(data, size, size, THREE.RGBAFormat);
      t.wrapS = t.wrapT = THREE.RepeatWrapping; t.repeat.set(...repeat); t.encoding = THREE.sRGBEncoding;
      t.magFilter = THREE.LinearFilter; t.minFilter = THREE.LinearMipmapLinearFilter; t.generateMipmaps = true;
      t.needsUpdate = true;
      return t;
    };
    const paint = (m, map) => { m.color.set(0xffffff); m.map = map; m.needsUpdate = true; };
    paint(groundMat, speckle("#5d8c3e", ["#4c7a32", "#6f9e48", "#82a852", "#537f35", "#7c8a45"], [30, 32]));
    paint(roadMat, speckle("#9a825f", ["#836c4c", "#b09a74", "#6f5c41", "#a8946f"], [8, 2]));

    // Carts, crates, fences and lamps around the village
    [[27, -50, 0.4], [50, -50, 2.8], [-10, 20, 1.2]].forEach(([x, z, r]) => window.GenesisProp?.(scene, "Prop_Wagon", x, z, r));
    [[25, -54], [26, -53.2], [41, -54], [48, -46], [49, -46], [-21, 9]].forEach(([x, z]) => window.GenesisProp?.(scene, "Prop_Crate", x, z, x));
    [22, 32, 44, 54].forEach(x => [-3, -1, 1].forEach(d => window.GenesisProp?.(scene, "Prop_WoodenFence_Single", x + d * 2, -39.5)));
    [20, 30, 40, 52].forEach(x => {
      addMesh(box(0.18, 2.6, 0.18), makeMat(0x8a5a35), x, 1.3, -47.8);
      addMesh(box(0.45, 0.45, 0.45), windowMat, x, 2.75, -47.8);
    });

    // Village street: two rows of cottages facing a lane, with fences and a well
    const lane = makeMat(0xb89a6a), fence = makeMat(0x8a5a35), stone = makeMat(0xaaa59a);
    addMesh(box(44, 0.08, 3), lane, 38, 0.04, -50);
    addMesh(box(3, 0.08, 48), lane, 46, 0.035, -26);
    [22, 32, 44, 54].forEach((x, i) => {
      makeCottage(x, -57, [0xf1e3c6, 0xe8c9a0, 0xf4ead8, 0xdfc4a4][i], [0xa4452f, 0x8a5a32, 0xb4652e, 0x7a3b2e][i], 3.9, i);
      makeCottage(x + 2, -43, [0xe8c9a0, 0xf4ead8, 0xdfc4a4, 0xf1e3c6][i], [0x8a5a32, 0xa4452f, 0x7a3b2e, 0xb4652e][i], 3.5, i + 1);
    });
    for (let x = 16; x <= 60; x += 2) [-64, -36].forEach(z => {
      addMesh(box(0.25, 1, 0.25), fence, x, 0.5, z);
      if (x < 60) addMesh(box(2, 0.15, 0.12), fence, x + 1, 0.75, z);
    });
    // well: stone ring, water, two posts and a little roof
    addMesh(new THREE.CylinderGeometry(1.2, 1.3, 1, 14), stone, 38, 0.5, -50, scene, true);
    addMesh(new THREE.CylinderGeometry(0.9, 0.9, 0.06, 14), makeMat(0x2f6f8f), 38, 1.03, -50);
    [-1.05, 1.05].forEach(d => addMesh(box(0.2, 2.4, 0.2), fence, 38 + d, 1.2, -50));
    addMesh(new THREE.ConeGeometry(1.8, 0.9, 4), makeMat(0xa4452f), 38, 2.8, -50);

    window.GenesisHillTown?.(scene);
    window.GenesisCreatures?.(scene);
    // no trees in the middle of a road or bridge
    const clear = forest.filter(([x, z]) => Math.abs(x) > 6 && Math.abs(z) > 6 &&
      !(Math.abs(Math.abs(z) - 24) < 4 && Math.abs(x) < 36));
    forest.length = 0;
    forest.push(...clear);
    treeSpots.concat(forest).forEach(([x, z]) => window.GenesisPath?.block(x, z, 0.8));
    window.GenesisNature?.(THREE, scene, treeSpots.concat(forest), oldTrees, blocked);

    // Night Starfield
    const starCount = isMobile ? 350 : 750;
    const starGeo = new THREE.BufferGeometry();
    const starArr = new Float32Array(starCount * 3);
    for (let i = 0; i < starCount; i++) {
      const th = Math.random() * Math.PI * 2, ph = Math.random() * Math.PI * 0.44, r = 210;
      starArr[i * 3] = Math.sin(ph) * Math.cos(th) * r;
      starArr[i * 3 + 1] = Math.cos(ph) * r + 20;
      starArr[i * 3 + 2] = Math.sin(ph) * Math.sin(th) * r;
    }
    starGeo.setAttribute("position", new THREE.BufferAttribute(starArr, 3));
    const stars = new THREE.Points(starGeo, new THREE.PointsMaterial({ color: 0xeaf2ff, size: 1.3 }));
    stars.visible = false;
    scene.add(stars);

    // Weather Particles
    const wCount = isMobile ? 420 : 850;
    const wGeo = new THREE.BufferGeometry();
    const wArr = new Float32Array(wCount * 3);
    for (let i = 0; i < wCount; i++) {
      wArr[i * 3] = Math.random() * 140 - 70;
      wArr[i * 3 + 1] = Math.random() * 44;
      wArr[i * 3 + 2] = Math.random() * 140 - 70;
    }
    wGeo.setAttribute("position", new THREE.BufferAttribute(wArr, 3));
    const wMat = new THREE.PointsMaterial({ color: 0x99ccff, size: 0.25, transparent: true, opacity: 0.65 });
    const weather = new THREE.Points(wGeo, wMat);
    weather.visible = false;
    scene.add(weather);

    // Landmark Labels
    const buildingLabels = [
      { id: "plaza", text: "Community Plaza", pos: new THREE.Vector3(0, 4.6, 0) },
      { id: "hall", text: "Town Hall", pos: new THREE.Vector3(0, 11.4, -14.5) },
      { id: "hospital", text: "Clinic", pos: new THREE.Vector3(-19, 6.2, 14) },
      { id: "workshop", text: "Workshop", pos: new THREE.Vector3(-22, 6.2, -14) },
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

    // Citizens (managed by GenesisCharacters!)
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
      labelEl.addEventListener("click", ev => {
        ev.stopPropagation();
        selectCitizen(c.id, false);
      });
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
      // Two people who are talking stand together, at a spot shared by the pair
      if (c.talk_with) {
        const pair = Math.min(c.id, c.talk_with), side = c.id === pair ? -0.75 : 0.75;
        const a = (pair * 1.15) % (Math.PI * 2);
        const [x, z] = c.place === "river" ? [-36, 12 + ((pair % 3) - 1) * 2.2] : [Math.cos(a) * 4.8, Math.sin(a) * 4.8];
        return [x + side, z];
      }
      // The server decides where the village gathers
      if (c.place === "river") return [-36 + spread * 1.4, 12 + ((c.id % 3) - 1) * 2.2];
      // Socialize around the Community Plaza
      const ang = (c.id * 1.15) % (Math.PI * 2);
      return [Math.cos(ang) * 4.5, Math.sin(ang) * 4.5];
    }

    // Camera state (Orbit + Pan + Zoom)
    let yaw = 0.62;
    let pitch = 0.56;
    let dist = isMobile ? 64 : 58;
    let panMode = false;
    const lookTarget = new THREE.Vector3(0, 1.5, -2);
    const desiredTarget = new THREE.Vector3(0, 1.5, -2);
    let selectedId = null;
    let following = false;
    let pausedLoop = false;
    let currentSeason = "Spring";
    let currentDark = false;
    let rafId = null;

    function resetCamera() {
      yaw = 0.62;
      pitch = 0.56;
      dist = isMobile ? 64 : 58;
      following = false;
      desiredTarget.set(0, 1.5, -2);
      if (callbacks.onFollowChange) callbacks.onFollowChange(false);
    }

    function setPanMode(on) { panMode = Boolean(on); }
    function zoomBy(f) { dist = Math.max(10, Math.min(210, dist * f)); }

    function selectCitizen(id, autoFollow = false) {
      selectedId = id;
      if (id == null) following = false;
      else if (autoFollow) following = true;
      const p = id != null ? people.get(id) : null;
      if (callbacks.onSelectCitizen) callbacks.onSelectCitizen(p ? p.data : null, following);
      if (callbacks.onFollowChange) callbacks.onFollowChange(following);
    }
    function setFollow(on) {
      following = Boolean(on && selectedId != null && people.has(selectedId));
      if (callbacks.onFollowChange) callbacks.onFollowChange(following);
    }

    // Pointer input (Orbit / Pan / Pinch / Tap to select)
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
      const dx = ev.clientX - old.clientX;
      const dy = ev.clientY - old.clientY;
      const doPan = panMode || ev.buttons === 2 || ev.shiftKey;
      if (doPan) {
        following = false;
        if (callbacks.onFollowChange) callbacks.onFollowChange(false);
        const panScale = dist * 0.0014;
        const right = new THREE.Vector3(Math.cos(yaw), 0, -Math.sin(yaw));
        const forward = new THREE.Vector3(Math.sin(yaw), 0, Math.cos(yaw));
        desiredTarget.addScaledVector(right, -dx * panScale);
        desiredTarget.addScaledVector(forward, -dy * panScale);
        desiredTarget.x = Math.max(-72, Math.min(72, desiredTarget.x));
        desiredTarget.z = Math.max(-72, Math.min(72, desiredTarget.z));
      } else {
        yaw -= dx * 0.007;
        pitch = Math.max(0.22, Math.min(1.28, pitch + dy * 0.006));
      }
      moved += Math.abs(dx) + Math.abs(dy);
      touches.set(ev.pointerId, ev);
    });
    canvas.addEventListener("pointercancel", ev => touches.delete(ev.pointerId));
    canvas.addEventListener("pointerup", ev => {
      touches.delete(ev.pointerId);
      if (moved > 8 || pinched) return;
      const rect = canvas.getBoundingClientRect();
      const nx = ((ev.clientX - rect.left) / rect.width) * 2 - 1;
      const ny = -((ev.clientY - rect.top) / rect.height) * 2 + 1;
      ray.setFromCamera({ x: nx, y: ny }, camera);
      const hit = [...people.values()].find(p => ray.intersectObject(p.g, true).length);
      selectCitizen(hit ? hit.data.id : null, false);
    });
    canvas.addEventListener("wheel", ev => {
      ev.preventDefault();
      zoomBy(ev.deltaY > 0 ? 1.1 : 0.91);
    }, { passive: false });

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
      currentSeason = t.season;
      currentDark = t.is_night;
      const sky = currentDark ? NIGHT_SKY : (SKY[currentSeason] || SKY.Spring);

      scene.background = new THREE.Color(sky.bg);
      scene.fog.color.setHex(sky.fog);
      scene.fog.density = currentDark ? 0.0065 : currentSeason === "Autumn" ? 0.0052 : 0.0036;
      sun.color.setHex(sky.sun);
      sun.intensity = sky.sunInt;
      hemi.color.setHex(sky.amb);
      hemi.groundColor.setHex(sky.hemiGround);
      hemi.intensity = sky.ambInt;
      plazaLight.intensity = currentDark ? 2.6 : 0;
      windowMat.emissiveIntensity = currentDark ? 1.5 : 0.08;
      stars.visible = currentDark;
      groundMat.color.setHex(currentSeason === "Winter" ? 0xdbe6ef : currentSeason === "Autumn" ? 0x7b8a47 : 0x5ea84f);

      const showWeather = prefs.weather && (currentSeason === "Autumn" || currentSeason === "Winter" || currentSeason === "Spring");
      weather.visible = showWeather;
      window.GenesisStorm?.(scene, t, prefs.weather);
      window.GenesisEvents?.(scene, t, Array.from(people.values(), p => p.data));
      if (currentSeason === "Autumn") { wMat.color.setHex(0x9bc8ff); wMat.size = 0.24; }
      else if (currentSeason === "Winter") { wMat.color.setHex(0xffffff); wMat.size = 0.36; }
      else { wMat.color.setHex(0xfef9c3); wMat.size = 0.24; }

      // Grow cottages dynamically as economy.houses increases
      while (housesBuilt < economyData.houses) {
        const idx = housesBuilt++;
        const h = homeAt(idx);
        const pal = homePalette[idx % homePalette.length];
        makeCottage(h.x, h.z, pal[0], pal[1], 3.9, idx);
      }
      // Grow market stalls as businesses increase
      const targetStalls = Math.min(6, Math.max(2, (communityData?.businesses?.length || 0)));
      while (stallsBuilt < targetStalls) addMarketStall(stallsBuilt++);

      // Build School when unlocked
      if (communityData?.school && !schoolBuilt) {
        schoolBuilt = true;
        buildRealSchool();
        const sl = buildingLabels.find(b => b.id === "school");
        if (sl) { sl.text = "Village School"; sl.pos.y = 9.2; }
        syncBuildingLabels();
      }

      const alive = worldData.citizens.filter(c => c.stage !== "deceased");
      for (const c of alive) {
        let p = people.get(c.id);
        let isNew = false;
        if (!p || p.jobRendered !== (c.job || null)) {
          const prevPos = p ? p.g.position.clone() : null;
          if (p) { scene.remove(p.g); labelEls.get(c.id)?.remove(); labelEls.delete(c.id); }
          p = spawnCitizen(c);
          people.set(c.id, p);
          if (prevPos) p.g.position.copy(prevPos);
          else isNew = true;
        }
        p.data = c;
        const [tx, tz] = placeTarget(c, t.hour);
        p.target.set(tx, 0, tz);
        if (isNew) p.g.position.set(tx, 0, tz);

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
      if (selectedId != null && people.has(selectedId) && callbacks.onSelectCitizen) {
        callbacks.onSelectCitizen(people.get(selectedId).data, following);
      }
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
      weather.visible = prefs.weather && (currentSeason === "Autumn" || currentSeason === "Winter" || currentSeason === "Spring");
    }

    function setActive(active) {
      pausedLoop = !active;
      if (active) {
        resize();
        if (!rafId) rafId = requestAnimationFrame(animate);
      }
    }

    function animate(ms) {
      if (pausedLoop) { rafId = null; return; }
      rafId = requestAnimationFrame(animate);

      // Animate citizens with rich GenesisCharacters motion
      for (const p of people.values()) {
        const way = window.GenesisPath?.next(p);
        const step = p.target.clone();
        if (way) step.set(way[0], 0, way[1]);
        step.sub(p.g.position);
        step.y = 0;
        const dLeft = step.length();
        const walking = dLeft > 0.16;
        const running = walking && (p.g.position.distanceTo(p.target) > 12 || p.data.activity === "explore");
        if (walking) {
          p.g.rotation.y = Math.atan2(step.x, step.z);
          p.g.position.add(step.clampLength(0, running ? 0.11 : 0.065));
        }
        const friend = !walking && p.data.talk_with && people.get(p.data.talk_with);
        if (friend) p.g.rotation.y = Math.atan2(friend.g.position.x - p.g.position.x, friend.g.position.z - p.g.position.z);
        if (window.GenesisCharacters) window.GenesisCharacters.animateFigure(p, ms, walking, running);
      }

      // Animate Windmill, Fountain & Water shimmer
      if (windmillBlades) windmillBlades.rotation.z -= 0.008;
      fountainJet.scale.y = 0.85 + Math.sin(ms / 180) * 0.2;
            lakeWater.position.y = 0.05 + Math.sin(ms / 1100) * 0.025;

      // Selection ring + Follow target
      const selected = selectedId != null ? people.get(selectedId) : null;
      if (selected) {
        selectRing.visible = true;
        selectRing.position.set(selected.g.position.x, 0.14, selected.g.position.z);
        const pulse = 1 + Math.sin(ms / 280) * 0.12;
        selectRing.scale.set(pulse, pulse, 1);
        if (following) desiredTarget.set(selected.g.position.x, 1.5, selected.g.position.z);
      } else {
        selectRing.visible = false;
      }
      lookTarget.lerp(desiredTarget, 0.09);

      if (weather.visible) {
        const pos = weather.geometry.attributes.position;
        const sp = currentSeason === "Autumn" ? 0.36 : currentSeason === "Winter" ? 0.1 : 0.045;
        for (let i = 0; i < pos.count; i++) {
          let y = pos.getY(i) - sp;
          if (y < 0) y = 44;
          pos.setY(i, y);
        }
        pos.needsUpdate = true;
      }

      camera.position.set(
        lookTarget.x + Math.sin(yaw) * Math.cos(pitch) * dist,
        lookTarget.y + Math.sin(pitch) * dist,
        lookTarget.z + Math.cos(yaw) * Math.cos(pitch) * dist
      );
      camera.lookAt(lookTarget);
      window.GenesisPerf?.(renderer, camera, ms);
      renderer.render(scene, camera);

      // LOD projected citizen labels with de-overlapping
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

    return { updateState, selectCitizen, setFollow, setPanMode, zoomBy, resetCamera, setPrefs, setActive };
  }

  return { create, activityDisplay };
})();
