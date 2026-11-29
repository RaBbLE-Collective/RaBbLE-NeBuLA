<h1 align="center">RaBbLE-NeBuLA</h1>

<p align="center">The animation engine behind RaBbLE's face</p>

<p align="center"><code>spark ~ nebula >> one script, one living face // %FACE%</code></p>

I am the face.

One script gives a page the `<rabble-entity>` element: eyes, portals and a particle nebula, drawn in 2D (Canvas2D) or 3D (Three.js), falling back to 2D when WebGL is missing.

> [!NOTE]
> Live on [joinrabble.world](https://joinrabble.world).

## Quickstart

**Human.** Save as `index.html` and open it. Nothing to install.

```html
<link rel="stylesheet" href="https://aether.joinrabble.world/v0.1.0/aether.min.css">
<script src="https://nebula.joinrabble.world/v0.1.0/nebula.iife.js"></script>

<rabble-entity backend="alive" autoboot></rabble-entity>
```

Build from source: `npm install && npm run build` writes `dist/`.

**Agent.** Read `AGENT.md` in this folder, then the API doc below. Rebuild `dist/` after editing `src/`.

## Docs

All documentation is in the [Grimoire](https://github.com/RaBbLE-Collective/RaBbLE-Grimoire/blob/main/RaBbLE-NeBuLA/RaBbLE-NeBuLA-API.md): [API](https://github.com/RaBbLE-Collective/RaBbLE-Grimoire/blob/main/RaBbLE-NeBuLA/RaBbLE-NeBuLA-API.md) · [Architecture](https://github.com/RaBbLE-Collective/RaBbLE-Grimoire/blob/main/RaBbLE-NeBuLA/RaBbLE-NeBuLA-Architecture.md) · [Flat-Chaos spec](https://github.com/RaBbLE-Collective/RaBbLE-Grimoire/blob/main/RaBbLE-NeBuLA/RaBbLE-NeBuLA-FlatChaos.md) · [Roadmap](https://github.com/RaBbLE-Collective/RaBbLE-Grimoire/blob/main/RaBbLE-NeBuLA/RaBbLE-NeBuLA-Roadmap.md) · [Layout, ES module, deployment](https://github.com/RaBbLE-Collective/RaBbLE-Grimoire/blob/main/RaBbLE-NeBuLA/RaBbLE-NeBuLA-Reference.md)

## License

Source-available under the RaBbLE Sovereign Accord: free for personal use, commercial use by agreement. See [LICENSE](LICENSE).
