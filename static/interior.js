// Look inside a home. Shows textured cozy interior, shadows, warm lantern light,
// orbit drag camera, live sky window, and citizens resting or eating right now.
(function () {
  let overlay = null, frame = 0, renderer = null, house = 0, onUp = null;

  const el = (tag, style, text) => {
    const node = document.createElement(tag);
    node.style.cssText = style;
    if (text) node.textContent = text;
    return node;
  };
  const buttonStyle = "padding:10px 16px;border:0;border-radius:12px;background:#fff;color:#14281d;font:600 14px system-ui;box-shadow:0 2px 10px #0004;cursor:pointer";

  function close() {
    cancelAnimationFrame(frame);
    if (onUp) { window.removeEventListener("pointerup", onUp); onUp = null; }
    if (renderer) { renderer.dispose(); renderer.forceContextLoss(); renderer = null; }
    overlay?.remove();
    overlay = null;
  }

  async function open(index) {
    close();
    overlay = el("div", "position:fixed;inset:0;z-index:1000;background:#1a1510;display:flex;flex-direction:column");
    const note = el("div", "color:#fff;font:600 15px system-ui;padding:14px 18px;background:rgba(20,16,12,.85)", "Loading…");
    const bar = el("div", "display:flex;gap:10px;align-items:center;padding:12px 16px calc(12px + env(safe-area-inset-bottom,0px));background:rgba(20,16,12,.85)");
    const stage = el("div", "flex:1;min-height:0;touch-action:none;cursor:grab");
    overlay.append(note, stage, bar);
    document.body.append(overlay);
    const mine = overlay;
    const back = el("button", buttonStyle, "✕ Close");
    back.onclick = close;
    bar.append(back);

    let data;
    try {
      const get = async url => {
        const response = await fetch(url);
        if (!response.ok) throw new Error("HTTP " + response.status);
        return response.json();
      };
      const [world, economy] = await Promise.all([get("/world"), get("/economy")]);
      data = { ...world, economy };
    } catch (error) {
      note.textContent = "Could not load the house: " + error.message;
      return;
    }
    if (overlay !== mine) return;

    const houses = Math.max(data.economy?.houses || 1, 1);
    house = ((index % houses) + houses) % houses;
    const family = data.citizens.filter(c => c.death_day == null && (c.id - 1) % houses === house);
    const home = family.filter(c => c.activity === "sleep" || c.activity === "eat");
    const away = family.filter(c => !home.includes(c));
    note.textContent = `House ${house + 1}/${houses} · At home: ${home.map(c => c.name).join(", ") || "nobody"}` +
      (away.length ? ` · Out: ${away.map(c => c.name).join(", ")}` : "") + "  (Drag to orbit)";
    if (houses > 1) {
      const nextHouse = el("button", buttonStyle, "Next house →");
      nextHouse.onclick = () => open(house + 1);
      bar.append(nextHouse);
    }

    const scene = new THREE.Scene();
    const isNight = Boolean(data.time?.is_night);
    const tex = window.GenesisTerrain?.createTextures?.(true);
    const woodMat = new THREE.MeshStandardMaterial({ color: 0xffffff, map: tex?.wood?.map || null, bumpMap: tex?.wood?.bumpMap || null, bumpScale: 0.08, roughness: 0.78 });
    const plasterMat = new THREE.MeshStandardMaterial({ color: 0xf4ead5, map: tex?.plaster?.map || null, bumpMap: tex?.plaster?.bumpMap || null, bumpScale: 0.05, roughness: 0.9 });
    const stoneMat = new THREE.MeshStandardMaterial({ color: 0xbcb8af, map: tex?.stone?.map || null, bumpMap: tex?.stone?.bumpMap || null, bumpScale: 0.1, roughness: 0.92 });
    const darkWood = new THREE.MeshStandardMaterial({ color: 0x5c3a21, roughness: 0.75 });
    const skyColor = isNight ? 0x102247 : ((data.time?.hour >= 17 || data.time?.hour <= 7) ? 0xf2a168 : 0x8fd0ff);
    scene.background = new THREE.Color(isNight ? 0x14100d : 0x26201a);

    const add = (w, h, d, matOrColor, x, y, z, cast = true) => {
      const mat = typeof matOrColor === "number" ? new THREE.MeshStandardMaterial({ color: matOrColor, roughness: 0.85 }) : matOrColor;
      const mesh = new THREE.Mesh(new THREE.BoxGeometry(w, h, d), mat);
      mesh.position.set(x, y, z);
      mesh.castShadow = cast;
      mesh.receiveShadow = true;
      scene.add(mesh);
      return mesh;
    };

    // Room shell (plank floor, plastered walls, timber beams)
    add(12.4, 0.25, 10.4, woodMat, 0, -0.125, 0, false);
    add(12.4, 4.4, 0.25, plasterMat, 0, 2.2, -5.1, false);
    add(0.25, 4.4, 10.4, plasterMat, -6.1, 2.2, 0, false);
    // Baseboard trim & ceiling beams
    add(12.2, 0.25, 0.12, darkWood, 0, 0.12, -4.92);
    add(0.12, 0.25, 10.2, darkWood, -5.92, 0.12, 0);
    [-3.5, 0, 3.5].forEach(bx => add(0.22, 0.24, 10.2, darkWood, bx, 4.25, 0, false));

    // Framed window showing time-of-day sky
    add(2.7, 1.7, 0.16, darkWood, 1.6, 2.45, -4.98);
    add(2.3, 1.35, 0.08, new THREE.MeshBasicMaterial({ color: skyColor }), 1.6, 2.45, -4.90, false);
    add(0.08, 1.35, 0.12, darkWood, 1.6, 2.45, -4.87, false);
    add(2.3, 0.08, 0.12, darkWood, 1.6, 2.45, -4.87, false);

    // Front doorway with handle
    add(1.6, 2.85, 0.16, darkWood, 4.4, 1.42, -4.98);
    add(1.35, 2.65, 0.10, 0x7c4a26, 4.4, 1.33, -4.92);

    // Cozy woven rug
    add(4.6, 0.04, 3.2, 0x9b4437, 1.4, 0.02, 1.2, false);
    add(4.1, 0.045, 2.7, 0xc77d4b, 1.4, 0.022, 1.2, false);

    // Beds with headboards, mattresses, pillows & blankets
    const beds = Math.max(2, Math.min(home.filter(c => c.activity === "sleep").length, 4));
    for (let i = 0; i < beds; i++) {
      const x = -4.6 + i * 1.85;
      add(1.48, 0.42, 2.9, darkWood, x, 0.21, -3.2);
      add(1.48, 1.15, 0.16, darkWood, x, 0.62, -4.62);
      add(1.36, 0.22, 2.7, 0xf2ede2, x, 0.52, -3.2);
      add(1.0, 0.18, 0.52, 0xfbf7f0, x, 0.72, -4.2);
      add(1.38, 0.16, 1.75, i % 2 ? 0xae5140 : 0x426f9e, x, 0.66, -2.65);
    }

    // Dining table with tableware & chairs
    add(3.2, 0.14, 1.7, woodMat, 1.5, 1.0, 1.1);
    [[0.15, 0.4], [2.85, 0.4], [0.15, 1.8], [2.85, 1.8]].forEach(([x, z]) => add(0.14, 1.0, 0.14, darkWood, x, 0.5, z));
    // Plates & bowl
    const plateMat = new THREE.MeshStandardMaterial({ color: 0xf8f6f2, roughness: 0.35 });
    [0.75, 2.25].forEach(px => {
      const plate = new THREE.Mesh(new THREE.CylinderGeometry(0.24, 0.18, 0.05, 14), plateMat);
      plate.position.set(px, 1.1, 1.1); scene.add(plate);
    });
    const pot = new THREE.Mesh(new THREE.SphereGeometry(0.22, 12, 10), new THREE.MeshStandardMaterial({ color: 0xc2653b, roughness: 0.65 }));
    pot.scale.y = 0.7; pot.position.set(1.5, 1.2, 1.1); scene.add(pot);
    // Chairs
    [0.7, 2.3].forEach(x => {
      add(0.68, 0.08, 0.65, darkWood, x, 0.52, 2.3);
      add(0.68, 0.65, 0.08, darkWood, x, 0.85, 2.6);
      [[-0.28, -0.26], [0.28, -0.26], [-0.28, 0.26], [0.28, 0.26]].forEach(([dx, dz]) =>
        add(0.08, 0.52, 0.08, darkWood, x + dx, 0.26, 2.3 + dz)
      );
    });

    // Brick hearth stove with glowing embers + chimney pipe + shelves + potted plant
    add(1.7, 1.15, 1.1, stoneMat, -5.05, 0.57, 1.6);
    add(0.9, 0.45, 0.1, new THREE.MeshBasicMaterial({ color: 0xff7b29 }), -4.18, 0.55, 1.6, false);
    add(0.45, 2.9, 0.45, 0x3b3834, -5.15, 2.6, 1.6);
    add(0.45, 0.1, 2.6, darkWood, -5.7, 2.3, 1.6);
    add(0.45, 0.1, 2.6, darkWood, -5.7, 3.0, 1.6);
    // Books on shelf
    [0x2563eb, 0xdc2626, 0x16a34a, 0xd97706].forEach((c, i) => add(0.24, 0.38, 0.16, c, -5.65, 2.55, 0.8 + i * 0.28));
    // Potted plant in corner
    const potBase = new THREE.Mesh(new THREE.CylinderGeometry(0.28, 0.2, 0.48, 10), new THREE.MeshStandardMaterial({ color: 0xb85d38, roughness: 0.85 }));
    potBase.position.set(5.1, 0.24, -3.9); scene.add(potBase);
    const bush = new THREE.Mesh(new THREE.DodecahedronGeometry(0.42, 0), new THREE.MeshStandardMaterial({ color: 0x3f8f45, roughness: 0.8 }));
    bush.position.set(5.1, 0.78, -3.9); scene.add(bush);

    // Warm pendant lantern & hearth glow
    const lampCord = new THREE.Mesh(new THREE.CylinderGeometry(0.025, 0.025, 1.0, 6), darkWood);
    lampCord.position.set(1.5, 3.75, 1.1); scene.add(lampCord);
    const lampBulb = new THREE.Mesh(
      new THREE.SphereGeometry(0.22, 12, 10),
      new THREE.MeshBasicMaterial({ color: 0xffe099 })
    );
    lampBulb.position.set(1.5, 3.2, 1.1); scene.add(lampBulb);
    const warmLight = new THREE.PointLight(0xffcb7a, isNight ? 1.85 : 0.95, 16, 1.4);
    warmLight.position.set(1.5, 3.0, 1.1);
    warmLight.castShadow = true;
    const hearthLight = new THREE.PointLight(0xff8433, 0.75, 9, 1.6);
    hearthLight.position.set(-4.0, 0.9, 1.6);
    const hemi = new THREE.HemisphereLight(isNight ? 0x5c75a8 : 0xfff5e4, 0x3a2b20, isNight ? 0.55 : 0.88);
    const winLight = new THREE.DirectionalLight(skyColor, isNight ? 0.35 : 0.75);
    winLight.position.set(3, 6, -4);
    winLight.castShadow = true;
    scene.add(hemi, warmLight, hearthLight, winLight);

    // Place citizens cleanly ON beds (no floating!) or seated at the table
    let slept = 0, ate = 0;
    const figures = home.map(c => {
      const asleep = c.activity === "sleep";
      const p = window.GenesisCharacters.createFigure({ ...c, activity: asleep ? "idle" : "study", talk_with: null });
      if (asleep) {
        const i = slept++ % beds;
        p.g.position.set(-4.6 + i * 1.85, 0.72, -3.55);
        p.g.rotation.x = -Math.PI / 2;
      } else {
        const i = ate++;
        p.g.position.set(0.7 + (i % 2) * 1.6, 0.12, 2.25 + Math.floor(i / 2) * 0.75);
        p.g.rotation.y = Math.PI;
      }
      scene.add(p.g);
      return p;
    });

    renderer = new THREE.WebGLRenderer({ antialias: true });
    renderer.outputEncoding = THREE.sRGBEncoding;
    renderer.toneMapping = THREE.ACESFilmicToneMapping;
    renderer.toneMappingExposure = isNight ? 0.95 : 1.02;
    renderer.shadowMap.enabled = true;
    renderer.shadowMap.type = THREE.PCFSoftShadowMap;
    renderer.setPixelRatio(Math.min(window.devicePixelRatio || 1, 1.5));
    const width = stage.clientWidth || 360, height = stage.clientHeight || 500;
    renderer.setSize(width, height);
    stage.append(renderer.domElement);

    const camera = new THREE.PerspectiveCamera(44, width / height, 0.1, 100);
    let yaw = 0.42, pitch = 0.56, dist = Math.max(11.5, 11.5 * height / Math.max(width, 1));
    let dragging = false, lx = 0, ly = 0;
    stage.addEventListener("pointerdown", e => { dragging = true; lx = e.clientX; ly = e.clientY; stage.style.cursor = "grabbing"; });
    onUp = () => { dragging = false; stage.style.cursor = "grab"; };
    window.addEventListener("pointerup", onUp);
    stage.addEventListener("pointermove", e => {
      if (!dragging) return;
      yaw = Math.max(-0.5, Math.min(1.4, yaw - (e.clientX - lx) * 0.008));
      pitch = Math.max(0.28, Math.min(1.15, pitch + (e.clientY - ly) * 0.006));
      lx = e.clientX; ly = e.clientY;
    });

    let lastMs = 0;
    (function draw(ms) {
      frame = requestAnimationFrame(draw);
      const dt = Math.min((ms - lastMs) / 1000 || 0.016, 0.1);
      lastMs = ms;
      hearthLight.intensity = 0.68 + Math.sin(ms * 0.009) * 0.14;
      camera.position.set(
        Math.sin(yaw) * Math.cos(pitch) * dist,
        1.1 + Math.sin(pitch) * dist,
        Math.cos(yaw) * Math.cos(pitch) * dist
      );
      camera.lookAt(-0.6, 1.1, -0.8);
      figures.forEach(p => window.GenesisCharacters.animateFigure(p, ms || 0, false, false, dt));
      renderer.render(scene, camera);
    })(0);
  }

  window.GenesisInterior = { open, close };
  const enter = el("button", buttonStyle + ";position:fixed;left:16px;bottom:190px;z-index:50;display:none", "🏠 Go inside");
  enter.onclick = () => open(house);
  document.body.append(enter);
  setInterval(() => {
    enter.style.display = !overlay && performance.now() - (window.GenesisSeen || 0) < 1000 ? "block" : "none";
  }, 500);
})();
