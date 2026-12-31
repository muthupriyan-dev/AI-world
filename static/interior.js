// Look inside a home. Shows the citizens who really are at home (asleep or eating) right now.
(function () {
  let overlay = null, frame = 0, renderer = null, house = 0;

  const el = (tag, style, text) => {
    const node = document.createElement(tag);
    node.style.cssText = style;
    if (text) node.textContent = text;
    return node;
  };
  const buttonStyle = "padding:12px 16px;border:0;border-radius:14px;background:#fff;color:#14281d;font:600 15px system-ui;box-shadow:0 2px 10px #0004";

  function close() {
    cancelAnimationFrame(frame);
    if (renderer) { renderer.dispose(); renderer.forceContextLoss(); renderer = null; }
    overlay?.remove();
    overlay = null;
  }

  async function open(index) {
    close();
    overlay = el("div", "position:fixed;inset:0;z-index:1000;background:#1d1712;display:flex;flex-direction:column");
    const note = el("div", "color:#fff;font:600 15px system-ui;padding:16px", "Loading…");
    const bar = el("div", "display:flex;gap:10px;padding:12px 16px calc(12px + env(safe-area-inset-bottom,0px))");
    const stage = el("div", "flex:1;min-height:0");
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
    if (overlay !== mine) return; // closed while loading

    const houses = Math.max(data.economy?.houses || 1, 1);
    house = ((index % houses) + houses) % houses;
    const family = data.citizens.filter(c => c.death_day == null && (c.id - 1) % houses === house);
    const home = family.filter(c => c.activity === "sleep" || c.activity === "eat");
    const away = family.filter(c => !home.includes(c));
    note.textContent = `House ${house + 1}/${houses} · At home: ${home.map(c => c.name).join(", ") || "nobody"}` +
      (away.length ? ` · Out: ${away.map(c => c.name).join(", ")}` : "");
    if (houses > 1) {
      const nextHouse = el("button", buttonStyle, "Next house →");
      nextHouse.onclick = () => open(house + 1);
      bar.append(nextHouse);
    }

    const scene = new THREE.Scene();
    const add = (w, h, d, colour, x, y, z) => {
      const mesh = new THREE.Mesh(new THREE.BoxGeometry(w, h, d), new THREE.MeshStandardMaterial({ color: colour }));
      mesh.position.set(x, y, z);
      scene.add(mesh);
    };
    add(12, 0.2, 10, 0x8a5f3c, 0, -0.1, 0);                 // floor
    add(12, 4, 0.2, 0xe9dcc0, 0, 2, -5);                    // back wall
    add(0.2, 4, 10, 0xdfd0b2, -6, 2, 0);                    // left wall
    add(2.4, 1.4, 0.1, 0x9fd4f5, 1.5, 2.4, -4.85);          // window
    add(1.4, 2.6, 0.1, 0x6b4125, 4.3, 1.3, -4.85);          // door
    const beds = Math.max(2, Math.min(home.filter(c => c.activity === "sleep").length, 4));
    for (let i = 0; i < beds; i++) {
      const x = -4.6 + i * 1.8;
      add(1.4, 0.45, 2.8, 0x6b4125, x, 0.25, -3.3);
      add(1.3, 0.2, 2.6, i % 2 ? 0xb85c4a : 0x4a78a8, x, 0.55, -3.3);
      add(1, 0.18, 0.5, 0xf5f0e6, x, 0.72, -4.3);
    }
    add(3, 0.15, 1.6, 0x7a4c2c, 1.5, 1, 1);                 // table
    [[0.2, 0.4], [2.8, 0.4], [0.2, 1.6], [2.8, 1.6]].forEach(([x, z]) => add(0.15, 1, 0.15, 0x5a371f, x, 0.5, z));
    [0.7, 2.3].forEach(x => add(0.7, 0.5, 0.7, 0x5a371f, x, 0.25, 2.3));
    add(1.6, 1.1, 1, 0x77736c, -5, 0.55, 1.5);              // stove
    add(0.5, 0.15, 2.4, 0x7a4c2c, -5.65, 2.2, 1.5);         // shelf

    scene.add(new THREE.HemisphereLight(0xfff4e0, 0x40302a, 0.9));
    const sun = new THREE.DirectionalLight(0xffffff, 0.6);
    sun.position.set(4, 8, 6);
    scene.add(sun);

    let slept = 0, ate = 0;
    const figures = home.map(c => {
      const asleep = c.activity === "sleep";
      // eating shows as sitting at the table; sleeping as lying on a bed
      const p = window.GenesisCharacters.createFigure({ ...c, activity: asleep ? "idle" : "study", talk_with: null });
      if (asleep) {
        const i = slept++ % beds;
        p.g.position.set(-4.6 + i * 1.8, 0.85, -2.2);
        p.g.rotation.x = -Math.PI / 2;
      } else {
        const i = ate++;
        p.g.position.set(0.7 + (i % 2) * 1.6, 0, 2.3 + Math.floor(i / 2) * 0.8);
        p.g.rotation.y = Math.PI;
      }
      scene.add(p.g);
      return p;
    });

    renderer = new THREE.WebGLRenderer({ antialias: true });
    renderer.outputEncoding = THREE.sRGBEncoding;
    renderer.setPixelRatio(Math.min(window.devicePixelRatio || 1, 1.5));
    const width = stage.clientWidth || 360, height = stage.clientHeight || 500;
    renderer.setSize(width, height);
    stage.append(renderer.domElement);
    const camera = new THREE.PerspectiveCamera(45, width / height, 0.1, 100);
    const far = Math.max(1, 1.1 * height / width); // step back on tall phone screens
    camera.position.set(5 * far, 7 * far, 10 * far);
    camera.lookAt(-1, 0.8, -1);
    (function draw(ms) {
      frame = requestAnimationFrame(draw);
      figures.forEach(p => window.GenesisCharacters.animateFigure(p, ms || 0, false, false));
      renderer.render(scene, camera);
    })(0);
  }

  window.GenesisInterior = { open, close };
  const enter = el("button", buttonStyle + ";position:fixed;left:16px;bottom:190px;z-index:50;display:none", "🏠 Go inside");
  enter.onclick = () => open(house);
  document.body.append(enter);
  // only offered while the 3D world is on screen
  setInterval(() => {
    enter.style.display = !overlay && performance.now() - (window.GenesisSeen || 0) < 1000 ? "block" : "none";
  }, 500);
})();
