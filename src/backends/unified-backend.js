/**
 * unified-backend.js: the one 2D web backend (ruling 15). Grows out of nimbus-backend.js: alive's aura,
 * boot and expressions, plus the rig mechanics of rig-face.js, all constants from the registry.
 * <rabble-entity backend="nimbus"> keeps working (it mounts createNimbus with the `web` profile).
 *
 *   const u = mount(el, { profile: 'pocket_web', imu: 'dock' });
 *   u.setState({ pose, mode, swap, turn, look: {x, y}, audio: [levels], clock, t });
 *   u.look(x, y); u.audio(levels); u.clock(dateOrMs); u.meshSide('left'|'right'); u.backdrop(elOrCanvas);
 *   const img = u.snapshot();   // ImageData
 *   u.setQuality(0..1); u.destroy();
 *
 * Profiles: 'base' (= registry `web`), 'web', 'pocket_web' (head-on 0 degrees, no infinity, dock IMU).
 * opts.clock: 'external' stops the rAF loop; the host advances time with setState({t}) or step(dt).
 */
import { createNimbus } from './nimbus-backend.js';
import { profileName } from './rig-face.js';
import { resolveProfile } from '../registry/entity.generated.js';

const STATES = ['idle', 'listening', 'speaking', 'thinking'];
const MOODS = ['ponder', 'process', 'insight', 'curious'];
const EMOTIONS = ['calm', 'joy', 'sad', 'angry'];
const leaf = (s) => String(s || '').split('.').pop();

/** @returns {object} the alive API plus setEntityState(object), setState(object), snapshot, setQuality, destroy */
export function createUnified(host, opts = {}) {
  const pname = profileName(opts.profile);
  const pocket = pname.startsWith('pocket');
  const imu = opts.imu || (pocket ? 'dock' : 'live');
  const base = createNimbus(host, {
    autoboot: pocket ? opts.boot === true : opts.autoboot, autonomous: !pocket && opts.autonomous !== false, interactive: !pocket && opts.interactive !== false,
    trackWindow: !pocket && opts.trackWindow !== false, holdToListen: false, skippable: true, renderer: 'webgl',
    preserveDrawingBuffer: true, ...opts, profile: pname, imu,
  });
  if (pocket && opts.boot !== true) base.wake(); // a mirror shows the entity at once (opts.boot: true plays the registry boot)
  const fixed = resolveProfile(pname).camera.fixed_elevation_deg;
  let prev = { swap: false, turn: false }, clockT = null;
  const rect = () => host.getBoundingClientRect();

  function applyState(s) {
    if (typeof s === 'string') { nimbusSetState(s); return; }
    if (!s) return;
    const name = leaf(s.pose || s.mode);
    if (STATES.includes(name)) nimbusSetState(name);
    else if (MOODS.includes(name)) base.setMood(name);
    else if (EMOTIONS.includes(name)) base.setEmotion(name);
    if (s.mode && s.pose && STATES.includes(leaf(s.mode))) nimbusSetState(leaf(s.mode));
    if (s.look) { const r = rect(); base.attend(r.left + r.width * (0.5 + (s.look.x || 0) * 0.5), r.top + r.height * (0.5 + (s.look.y || 0) * 0.5), 1.2); }
    if (Array.isArray(s.audio)) base.setAudio(s.audio);
    if (s.clock !== undefined) base.setClock(s.clock);
    for (const k of ['swap', 'turn']) { // edge-triggered: a move starts when the flag rises
      const on = !!s[k];
      if (on && !prev[k]) base[k]();
      if (s[k] !== undefined) prev[k] = on;
    }
    // t only drives the simulation when the host owns the clock (opts.clock 'external'); on the self-running loop a host's wall-clock t is ignored
    if (typeof s.t === 'number' && opts.clock === 'external') { if (clockT !== null && s.t > clockT) base.step(s.t - clockT); clockT = s.t; }
  }
  const nimbusSetState = base.setState, nimbusSetEntityState = base.setEntityState;
  const api = Object.assign(base, {
    name: 'unified', profile: pname, fixedElevationDeg: fixed == null ? null : fixed,
    setState(s) { if (typeof s === 'string' || s == null) return nimbusSetState(s); applyState(s); },
    setEntityState(s) { if (typeof s === 'string') return nimbusSetEntityState(s); applyState(s); },
    /** Gaze, -1..1 on each axis (eased by the rig). */
    look(x, y, dur) { if (dur) { const r = rect(); base.attend(r.left + r.width * (0.5 + (x || 0) * 0.5), r.top + r.height * (0.5 + (y || 0) * 0.5), dur); } else applyState({ look: { x, y } }); },
    audio(levels) { base.setAudio(levels); },
    clock(v) { base.setClock(v); },
    destroy() { base.dispose(); },
  });
  return api;
}

export const mount = (el, opts) => createUnified(el, opts);
