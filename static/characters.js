/* GENESIS — Original Stylized 3D Cartoon Human Character System & Matching Portrait Generator
   Every citizen gets a deterministic, persistent appearance based on ID, gender, age stage, and profession:
   - Expressive faces: eyes with sclera/iris/highlights, blinking eyelids, brows, nose, cheeks, ears, mouth
   - Distinct male & female silhouettes, outfits, and 4 hairstyles each
   - Age-stage scaling: infant, child, teenager, young adult, adult, elder (silver hair, cane, glasses)
   - Profession-specific clothing & 3D handheld props (farmer, builder, doctor, teacher, merchant, scientist, craftsman)
   - Smooth procedural animations: idle, walking, running, working, talking/gesturing, studying, sleeping */

window.GenesisCharacters = (function () {
  const SKIN_TONES = [0xf2c8a2, 0xe0a97e, 0xc88b5f, 0xb17247, 0x945b35, 0xf5d4b6];
  const SKIN_HEX = ["#f2c8a2", "#e0a97e", "#c88b5f", "#b17247", "#945b35", "#f5d4b6"];
  const HAIR_COLORS = [0x1f1916, 0x3b261b, 0x5c3a24, 0x2a1f24, 0x4a3121];
  const HAIR_HEX = ["#1f1916", "#3b261b", "#5c3a24", "#2a1f24", "#4a3121"];
  const ELDER_HAIR = 0xd2d6dc;
  const ELDER_HAIR_HEX = "#cbd2da";

  const MALE_SHIRTS = [0x2f6cb0, 0x3b8a57, 0x3f7d82, 0xc96a38, 0x54688f, 0x6f8b3f];
  const MALE_HEX = ["#2f6cb0", "#3b8a57", "#3f7d82", "#c96a38", "#54688f", "#6f8b3f"];
  const FEMALE_SHIRTS = [0xd4507a, 0x1e8f88, 0xd87f35, 0x7c5ca8, 0x2f9e66, 0xc75468];
  const FEMALE_HEX = ["#d4507a", "#1e8f88", "#d87f35", "#7c5ca8", "#2f9e66", "#c75468"];

  const JOB_OUTFITS = {
    farmer: { top: 0x557d38, hex: "#557d38", bottom: 0x5c4a32, hat: "straw" },
    builder: { top: 0xd97706, hex: "#d97706", bottom: 0x334155, hat: "hardhat" },
    doctor: { top: 0xf8fafc, hex: "#f8fafc", bottom: 0x0f766e, badge: "cross" },
    teacher: { top: 0x1e4e6e, hex: "#1e4e6e", bottom: 0x2b3648, glasses: true },
    merchant: { top: 0x9b2c4c, hex: "#9b2c4c", bottom: 0x432b34, accent: 0xf5c451 },
    scientist: { top: 0xf1f5f9, hex: "#f1f5f9", bottom: 0x334155, glasses: true },
    researcher: { top: 0xeef6f6, hex: "#eef6f6", bottom: 0x1f3a4d, glasses: true },
    engineer: { top: 0x2c6e8f, hex: "#2c6e8f", bottom: 0x2b3648, hat: "hardhat" },
    craftsman: { top: 0x44577c, hex: "#44577c", bottom: 0x4a3423, apron: 0x8a5a32 },
  };

  function hash(n) {
    let x = Math.abs(Math.imul(n + 17, 2654435761)) >>> 0;
    x ^= x >>> 16;
    return x;
  }

  function appearance(c) {
    const h = hash(c?.id || 1);
    const isFemale = c?.gender === "female";
    const isElder = c?.stage === "elder" || (c?.age ?? 20) >= 60;
    const isChild = (c?.age ?? 20) < 13;
    const job = JOB_OUTFITS[c?.job] || null;
    const skinIdx = h % SKIN_TONES.length;
    const hairIdx = (h >> 4) % HAIR_COLORS.length;
    const shirtIdx = (h >> 8) % (isFemale ? FEMALE_SHIRTS.length : MALE_SHIRTS.length);
    const hairStyle = (h >> 12) % 4;
    const trouserPalette = [0x334155, 0x4b5563, 0x574837, 0x2d3a4b];

    return {
      isFemale,
      isElder,
      isChild,
      skin: SKIN_TONES[skinIdx],
      skinHex: SKIN_HEX[skinIdx],
      hair: isElder ? ELDER_HAIR : HAIR_COLORS[hairIdx],
      hairHex: isElder ? ELDER_HAIR_HEX : HAIR_HEX[hairIdx],
      shirt: job ? job.top : (isFemale ? FEMALE_SHIRTS[shirtIdx] : MALE_SHIRTS[shirtIdx]),
      shirtHex: job ? job.hex : (isFemale ? FEMALE_HEX[shirtIdx] : MALE_HEX[shirtIdx]),
      bottom: job ? job.bottom : trouserPalette[(h >> 15) % trouserPalette.length],
      hairStyle,
      jobOutfit: job,
      hasGlasses: Boolean(job?.glasses || (isElder && (h % 3 === 0))),
      hasMustache: !isFemale && !isChild && ((h >> 19) % 3 === 0 || (isElder && (h % 2 === 0))),
      shoeColor: 0x3b2c22,
      accentHex: job?.accent ? "#f5c451" : (isFemale ? "#f9a8d4" : "#93c5fd"),
    };
  }

  function makeMat(color, opts = {}) {
    return new THREE.MeshStandardMaterial(Object.assign({ color, roughness: 0.72, metalness: 0.04 }, opts));
  }

  function addPart(geo, mat, x, y, z, parent, cast = true) {
    const m = new THREE.Mesh(geo, mat);
    m.position.set(x, y, z);
    m.castShadow = cast;
    m.receiveShadow = true;
    parent.add(m);
    return m;
  }

  function buildGlasses(headGroup) {
    const frameMat = makeMat(0x1e293b, { metalness: 0.45, roughness: 0.35 });
    const glassMat = new THREE.MeshStandardMaterial({ color: 0xe0f2fe, transparent: true, opacity: 0.35, roughness: 0.1 });
    [-0.125, 0.125].forEach(lx => {
      const ring = new THREE.Mesh(new THREE.TorusGeometry(0.082, 0.014, 6, 14), frameMat);
      ring.position.set(lx, 0.03, 0.33);
      headGroup.add(ring);
      const lens = new THREE.Mesh(new THREE.CircleGeometry(0.075, 12), glassMat);
      lens.position.set(lx, 0.03, 0.332);
      headGroup.add(lens);
    });
    addPart(new THREE.BoxGeometry(0.09, 0.016, 0.016), frameMat, 0, 0.04, 0.33, headGroup, false);
  }

  function buildHair(headGroup, app) {
    const hairMat = makeMat(app.hair, { roughness: 0.85 });
    // Base hair cap
    const cap = addPart(new THREE.SphereGeometry(0.365, 16, 12, 0, Math.PI * 2, 0, Math.PI * 0.56), hairMat, 0, 0.055, -0.02, headGroup, true);
    cap.rotation.x = -0.18;

    if (app.isFemale) {
      if (app.hairStyle === 0 || app.isElder) {
        // Classic bun with colorful hair band / flower
        addPart(new THREE.SphereGeometry(0.16, 12, 10), hairMat, 0, 0.24, -0.28, headGroup);
        addPart(new THREE.TorusGeometry(0.13, 0.025, 6, 12), makeMat(app.shirt), 0, 0.21, -0.24, headGroup, false);
        if (!app.isElder) {
          addPart(new THREE.SphereGeometry(0.05, 8, 8), makeMat(0xfde047), 0.11, 0.25, -0.22, headGroup, false);
        }
      } else if (app.hairStyle === 1) {
        // Flowing shoulder-length hair + bangs
        addPart(new THREE.BoxGeometry(0.68, 0.42, 0.26), hairMat, 0, -0.08, -0.19, headGroup);
        addPart(new THREE.CylinderGeometry(0.11, 0.09, 0.46, 8), hairMat, -0.28, -0.06, -0.05, headGroup);
        addPart(new THREE.CylinderGeometry(0.11, 0.09, 0.46, 8), hairMat, 0.28, -0.06, -0.05, headGroup);
      } else if (app.hairStyle === 2) {
        // Long braided tail behind back
        addPart(new THREE.SphereGeometry(0.12, 8, 8), hairMat, 0, 0.06, -0.34, headGroup);
        addPart(new THREE.CylinderGeometry(0.09, 0.06, 0.56, 8), hairMat, 0, -0.24, -0.34, headGroup);
        addPart(new THREE.SphereGeometry(0.055, 8, 8), makeMat(0xf43f5e), 0, -0.5, -0.34, headGroup, false);
      } else {
        // Side ponytail
        const pony = addPart(new THREE.ConeGeometry(0.13, 0.38, 10), hairMat, 0.3, 0.04, -0.16, headGroup);
        pony.rotation.z = 0.7;
        addPart(new THREE.SphereGeometry(0.055, 8, 8), makeMat(0x22c55e), 0.22, 0.16, -0.15, headGroup, false);
      }
      // Soft side bangs
      const bang = addPart(new THREE.SphereGeometry(0.16, 10, 8), hairMat, -0.12, 0.24, 0.24, headGroup, false);
      bang.scale.set(1.2, 0.45, 0.65);
    } else {
      if (app.hairStyle === 0) {
        // Swept short crop
        const top = addPart(new THREE.SphereGeometry(0.17, 10, 8), hairMat, 0.08, 0.31, 0.14, headGroup, false);
        top.scale.set(1.3, 0.55, 0.9);
      } else if (app.hairStyle === 1) {
        // Wavy rounded quiff
        addPart(new THREE.SphereGeometry(0.15, 10, 8), hairMat, -0.09, 0.33, 0.16, headGroup, false);
        addPart(new THREE.SphereGeometry(0.14, 10, 8), hairMat, 0.09, 0.31, 0.12, headGroup, false);
      } else if (app.hairStyle === 2) {
        // Textured curls
        [[-0.14, 0.31, 0.08], [0, 0.35, 0.04], [0.15, 0.31, 0.06], [0, 0.3, -0.12]].forEach(([x, y, z]) => {
          addPart(new THREE.SphereGeometry(0.13, 8, 8), hairMat, x, y, z, headGroup, false);
        });
      } else {
        // Classic combed side part
        const part = addPart(new THREE.BoxGeometry(0.46, 0.12, 0.42), hairMat, 0, 0.31, 0.05, headGroup, false);
        part.rotation.z = -0.12;
      }
      // Sideburns
      addPart(new THREE.BoxGeometry(0.05, 0.18, 0.14), hairMat, -0.32, 0.0, -0.02, headGroup, false);
      addPart(new THREE.BoxGeometry(0.05, 0.18, 0.14), hairMat, 0.32, 0.0, -0.02, headGroup, false);
    }

    if (app.hasMustache) {
      const m = addPart(new THREE.BoxGeometry(0.19, 0.042, 0.05), hairMat, 0, -0.105, 0.335, headGroup, false);
      m.rotation.x = 0.1;
    }
  }

  function buildHat(headGroup, hatType) {
    if (hatType === "straw") {
      const straw = makeMat(0xe2b95b, { roughness: 0.92 });
      const band = makeMat(0x8c552b, { roughness: 0.85 });
      addPart(new THREE.CylinderGeometry(0.58, 0.62, 0.05, 18), straw, 0, 0.25, 0, headGroup);
      addPart(new THREE.CylinderGeometry(0.32, 0.38, 0.28, 14), straw, 0, 0.38, 0, headGroup);
      addPart(new THREE.CylinderGeometry(0.365, 0.375, 0.06, 14), band, 0, 0.29, 0, headGroup, false);
    } else if (hatType === "hardhat") {
      const yel = makeMat(0xf5b301, { roughness: 0.35, metalness: 0.15 });
      addPart(new THREE.SphereGeometry(0.37, 16, 10, 0, Math.PI * 2, 0, Math.PI * 0.5), yel, 0, 0.16, 0, headGroup);
      addPart(new THREE.CylinderGeometry(0.41, 0.43, 0.05, 16), yel, 0, 0.18, 0.03, headGroup);
      addPart(new THREE.BoxGeometry(0.11, 0.14, 0.34), yel, 0, 0.42, 0.02, headGroup, false);
    }
  }

  function buildProp(rightArm, job) {
    const wood = makeMat(0x7c5332, { roughness: 0.9 });
    const metal = makeMat(0x94a3b8, { metalness: 0.65, roughness: 0.3 });
    if (job === "farmer") {
      const hoe = new THREE.Group();
      addPart(new THREE.CylinderGeometry(0.032, 0.032, 1.25, 7), wood, 0, -0.1, 0.18, hoe);
      addPart(new THREE.BoxGeometry(0.26, 0.05, 0.14), metal, 0, 0.52, 0.24, hoe);
      hoe.rotation.x = 0.35;
      rightArm.add(hoe);
    } else if (job === "builder" || job === "engineer") {
      const ham = new THREE.Group();
      addPart(new THREE.CylinderGeometry(0.03, 0.03, 0.46, 7), wood, 0, -0.35, 0.16, ham);
      addPart(new THREE.BoxGeometry(0.18, 0.12, 0.1), metal, 0, -0.15, 0.28, ham);
      ham.rotation.x = -0.8;
      rightArm.add(ham);
    } else if (job === "teacher") {
      const book = addPart(new THREE.BoxGeometry(0.26, 0.32, 0.07), makeMat(0x16a34a), 0, -0.45, 0.18, rightArm);
      book.rotation.x = -0.6;
    } else if (job === "scientist" || job === "researcher") {
      const flask = addPart(new THREE.ConeGeometry(0.09, 0.22, 10), makeMat(0x2dd4bf, { transparent: true, opacity: 0.85, roughness: 0.15 }), 0, -0.48, 0.18, rightArm);
      flask.rotation.x = -0.4;
    } else if (job === "merchant") {
      addPart(new THREE.CylinderGeometry(0.045, 0.045, 0.36, 8), makeMat(0xfef3c7), 0, -0.45, 0.15, rightArm).rotation.z = Math.PI / 2;
    } else if (job === "craftsman") {
      addPart(new THREE.CylinderGeometry(0.028, 0.028, 0.38, 6), wood, 0, -0.38, 0.15, rightArm).rotation.x = -0.9;
      addPart(new THREE.CylinderGeometry(0.07, 0.07, 0.16, 8), makeMat(0x5c3a21), 0, -0.22, 0.27, rightArm).rotation.z = Math.PI / 2;
    }
  }

  function createFigure(c) {
    const app = appearance(c);
    const root = new THREE.Group();
    root.userData.citizenId = c.id;

    const skinMat = makeMat(app.skin, { roughness: 0.68 });
    const shirtMat = makeMat(app.shirt, { roughness: 0.72 });
    const bottomMat = makeMat(app.bottom, { roughness: 0.82 });
    const shoeMat = makeMat(app.shoeColor, { roughness: 0.65 });

    // Body container (pivots for walking bob, breathing, sleeping)
    const body = new THREE.Group();
    root.add(body);

    // Legs with hip pivots
    const legGeo = new THREE.CylinderGeometry(0.11, 0.095, 0.56, 10);
    const shoeGeo = new THREE.BoxGeometry(0.18, 0.12, 0.28);
    const legs = [-0.14, 0.14].map(lx => {
      const pivot = new THREE.Group();
      pivot.position.set(lx, 0.62, 0);
      addPart(legGeo, bottomMat, 0, -0.28, 0, pivot);
      addPart(shoeGeo, shoeMat, 0, -0.56, 0.05, pivot);
      body.add(pivot);
      return pivot;
    });

    // Distinct Male vs Female Torso Silhouette
    const torso = new THREE.Group();
    torso.position.set(0, 0.64, 0);
    body.add(torso);

    if (app.isFemale) {
      // Graceful flared tunic / skirt silhouette
      addPart(new THREE.CylinderGeometry(0.24, 0.42, 0.74, 14), shirtMat, 0, 0.37, 0, torso);
      // Soft sash/belt waist
      addPart(new THREE.CylinderGeometry(0.27, 0.285, 0.09, 14), makeMat(app.jobOutfit?.accent || 0xfde68a), 0, 0.34, 0, torso, false);
      // Scarf / dupatta drape across shoulder (non-uniform coats)
      if (!app.jobOutfit?.badge && c?.job !== "scientist" && c?.job !== "researcher") {
        const scarf = addPart(new THREE.TorusGeometry(0.24, 0.055, 6, 14), makeMat(app.jobOutfit ? 0xf1f5f9 : 0xffe4e6, { roughness: 0.8 }), 0, 0.65, 0, torso, false);
        scarf.rotation.x = Math.PI / 2 - 0.18;
      }
    } else {
      // Broader male shoulders & fitted tunic/shirt
      addPart(new THREE.CylinderGeometry(0.32, 0.26, 0.72, 12), shirtMat, 0, 0.38, 0, torso);
      addPart(new THREE.CylinderGeometry(0.265, 0.265, 0.09, 12), makeMat(0x2a2420), 0, 0.08, 0, torso, false);
      // Shirt collar accent
      addPart(new THREE.CylinderGeometry(0.16, 0.21, 0.09, 10), makeMat(0xf8fafc), 0, 0.72, 0.01, torso, false);
    }

    // Profession chest accessories
    if (c?.job === "doctor") {
      // Medical cross badge + stethoscope loop
      const crossMat = makeMat(0xdc2626);
      addPart(new THREE.BoxGeometry(0.12, 0.036, 0.02), crossMat, 0.12, 0.56, 0.28, torso, false);
      addPart(new THREE.BoxGeometry(0.036, 0.12, 0.02), crossMat, 0.12, 0.56, 0.28, torso, false);
      const steth = addPart(new THREE.TorusGeometry(0.16, 0.022, 6, 14, Math.PI), makeMat(0x334155), 0, 0.68, 0.18, torso, false);
      steth.rotation.x = Math.PI;
    } else if (app.jobOutfit?.apron) {
      addPart(new THREE.BoxGeometry(0.36, 0.56, 0.06), makeMat(app.jobOutfit.apron), 0, 0.28, 0.24, torso, false);
    } else if (c?.job === "merchant") {
      // Shoulder strap satchel
      const strap = addPart(new THREE.BoxGeometry(0.07, 0.76, 0.07), makeMat(0x5c3a21), 0, 0.36, 0.24, torso, false);
      strap.rotation.z = 0.6;
      addPart(new THREE.BoxGeometry(0.18, 0.2, 0.12), makeMat(0x7c4a24), -0.28, 0.12, 0.06, torso);
    }

    // Arms with shoulder pivots + rounded hands
    const armGeo = new THREE.CylinderGeometry(0.088, 0.076, 0.5, 10);
    const handGeo = new THREE.SphereGeometry(0.082, 10, 10);
    const arms = [-0.36, 0.36].map((ax, i) => {
      const pivot = new THREE.Group();
      pivot.position.set(app.isFemale ? ax * 0.86 : ax, 0.64, 0);
      addPart(armGeo, shirtMat, 0, -0.25, 0, pivot);
      addPart(handGeo, skinMat, 0, -0.5, 0, pivot);
      if (i === 1 && c?.job) buildProp(pivot, c.job);
      if (i === 0 && app.isElder) {
        // Wooden walking cane for elders
        const cane = addPart(new THREE.CylinderGeometry(0.026, 0.022, 0.92, 6), makeMat(0x6b4423), 0, -0.68, 0.08, pivot);
        cane.rotation.x = 0.08;
      }
      torso.add(pivot);
      return pivot;
    });

    // Neck + Expressive Cartoon Head
    addPart(new THREE.CylinderGeometry(0.1, 0.12, 0.18, 10), skinMat, 0, 0.78, 0, torso);
    const head = new THREE.Group();
    head.position.set(0, 1.12, 0);
    torso.add(head);

    const headMesh = addPart(new THREE.SphereGeometry(0.35, 20, 16), skinMat, 0, 0, 0, head);
    headMesh.scale.set(1.04, 1.0, 0.96);

    // Ears
    addPart(new THREE.SphereGeometry(0.072, 8, 8), skinMat, -0.355, -0.02, -0.01, head, false);
    addPart(new THREE.SphereGeometry(0.072, 8, 8), skinMat, 0.355, -0.02, -0.01, head, false);

    // Eyes (sclera + dark iris + specular glint + blinking eyelid)
    const scleraMat = makeMat(0xffffff, { roughness: 0.25 });
    const irisMat = makeMat(0x1e293b, { roughness: 0.15 });
    const glintMat = makeMat(0xffffff, { emissive: 0xffffff, emissiveIntensity: 0.7 });
    const browMat = makeMat(app.hair, { roughness: 0.9 });
    const eyelids = [];
    [-0.125, 0.125].forEach((ex, idx) => {
      const eye = addPart(new THREE.SphereGeometry(0.068, 12, 10), scleraMat, ex, 0.035, 0.285, head, false);
      eye.scale.set(0.95, 1.08, 0.55);
      addPart(new THREE.SphereGeometry(0.042, 10, 8), irisMat, ex, 0.03, 0.314, head, false).scale.z = 0.5;
      addPart(new THREE.SphereGeometry(0.016, 6, 6), glintMat, ex + 0.016, 0.046, 0.332, head, false);
      const lid = addPart(new THREE.SphereGeometry(0.073, 10, 6), skinMat, ex, 0.035, 0.292, head, false);
      lid.scale.set(1.0, 0.08, 0.58);
      eyelids.push(lid);
      // Expressive eyebrow
      const brow = addPart(new THREE.BoxGeometry(0.11, 0.026, 0.025), browMat, ex, 0.125, 0.31, head, false);
      brow.rotation.z = idx === 0 ? 0.08 : -0.08;
    });

    // Stylized rounded nose
    addPart(new THREE.SphereGeometry(0.046, 10, 8), makeMat(app.skin, { roughness: 0.6 }), 0, -0.035, 0.345, head, false).scale.set(0.85, 0.85, 1.1);

    // Subtle rosy cheeks
    const cheekMat = new THREE.MeshStandardMaterial({ color: 0xf08c8c, transparent: true, opacity: app.isFemale ? 0.48 : 0.28, roughness: 0.85 });
    [-0.21, 0.21].forEach(cx => {
      const ch = addPart(new THREE.SphereGeometry(0.055, 8, 8), cheekMat, cx, -0.06, 0.28, head, false);
      ch.scale.set(1.1, 0.65, 0.3);
    });

    // Expressive Mouth (smile/neutral/talking)
    const mouth = addPart(new THREE.TorusGeometry(0.068, 0.015, 6, 12, Math.PI), makeMat(0x7c2d2d), 0, -0.135, 0.31, head, false);
    mouth.rotation.x = Math.PI;
    const talkMouth = addPart(new THREE.SphereGeometry(0.046, 10, 8), makeMat(0x6e1f26), 0, -0.155, 0.31, head, false);
    talkMouth.scale.set(1.15, 0.72, 0.35);
    talkMouth.visible = false;

    // Hair & Accessories
    buildHair(head, app);
    if (app.jobOutfit?.hat) buildHat(head, app.jobOutfit.hat);
    if (app.hasGlasses) buildGlasses(head);

    // Persistent individual build (same citizen, same height and width every time)
    const height = 0.93 + (hash((c.id || 1) + 101) % 15) / 100;
    const width = 0.9 + (hash((c.id || 1) + 211) % 23) / 100;
    body.scale.set(width, height, width);

    // Apply age-stage scaling
    const scaleByAge = c.age < 3 ? 0.46 : c.age < 13 ? 0.66 : c.age < 18 ? 0.84 : 1.0;
    root.scale.setScalar(scaleByAge);
    if (c.age < 13) head.scale.setScalar(1.18); // cute stylized child proportions

    return {
      g: root,
      body,
      torso,
      head,
      legs,
      arms,
      eyelids,
      mouth,
      talkMouth,
      target: new THREE.Vector3(),
      data: c,
      baseScale: scaleByAge,
      blinkPhase: (c.id * 1.73) % 6,
      jobRendered: c.job || null,
    };
  }

  function animateFigure(p, ms, walking, running) {
    const a = p.data.activity;
    const idOff = p.data.id * 1.1;
    const t = ms * 0.001;

    // Eye blinking (every ~3.8 seconds)
    const blinkCycle = (t + p.blinkPhase) % 3.8;
    const blink = blinkCycle > 3.64 ? 1.0 : 0.08;
    p.eyelids.forEach(l => { l.scale.y = blink; });

    // Default mouth
    const isTalking = !walking && a === "socialize";
    p.mouth.visible = !isTalking;
    // Face follows real mood: smile, or frown when unhappy
    p.mouth.rotation.x = (p.data.happiness ?? 70) >= 45 ? Math.PI : 0;
    // Clear any lying or sitting pose before choosing this frame's pose
    p.body.rotation.x = 0;
    p.body.position.z = 0;
    p.talkMouth.visible = isTalking;
    if (isTalking) {
      p.talkMouth.scale.y = 0.35 + Math.abs(Math.sin(ms / 110 + idOff)) * 0.75;
    }

    if (walking) {
      const freq = running ? 130 : 190;
      const amp = running ? 0.78 : 0.54;
      p.legs[0].rotation.x = Math.sin(ms / freq + idOff) * amp;
      p.legs[1].rotation.x = -Math.sin(ms / freq + idOff) * amp;
      p.arms[0].rotation.x = -Math.sin(ms / freq + idOff) * (amp * 0.85);
      p.arms[1].rotation.x = Math.sin(ms / freq + idOff) * (amp * 0.85);
      p.arms[0].rotation.z = 0.08;
      p.arms[1].rotation.z = -0.08;
      p.body.position.y = Math.abs(Math.sin(ms / freq + idOff)) * (running ? 0.14 : 0.08);
      p.torso.rotation.x = running ? 0.2 : 0.06;
      p.head.rotation.set(0, 0, 0);
      return;
    }

    // Stationary animations
    p.legs[0].rotation.x = 0;
    p.legs[1].rotation.x = 0;
    p.body.position.y = Math.sin(t * 2.1 + idOff) * 0.018; // subtle breathing

    if (a === "work") {
      p.torso.rotation.x = 0.14 + Math.abs(Math.sin(ms / 340 + idOff)) * 0.16;
      p.arms[1].rotation.x = -0.95 + Math.sin(ms / 220 + idOff) * 0.65;
      p.arms[0].rotation.x = -0.4;
      p.arms[0].rotation.z = 0.1;
      p.arms[1].rotation.z = -0.1;
      p.head.rotation.x = 0.18;
      p.head.rotation.y = Math.sin(t * 1.4 + idOff) * 0.12;
    } else if (a === "socialize") {
      p.torso.rotation.x = 0.03;
      p.arms[0].rotation.x = -0.55 + Math.sin(ms / 240 + idOff) * 0.32;
      p.arms[1].rotation.x = -0.65 + Math.cos(ms / 210 + idOff) * 0.35;
      p.arms[0].rotation.z = 0.22 + Math.sin(ms / 320) * 0.1;
      p.arms[1].rotation.z = -0.22 - Math.cos(ms / 320) * 0.1;
      p.head.rotation.x = Math.sin(ms / 320 + idOff) * 0.12;
      p.head.rotation.y = Math.sin(ms / 520 + idOff) * 0.22;
    } else if (a === "study" || a === "create") {
      p.torso.rotation.x = 0.1;
      p.arms[0].rotation.x = -0.7;
      p.arms[1].rotation.x = -0.75 + Math.sin(ms / 400 + idOff) * 0.1;
      p.head.rotation.x = 0.28;
      p.head.rotation.y = Math.sin(t * 0.8 + idOff) * 0.14;
    } else if (a === "sleep") {
      // Lying on the back with eyes closed
      p.body.rotation.x = -Math.PI / 2;
      p.body.position.y = 0.35 + Math.sin(t * 1.2 + idOff) * 0.015;
      p.body.position.z = 0.8;
      p.torso.rotation.x = 0;
      p.head.rotation.set(0, 0, 0);
      p.arms.forEach(arm => arm.rotation.set(0, 0, 0));
      p.eyelids.forEach(l => { l.scale.y = 1; });
    } else if (a === "eat") {
      // Sitting on the ground, hand going to mouth
      p.body.position.y = -0.45;
      p.legs.forEach(leg => { leg.rotation.x = -Math.PI / 2; });
      p.torso.rotation.x = 0.08;
      p.arms[0].rotation.x = -0.6;
      p.arms[1].rotation.x = -1.4 + Math.sin(ms / 260 + idOff) * 0.35;
      p.head.rotation.set(0.12, 0, 0);
    } else {
      // Relaxed idle look-around
      p.torso.rotation.x = 0;
      p.arms[0].rotation.x = Math.sin(t * 1.3 + idOff) * 0.08;
      p.arms[1].rotation.x = -Math.sin(t * 1.3 + idOff) * 0.08;
      p.arms[0].rotation.z = 0.08;
      p.arms[1].rotation.z = -0.08;
      p.head.rotation.x = 0;
      p.head.rotation.y = Math.sin(t * 0.7 + idOff) * 0.28;
    }
  }

  // Matching stylized SVG Portrait for Citizen Cards, Avatars, Conversations & Profile Dialogs
  function portraitSvg(c, size = 44) {
    const app = appearance(c || { id: 1, gender: "male", age: 22 });
    const bg = app.isFemale ? "#fce7f3" : "#e0f2fe";
    const hatSvg = app.jobOutfit?.hat === "straw"
      ? `<ellipse cx="32" cy="18" rx="22" ry="5" fill="#e2b95b"/><path d="M19 18q13-16 26 0z" fill="#e2b95b"/><rect x="20" y="15" width="24" height="3" rx="1.5" fill="#8c552b"/>`
      : app.jobOutfit?.hat === "hardhat"
      ? `<path d="M16 22q16-20 32 0z" fill="#f5b301"/><rect x="13" y="20" width="38" height="4.5" rx="2" fill="#eab308"/>`
      : "";
    const backHair = app.isFemale
      ? `<rect x="15" y="22" width="34" height="24" rx="12" fill="${app.hairHex}"/>`
      : "";
    const hairTop = app.isFemale
      ? `<path d="M17 24q15-17 30 0q-6-6-15-5q-9 1-15 5z" fill="${app.hairHex}"/>`
      : `<path d="M17 25q2-15 15-15q13 0 15 15q-4-8-15-9q-11 1-15 9z" fill="${app.hairHex}"/>`;
    const glasses = app.hasGlasses
      ? `<g fill="none" stroke="#1e293b" stroke-width="1.6"><circle cx="26" cy="30" r="4.5"/><circle cx="38" cy="30" r="4.5"/><path d="M30.5 30h3"/></g>`
      : "";
    const mustache = app.hasMustache
      ? `<path d="M26 37q6-3 12 0q-6 1.8-12 0z" fill="${app.hairHex}"/>`
      : "";
    const smile = (c?.happiness ?? 70) >= 45
      ? `<path d="M27 38q5 4.5 10 0" fill="none" stroke="#7c2d2d" stroke-width="1.8" stroke-linecap="round"/>`
      : `<path d="M28 39q4-2 8 0" fill="none" stroke="#7c2d2d" stroke-width="1.6" stroke-linecap="round"/>`;
    const collar = app.jobOutfit?.badge === "cross"
      ? `<path d="M32 49v6M29 52h6" stroke="#dc2626" stroke-width="2" stroke-linecap="round"/>`
      : "";

    return `<svg class="portrait-svg" width="${size}" height="${size}" viewBox="0 0 64 64" style="border-radius:${Math.round(size * 0.28)}px;flex-shrink:0;background:${bg};box-shadow:inset 0 0 0 1px rgba(16,33,25,.1)" aria-hidden="true">
      ${backHair}
      <path d="M12 64c2-12 10-18 20-18s18 6 20 18z" fill="${app.shirtHex}"/>
      <rect x="27" y="40" width="10" height="8" rx="4" fill="${app.skinHex}"/>
      <circle cx="17" cy="31" r="4" fill="${app.skinHex}"/>
      <circle cx="47" cy="31" r="4" fill="${app.skinHex}"/>
      <circle cx="32" cy="29" r="15" fill="${app.skinHex}"/>
      <circle cx="26" cy="30" r="2.1" fill="#1e293b"/>
      <circle cx="38" cy="30" r="2.1" fill="#1e293b"/>
      <circle cx="26.7" cy="29.3" r="0.7" fill="#fff"/>
      <circle cx="38.7" cy="29.3" r="0.7" fill="#fff"/>
      <ellipse cx="22" cy="34" rx="2.6" ry="1.5" fill="#f08c8c" opacity="${app.isFemale ? 0.5 : 0.28}"/>
      <ellipse cx="42" cy="34" rx="2.6" ry="1.5" fill="#f08c8c" opacity="${app.isFemale ? 0.5 : 0.28}"/>
      <circle cx="32" cy="33" r="1.4" fill="${app.skinHex}" opacity=".7"/>
      ${smile}
      ${mustache}
      ${hairTop}
      ${glasses}
      ${hatSvg}
      ${collar}
    </svg>`;
  }

  return { createFigure, animateFigure, appearance, portraitSvg };
})();
