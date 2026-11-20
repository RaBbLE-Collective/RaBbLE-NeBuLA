# Effects on the unified backend

An effect is one module, `src/effects/<name>.js`. The registry says what it is; the module says how it moves. The
host (`host.js`) does the rest. Worked example: `backdrop-stars.js`. Test: `test/effects.playwright.mjs`.

## The contract

```js
export default {
  id: 'backdrop.stars',     // the registry effect id (base.effects)
  layer: 'backdrop_stars',  // the registry layer id (base.layers); the host draws in registry layer order
  priority: 3,              // optional, checked against the registry: the registry wins and the host warns
  cost: 'low',              // optional, same rule (cost tier: trivial | low | medium | high)
  init(ctx) {},             // once, when the effect first becomes active
  drive(state, dt) {},      // once per frame, before drawing: read inputs, step your simulation
  draw(g) {},               // g: the 2D context in entity world coordinates; read g.globalAlpha at the top as your opacity
  dispose() {},             // on host.dispose()
};
```

The host calls every method on a per-mount instance (`Object.create(module)`), so keep state on `this`, never in
module variables (two mounts on one page must not share state).

### `init(ctx)`
`ctx.params` is the live parameter object (see below, the host rewrites it every frame), `ctx.defaults` the
unreduced defaults (allocate pools from these), `ctx.def` the registry effect definition, `ctx.layer` the layer,
`ctx.util.noise(x)` smooth noise, `ctx.palette` Palette name to hex (`cyan`, `magenta`, `violet`, `text`, ...).
Colours come from `ctx.palette` by name. Never write a hex value or a constant that belongs in the registry.

### `drive(state, dt)`
`state` is built by the backend each frame: `time`, `dt`, `energy`, `heart`, `dim`, `quality`, `boot`
(`{t, done, dormant}`), `view` (`{left, right, top, bottom}` the visible world rectangle), `entity` (`{x, y, s}`),
`poles` (`[hexA, hexB]`), `clock` (Date or null), `audio` (levels array), `sources` (drive source name to number:
`energy`, `input.level`, `condition.dormant`, `expression.sad`; add one in `alive-backend.js hostState()` when an
effect needs a new input and put the name in the registry vocabulary).

### `draw(g)`
Already wrapped in `save()` / `restore()` with the layer's blend (`blend`) and opacity (drives included) applied.
Multiply your own alphas by the `g.globalAlpha` you find on entry. Slots: layers before `portal.back` draw
`behind` the entity, layers after `infinity` in `front`; the backend calls both.

## What the host reads from the registry

| Registry | Host behaviour |
|---|---|
| `profiles.<p>.layers.<id>.enabled`, `support.<surface>` | `enabled: false` or support `none`: never initialised, never drawn |
| `effects.<id>.params` (+ layer `params`) | `ctx.params` = defaults, overlaid by the layer's `params` |
| `support = reduced` and `effects.<id>.reduced` | `ctx.params` gets the `reduced` overrides; the effect starts at level 1 |
| layer `drives` (`param`, `from`, `gain`, `curve`) | `value = base + gain * curve(state.sources[from])`, clamped to the param bounds; `param: opacity` drives the layer opacity |
| `effects.<id>.priority`, `cost.tier` | order of the yield ladder |
| `frame.budget_ms` | the ladder's budget |

## Yield ladder

`YieldLadder` in `backends/canvas2d/frame-budget.js` (schema section 7). The backend feeds `host.frameDone(ms)` the
measured cost of each real frame. After 30 consecutive frames over budget the next effect steps down: full to
reduced to none. Order: highest priority number first (4 decor, then 3 ambient, then 2), then higher cost tier,
then later layer; every effect reaches reduced before any goes to none. Priority 0 (eyes, portals) is never in the
ladder. After 3 s of frames in budget the last step is undone (the wait doubles if it flaps within 10 s). The web
frame governor (60/45/30/20) in the alive backend stays as the last resort below this. Diagnostics:
`unified.effects.modes`, `.shed`, `.entries` (per-effect draw ms).

## Adding an effect

1. The effect, its layer, params, `reduced`, priority, cost tier and per-surface support are in
   `RaBbLE-Grimoire/registry/entity/rabble.entity.json` (add or fill them first, with `sources`). Validate with
   `registry/entity/.venv/bin/python registry/entity/validate.py`, regenerate `src/registry/entity.generated.js` with
   `gen/js.py`, commit the registry first.
2. Write `src/effects/<name>.js` to the contract. `id` and `layer` must match the registry.
3. Add it to `modules.js`.
4. Remove the old drawing from `alive-backend.js` (the effect moves, it is not duplicated) and keep its inputs in
   `hostState()`.
5. Add a case to `test/effects.playwright.mjs`: on at full, gone when shed, back after calm; plus a screenshot.
6. Rebuild `dist/` (the dev-serve watcher does) and run `unified.playwright.mjs` and `deck.playwright.mjs`.

Events (a ring on a pulse, a bolt) are not wired yet: `alive-backend.js` calls effect code only through
`hostState()` today. The first event effect adds `host.emit(name, payload)` and `on(name, payload)` to the contract.
