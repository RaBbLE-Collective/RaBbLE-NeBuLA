# CONTEXT.md: RaBbLE-NeBuLA

```
epoch: 0 | status: active | version: 0.1.0 on the CDN (/v0.1.0/), working tree ahead of it | reconciled: 2026-11-24 (S364)
```

Everything RaBbLE that is drawn or moves is drawn here: the entity, the Crew's faces, device mock-ups, effects, the boot and lock pictures. If a page needs a canvas, that canvas belongs here.

## What there is

| Part | Where | Tier |
|---|---|---|
| The entity, full | `<rabble-entity backend="nimbus">`: `src/element.js`, `src/backends/nimbus-backend.js` (`alive` still works) | see Entropy-Tiers |
| The entity, flat | `<rabble-entity>`: `src/backends/canvas2d-backend.js` and `canvas2d/` | |
| The entity, any angle or a face | `src/ui/entity-body.js`, `src/ui/entity-face.js` (also the Plymouth frames, login and lock), `createEntityMini` for the Crew | |
| Devices | `<nebula-pocket>`, `<nebula-deck>`: `src/elements/` | |
| Effects | `src/effects/` | |
| Heavy and experimental | `src/high-entropy/`, its own bundle | experimental |
| The gallery | `gallery/`: every part live, with Aether's | |

Which of these is safe to build on: `../RaBbLE-Grimoire/RaBbLE-NeBuLA/RaBbLE-NeBuLA-Entropy-Tiers.md`. The entity's numbers come from the registry (`../RaBbLE-Grimoire/registry/entity`), generated into `src/registry/`; never edit those.

## Pocket Orbit mirror (S356)

`<nebula-pocket>` draws the device Orbit (Settings / Applets dial) on its 466 glass: `pocket.setOrbit(view | null, {snap})` and `pocket.orbitState()`. Code: `src/elements/orbit-glass.js` (Canvas2D; the device's springs: slide 18, dial 25, fan from 0.6 over 0.2 s, orbs on a 0.9 s clock). The face and the clock/status rows move aside with the slide (from_left: right, for Applets); the colour ring and button badges stay over it. The view is the firmware's `@orbit_view` JSON (shape: Grimoire `log/plans/Pocket-Flasher/Pocket-Flasher-Plan.md`); slide, dial and arc_v are targets, the web animates them. View colours are 0xRRGGBB numbers from the device palette; optional extras: `title_rgb`, `value_rgb`, `hint_rgb`, `rim_lit`, `label_full`. Glass canvas backing store is capped at DPR 2 and Aether tokens are read once a second, never in the frame loop.
Test: `test/orbit.playwright.mjs` (fixtures `test/fixtures/orbit-*.json` from sim/orbit_scenes.c; `test/orbit-host-render.sh` renders the device scenes from the Pocket tree into a temp dir). Parity (mean abs diff in the circle, S356, firmware 0.1.4 live `>orbit=view` vs `>shot`, fixtures `test/fixtures/device/`): Home (8 items) 4.4, Volume value 3.9, Applets 4.8, Sound 4.3, Sleep & wake 4.5, System 4.4, Wi-Fi 4.5, a mid-slide frame 13.8 (mesh stretch not mirrored); host scenes: geometry only 2.7 to 4.0. The face ring is the firmware's (r 214, w 3.4, cyan to magenta by cos angle) tinted by the gadget's signal (Capture violet 0.7, translate green 0.7, error red 0.8) and dimmed 0.45 when Wi-Fi or sCoRE is out: `setGlass({capture, translate, error, wifi, link})`. Button badges are not drawn while an Orbit is in. A device screen asleep needs a bare `w` byte on serial before `>shot`; re-send `>entity.imu=dock` and wait for `roll 0.000` in `>entity.state?` right before each shot (sleep drops it and the Orbit is drawn rolled). Not mirrored yet: mesh stretch and orb mesh gathering, hold fill, pulse, touch glow, entry pull edge glow.

## Build and serve

```bash
bash ../RaBbLE-Grimoire/spells/dev-serve.sh   # gallery at http://localhost:8080/gallery/
npm run build                                  # dist/ (bundles name version and commit on line 1)
node test/gallery.playwright.mjs               # gallery still works
```

Rebuild `dist/` before testing a page. Published paths are immutable: ship NeBuLA before a page that uses a new part. Deploy: `bash RaBbLE-Grimoire/spells/cloudflare-ctl.sh deploy nebula v<version>` from the Collective root. `npm run typecheck` has never passed and is not a gate.

## Read next

1. `AGENT.md`
2. `../RaBbLE-Grimoire/RaBbLE-Agent/RaBbLE-Design-System.md`
3. `../RaBbLE-Grimoire/RaBbLE-NeBuLA/RaBbLE-NeBuLA-API.md`
4. `../RaBbLE-Grimoire/RaBbLE-NeBuLA/RaBbLE-NeBuLA-Gallery.md`
5. How it got here: `../RaBbLE-Grimoire/RaBbLE-NeBuLA/RaBbLE-NeBuLA-Context-History.md`
