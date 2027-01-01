/* GENESIS — Dynamic Atmospheric Sky Dome, Clouds, IBL Env, Living Particles & Web Audio Soundscape */
(function () {
  const clamp = (v, lo, hi) => Math.max(lo, Math.min(hi, v));
  const lerp = (a, b, t) => a + (b - a) * t;
  const smoothstep = (e0, e1, x) => {
    const t = clamp((x - e0) / (e1 - e0), 0, 1);
    return t * t * (3 - 2 * t);
  };

  // Time-of-day lighting keyframes (hours 0..24)
  const KEYS = [
    { h: 0,  top: 0x061126, hor: 0x102140, sun: 0x8bb4f5, amb: 0x2c446e, gnd: 0x15221e, sunInt: 0.34, ambInt: 0.38, exp: 0.90 },
    { h: 5,  top: 0x0b1c3a, hor: 0x2e3b5c, sun: 0x99b8ec, amb: 0x3b4e74, gnd: 0x1d2b24, sunInt: 0.38, ambInt: 0.40, exp: 0.92 },
    { h: 6.2,top: 0x3d67a0, hor: 0xf4a26e, sun: 0xffb36c, amb: 0xffd7b8, gnd: 0x4b5c34, sunInt: 0.95, ambInt: 0.50, exp: 1.00 },
    { h: 8,  top: 0x4d9ee8, hor: 0xbde0fa, sun: 0xfff1d4, amb: 0xe6f3ff, gnd: 0x4a7335, sunInt: 1.25, ambInt: 0.56, exp: 1.02 },
    { h: 12, top: 0x3b8ee0, hor: 0xb6defc, sun: 0xfff7e6, amb: 0xedf6ff, gnd: 0x4f7d38, sunInt: 1.38, ambInt: 0.60, exp: 1.02 },
    { h: 16.5,top: 0x4c94db, hor: 0xcbe2f5, sun: 0xffebc2, amb: 0xfff1dc, gnd: 0x527536, sunInt: 1.20, ambInt: 0.55, exp: 1.00 },
    { h: 18.2,top: 0x4b5a94, hor: 0xf28b52, sun: 0xff9b54, amb: 0xf7b98f, gnd: 0x47452b, sunInt: 0.92, ambInt: 0.46, exp: 0.98 },
    { h: 19.4,top: 0x16244b, hor: 0x5c3e68, sun: 0x9aaee0, amb: 0x4c4a74, gnd: 0x1f2622, sunInt: 0.42, ambInt: 0.40, exp: 0.94 },
    { h: 21, top: 0x07132b, hor: 0x122447, sun: 0x8db6f5, amb: 0x2e4672, gnd: 0x162420, sunInt: 0.34, ambInt: 0.38, exp: 0.90 },
    { h: 24, top: 0x061126, hor: 0x102140, sun: 0x8bb4f5, amb: 0x2c446e, gnd: 0x15221e, sunInt: 0.34, ambInt: 0.38, exp: 0.90 },
  ];

  const cA = new THREE.Color(), cB = new THREE.Color();
  function sampleSky(hourFloat, season, rainFactor) {
    const h = ((hourFloat % 24) + 24) % 24;
    let k0 = KEYS[0], k1 = KEYS[1];
    for (let i = 0; i < KEYS.length - 1; i++) {
      if (h >= KEYS[i].h && h <= KEYS[i + 1].h) { k0 = KEYS[i]; k1 = KEYS[i + 1]; break; }
    }
    const t = smoothstep(k0.h, k1.h, h);
    const blend = (a, b) => cA.setHex(a).lerp(cB.setHex(b), t).clone();
    const top = blend(k0.top, k1.top);
    const hor = blend(k0.hor, k1.hor);
    const sunCol = blend(k0.sun, k1.sun);
    const ambCol = blend(k0.amb, k1.amb);
    const gndCol = blend(k0.gnd, k1.gnd);

    // Subtle seasonal atmosphere grading
    if (season === "Autumn") {
      hor.lerp(cB.setHex(0xd4c6b2), 0.25);
      top.lerp(cB.setHex(0x6c88a8), 0.2);
    } else if (season === "Winter") {
      hor.lerp(cB.setHex(0xdce6f0), 0.38);
      top.lerp(cB.setHex(0x96adc4), 0.32);
      gndCol.lerp(cB.setHex(0x8a9aa8), 0.45);
    } else if (season === "Summer") {
      top.lerp(cB.setHex(0x287bd4), 0.14);
    }

    // Overcast storm dimming when raining
    if (rainFactor > 0.01) {
      top.lerp(cB.setHex(0x364354), rainFactor * 0.65);
      hor.lerp(cB.setHex(0x657485), rainFactor * 0.65);
      sunCol.lerp(cB.setHex(0xaebbd0), rainFactor * 0.6);
      ambCol.lerp(cB.setHex(0x8391a3), rainFactor * 0.45);
    }

    // Sun orbital arc (east sunrise ~6, zenith ~12, west sunset ~18)
    const dayAngle = ((h - 6) / 12) * Math.PI; // 0 at 6am, PI/2 at noon, PI at 6pm
    const isNight = h < 5.5 || h > 19.2;
    let sunDir;
    if (!isNight) {
      const elev = Math.sin(clamp(dayAngle, 0.08, Math.PI - 0.08));
      sunDir = new THREE.Vector3(Math.cos(dayAngle) * 0.92, elev * 0.92 + 0.10, 0.34).normalize();
    } else {
      // Gentle moonlight arc
      const nightH = h >= 19.2 ? h - 19.2 : h + 4.8;
      const mAngle = (nightH / 10.3) * Math.PI;
      sunDir = new THREE.Vector3(-Math.cos(mAngle) * 0.65, Math.sin(mAngle) * 0.65 + 0.25, -0.35).normalize();
    }
    const nightAmt = clamp(Math.max(smoothstep(18.0, 20.0, h), 1 - smoothstep(4.8, 6.6, h)), 0, 1);

    return {
      top, hor, sunCol, ambCol, gndCol, sunDir, nightAmt,
      sunInt: lerp(k0.sunInt, k1.sunInt, t) * (1 - rainFactor * 0.55),
      ambInt: lerp(k0.ambInt, k1.ambInt, t) * (1 - rainFactor * 0.18),
      exposure: lerp(k0.exp, k1.exp, t),
      fogDensity: lerp(0.0018, 0.0030, nightAmt) + rainFactor * 0.0030 + (season === "Autumn" ? 0.0005 : 0),
    };
  }

  // Soft additive glow sprite (reliable bloom alternative on mobile & desktop WebGL)
  let sharedGlowTex = null;
  function getGlowTexture() {
    if (sharedGlowTex) return sharedGlowTex;
    const size = 64, data = new Uint8Array(size * size * 4);
    for (let y = 0; y < size; y++) for (let x = 0; x < size; x++) {
      const dx = (x + 0.5) / size * 2 - 1, dy = (y + 0.5) / size * 2 - 1;
      const d = Math.hypot(dx, dy);
      const a = Math.pow(clamp(1 - d, 0, 1), 2.4);
      const idx = (y * size + x) * 4;
      data[idx] = data[idx + 1] = data[idx + 2] = 255;
      data[idx + 3] = Math.round(a * 255);
    }
    const t = new THREE.DataTexture(data, size, size, THREE.RGBAFormat);
    t.needsUpdate = true;
    sharedGlowTex = t;
    return t;
  }

  function makeGlowSprite(color, size = 2.4, opacity = 0.65) {
    const mat = new THREE.SpriteMaterial({
      map: getGlowTexture(),
      color,
      transparent: true,
      opacity,
      blending: THREE.AdditiveBlending,
      depthWrite: false,
    });
    const sp = new THREE.Sprite(mat);
    sp.scale.set(size, size, 1);
    return sp;
  }

  function createAtmosphere(scene, renderer, isMobile) {
    // 1. Atmospheric Sky Dome Shader
    const skyUniforms = {
      uTop: { value: new THREE.Color(0x4d9ee8) },
      uHorizon: { value: new THREE.Color(0xbde0fa) },
      uSunDir: { value: new THREE.Vector3(0.45, 0.72, 0.35).normalize() },
      uSunColor: { value: new THREE.Color(0xfff1d4) },
      uNight: { value: 0.0 },
    };
    const skyDome = new THREE.Mesh(
      new THREE.SphereGeometry(420, 32, 20),
      new THREE.ShaderMaterial({
        uniforms: skyUniforms,
        side: THREE.BackSide,
        depthWrite: false,
        vertexShader: `
          varying vec3 vDir;
          void main() {
            vDir = normalize(position);
            gl_Position = projectionMatrix * modelViewMatrix * vec4(position, 1.0);
          }
        `,
        fragmentShader: `
          varying vec3 vDir;
          uniform vec3 uTop;
          uniform vec3 uHorizon;
          uniform vec3 uSunDir;
          uniform vec3 uSunColor;
          uniform float uNight;
          void main() {
            vec3 d = normalize(vDir);
            float h = clamp(d.y, 0.0, 1.0);
            vec3 col = mix(uHorizon, uTop, pow(h, 0.56));
            // Below horizon gently fade to horizon haze
            if (d.y < 0.0) col = mix(uHorizon, uTop * 0.45, clamp(-d.y * 2.5, 0.0, 1.0));
            // Mie scattering sun halo + crisp disc
            float sd = max(dot(d, normalize(uSunDir)), 0.0);
            float halo = pow(sd, 10.0) * mix(0.42, 0.14, uNight);
            float corona = pow(sd, 160.0) * mix(0.9, 0.35, uNight);
            float disc = smoothstep(0.9985, 0.9994, sd) * mix(1.8, 0.95, uNight);
            col += uSunColor * (halo + corona + disc);
            gl_FragColor = vec4(col, 1.0);
          }
        `,
      })
    );
    scene.add(skyDome);

    // 2. Twinkling Starfield
    const starCount = isMobile ? 420 : 900;
    const starPos = new Float32Array(starCount * 3);
    for (let i = 0; i < starCount; i++) {
      const th = Math.random() * Math.PI * 2;
      const ph = Math.random() * Math.PI * 0.44;
      const r = 340;
      starPos[i * 3] = Math.sin(ph) * Math.cos(th) * r;
      starPos[i * 3 + 1] = Math.cos(ph) * r + 15;
      starPos[i * 3 + 2] = Math.sin(ph) * Math.sin(th) * r;
    }
    const starGeo = new THREE.BufferGeometry();
    starGeo.setAttribute("position", new THREE.BufferAttribute(starPos, 3));
    const starMat = new THREE.PointsMaterial({ color: 0xf0f6ff, size: 1.5, transparent: true, opacity: 0, depthWrite: false });
    const stars = new THREE.Points(starGeo, starMat);
    scene.add(stars);

    // 3. Soft Drifting Cloud Clusters
    const cloudMat = new THREE.MeshStandardMaterial({
      color: 0xffffff, roughness: 0.96, metalness: 0.0, transparent: true, opacity: 0.88, depthWrite: false,
    });
    const clouds = [];
    const cloudCount = isMobile ? 10 : 18;
    const puffGeo = new THREE.DodecahedronGeometry(1, 1);
    for (let i = 0; i < cloudCount; i++) {
      const g = new THREE.Group();
      const puffs = 3 + (i % 3);
      for (let j = 0; j < puffs; j++) {
        const m = new THREE.Mesh(puffGeo, cloudMat);
        const s = 4.5 + ((i * 7 + j * 13) % 5) * 1.1;
        m.scale.set(s * 1.45, s * 0.55, s);
        m.position.set((j - puffs * 0.5) * 6.2, (j % 2) * 1.5, ((j * 3) % 4) - 2);
        g.add(m);
      }
      g.position.set(((i * 53) % 300) - 150, 56 + (i % 4) * 7, ((i * 79) % 280) - 140);
      g.userData.speed = 1.6 + (i % 4) * 0.55;
      scene.add(g);
      clouds.push(g);
    }

    // 4. Optional lightweight PMREM environment map updater
    let pmrem = null, envRT = null, envScene = null, envSkyMesh = null, lastEnvHour = -99, lastEnvRain = -1;
    if (THREE.PMREMGenerator && renderer) {
      try {
        pmrem = new THREE.PMREMGenerator(renderer);
        pmrem.compileEquirectangularShader();
        envScene = new THREE.Scene();
        envSkyMesh = new THREE.Mesh(
          new THREE.SphereGeometry(20, 16, 10),
          skyDome.material.clone()
        );
        envScene.add(envSkyMesh);
      } catch (e) {
        pmrem = null;
      }
    }
    function refreshEnv(hourFloat, rainFactor) {
      if (!pmrem) return;
      if (Math.abs(hourFloat - lastEnvHour) < 0.45 && Math.abs(rainFactor - lastEnvRain) < 0.2) return;
      lastEnvHour = hourFloat;
      lastEnvRain = rainFactor;
      const u = envSkyMesh.material.uniforms;
      u.uTop.value.copy(skyUniforms.uTop.value);
      u.uHorizon.value.copy(skyUniforms.uHorizon.value);
      u.uSunDir.value.copy(skyUniforms.uSunDir.value);
      u.uSunColor.value.copy(skyUniforms.uSunColor.value);
      u.uNight.value = skyUniforms.uNight.value;
      const next = pmrem.fromScene(envScene, 0.04);
      scene.environment = next.texture;
      if (envRT) envRT.dispose();
      envRT = next;
    }

    // 5. Chimney Smoke Plumes
    const smokeMat = new THREE.MeshBasicMaterial({ color: 0xe6e8eb, transparent: true, opacity: 0.42, depthWrite: false });
    const smokeGeo = new THREE.DodecahedronGeometry(0.42, 0);
    const smokePuffs = [];
    const chimneySources = [];
    function registerChimney(x, y, z) {
      chimneySources.push([x, y, z]);
      const count = isMobile ? 3 : 5;
      for (let i = 0; i < count; i++) {
        const m = new THREE.Mesh(smokeGeo, smokeMat);
        m.userData = { sx: x, sy: y, sz: z, phase: i / count + Math.random() * 0.2 };
        scene.add(m);
        smokePuffs.push(m);
      }
    }

    // 6. Fountain Arc Droplets (replaces static cone)
    const dropCount = isMobile ? 36 : 72;
    const dropPos = new Float32Array(dropCount * 3);
    const dropMeta = [];
    for (let i = 0; i < dropCount; i++) {
      dropMeta.push({ ang: (i / dropCount) * Math.PI * 2 + Math.random() * 0.2, phase: Math.random(), spd: 0.8 + Math.random() * 0.45, rad: 0.85 + Math.random() * 1.1 });
    }
    const dropGeo = new THREE.BufferGeometry();
    dropGeo.setAttribute("position", new THREE.BufferAttribute(dropPos, 3));
    const dropMat = new THREE.PointsMaterial({ color: 0xd9f2ff, size: 0.28, transparent: true, opacity: 0.82, depthWrite: false });
    const fountainDrops = new THREE.Points(dropGeo, dropMat);
    scene.add(fountainDrops);

    // 7. Soaring Birds (flapping V-wing meshes)
    const birds = [];
    const birdMat = new THREE.MeshBasicMaterial({ color: 0x262a30, side: THREE.DoubleSide });
    const wingGeo = new THREE.BufferGeometry();
    wingGeo.setAttribute("position", new THREE.Float32BufferAttribute([0, 0, -0.25, 0.9, 0.08, 0.1, 0, 0, 0.25], 3));
    for (let i = 0; i < (isMobile ? 5 : 9); i++) {
      const g = new THREE.Group();
      const l = new THREE.Mesh(wingGeo, birdMat);
      const r = new THREE.Mesh(wingGeo, birdMat);
      r.scale.x = -1;
      g.add(l, r);
      g.userData = { l, r, ang: i * 1.3, rad: 28 + (i % 4) * 14, h: 24 + (i % 3) * 6, spd: 0.14 + (i % 3) * 0.04, flap: i * 0.9 };
      scene.add(g);
      birds.push(g);
    }

    // 8. Daytime Butterflies near Plaza/Meadow
    const bflyCount = isMobile ? 10 : 20;
    const bflyPos = new Float32Array(bflyCount * 3);
    const bflyMeta = [];
    for (let i = 0; i < bflyCount; i++) {
      bflyMeta.push({ cx: ((i * 29) % 44) - 22, cz: ((i * 37) % 38) - 19, phase: Math.random() * Math.PI * 2, spd: 0.7 + Math.random() * 0.6 });
    }
    const bflyGeo = new THREE.BufferGeometry();
    bflyGeo.setAttribute("position", new THREE.BufferAttribute(bflyPos, 3));
    const bflyMat = new THREE.PointsMaterial({ color: 0xffe066, size: 0.34, transparent: true, opacity: 0.9 });
    const butterflies = new THREE.Points(bflyGeo, bflyMat);
    scene.add(butterflies);

    // 9. Night Fireflies near Lake, River & Plaza
    const ffCount = isMobile ? 28 : 56;
    const ffPos = new Float32Array(ffCount * 3);
    const ffMeta = [];
    for (let i = 0; i < ffCount; i++) {
      const spot = i % 3;
      const cx = spot === 0 ? -28 + (Math.random() - 0.5) * 32 : spot === 1 ? -46 + (Math.random() - 0.5) * 14 : (Math.random() - 0.5) * 26;
      const cz = spot === 0 ? 48 + (Math.random() - 0.5) * 30 : spot === 1 ? (Math.random() - 0.5) * 80 : (Math.random() - 0.5) * 26;
      ffMeta.push({ cx, cz, y: 0.8 + Math.random() * 2.2, phase: Math.random() * Math.PI * 2 });
    }
    const ffGeo = new THREE.BufferGeometry();
    ffGeo.setAttribute("position", new THREE.BufferAttribute(ffPos, 3));
    const ffMat = new THREE.PointsMaterial({
      color: 0xd9ff66, size: 0.68, map: getGlowTexture(), transparent: true,
      opacity: 0, blending: THREE.AdditiveBlending, depthWrite: false,
    });
    const fireflies = new THREE.Points(ffGeo, ffMat);
    scene.add(fireflies);

    function update(dt, tSec, hourFloat, season, rainFactor) {
      const sky = sampleSky(hourFloat, season, rainFactor);

      skyUniforms.uTop.value.copy(sky.top);
      skyUniforms.uHorizon.value.copy(sky.hor);
      skyUniforms.uSunDir.value.copy(sky.sunDir);
      skyUniforms.uSunColor.value.copy(sky.sunCol);
      skyUniforms.uNight.value = sky.nightAmt;

      // Update stars
      starMat.opacity = clamp((sky.nightAmt - 0.35) / 0.65, 0, 1) * (1 - rainFactor * 0.85) * (0.85 + Math.sin(tSec * 1.4) * 0.15);
      stars.visible = starMat.opacity > 0.02;

      // Drift clouds and tint by sun/rain
      cloudMat.color.copy(sky.hor).lerp(cB.setHex(0xffffff), (1 - sky.nightAmt) * (1 - rainFactor * 0.7) * 0.78);
      cloudMat.opacity = lerp(0.84, 0.42, sky.nightAmt) + rainFactor * 0.12;
      const wind = 1 + rainFactor * 2.2;
      for (const cl of clouds) {
        cl.position.x += cl.userData.speed * wind * dt;
        if (cl.position.x > 160) cl.position.x = -160;
      }

      // Chimney smoke
      for (const m of smokePuffs) {
        const p = (tSec * 0.22 + m.userData.phase) % 1;
        m.position.set(
          m.userData.sx + p * (2.6 + rainFactor * 2.0) + Math.sin(tSec * 1.2 + m.userData.phase * 10) * 0.35,
          m.userData.sy + p * 4.8,
          m.userData.sz + p * 0.9
        );
        const s = 0.55 + p * 1.9;
        m.scale.setScalar(s);
        m.rotation.y += dt * 0.4;
      }
      smokeMat.opacity = lerp(0.32, 0.16, sky.nightAmt) * (1 - rainFactor * 0.35);

      // Fountain arc spray
      const dAttr = fountainDrops.geometry.attributes.position;
      for (let i = 0; i < dropCount; i++) {
        const m = dropMeta[i];
        const age = (tSec * m.spd + m.phase) % 1;
        const r = age * m.rad;
        const y = 2.15 + Math.sin(age * Math.PI) * 1.55 - age * 1.45;
        dAttr.setXYZ(i, Math.cos(m.ang) * r, y, Math.sin(m.ang) * r);
      }
      dAttr.needsUpdate = true;

      // Birds (daytime only, hide in heavy storm)
      const birdVis = sky.nightAmt < 0.55 && rainFactor < 0.65;
      for (const b of birds) {
        b.visible = birdVis;
        if (!birdVis) continue;
        const u = b.userData;
        const a = tSec * u.spd + u.ang;
        b.position.set(Math.cos(a) * u.rad, u.h + Math.sin(a * 2.3) * 1.8, Math.sin(a) * u.rad);
        b.rotation.y = -a;
        const flap = Math.sin(tSec * 7.5 + u.flap) * 0.52;
        u.l.rotation.z = flap;
        u.r.rotation.z = -flap;
      }

      // Butterflies (spring/summer day)
      const showBfly = sky.nightAmt < 0.35 && rainFactor < 0.25 && (season === "Spring" || season === "Summer");
      butterflies.visible = showBfly;
      if (showBfly) {
        const bAttr = butterflies.geometry.attributes.position;
        for (let i = 0; i < bflyCount; i++) {
          const m = bflyMeta[i];
          const a = tSec * m.spd + m.phase;
          bAttr.setXYZ(i, m.cx + Math.cos(a) * 2.4, 1.1 + Math.sin(a * 3.1) * 0.45, m.cz + Math.sin(a * 1.3) * 2.1);
        }
        bAttr.needsUpdate = true;
      }

      // Fireflies (dusk/night)
      const ffAmt = clamp((sky.nightAmt - 0.32) / 0.55, 0, 1) * (1 - rainFactor * 0.85);
      fireflies.visible = ffAmt > 0.02;
      if (fireflies.visible) {
        ffMat.opacity = ffAmt * (0.62 + Math.sin(tSec * 3.2) * 0.25);
        const fAttr = fireflies.geometry.attributes.position;
        for (let i = 0; i < ffCount; i++) {
          const m = ffMeta[i];
          fAttr.setXYZ(i, m.cx + Math.sin(tSec * 0.55 + m.phase) * 1.6, m.y + Math.sin(tSec * 1.1 + m.phase) * 0.45, m.cz + Math.cos(tSec * 0.48 + m.phase) * 1.6);
        }
        fAttr.needsUpdate = true;
      }

      refreshEnv(hourFloat, rainFactor);
      return sky;
    }

    return { update, registerChimney, skyDome, makeGlowSprite };
  }

  // ===== PROCEDURAL WEB AUDIO SOUNDSCAPE (zero external audio files!) =====
  const AudioEngine = (function () {
    let ctx = null, enabled = false, master = null;
    let windGain = null, waterGain = null, rainGain = null;
    let chirpTimer = 0, cricketTimer = 0, lastThunder = 0;

    function createNoiseBuffer(audioCtx) {
      const len = audioCtx.sampleRate * 2;
      const buf = audioCtx.createBuffer(1, len, audioCtx.sampleRate);
      const data = buf.getChannelData(0);
      let b0 = 0, b1 = 0, b2 = 0;
      for (let i = 0; i < len; i++) {
        const w = Math.random() * 2 - 1;
        b0 = 0.997 * b0 + w * 0.029;
        b1 = 0.985 * b1 + w * 0.032;
        b2 = 0.950 * b2 + w * 0.048;
        data[i] = (b0 + b1 + b2 + w * 0.015) * 2.2;
      }
      return buf;
    }

    function ensureInit() {
      if (ctx) return;
      const AC = window.AudioContext || window.webkitAudioContext;
      if (!AC) return;
      ctx = new AC();
      master = ctx.createGain();
      master.gain.value = 0;
      master.connect(ctx.destination);

      const noise = createNoiseBuffer(ctx);

      const makeBed = (type, freq, q) => {
        const src = ctx.createBufferSource();
        src.buffer = noise; src.loop = true;
        const filter = ctx.createBiquadFilter();
        filter.type = type; filter.frequency.value = freq; filter.Q.value = q;
        const g = ctx.createGain(); g.gain.value = 0;
        src.connect(filter); filter.connect(g); g.connect(master);
        src.start();
        return g;
      };

      windGain = makeBed("bandpass", 340, 0.8);
      waterGain = makeBed("bandpass", 620, 0.5);
      rainGain = makeBed("highpass", 1400, 0.6);
    }

    function playChirp() {
      if (!ctx || !enabled) return;
      const now = ctx.currentTime;
      const osc = ctx.createOscillator();
      const g = ctx.createGain();
      const f0 = 2100 + Math.random() * 1400;
      osc.type = "sine";
      osc.frequency.setValueAtTime(f0, now);
      osc.frequency.exponentialRampToValueAtTime(f0 * 1.32, now + 0.07);
      osc.frequency.exponentialRampToValueAtTime(f0 * 0.92, now + 0.14);
      g.gain.setValueAtTime(0.0001, now);
      g.gain.linearRampToValueAtTime(0.032, now + 0.02);
      g.gain.exponentialRampToValueAtTime(0.0001, now + 0.17);
      osc.connect(g); g.connect(master);
      osc.start(now); osc.stop(now + 0.2);
    }

    function playCricket() {
      if (!ctx || !enabled) return;
      const now = ctx.currentTime;
      const osc = ctx.createOscillator();
      const g = ctx.createGain();
      osc.type = "triangle";
      osc.frequency.setValueAtTime(4100 + Math.random() * 350, now);
      g.gain.setValueAtTime(0.0001, now);
      g.gain.linearRampToValueAtTime(0.012, now + 0.01);
      g.gain.exponentialRampToValueAtTime(0.0001, now + 0.06);
      osc.connect(g); g.connect(master);
      osc.start(now); osc.stop(now + 0.07);
    }

    function playThunder() {
      if (!ctx || !enabled) return;
      const now = ctx.currentTime;
      if (now - lastThunder < 6) return;
      lastThunder = now;
      const src = ctx.createBufferSource();
      src.buffer = createNoiseBuffer(ctx);
      const filter = ctx.createBiquadFilter();
      filter.type = "lowpass"; filter.frequency.value = 140;
      const g = ctx.createGain();
      g.gain.setValueAtTime(0.001, now);
      g.gain.linearRampToValueAtTime(0.45, now + 0.18);
      g.gain.exponentialRampToValueAtTime(0.0001, now + 3.2);
      src.connect(filter); filter.connect(g); g.connect(master);
      src.start(now); src.stop(now + 3.4);
    }

    return {
      setEnabled(on) {
        enabled = Boolean(on);
        if (enabled) {
          ensureInit();
          if (ctx?.state === "suspended") ctx.resume().catch(() => {});
        }
        if (master && ctx) master.gain.setTargetAtTime(enabled ? 0.5 : 0, ctx.currentTime, 0.25);
      },
      isEnabled() { return enabled; },
      update(dt, info) {
        if (!ctx || !enabled) return;
        const now = ctx.currentTime;
        const rain = info.rain || 0;
        const night = info.night || 0;
        const waterProx = info.waterProx ?? 0.35;
        windGain.gain.setTargetAtTime(0.06 + rain * 0.14, now, 0.4);
        waterGain.gain.setTargetAtTime(0.04 + waterProx * 0.16, now, 0.35);
        rainGain.gain.setTargetAtTime(rain * 0.22, now, 0.35);

        if (info.thunder) playThunder();

        chirpTimer -= dt;
        if (chirpTimer <= 0 && night < 0.45 && rain < 0.45) {
          playChirp();
          chirpTimer = 1.6 + Math.random() * 4.0;
        }
        cricketTimer -= dt;
        if (cricketTimer <= 0 && night > 0.55 && rain < 0.35) {
          playCricket();
          cricketTimer = 0.18 + Math.random() * 0.85;
        }
      },
    };
  })();

  window.GenesisAtmosphere = { createAtmosphere, sampleSky, makeGlowSprite };
  window.GenesisAudio = AudioEngine;
})();
