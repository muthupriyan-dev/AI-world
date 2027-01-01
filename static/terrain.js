/* GENESIS — Procedural Heightmap Terrain, PBR Surface Textures & GLSL Water Shader */
(function () {
  const clamp = (v, lo, hi) => Math.max(lo, Math.min(hi, v));
  const smoothstep = (e0, e1, x) => {
    const t = clamp((x - e0) / (e1 - e0), 0, 1);
    return t * t * (3 - 2 * t);
  };
  const lerp = (a, b, t) => a + (b - a) * t;

  // Single source of truth for the winding river centerline
  function riverX(z) {
    return -48 + Math.sin(z / 17) * 4.2 + Math.cos(z / 37) * 1.4;
  }

  // Smooth deterministic pseudo-random noise for natural hills & biome tint
  function hash2(ix, iz) {
    const n = Math.sin(ix * 127.1 + iz * 311.7) * 43758.5453123;
    return n - Math.floor(n);
  }
  function vnoise(x, z) {
    const ix = Math.floor(x), iz = Math.floor(z);
    const fx = x - ix, fz = z - iz;
    const ux = fx * fx * (3 - 2 * fx), uz = fz * fz * (3 - 2 * fz);
    const a = hash2(ix, iz), b = hash2(ix + 1, iz);
    const c = hash2(ix, iz + 1), d = hash2(ix + 1, iz + 1);
    return lerp(lerp(a, b, ux), lerp(c, d, ux), uz);
  }
  function fbm(x, z) {
    return vnoise(x, z) * 0.55 + vnoise(x * 2.07 + 13.1, z * 2.07 - 7.3) * 0.3 + vnoise(x * 4.13 - 5.2, z * 4.13 + 19.4) * 0.15;
  }

  // Water surface level
  const WATER_Y = -0.02;

  // Continuous terrain elevation (flat playable town core, carved river/lake, beach, rolling hills)
  function heightAt(x, z) {
    // River channel carving (keep playable bridges spanning cleanly above water)
    const rx = riverX(z);
    const rDist = Math.abs(x - rx);
    const riverCarve = (1 - smoothstep(4.6, 9.6, rDist)) * (1 - smoothstep(104, 118, z));

    // Lake basin around (-28, 48)
    const lDist = Math.hypot(x + 28, z - 48);
    const lakeCarve = 1 - smoothstep(14.5, 22.0, lDist);

    // Coastal beach slope southwards into sea (sea at z > 106)
    const beachMask = smoothstep(88, 114, z);

    // Rolling perimeter hills outside town plateau
    const coreDist = Math.max(Math.abs(x) / 68, Math.abs(z + 8) / 72);
    let hillMask = smoothstep(0.95, 1.48, coreDist);
    // Keep southern beach/sea flat & hill-town pocket softly leveled
    hillMask *= 1 - smoothstep(68, 92, z);
    // Keep river valley carved through hills too
    hillMask *= smoothstep(6.0, 18.0, rDist);
    // Flatten pocket where calcata.glb hill town sits (92, -92)
    const townPocket = 1 - smoothstep(16, 36, Math.hypot(x - 92, z + 92));
    hillMask *= (1 - townPocket * 0.85);

    const n = fbm(x * 0.028 + 3.1, z * 0.028 - 4.7);
    const ridge = Math.pow(n, 1.35) * 20.0 + Math.sin(x * 0.045) * Math.cos(z * 0.04) * 2.5;
    let h = hillMask * Math.max(0, ridge);

    // Subtle micro-undulation outside village structures for organic feel
    const microMask = smoothstep(0.55, 1.0, coreDist) * (1 - beachMask);
    h += microMask * (vnoise(x * 0.08, z * 0.08) - 0.5) * 0.55;

    // Carve water basins
    h = lerp(h, -1.45, riverCarve);
    h = lerp(h, -1.65, lakeCarve);
    h = lerp(h, lerp(0.24, -1.8, smoothstep(98, 122, z)), beachMask);

    // Protect flat bridge landings at z=0, -62, 62 only outside river channel
    return h;
  }

  // Approximate terrain normal for slope shading
  function normalAt(x, z) {
    const e = 0.7;
    const hL = heightAt(x - e, z), hR = heightAt(x + e, z);
    const hD = heightAt(x, z - e), hU = heightAt(x, z + e);
    const nx = hL - hR, ny = 2 * e, nz = hD - hU;
    const len = Math.hypot(nx, ny, nz) || 1;
    return [nx / len, ny / len, nz / len];
  }

  // Build crisp tileable PBR DataTextures (no canvas context loss on mobile GPUs)
  function makeDataTex(data, size, repeat, isColor) {
    const t = new THREE.DataTexture(data, size, size, THREE.RGBAFormat);
    t.wrapS = t.wrapT = THREE.RepeatWrapping;
    t.repeat.set(repeat[0], repeat[1]);
    t.encoding = isColor ? THREE.sRGBEncoding : THREE.LinearEncoding;
    t.magFilter = THREE.LinearFilter;
    t.minFilter = THREE.LinearMipmapLinearFilter;
    t.generateMipmaps = true;
    t.anisotropy = 4;
    t.needsUpdate = true;
    return t;
  }

  function makeNoisePBR(opts) {
    const size = opts.size || 256;
    const color = new Uint8Array(size * size * 4);
    const bump = new Uint8Array(size * size * 4);
    const rough = new Uint8Array(size * size * 4);
    const base = opts.base;
    const accent = opts.accent;
    const dark = opts.dark;
    const freq = opts.freq || 8;
    const rMin = opts.roughMin ?? 0.65, rMax = opts.roughMax ?? 0.96;

    // Periodic hash for seamless tiling
    const phash = (ix, iy) => {
      const x = ((ix % freq) + freq) % freq;
      const y = ((iy % freq) + freq) % freq;
      return hash2(x + (opts.seed || 0) * 17.3, y + (opts.seed || 0) * 31.7);
    };
    const pnoise = (u, v, scale) => {
      const f = freq * scale;
      const x = u * f, y = v * f;
      const ix = Math.floor(x), iy = Math.floor(y);
      const fx = x - ix, fy = y - iy;
      const ux = fx * fx * (3 - 2 * fx), uy = fy * fy * (3 - 2 * fy);
      const q = (a, b) => hash2(((a % f) + f) % f + (opts.seed || 0) * 13.7, ((b % f) + f) % f + (opts.seed || 0) * 29.1);
      return lerp(lerp(q(ix, iy), q(ix + 1, iy), ux), lerp(q(ix, iy + 1), q(ix + 1, iy + 1), ux), uy);
    };

    for (let y = 0; y < size; y++) {
      const v = y / size;
      for (let x = 0; x < size; x++) {
        const u = x / size;
        const n1 = pnoise(u, v, 1);
        const n2 = pnoise(u, v, 2);
        const n3 = pnoise(u, v, 4);
        const n4 = phash(Math.floor(u * freq * 8), Math.floor(v * freq * 8));
        let h = n1 * 0.45 + n2 * 0.28 + n3 * 0.17 + n4 * 0.1;

        let r = base[0], g = base[1], b = base[2];
        if (opts.pattern === "cobble") {
          const rows = 8, cols = 6;
          const ry = v * rows, row = Math.floor(ry);
          const rx = u * cols + (row % 2) * 0.5, col = Math.floor(rx);
          const fx = rx - col, fy = ry - row;
          const edge = Math.min(fx, 1 - fx, fy, 1 - fy);
          const mortar = 1 - smoothstep(0.05, 0.14, edge);
          const stoneShade = 0.85 + hash2(col % cols, row % rows) * 0.28;
          r = lerp(base[0] * stoneShade, dark[0], mortar);
          g = lerp(base[1] * stoneShade, dark[1], mortar);
          b = lerp(base[2] * stoneShade, dark[2], mortar);
          h = lerp(0.55 + n2 * 0.35, 0.1, mortar);
        } else if (opts.pattern === "wood") {
          const plank = Math.floor(v * 6);
          const seam = 1 - smoothstep(0.0, 0.05, Math.min((v * 6) % 1, 1 - ((v * 6) % 1)));
          const grain = Math.sin((u * 3 + n1 * 2.5 + plank * 1.7) * Math.PI * 2) * 0.5 + 0.5;
          const t = grain * 0.4 + n2 * 0.3;
          r = lerp(base[0], accent[0], t) * (1 - seam * 0.42);
          g = lerp(base[1], accent[1], t) * (1 - seam * 0.42);
          b = lerp(base[2], accent[2], t) * (1 - seam * 0.42);
          h = lerp(0.35 + grain * 0.5, 0.08, seam);
        } else if (opts.pattern === "tile") {
          const rows = 8, cols = 10;
          const ry = v * rows, fy = ry % 1;
          const rx = u * cols + (Math.floor(ry) % 2) * 0.5, fx = rx % 1;
          const arc = Math.abs(fx - 0.5) * 2;
          const lip = smoothstep(0.82, 0.98, fy);
          const shade = 0.88 + hash2(Math.floor(rx) % cols, Math.floor(ry) % rows) * 0.22;
          r = lerp(base[0] * shade, dark[0], lip * 0.65);
          g = lerp(base[1] * shade, dark[1], lip * 0.65);
          b = lerp(base[2] * shade, dark[2], lip * 0.65);
          h = (1 - arc * 0.45) * (0.4 + fy * 0.55) * (1 - lip * 0.45);
        } else {
          // Organic grass / plaster / soil
          r = lerp(lerp(dark[0], base[0], smoothstep(0.25, 0.6, h)), accent[0], smoothstep(0.58, 0.85, h));
          g = lerp(lerp(dark[1], base[1], smoothstep(0.25, 0.6, h)), accent[1], smoothstep(0.58, 0.85, h));
          b = lerp(lerp(dark[2], base[2], smoothstep(0.25, 0.6, h)), accent[2], smoothstep(0.58, 0.85, h));
        }

        const idx = (y * size + x) * 4;
        color[idx] = clamp(Math.round(r), 0, 255);
        color[idx + 1] = clamp(Math.round(g), 0, 255);
        color[idx + 2] = clamp(Math.round(b), 0, 255);
        color[idx + 3] = 255;

        const bv = clamp(Math.round(h * 255), 0, 255);
        bump[idx] = bump[idx + 1] = bump[idx + 2] = bv;
        bump[idx + 3] = 255;

        const rv = clamp(Math.round(lerp(rMin, rMax, 1 - h * 0.55) * 255), 0, 255);
        rough[idx] = rough[idx + 1] = rough[idx + 2] = rv;
        rough[idx + 3] = 255;
      }
    }

    const rep = opts.repeat || [1, 1];
    return {
      map: makeDataTex(color, size, rep, true),
      bumpMap: makeDataTex(bump, size, rep, false),
      roughnessMap: makeDataTex(rough, size, rep, false),
    };
  }

  let sharedTextures = null;
  function createTextures() {
    if (sharedTextures) return sharedTextures;
    sharedTextures = {
      grass: makeNoisePBR({
        size: 256, seed: 1, freq: 6, repeat: [26, 26],
        base: [108, 152, 74], dark: [78, 118, 52], accent: [134, 174, 86],
        roughMin: 0.78, roughMax: 0.98,
      }),
      cobble: makeNoisePBR({
        size: 256, seed: 2, freq: 6, repeat: [18, 2], pattern: "cobble",
        base: [184, 170, 145], dark: [108, 98, 82], accent: [204, 192, 168],
        roughMin: 0.65, roughMax: 0.94,
      }),
      wood: makeNoisePBR({
        size: 128, seed: 3, freq: 4, repeat: [2, 2], pattern: "wood",
        base: [132, 92, 58], dark: [74, 48, 28], accent: [158, 114, 72],
        roughMin: 0.68, roughMax: 0.92,
      }),
      plaster: makeNoisePBR({
        size: 128, seed: 4, freq: 6, repeat: [2, 1],
        base: [242, 234, 218], dark: [218, 208, 190], accent: [250, 244, 234],
        roughMin: 0.78, roughMax: 0.95,
      }),
      roof: makeNoisePBR({
        size: 128, seed: 5, freq: 6, repeat: [3, 2], pattern: "tile",
        base: [186, 86, 58], dark: [110, 44, 28], accent: [212, 108, 72],
        roughMin: 0.58, roughMax: 0.86,
      }),
      stone: makeNoisePBR({
        size: 128, seed: 6, freq: 6, repeat: [2, 2], pattern: "cobble",
        base: [176, 178, 175], dark: [112, 115, 112], accent: [202, 204, 200],
        roughMin: 0.72, roughMax: 0.96,
      }),
    };
    if (!fresh) sharedTextures = bundle;
    return bundle;
  }

  // Build vertex-colored heightmap terrain mesh
  function buildTerrain(scene, textures, isMobile) {
    const W = 280, D = 290;
    const segs = isMobile ? 96 : 140;
    const geo = new THREE.PlaneGeometry(W, D, segs, segs);
    geo.rotateX(-Math.PI / 2);

    const pos = geo.attributes.position;
    const colors = new Float32Array(pos.count * 3);
    const c = new THREE.Color();
    const grassA = new THREE.Color(0xffffff);
    const grassB = new THREE.Color(0xdbe8b8);
    const sand = new THREE.Color(0xe6cf9a);
    const wetSand = new THREE.Color(0x9a865f);
    const rock = new THREE.Color(0x8e8d84);
    const forestFloor = new THREE.Color(0xb8cca4);

    for (let i = 0; i < pos.count; i++) {
      const x = pos.getX(i), z = pos.getZ(i);
      const y = heightAt(x, z);
      pos.setY(i, y);

      const n = fbm(x * 0.055 + 11.3, z * 0.055 - 8.1);
      c.copy(grassA).lerp(grassB, smoothstep(0.35, 0.78, n));

      // Subtle forest floor tint near outskirts
      const edge = smoothstep(58, 95, Math.hypot(x, z));
      c.lerp(forestFloor, edge * 0.45);

      // Riverbank, lake shore & beach sand blending
      const sandLine = smoothstep(0.65, -0.05, y);
      c.lerp(sand, sandLine * 0.9);
      const beachLine = smoothstep(87, 98, z);
      c.lerp(sand, beachLine * 0.95);
      // Darker wet shore band
      const wetLine = smoothstep(0.18, -0.45, y);
      c.lerp(wetSand, wetLine * 0.85);

      // Rocky mountain faces on high/steep hills
      const norm = normalAt(x, z);
      const steep = smoothstep(0.95, 0.80, norm[1]);
      const high = smoothstep(5.5, 14.0, y);
      c.lerp(rock, Math.max(steep * 0.85, high * 0.65));

      colors[i * 3] = c.r;
      colors[i * 3 + 1] = c.g;
      colors[i * 3 + 2] = c.b;
    }

    geo.setAttribute("color", new THREE.BufferAttribute(colors, 3));
    geo.computeVertexNormals();

    const mat = new THREE.MeshStandardMaterial({
      color: 0xffffff,
      vertexColors: true,
      map: textures.grass.map,
      bumpMap: textures.grass.bumpMap,
      bumpScale: 0.14,
      roughnessMap: textures.grass.roughnessMap,
      roughness: 0.92,
      metalness: 0.02,
    });

    const mesh = new THREE.Mesh(geo, mat);
    mesh.receiveShadow = true;
    mesh.name = "genesis-terrain";
    scene.add(mesh);

    // Skirt rim around world edge so terrain never looks like a floating paper sheet
    const skirtMat = new THREE.MeshStandardMaterial({ color: 0x5c5346, roughness: 0.98 });
    const skirt = new THREE.Mesh(new THREE.BoxGeometry(W + 2, 10, D + 2), skirtMat);
    skirt.position.set(0, -6.9, 0);
    scene.add(skirt);

    return { mesh, mat };
  }

  // Build smooth curved ribbon geometry following riverX(z)
  function buildRiverGeometry() {
    const zMin = -134, zMax = 114, steps = 96, halfW = 7.4;
    const verts = [], uvs = [], edges = [], idx = [];
    for (let i = 0; i <= steps; i++) {
      const t = i / steps;
      const z = lerp(zMin, zMax, t);
      const cx = riverX(z);
      verts.push(cx - halfW, 0, z, cx + halfW, 0, z);
      uvs.push(0, t * 18, 1, t * 18);
      edges.push(1.0, 1.0); // edge factor computed via vUv.x in fragment
      if (i < steps) {
        const a = i * 2;
        idx.push(a, a + 2, a + 1, a + 1, a + 2, a + 3);
      }
    }
    const g = new THREE.BufferGeometry();
    g.setAttribute("position", new THREE.Float32BufferAttribute(verts, 3));
    g.setAttribute("uv", new THREE.Float32BufferAttribute(uvs, 2));
    g.setAttribute("aEdge", new THREE.Float32BufferAttribute(edges, 1));
    g.setIndex(idx);
    g.computeVertexNormals();
    return g;
  }

  // Custom GLSL water shader with Fresnel reflection, animated wave ripples, flow, foam & rain rings
  function createWaterMaterial(options) {
    const isRiver = Boolean(options?.river);
    const isCircular = Boolean(options?.circular);
    const flowSpeed = options?.flowSpeed ?? (isRiver ? 0.55 : 0.16);
    const uniforms = {
      uTime: { value: 0 },
      uSunDir: { value: new THREE.Vector3(0.45, 0.72, 0.35).normalize() },
      uSunColor: { value: new THREE.Color(0xfff4d6) },
      uSkyTop: { value: new THREE.Color(0x5da9e9) },
      uSkyHorizon: { value: new THREE.Color(0xd0e9fc) },
      uDeepColor: { value: new THREE.Color(options?.deepColor ?? 0x165e7d) },
      uShallowColor: { value: new THREE.Color(options?.shallowColor ?? 0x35a8b8) },
      uFogColor: { value: new THREE.Color(0xaadbf9) },
      uFogDensity: { value: 0.0038 },
      uRain: { value: 0.0 },
      uFlowSpeed: { value: flowSpeed },
      uRiver: { value: isRiver ? 1.0 : 0.0 },
      uCircular: { value: isCircular ? 1.0 : 0.0 },
    };

    const mat = new THREE.ShaderMaterial({
      uniforms,
      transparent: true,
      depthWrite: false,
      vertexShader: `
        varying vec3 vWorldPos;
        varying vec2 vUv;
        uniform float uTime;
        uniform float uFlowSpeed;
        void main() {
          vUv = uv;
          vec4 wp = modelMatrix * vec4(position, 1.0);
          float w = sin(wp.x * 0.45 + uTime * 1.4) * cos(wp.z * 0.38 - uTime * 1.1) * 0.045;
          w += sin((wp.x + wp.z) * 0.9 + uTime * 2.1) * 0.02;
          wp.y += w;
          vWorldPos = wp.xyz;
          gl_Position = projectionMatrix * viewMatrix * wp;
        }
      `,
      fragmentShader: `
        varying vec3 vWorldPos;
        varying vec2 vUv;
        uniform float uTime;
        uniform vec3 uSunDir;
        uniform vec3 uSunColor;
        uniform vec3 uSkyTop;
        uniform vec3 uSkyHorizon;
        uniform vec3 uDeepColor;
        uniform vec3 uShallowColor;
        uniform vec3 uFogColor;
        uniform float uFogDensity;
        uniform float uRain;
        uniform float uFlowSpeed;
        uniform float uRiver;
        uniform float uCircular;

        float wave(vec2 p, float t) {
          float a = sin(p.x * 1.7 + t * 1.8) * cos(p.y * 1.4 - t * 1.4);
          float b = sin(p.x * 3.1 - p.y * 2.7 + t * 2.6) * 0.5;
          float c = sin((p.x - p.y) * 5.2 - t * 3.2) * 0.22;
          return (a + b + c) * 0.55;
        }

        // Animated raindrop ripple rings
        float rainRings(vec2 p, float t) {
          vec2 cell = floor(p * 0.55);
          vec2 f = fract(p * 0.55) - 0.5;
          float h = fract(sin(dot(cell, vec2(127.1, 311.7))) * 43758.5453);
          float age = fract(t * 0.85 + h);
          float d = length(f);
          float ring = smoothstep(0.06, 0.0, abs(d - age * 0.44)) * (1.0 - age);
          return ring;
        }

        void main() {
          vec2 p = vWorldPos.xz * 0.35;
          vec2 flow = uRiver > 0.5 ? vec2(0.0, -uTime * uFlowSpeed * 1.4) : vec2(uTime * uFlowSpeed * 0.28, -uTime * uFlowSpeed * 0.22);
          float e = 0.08;
          float h0 = wave(p + flow, uTime);
          float hx = wave(p + flow + vec2(e, 0.0), uTime);
          float hz = wave(p + flow + vec2(0.0, e), uTime);
          vec3 N = normalize(vec3((h0 - hx) * 1.65, 1.0, (h0 - hz) * 1.65));

          vec3 V = normalize(cameraPosition - vWorldPos);
          float ndv = clamp(dot(N, V), 0.0, 1.0);
          float fresnel = 0.06 + 0.94 * pow(1.0 - ndv, 4.2);

          // Sky reflection gradient
          vec3 R = reflect(-V, N);
          vec3 skyRefl = mix(uSkyHorizon, uSkyTop, clamp(R.y * 1.6, 0.0, 1.0));

          // Sun specular glint
          vec3 H = normalize(uSunDir + V);
          float spec = pow(max(dot(N, H), 0.0), 110.0) * max(uSunDir.y * 1.8, 0.0);
          float broadSpec = pow(max(dot(N, H), 0.0), 18.0) * 0.16 * max(uSunDir.y, 0.0);

          // Shoreline edge factor (river banks or circular lake)
          float bank = 0.0;
          if (uRiver > 0.5) {
            bank = max(smoothstep(0.18, 0.02, vUv.x), smoothstep(0.82, 0.98, vUv.x));
          } else if (uCircular > 0.5) {
            float rad = length(vUv - 0.5) * 2.0;
            bank = smoothstep(0.76, 0.98, rad);
          } else {
            bank = smoothstep(0.22, 0.02, vUv.y);
          }

          vec3 baseCol = mix(uDeepColor, uShallowColor, clamp(bank * 0.85 + (0.28 + h0 * 0.18), 0.0, 1.0));
          // Subtle caustics shimmer in shallows
          float caust = smoothstep(0.15, 0.65, wave(p * 2.2 - flow * 0.6, uTime * 1.3)) * 0.12 * (1.0 - fresnel * 0.5);
          baseCol += uShallowColor * caust;

          vec3 col = mix(baseCol, skyRefl, fresnel * 0.72) + uSunColor * (spec * 1.25 + broadSpec);

          // Animated shoreline foam
          float foamMask = bank * smoothstep(0.18, 0.72, 0.55 + 0.45 * sin(uTime * 2.4 + (vWorldPos.x + vWorldPos.z) * 0.85));
          col = mix(col, mix(vec3(0.92, 0.97, 1.0), uSkyHorizon, 0.35), foamMask * 0.52);

          // Rain splash rings
          if (uRain > 0.01) {
            float rings = rainRings(vWorldPos.xz, uTime) + rainRings(vWorldPos.xz + 7.3, uTime * 1.15);
            col += vec3(0.75, 0.86, 0.96) * rings * 0.42 * uRain;
          }

          float alpha = mix(0.88, 0.96, fresnel);
          if (uRiver > 0.5) alpha *= smoothstep(0.0, 0.08, vUv.x) * smoothstep(1.0, 0.92, vUv.x);

          // Exponential distance fog matching scene.fog
          float dist = length(cameraPosition - vWorldPos);
          float fogFactor = 1.0 - exp(-pow(dist * uFogDensity, 2.0));
          col = mix(col, uFogColor, clamp(fogFactor, 0.0, 1.0));

          gl_FragColor = vec4(col, alpha);
        }
      `,
    });

    return { mat, uniforms };
  }

  // Build water bodies (continuous winding river, scenic lake, coastal sea)
  function buildWaters(scene) {
    const riverW = createWaterMaterial({ river: true, deepColor: 0x1a6988, shallowColor: 0x45b6c4, flowSpeed: 0.65 });
    const riverMesh = new THREE.Mesh(buildRiverGeometry(), riverW.mat);
    riverMesh.position.y = WATER_Y;
    scene.add(riverMesh);

    const lakeW = createWaterMaterial({ circular: true, deepColor: 0x145d78, shallowColor: 0x35a5b5, flowSpeed: 0.14 });
    const lakeGeo = new THREE.PlaneGeometry(39, 39, 28, 28);
    lakeGeo.rotateX(-Math.PI / 2);
    // Clip visually to circular shape using CircleGeometry? Keep square UV for shader bank calc, mask radius inside shader!
    const lakeCircle = new THREE.CircleGeometry(19.6, 40);
    lakeCircle.rotateX(-Math.PI / 2);
    const lakeMesh = new THREE.Mesh(lakeCircle, lakeW.mat);
    lakeMesh.position.set(-28, WATER_Y + 0.01, 48);
    scene.add(lakeMesh);

    const seaW = createWaterMaterial({ deepColor: 0x0e4f73, shallowColor: 0x2f9eb5, flowSpeed: 0.25 });
    const seaGeo = new THREE.PlaneGeometry(290, 46, 64, 16);
    seaGeo.rotateX(-Math.PI / 2);
    const seaMesh = new THREE.Mesh(seaGeo, seaW.mat);
    seaMesh.position.set(0, WATER_Y + 0.02, 129);
    scene.add(seaMesh);

    const sets = [riverW.uniforms, lakeW.uniforms, seaW.uniforms];
    return {
      update(dt, tSec, env) {
        for (const u of sets) {
          u.uTime.value = tSec;
          if (env.sunDir) u.uSunDir.value.copy(env.sunDir);
          if (env.sunColor) u.uSunColor.value.copy(env.sunColor);
          if (env.skyTop) u.uSkyTop.value.copy(env.skyTop);
          if (env.skyHorizon) u.uSkyHorizon.value.copy(env.skyHorizon);
          if (env.fogColor) u.uFogColor.value.copy(env.fogColor);
          if (env.fogDensity != null) u.uFogDensity.value = env.fogDensity;
          if (env.rain != null) u.uRain.value = env.rain;
        }
      },
      riverMesh, lakeMesh, seaMesh,
    };
  }

  window.GenesisTerrain = {
    WATER_Y,
    riverX,
    heightAt,
    normalAt,
    createTextures,
    buildTerrain,
    buildWaters,
    createWaterMaterial,
    fbm,
  };
})();
