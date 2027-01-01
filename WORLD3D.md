# 3D World Realism Upgrade

## What Was Upgraded
| Feature | State |
|---|---|
| Procedural heightmap terrain + carved riverbed, lake basin & beach | Done (`static/terrain.js`) |
| PBR tileable textures (albedo, bump, roughness) for grass, cobble, wood, plaster, stone, roof | Done (`static/terrain.js`) |
| GLSL Fresnel water shader (ripples, river flow, shoreline foam, rain rings, fog) | Done (`static/terrain.js`) |
| Continuous time-of-day (`hour_float` in `clock.py` / `engine.py`) + Sky dome + sun/moon arc | Done (`static/atmosphere.js`) |
| Dynamic PMREM sky IBL reflections + clouds + twinkling stars + additive glow halos | Done (`static/atmosphere.js`) |
| Live `Live / Dawn / Noon / Sunset / Night` lighting preview button in HUD | Done (`index.html`, `dashboard.html`) |
| Ambient Web Audio soundscape (wind, river/fountain, birds, crickets, rain, thunder) | Done (`static/atmosphere.js`) |
| Unique civic landmarks fixed (no longer overwritten by `GenesisHouse`!) | Done (`static/world3d.js`, `static/village.js`) |
| Town Hall live clock hands + fluttering cloth flag; Clinic glowing Red Cross; Workshop smoke | Done (`static/world3d.js`) |
| Swaying instanced wheat/paddy fields + wind sway on trees, grass & flowers | Done (`static/world3d.js`, `static/nature.js`) |
| Chimney smoke, fountain water arcs, soaring birds, butterflies, fireflies, slanted rain + wet ground sheen | Done (`static/atmosphere.js`, `static/village.js`) |
| Rigged character `hand_r` bone tools + in-place job tool swap + smooth indoor door fade | Done (`static/people.js`) |
| Unified single `requestAnimationFrame` loop with `deltaTime`, smooth turning & soft crowd separation | Done (`static/world3d.js`, `static/village.js`) |
| Creature wander AI (grazing/idle pauses, terrain grounding, smooth turning, shadows) | Done (`static/village.js`) |
| Textured house interior with shadows, warm lantern/hearth lights, sky window, orbit drag & grounded beds | Done (`static/interior.js`) |
| `calcata.glb` warm limestone/terracotta PBR shading | Done (`static/village.js`) |

## Optional Asset Size Optimization (Not run in headless sandbox)
The existing `.glb` and `.fbx` binaries are kept untouched so animations and rigs remain 100% intact. To shrink the 8.5 MB of FBX creature files and 16 MB of GLBs on your local machine (with Blender + `@gltf-transform/cli`):
```bash
# 1. Convert FBX -> GLB with Blender, then optimize:
npx @gltf-transform/cli optimize input.glb output.glb --compress meshopt --texture-compress webp
```

## Notes & Credits
- Three.js `r128` kept for zero-build-step compatibility with `index.html`, `dashboard.html`, and Render deploys.
- Quaternius packs: nature, characters, animation library, medieval village, creatures, farm animals (check each pack's licence).
- "Calcata" by LZ-Creation (CGTrader), simplified. Check the CGTrader licence before keeping the repo public.

## Tests
```bash
python3 -m unittest discover -p "test_*.py" -v
node test_characters.js
for f in static/*.js; do node --check "$f"; done
```
