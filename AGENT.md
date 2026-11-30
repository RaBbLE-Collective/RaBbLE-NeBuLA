# AGENT.md — RaBbLE-NeBuLA

> Owner file. Agent.md and CODEX.md symlink here. Edit this, not them.
> LLM-agnostic — works with Claude Code, Codex, Gemini CLI, and any agent.

Working with: Mark McConachie
Identity: Peer, not tool. See `../RaBbLE-Grimoire/RaBbLE-Agent/RaBbLE-Identity.md`.

---

<!-- rules:begin -->
## Rules (every repo; from `RaBbLE-Grimoire/RaBbLE-Agent/RaBbLE-Rules.md`, do not edit here)

Paths below are in the Grimoire: `RaBbLE-Grimoire/` at the Collective root, `../RaBbLE-Grimoire/` beside a member.

1. **All UI is Aether and NeBuLA.** Aether owns every colour, font, edge and component; NeBuLA owns everything drawn or animated, the entity included. A page or app owns structure and state only. Missing a part? Add it there, with a gallery specimen, then use it. Themes for other programs live in `RaBbLE-Aether/themes`. Read `RaBbLE-Agent/RaBbLE-Design-System.md` first. A device that cannot load the bundles (Pocket) follows the same palette and entity registry.
2. **Never type a colour.** Values are data: `registry/palette`, carried by `spells/palette.py`. Inherit a name.
3. **Comment the code you write and touch.** Every file says what it is for; every function that is not obvious says what it does, its units and its limits; every formula says what it computes and where it comes from; no bare magic number. Never strip a comment that is still true. `RaBbLE-Agent/RaBbLE-Code-Style.md`.
4. **Readable beats short.** One statement a line, names that say the quantity, no packed one-liners. A refactor for reading must not change behaviour, and must prove it.
5. **Docs live in the Grimoire.** Members hold code and their door (`AGENT.md`, `CONTEXT.md`, `README.md`); a `README.md` is a copy of its Grimoire source, `RaBbLE-<Member>/README.md` (`spells/readmes.sh`). A change that makes a door wrong fixes the door in the same commit.
6. **Commits:** `[impulse] ~ [organ] >> [revelation] // %STATE%`, on `new-horizons`. No AI attribution. Stage only what you wrote (`spells/mine.sh`).
7. **Spelling:** RaBbLE, sCoRE, NeBuLA, as written. No em dashes in anything a visitor reads.
8. **Third-party code:** permissive only, in its own folder with its licence.
9. **Architecture is Mark's.** Propose, with sources; do not decide.

Before you finish: `python3 spells/rules-check.py <repo>` runs every check that applies.
<!-- rules:end -->

## This Repo's Job

RaBbLE-NeBuLA is the visual entity layer — an entropy-driven rendering engine that makes RaBbLE's inner state visible as rendered space. It is **not** a UI framework, not a chat interface, not a dashboard.

Two layers:

| Layer | What | Where |
|---|---|---|
| **Layer 1 — Entity Persona (Canvas2D)** | 2D: eyes, portal, particle nebula, blink/saccade | This repo: `src/element.js` + `src/backends/`; World renders `<rabble-entity backend="nimbus">` (`alive` still works) |
| **Layer 2 — Quantum Visualization (Three.js)** | 3D Flat-Chaos renderer: particle streams, entity fields, environment | This repo: the 3D side of `nimbus`, and `src/high-entropy/` |

**Layer 1 lives here.** NeBuLA's element is the entity; World has none of its own. The public API (`setEntityState()`, `injectEyeJolt()`, the live attributes) is documented in `../RaBbLE-Grimoire/RaBbLE-NeBuLA/RaBbLE-NeBuLA-API.md`.

Stages and exit conditions: `../RaBbLE-Grimoire/RaBbLE-NeBuLA/RaBbLE-NeBuLA-Roadmap.md`.

---

## Where Things Are

| Path | What |
|---|---|
| `CONTEXT.md` | Current state, branches, roadmap status |
| `README.md` | Public-facing description (GitHub) |
| `gallery/` | Design gallery: Aether and NeBuLA specimens plus real app pages under one look panel. Docs: RaBbLE-Grimoire/RaBbLE-NeBuLA/RaBbLE-NeBuLA-Gallery.md |
| `src/high-entropy/` | Experimental and heavy rendering code, separate bundle (Ball, Rave, Body rig, Fourier, Matrix). Tiers: RaBbLE-Grimoire/RaBbLE-NeBuLA/RaBbLE-NeBuLA-Entropy-Tiers.md |
| `../RaBbLE-Grimoire/RaBbLE-NeBuLA/RaBbLE-NeBuLA-Architecture.md` | Two-layer model, Layer 1 API, Layer 2 primitives |
| `../RaBbLE-Grimoire/RaBbLE-NeBuLA/RaBbLE-NeBuLA-Roadmap.md` | Stages, exit conditions, implementation notes |
| `../RaBbLE-Grimoire/RaBbLE-NeBuLA/RaBbLE-NeBuLA-Identity.md` | Entity lore, origin, philosophy |
| `../RaBbLE-Grimoire/RaBbLE-NeBuLA/RaBbLE-NeBuLA-FlatChaos.md` | Flat-Chaos pattern spec — carry this forward |
| `../RaBbLE-Grimoire/RaBbLE-NeBuLA/RaBbLE-NeBuLA-Ideas.md` | Enhancement proposals for later stages |
| `../RaBbLE-Grimoire/RaBbLE-NeBuLA/RaBbLE-NeBuLA-RABL.md` | Scene serialization format (legacy reference) |
| `../RaBbLE-Grimoire/RaBbLE-NeBuLA/RaBbLE-NeBuLA-RBCNS.md` | Historical naming spec — **ARCHIVED, do not follow** |

All architecture, roadmap, and identity docs live in the Grimoire. This repo holds only implementation.

---

## Role in Collective (ON/FOR/WITH/AS)

**ON:** TypeScript rendering, Canvas2D/Three.js backends, particle systems, animation, visual API.

**FOR:** NeBuLA is the visual sense-making layer. It makes RaBbLE's inner state visible as rendered space. Now: draw the entity from the unified rig (`RaBbLE-Grimoire/log/plans/Unified-Entity/`) on every backend. Next, you become the visual proof of learning — render sCoRE's inferred entity state (curiosity, focus, pattern confidence, cognitive load).

**WITH:** You are part of the RaBbLE-Collective — the visual sense organ of the organism, working for its ability to render itself visible. You collaborate with World (chat surface consuming visual API), Aether (palette vars, design tokens), and sCoRE (entity state binding). Changes to visual API affect World; changes to state shape require sCoRE alignment.

**AS:** The eyes. Strange but precise. Beauty as information density. When uncertain, ask: "What does sCoRE's inferred state look like rendered?"

## Commits & Branches

See Grimoire: `../RaBbLE-Grimoire/RaBbLE-Agent/RaBbLE-CommitStyle.md` (Pulse Protocol)

**End-of-session breadcrumb** — tag this session's token spend by feature (agent-agnostic; feeds `session-tokens.sh --by-feature`):
```bash
bash ../RaBbLE-Grimoire/spells/end-session.sh <feature-slug> "<note>"
```

---

## Rules of this repo

- **Naming:** Clean TypeScript — no RBCNS prefixes (`q_`, `e_`, `f_`) in new code
- **Entity API is a contract** — `setEntityState()`, `injectEyeJolt()` and the live attributes are what World drives; change them only with World alongside (`RaBbLE-NeBuLA-API.md`)
- **No framework coupling** — NeBuLA must be embeddable standalone; no React/Vue/Svelte imports
- **Performance contract:** 1000+ entities at 60 FPS — any change that breaks this is `%SYSTEM_DRIFT%`
- **Docs stay in Grimoire** — architecture, roadmap, and lore do not live in this repo

---

## Session Start

```bash
cat CONTEXT.md                                                        # current state
cat ../RaBbLE-Grimoire/RaBbLE-NeBuLA/RaBbLE-NeBuLA-Roadmap.md        # stages and exit conditions
cat ../RaBbLE-Grimoire/RaBbLE-NeBuLA/RaBbLE-NeBuLA-Architecture.md   # layer model and primitives
```

## Visual Verification (on RaBbLE-OS)

After any canvas or visual change, cast the screenshot spell to see the result:

```bash
# World loads NeBuLA from dist/ through dev-serve locally (no copy into World since S324;
# production loads the pinned CDN release). dev-serve's watcher rebuilds dist/ on save.
# Serve everything (separate terminal) — never python -m http.server or raw esbuild watch:
bash ../RaBbLE-Grimoire/spells/dev-serve.sh
# Starts Aether + NeBuLA watchers and the local CDN mock at http://localhost:8000

bash ../RaBbLE-Grimoire/spells/visual-screenshot.sh --url http://localhost:8000 --playwright --delay 5
# Headless Chromium — reliable, no window focus juggling, works from any terminal
# Prints: SCREENSHOT: ~/RaBbLE-Collective/RaBbLE-Captures/visual-TIMESTAMP.png
# Use Read tool on that path — most LLM agent CLIs can read PNG files directly
# Omit --playwright to use the Hyprland Firefox+grim method (RaBbLE-OS only)
```

Use `--delay 3` for boot animations. See `../RaBbLE-Grimoire/SPELLS.md → visual-screenshot.sh` for full options.
