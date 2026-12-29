/* GENESIS — Enhanced Three.js 3D World Module
   Preserves existing Three.js r128 engine & coordinate semantics while adding:
   - Rich daylight / dusk / night lighting with hemisphere fill, soft shadows & starfield
   - Lit cottage & school windows at night, plaza lantern, chimneys, riverbank & timber yard
   - Drag to orbit (yaw + pitch), pinch/wheel/buttons to zoom, tap citizen or label to inspect
   - Smooth Follow Citizen camera mode
   - Projected HTML citizen name labels, activity dots & building labels
   - Seasonal weather particles (Autumn rain, Winter snow, Spring pollen)
   - Android performance mode (capped DPR, paused RAF when hidden, ResizeObserver) */

window.GenesisWorld3D = (function () {
  const SKY = {
    Spring: { bg: 0x8bc9f5, fog: 0x8bc9f5, sun: 0xfff5dc, amb: 0xdff2ff, hemiGround: 0x3b6633, sunInt: 1.05, ambInt: 0.45 },
    Summer: { bg: 0x67b8f7, fog: 0x7ac3f7, sun: 0xfff1c4, amb: 0xe6f4ff, hemiGround: 0x456e2d, sunInt: 1.18, ambInt: 0.48 },
    Autumn: { bg: 0x6f849c, fog: 0x76899e, sun: 0xffd7a8, amb: 0xc9d4e0, hemiGround: 0x5c4b2b, sunInt: 0.72, ambInt: 0.42 },
    Winter: { bg: 0xaec3d8, fog: 0xb8cbdc, sun: 0xeef5ff, amb: 0xdbe8f5, hemiGround: 0x7c8fa1, sunInt: 0.85, ambInt: 0.55 },
  };
  const NIGHT_SKY = { bg: 0x071022, fog: 0x0a162c, sun: 0x8eb3ff, amb: 0x263a66, hemiGround: 0x101c1a, sunInt: 0.28, ambInt: 0.28 };

  const ACTIVITY_META = {
    sleep: { color: "#818cf8", label: "Sleeping" },
    eat: { color: "#f6cd72", label: "Eating" },
    socialize: { color: "#4fd193", label: "Talking" },
    explore: { color: "#4da6ff", label: "Walking" },
    create: { color: "#f472b6", label: "Creating" },
    work: { color: "#fbbf24", label: "Working" },
    study: { color: "#38bdf8", label: "Learning" },
    idle: { color: "#94a3b8", label: "Idle" },
  };

  function activityDisplay(c) {
    if (c.activity === "work" && c.job === "farmer") return { color: "#4fd193", label: "Farming" };
    if (c.activity === "work" && c.job === "builder") return { color: "#f59e0b", label: "Building" };
    if (c.activity === "work" && c.job) return { color: "#fbbf24", label: c.job[0].toUpperCase() + c.job.slice(1) };
    return ACTIVITY_META[c.activity] || ACTIVITY_META.idle;
  }

  function create(container, labelsLayer, callbacks) {
    if (typeof THREE === "undefined") {
      container.innerHTML = `<div class="empty-state" style="margin:2rem"><h3>3D Engine Unavailable</h3><p>Three.js could not be loaded (offline or blocked CDN). You can still inspect every citizen and stat across the dashboard.</p></div>`;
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
    scene.fog = new THREE.FogExp2(0x0a162c, 0.0085);

    const camera = new THREE.PerspectiveCamera(46, 1, 0.5, 420);
    const renderer = new THREE.WebGLRenderer({ antialias: true, powerPreference: isMobile ? "low-power" : "high-performance" });
    renderer.setPixelRatio(Math.min(window.devicePixelRatio || 1, prefs.highQuality ? 2 : 1.25));
    renderer.shadowMap.enabled = prefs.highQuality;
    renderer.shadowMap.type = THREE.PCFSoftShadowMap;
    renderer.outputEncoding = THREE.sRGBEncoding;
    renderer.toneMapping = THREE.ACESFilmicToneMapping;
    renderer.toneMappingExposure = 0.94;
    container.insertBefore(renderer.domElement, container.firstChild);

    // Lights
    const hemi = new THREE.HemisphereLight(0xdff2ff, 0x2c4d26, 0.42);
    const sun = new THREE.DirectionalLight(0xfff5dc, 1.0);
    sun.position.set(28, 42, 20);
    sun.castShadow = prefs.highQuality;
    sun.shadow.mapSize.width = isMobile ? 1024 : 2048;
    sun.shadow.mapSize.height = isMobile ? 1024 : 2048;
    sun.shadow.camera.near = 5;
    sun.shadow.camera.far = 140;
    const d = 42;
    sun.shadow.camera.left = -d;
    sun.shadow.camera.right = d;
    sun.shadow.camera.top = d;
    sun.shadow.camera.bottom = -d;
    sun.shadow.bias = -0.0005;

    const plazaLight = new THREE.PointLight(0xffb85c, 0, 20, 1.6);
    plazaLight.position.set(0, 3.6, 0);
    scene.add(hemi, sun, plazaLight);

    const makeMat = (color, opts = {}) => new THREE.MeshStandardMaterial(Object.assign({ color, roughness: 0.88, metalness: 0.03 }, opts));
    const windowMat = new THREE.MeshStandardMaterial({ color: 0xffe49e, emissive: 0xffb84d, emissiveIntensity: 0.1, roughness: 0.25 });

    function addMesh(geo, mat, x, y, z, parent = scene, cast = false, receive = true) {
      const m = new THREE.Mesh(geo, mat);
      m.position.set(x, y, z);
      m.castShadow = cast;
      m.receiveShadow = receive;
      parent.add(m);
      return m;
    }

    const box = (w, h, d2) => new THREE.BoxGeometry(w, h, d2);

    // Terrain island base + subtle outer apron
    const groundMat = makeMat(0x36692f, { roughness: 0.96 });
    addMesh(box(92, 2.2, 92), groundMat, 0, -1.1, 0, scene, false, true);
    addMesh(box(120, 2.6, 120), makeMat(0x1f362d, { roughness: 1 }), 0, -2.1, 0, scene, false, false);

    // Soft cobblestone roads
    const roadMat = makeMat(0x7c7262, { roughness: 0.95 });
    addMesh(box(90, 0.08, 3.2), roadMat, 0, 0.03, 0);
    addMesh(box(3.2, 0.08, 90), roadMat, 0, 0.04, 0);
    // Road curb accents
    const curbMat = makeMat(0x9a907d, { roughness: 0.9 });
    addMesh(box(90, 0.09, 0.22), curbMat, 0, 0.045, 1.65);
    addMesh(box(90, 0.09, 0.22), curbMat, 0, 0.045, -1.65);

    // River + sandy banks + animated water shimmer
    addMesh(box(17.5, 0.12, 92), makeMat(0xb39f72, { roughness: 0.95 }), -33, -0.02, 0);
    const waterMat = new THREE.MeshStandardMaterial({
      color: 0x2675bd,
      roughness: 0.18,
      metalness: 0.28,
      transparent: true,
      opacity: 0.92,
    });
    const waterMesh = addMesh(box(14, 0.16, 92), waterMat, -33, 0.05, 0, scene, false, true);

    // Wooden footbridge crossing the river
    const woodMat = makeMat(0x705136, { roughness: 0.9 });
    addMesh(box(17, 0.25, 3.8), woodMat, -33, 0.35, 0, scene, true, true);
    for (let x = -40; x <= -26; x += 3.5) {
      addMesh(box(0.24, 1.0, 0.24), woodMat, x, 0.85, 1.75, scene, true);
      addMesh(box(0.24, 1.0, 0.24), woodMat, x, 0.85, -1.75, scene, true);
    }
    addMesh(box(17, 0.18, 0.18), woodMat, -33, 1.25, 1.75);
    addMesh(box(17, 0.18, 0.18), woodMat, -33, 1.25, -1.75);

    // Farm plot with rich soil & golden wheat rows
    addMesh(box(15.5, 0.14, 13.5), makeMat(0x5c4223, { roughness: 0.98 }), 14, 0.06, 12);
    const cropMat = makeMat(0xcfb847, { roughness: 0.85 });
    const crops = [];
    for (let i = 0; i < 7; i++) {
      const cMesh = addMesh(box(13.8, 0.48, 0.42), cropMat, 14, 0.32, 6.8 + i * 1.75, scene, true, true);
      crops.push(cMesh);
    }
    // Timber yard near builder area
    addMesh(box(7.5, 0.12, 6.5), makeMat(0x6e5f4d, { roughness: 0.95 }), -22, 0.05, 8.5);
    for (let i = 0; i < 4; i++) {
      const log = addMesh(new THREE.CylinderGeometry(0.28, 0.28, 3.8, 8), woodMat, -22, 0.35 + (i > 1 ? 0.45 : 0), 7.4 + (i % 2) * 0.7 + (i > 1 ? 0.35 : 0), scene, true);
      log.rotation.z = Math.PI / 2;
    }

    // Community Plaza with concentric stone rings & glowing lantern
    addMesh(new THREE.CylinderGeometry(5.2, 5.5, 0.14, 32), makeMat(0x9e9585, { roughness: 0.9 }), 0, 0.07, 0);
    addMesh(new THREE.CylinderGeometry(3.8, 3.8, 0.17, 32), makeMat(0xb8af9d, { roughness: 0.88 }), 0, 0.085, 0);
    // Central lantern post
    addMesh(new THREE.CylinderGeometry(0.18, 0.28, 0.7, 8), makeMat(0x6e6a61), 0, 0.45, 0, scene, true);
    addMesh(new THREE.CylinderGeometry(0.1, 0.12, 2.8, 8), makeMat(0x2a313b, { metalness: 0.4, roughness: 0.5 }), 0, 2.0, 0, scene, true);
    const lanternGlass = addMesh(new THREE.OctahedronGeometry(0.32, 0), windowMat, 0, 3.55, 0, scene, false, false);

    // Forest trees (varied pine & leafy silhouettes)
    const trunkMat = makeMat(0x5e3f24, { roughness: 0.95 });
    const pineMats = [makeMat(0x245c2f), makeMat(0x2e6e39), makeMat(0x1f4f2b)];
    const leafyMats = [makeMat(0x3a823f), makeMat(0x4b9446)];
    const forestMeshes = [];
    for (let i = 0; i < 66; i++) {
      const x = -22 + (i * 19) % 62;
      const z = (i % 2 ? 1 : -1) * (23 + (i * 7) % 19);
      if (Math.abs(x + 33) < 10.5) continue;
      const hScale = 0.78 + (i % 5) * 0.14;
      const tree = new THREE.Group();
      addMesh(new THREE.CylinderGeometry(0.18 * hScale, 0.3 * hScale, 1.5 * hScale, 7), trunkMat, 0, 0.75 * hScale, 0, tree, true, false);
      if (i % 3 === 0) {
        const lm = leafyMats[i % leafyMats.length];
        addMesh(new THREE.DodecahedronGeometry(1.45 * hScale, 0), lm, 0, 2.25 * hScale, 0, tree, true, false);
        forestMeshes.push({ mesh: tree.children[1], mat: lm });
      } else {
        const pm = pineMats[i % pineMats.length];
        addMesh(new THREE.ConeGeometry(1.4 * hScale, 2.4 * hScale, 7), pm, 0, 2.1 * hScale, 0, tree, true, false);
        addMesh(new THREE.ConeGeometry(1.0 * hScale, 2.0 * hScale, 7), pm, 0, 3.2 * hScale, 0, tree, true, false);
        forestMeshes.push({ mesh: tree.children[1], mat: pm });
      }
      tree.position.set(x, 0, z);
      scene.add(tree);
    }

    // Night Starfield
    const starCount = isMobile ? 400 : 800;
    const starGeo = new THREE.BufferGeometry();
    const starPos = new Float32Array(starCount * 3);
    for (let i = 0; i < starCount; i++) {
      const theta = Math.random() * Math.PI * 2;
      const phi = Math.random() * Math.PI * 0.42;
      const r = 160;
      starPos[i * 3] = Math.sin(phi) * Math.cos(theta) * r;
      starPos[i * 3 + 1] = Math.cos(phi) * r + 15;
      starPos[i * 3 + 2] = Math.sin(phi) * Math.sin(theta) * r;
    }
    starGeo.setAttribute("position", new THREE.BufferAttribute(starPos, 3));
    const stars = new THREE.Points(starGeo, new THREE.PointsMaterial({ color: 0xe6f0ff, size: 1.15, transparent: true, opacity: 0.85 }));
    stars.visible = false;
    scene.add(stars);

    // Weather Particles (Rain / Snow / Spring Blossoms)
    const particleCount = isMobile ? 450 : 950;
    const weatherGeo = new THREE.BufferGeometry();
    const weatherArr = new Float32Array(particleCount * 3);
    for (let i = 0; i < particleCount; i++) {
      weatherArr[i * 3] = Math.random() * 82 - 41;
      weatherArr[i * 3 + 1] = Math.random() * 34;
      weatherArr[i * 3 + 2] = Math.random() * 82 - 41;
    }
    weatherGeo.setAttribute("position", new THREE.BufferAttribute(weatherArr, 3));
    const weatherMat = new THREE.PointsMaterial({ color: 0xaaccff, size: 0.22, transparent: true, opacity: 0.65 });
    const weather = new THREE.Points(weatherGeo, weatherMat);
    weather.visible = false;
    scene.add(weather);

    // Buildings
    function addBuilding(x, z, wallColor, roofColor, size = 3.2, isSchool = false) {
      const g = new THREE.Group();
      const wallH = isSchool ? 2.9 : 2.15;
      // Foundation slab
      addMesh(box(size + 0.36, 0.24, size + 0.36), makeMat(0x6e6a63), 0, 0.12, 0, g, false, true);
      // Walls
      addMesh(box(size, wallH, size), makeMat(wallColor, { roughness: 0.88 }), 0, 0.24 + wallH / 2, 0, g, true, true);
      // Roof
      const roof = addMesh(new THREE.ConeGeometry(size * 0.82, isSchool ? 2.2 : 1.75, 4), makeMat(roofColor, { roughness: 0.78 }), 0, 0.24 + wallH + (isSchool ? 1.05 : 0.82), 0, g, true, true);
      roof.rotation.y = Math.PI / 4;
      // Door
      addMesh(box(isSchool ? 1.15 : 0.68, isSchool ? 1.55 : 1.18, 0.12), makeMat(0x4f3520), 0, 0.24 + (isSchool ? 0.77 : 0.59), size / 2 + 0.04, g, false, true);
      // Chimney for cottages
      if (!isSchool) {
        addMesh(box(0.5, 1.3, 0.5), makeMat(0x6f6860), size * 0.28, wallH + 0.9, -size * 0.22, g, true, false);
      } else {
        // Bell tower spire
        addMesh(box(1.1, 1.2, 1.1), makeMat(wallColor), 0, wallH + 2.3, 0, g, true, false);
        addMesh(new THREE.ConeGeometry(0.95, 1.1, 4), makeMat(roofColor), 0, wallH + 3.4, 0, g, true, false).rotation.y = Math.PI / 4;
      }
      // Glowing windows on front & sides
      const winPositions = isSchool
        ? [[-1.6, 1.65, size / 2 + 0.05], [1.6, 1.65, size / 2 + 0.05], [-size / 2 - 0.05, 1.65, 0], [size / 2 + 0.05, 1.65, 0]]
        : [[-size * 0.3, 1.35, size / 2 + 0.05], [size * 0.3, 1.35, size / 2 + 0.05], [size / 2 + 0.05, 1.35, 0]];
      winPositions.forEach(([wx, wy, wz], idx) => {
        const w = isSchool ? 0.85 : 0.48;
        const side = Math.abs(wx) > size / 2;
        addMesh(box(side ? 0.08 : w, 0.58, side ? w : 0.08), windowMat, wx, wy, wz, g, false, false);
      });
      g.position.set(x, 0, z);
      scene.add(g);
      return g;
    }

    const homeAt = i => ({ x: -6 - (i % 4) * 5.2, z: -7 - Math.floor(i / 4) * 5.2 });
    let housesBuilt = 0;
    let schoolBuilt = false;

    const buildingLabels = [
      { id: "plaza", text: "Community Plaza", pos: new THREE.Vector3(0, 4.4, 0) },
      { id: "farm", text: "Farmlands", pos: new THREE.Vector3(14, 2.0, 12) },
      { id: "river", text: "River Crossing", pos: new THREE.Vector3(-33, 2.3, 0) },
      { id: "timber", text: "Timber Yard", pos: new THREE.Vector3(-22, 2.0, 8.5) },
      { id: "homes", text: "Village Homes", pos: new THREE.Vector3(-8, 4.1, -8) },
    ];
    const buildingLabelEls = new Map();

    function syncBuildingLabels() {
      buildingLabels.forEach(b => {
        if (!buildingLabelEls.has(b.id)) {
          const el = document.createElement("div");
          el.className = "w-building-label";
          el.textContent = b.text;
          labelsLayer.appendChild(el);
          buildingLabelEls.set(b.id, el);
        }
      });
    }
    syncBuildingLabels();

    // Selection ring under selected citizen
    const selectRing = new THREE.Mesh(
      new THREE.RingGeometry(0.68, 0.92, 28),
      new THREE.MeshBasicMaterial({ color: 0x4fd193, side: THREE.DoubleSide, transparent: true, opacity: 0.9 })
    );
    selectRing.rotation.x = -Math.PI / 2;
    selectRing.position.y = 0.09;
    selectRing.visible = false;
    scene.add(selectRing);

    // Citizens
    const people = new Map();
    const labelEls = new Map();

    function makeFigure(c) {
      const g = new THREE.Group();
      const torsoColor = c.gender === "female" ? 0xd95585 : 0x3f7be0;
      addMesh(new THREE.CylinderGeometry(0.28, 0.39, 1.02, 10), makeMat(torsoColor, { roughness: 0.65 }), 0, 1.0, 0, g, true, false);
      addMesh(new THREE.SphereGeometry(0.32, 12, 12), makeMat(0xd49a6a, { roughness: 0.6 }), 0, 1.82, 0, g, true, false);
      // Hair accent
      addMesh(new THREE.SphereGeometry(0.335, 10, 8, 0, Math.PI * 2, 0, Math.PI * 0.56), makeMat(c.gender === "female" ? 0x2f1e18 : 0x241d19), 0, 1.87, 0, g, false, false);
      const legs = [-0.14, 0.14].map(lx =>
        addMesh(box(0.18, 0.52, 0.2), makeMat(0x232a36), lx, 0.26, 0, g, true, false)
      );
      g.userData.citizenId = c.id;
      scene.add(g);

      const labelEl = document.createElement("button");
      labelEl.type = "button";
      labelEl.className = "w-label";
      labelEl.addEventListener("click", (ev) => {
        ev.stopPropagation();
        selectCitizen(c.id, false);
      });
      labelsLayer.appendChild(labelEl);
      labelEls.set(c.id, labelEl);

      return { g, legs, target: new THREE.Vector3(), data: c };
    }

    function placeTarget(c, hour) {
      const spread = (c.id % 5) - 2;
      const home = homeAt((c.id - 1) % Math.max(housesBuilt, 1));
      if (c.activity === "sleep" || c.activity === "eat") return [home.x + spread * 0.55, home.z + 2.5];
      if (c.activity === "work" && c.job === "farmer") return [14 + spread * 2.2, 12 + ((c.id % 3) - 1) * 2.4];
      if (c.activity === "work" && c.job === "builder") return [-22 + spread * 1.1, 8.5 + ((c.id % 3) - 1) * 1.3];
      if (c.activity === "study" && schoolBuilt) return [9.5 + spread * 0.7, -5.8];
      if (c.activity === "explore") return [((c.id * 13 + hour * 7) % 38) - 18, ((c.id * 5 + hour * 11) % 30) - 15];
      return [spread * 1.25, ((c.id % 3) - 1) * 1.25 + 1.5];
    }

    // Camera state
    let yaw = 0.72;
    let pitch = 0.62;
    let dist = isMobile ? 48 : 42;
    const lookTarget = new THREE.Vector3(0, 0.8, 0);
    const desiredTarget = new THREE.Vector3(0, 0.8, 0);
    let selectedId = null;
    let following = false;
    let pausedLoop = false;
    let currentSeason = "Spring";
    let currentDark = false;
    let rafId = null;

    function resetCamera() {
      yaw = 0.72;
      pitch = 0.62;
      dist = isMobile ? 48 : 42;
      following = false;
      desiredTarget.set(0, 0.8, 0);
      if (callbacks.onFollowChange) callbacks.onFollowChange(false);
    }

    function selectCitizen(id, autoFollow = false) {
      selectedId = id;
      if (id == null) following = false;
      else if (autoFollow) following = true;
      const p = id != null ? people.get(id) : null;
      if (callbacks.onSelectCitizen) callbacks.onSelectCitizen(p ? p.data : null, following);
      if (callbacks.onFollowChange) callbacks.onFollowChange(following);
    }

    function setFollow(enabled) {
      following = Boolean(enabled && selectedId != null && people.has(selectedId));
      if (callbacks.onFollowChange) callbacks.onFollowChange(following);
    }

    function zoomBy(factor) {
      dist = Math.max(10, Math.min(92, dist * factor));
    }

    // Pointer controls (orbit yaw + pitch, pinch zoom, tap to select)
    const touches = new Map();
    const ray = new THREE.Raycaster();
    let moved = 0;
    let pinched = false;
    const canvas = renderer.domElement;
    const pointerGap = () => {
      const [a, b] = [...touches.values()];
      return Math.hypot(a.clientX - b.clientX, a.clientY - b.clientY);
    };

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
        const before = pointerGap();
        touches.set(ev.pointerId, ev);
        zoomBy(before / Math.max(pointerGap(), 1));
        return;
      }
      const dx = ev.clientX - old.clientX;
      const dy = ev.clientY - old.clientY;
      yaw -= dx * 0.0075;
      pitch = Math.max(0.24, Math.min(1.32, pitch + dy * 0.0065));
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

    // Resize observer so switching views or rotating Android device stays razor sharp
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
      scene.fog.density = currentDark ? 0.011 : currentSeason === "Autumn" ? 0.010 : 0.0068;
      sun.color.setHex(sky.sun);
      sun.intensity = sky.sunInt;
      hemi.color.setHex(sky.amb);
      hemi.groundColor.setHex(sky.hemiGround);
      hemi.intensity = sky.ambInt;
      plazaLight.intensity = currentDark ? 2.4 : 0;
      windowMat.emissiveIntensity = currentDark ? 1.45 : 0.08;
      stars.visible = currentDark;
      groundMat.color.setHex(currentSeason === "Winter" ? 0xcad6e0 : currentSeason === "Autumn" ? 0x616e3b : 0x437a3b);
      cropMat.color.setHex(currentSeason === "Winter" ? 0x8ea0ab : currentSeason === "Spring" ? 0x7cb84b : 0xcfb847);

      // Update weather particles
      const showWeather = prefs.weather && (currentSeason === "Autumn" || currentSeason === "Winter" || currentSeason === "Spring");
      weather.visible = showWeather;
      if (currentSeason === "Autumn") { weatherMat.color.setHex(0x9bc8ff); weatherMat.size = 0.2; weatherMat.opacity = 0.65; }
      else if (currentSeason === "Winter") { weatherMat.color.setHex(0xffffff); weatherMat.size = 0.32; weatherMat.opacity = 0.8; }
      else if (currentSeason === "Spring") { weatherMat.color.setHex(0xf7ffd6); weatherMat.size = 0.22; weatherMat.opacity = 0.45; }

      while (housesBuilt < economyData.houses) {
        const h = homeAt(housesBuilt++);
        addBuilding(h.x, h.z, 0xe6d4b5, 0xa84b36, 3.2, false);
      }
      if (communityData && communityData.school && !schoolBuilt) {
        addBuilding(9.5, -10.5, 0xf0e8d0, 0x2a5c88, 6.2, true);
        schoolBuilt = true;
        buildingLabels.push({ id: "school", text: "Village School", pos: new THREE.Vector3(9.5, 7.6, -10.5) });
        syncBuildingLabels();
      }

      const alive = worldData.citizens.filter(c => c.stage !== "deceased");
      for (const c of alive) {
        const isNew = !people.has(c.id);
        if (isNew) people.set(c.id, makeFigure(c));
        const p = people.get(c.id);
        p.data = c;
        const [tx, tz] = placeTarget(c, t.hour);
        p.target.set(tx, 0, tz);
        if (isNew) p.g.position.set(tx, 0, tz);
        p.g.scale.setScalar(c.age < 3 ? 0.45 : c.age < 13 ? 0.65 : c.age < 18 ? 0.82 : 1.0);

        const el = labelEls.get(c.id);
        const act = activityDisplay(c);
        el.innerHTML = `${prefs.showActivity ? `<span class="w-dot" style="background:${act.color}"></span>` : ""}<span>${escapeHtml(c.name)}</span>${prefs.showActivity ? `<span style="opacity:.72;font-weight:500">· ${escapeHtml(act.label)}</span>` : ""}`;
        el.classList.toggle("selected", c.id === selectedId);
      }
      for (const [id, p] of people) {
        if (!alive.some(c => c.id === id)) {
          scene.remove(p.g);
          people.delete(id);
          const el = labelEls.get(id);
          if (el) el.remove();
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
    function projectLabel(el, worldPos, show) {
      if (!show) { el.style.display = "none"; return; }
      projVec.copy(worldPos);
      projVec.project(camera);
      if (projVec.z < -1 || projVec.z > 1) { el.style.display = "none"; return; }
      const w = container.clientWidth;
      const h = container.clientHeight;
      const sx = (projVec.x * 0.5 + 0.5) * w;
      const sy = (-projVec.y * 0.5 + 0.5) * h;
      if (sx < -60 || sx > w + 60 || sy < -30 || sy > h + 30) { el.style.display = "none"; return; }
      el.style.display = "inline-flex";
      el.style.transform = `translate(${sx.toFixed(1)}px, ${sy.toFixed(1)}px) translate(-50%, -100%)`;
    }

    function setPrefs(next) {
      prefs = Object.assign({}, prefs, next);
      renderer.setPixelRatio(Math.min(window.devicePixelRatio || 1, prefs.highQuality ? 2 : 1.25));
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

      // Animate citizens smoothly
      for (const p of people.values()) {
        const step = p.target.clone().sub(p.g.position);
        step.y = 0;
        const walking = step.length() > 0.14;
        if (walking) {
          p.g.rotation.y = Math.atan2(step.x, step.z);
          p.g.position.add(step.clampLength(0, 0.065));
        }
        p.legs.forEach((leg, i) => {
          leg.rotation.x = walking ? Math.sin(ms / 120 + i * Math.PI) * 0.62 : 0;
        });
        const a = p.data.activity;
        p.g.rotation.x = !walking && a === "work" ? Math.abs(Math.sin(ms / 320 + p.data.id)) * 0.28 : 0;
        p.g.position.y = !walking && a === "socialize" ? Math.abs(Math.sin(ms / 260 + p.data.id)) * 0.11 : 0;
      }

      // Selection ring + Follow target
      const selected = selectedId != null ? people.get(selectedId) : null;
      if (selected) {
        selectRing.visible = true;
        selectRing.position.x = selected.g.position.x;
        selectRing.position.z = selected.g.position.z;
        const pulse = 1 + Math.sin(ms / 300) * 0.12;
        selectRing.scale.set(pulse, pulse, 1);
        if (following) desiredTarget.set(selected.g.position.x, 1.1, selected.g.position.z);
      } else {
        selectRing.visible = false;
      }
      lookTarget.lerp(desiredTarget, 0.08);

      // Gentle water shimmer & lantern flicker
      waterMat.emissive.setHex(currentDark ? 0x0b2240 : 0x000000);
      waterMesh.position.y = 0.04 + Math.sin(ms / 900) * 0.02;
      if (currentDark) {
        plazaLight.intensity = 2.2 + Math.sin(ms / 240) * 0.25;
        lanternGlass.rotation.y = ms / 1400;
      }

      // Animate weather particles
      if (weather.visible) {
        const pos = weather.geometry.attributes.position;
        const fallSpeed = currentSeason === "Autumn" ? 0.36 : currentSeason === "Winter" ? 0.09 : 0.04;
        const drift = currentSeason === "Autumn" ? 0.06 : 0.025;
        for (let i = 0; i < pos.count; i++) {
          let y = pos.getY(i) - fallSpeed;
          let x = pos.getX(i) + Math.sin(ms / 1500 + i) * drift;
          if (y < 0) y = 34;
          if (x > 41) x = -41;
          pos.setXY(i, x, y);
        }
        pos.needsUpdate = true;
      }

      // Orbit camera position from yaw / pitch / dist
      camera.position.set(
        lookTarget.x + Math.sin(yaw) * Math.cos(pitch) * dist,
        lookTarget.y + Math.sin(pitch) * dist,
        lookTarget.z + Math.cos(yaw) * Math.cos(pitch) * dist
      );
      camera.lookAt(lookTarget);
      renderer.render(scene, camera);

      // Project citizen labels with lightweight screen-space de-overlapping
      const w = container.clientWidth;
      const h = container.clientHeight;
      const projected = [];
      for (const [id, p] of people) {
        const el = labelEls.get(id);
        if (!el) continue;
        if (!prefs.showCitizenLabels) { el.style.display = "none"; continue; }
        const headY = 2.6 * p.g.scale.y;
        projVec.set(p.g.position.x, p.g.position.y + headY, p.g.position.z).project(camera);
        if (projVec.z < -1 || projVec.z > 1) { el.style.display = "none"; continue; }
        const sx = (projVec.x * 0.5 + 0.5) * w;
        const sy = (-projVec.y * 0.5 + 0.5) * h;
        if (sx < -60 || sx > w + 60 || sy < -30 || sy > h + 30) { el.style.display = "none"; continue; }
        projected.push({ el, sx, sy, selected: id === selectedId });
      }
      projected.sort((a, b) => (b.selected ? 1 : 0) - (a.selected ? 1 : 0) || b.sy - a.sy);
      const placed = [];
      for (const item of projected) {
        let y = item.sy;
        for (let tries = 0; tries < 6; tries++) {
          const hit = placed.find(o => Math.abs(o.x - item.sx) < 92 && Math.abs(o.y - y) < 24);
          if (!hit) break;
          y = hit.y - 25;
        }
        placed.push({ x: item.sx, y });
        item.el.style.display = "inline-flex";
        item.el.style.transform = `translate(${item.sx.toFixed(1)}px, ${y.toFixed(1)}px) translate(-50%, -100%)`;
      }
      for (const b of buildingLabels) {
        const el = buildingLabelEls.get(b.id);
        if (el) projectLabel(el, b.pos, prefs.showBuildingLabels);
      }
    }

    rafId = requestAnimationFrame(animate);

    return {
      updateState,
      selectCitizen,
      setFollow,
      zoomBy,
      resetCamera,
      setPrefs,
      setActive,
    };
  }

  return { create, activityDisplay };
})();
