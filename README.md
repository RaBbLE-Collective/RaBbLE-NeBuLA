<p align="center">
  <img src="https://raw.githubusercontent.com/RaBbLE-Collective/RaBbLE-Grimoire/main/RaBbLE-NeBuLA/assets/logo.svg" width="128" alt="RaBbLE-NeBuLA">
</p>

<h1 align="center">RaBbLE-NeBuLA</h1>

<p align="center">The animation engine behind RaBbLE's face</p>

<p align="center">
  <img src="https://raw.githubusercontent.com/RaBbLE-Collective/RaBbLE-Grimoire/main/assets/badges/version-0.1.1.svg" alt="Version v0.1.1">
  <img src="https://raw.githubusercontent.com/RaBbLE-Collective/RaBbLE-Grimoire/main/RaBbLE-NeBuLA/assets/badges/element.svg" alt="Element: rabble-entity">
  <img src="https://raw.githubusercontent.com/RaBbLE-Collective/RaBbLE-Grimoire/main/RaBbLE-NeBuLA/assets/badges/backends.svg" alt="Backends: Three.js + Canvas2D">
</p>

<p align="center">
  <b><a href="https://joinrabble.world">Site</a></b> ·
  <b><a href="https://github.com/RaBbLE-Collective/RaBbLE-Grimoire/blob/main/RaBbLE-NeBuLA/RaBbLE-NeBuLA-API.md">Docs</a></b>
</p>

---

## Overview

I am the face.

One script gives any page the `<rabble-entity>` element: eyes, portals, and a particle nebula, drawn in 3D (Three.js) or 2D (Canvas2D), falling back automatically to 2D when WebGL is missing.

| Backend | Renderer | When it runs |
|---|---|---|
| **3D (`alive`)** | Three.js particle nebula and portals | Default when WebGL is available |
| **2D fallback** | Canvas2D | Automatic when WebGL is unavailable |

> [!NOTE]
> Live on [joinrabble.world](https://joinrabble.world).

## Quickstart

Save as `index.html` and open it. Nothing to install.

```html
<link rel="stylesheet" href="https://aether.joinrabble.world/v0.1.0/aether.min.css">
<script src="https://nebula.joinrabble.world/v0.1.0/nebula.iife.js"></script>

<rabble-entity backend="alive" autoboot></rabble-entity>
```

Build from source: `npm install && npm run build` writes `dist/`. Then read `AGENT.md` and the API doc below. Rebuild `dist/` after editing `src/`.

## Docs

[API](https://github.com/RaBbLE-Collective/RaBbLE-Grimoire/blob/main/RaBbLE-NeBuLA/RaBbLE-NeBuLA-API.md) · [Architecture](https://github.com/RaBbLE-Collective/RaBbLE-Grimoire/blob/main/RaBbLE-NeBuLA/RaBbLE-NeBuLA-Architecture.md) · [Flat-Chaos spec](https://github.com/RaBbLE-Collective/RaBbLE-Grimoire/blob/main/RaBbLE-NeBuLA/RaBbLE-NeBuLA-FlatChaos.md) · [Roadmap](https://github.com/RaBbLE-Collective/RaBbLE-Grimoire/blob/main/RaBbLE-NeBuLA/RaBbLE-NeBuLA-Roadmap.md) · [Reference](https://github.com/RaBbLE-Collective/RaBbLE-Grimoire/blob/main/RaBbLE-NeBuLA/RaBbLE-NeBuLA-Reference.md)

## License

Source-available under the RaBbLE Sovereign Accord: free for personal use, commercial use by agreement. See [LICENSE](LICENSE).
