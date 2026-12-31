// Festivals and birthdays, worked out from the sim date and citizens' birth days.
(function () {
  function today(time, citizens) {
    const day = (time.year - 1) * 365 + time.day - 1;
    const events = [];
    if (time.day === 1) events.push("🎆 New Year");
    if (time.day >= 14 && time.day <= 16) events.push("🌾 Pongal");
    citizens.forEach(c => {
      const age = (day - c.birth_day) / 365;
      if (c.death_day == null && age > 0 && Number.isInteger(age)) events.push(`🎂 ${c.name} turns ${age}`);
    });
    return events;
  }

  let decor, banner, last = 0;
  window.GenesisEvents = function (scene, time, citizens) {
    const events = today(time, citizens);
    if (!decor) {
      // flags on strings around the fountain plaza
      decor = new THREE.Group();
      const colours = [0xe63946, 0xffb703, 0x2a9d8f, 0x8338ec];
      const flag = new THREE.ConeGeometry(0.35, 0.7, 3);
      const paints = colours.map(color => new THREE.MeshBasicMaterial({ color }));
      for (let i = 0; i < 48; i++) {
        const a = (i / 48) * Math.PI * 2;
        const piece = new THREE.Mesh(flag, paints[i % 4]);
        piece.position.set(Math.cos(a) * 7.2, 3 - Math.abs(Math.sin(a * 4)) * 0.6, Math.sin(a) * 7.2);
        piece.rotation.x = Math.PI;
        decor.add(piece);
      }
      scene.add(decor);
      banner = document.createElement("div");
      banner.style.cssText = "position:fixed;left:50%;transform:translateX(-50%);bottom:250px;z-index:40;max-width:90vw;" +
        "padding:10px 16px;border-radius:14px;background:#fff8e1;color:#5a3d00;font:600 14px system-ui;box-shadow:0 2px 10px #0004";
      document.body.append(banner);
      // the banner is only for the 3D view
      setInterval(() => { banner.style.display = banner.textContent && performance.now() - last < 1000 ? "block" : "none"; }, 500);
    }
    last = performance.now();
    decor.visible = events.length > 0;
    banner.textContent = events.join(" · ");
  };
  window.GenesisEvents.today = today;
})();
