/**
 * entity-geometry.js: derives pixel geometry from the registry body (hand-written; formulas only,
 * no entity numbers live here). Every number comes from entity.generated.js.
 * body.eye.w is the unit (ew); eye.h, portal.w, spacing are in ew; portal.flatten is portal h / portal w;
 * portal_y.default is the portal-centre offset from the eye centre in eye half-heights.
 */
import { resolveProfile } from './entity.generated.js';

/** @param {string} profile registry surface profile  @param {number} unit pixels (or world units) per ew */
export function bodyGeometry(profile = 'web', unit) {
  const b = resolveProfile(profile).body;
  const eyeRx = b.eye.w / 2 * unit, eyeRy = b.eye.h / 2 * unit;
  const porRx = b.portal.w / 2 * unit, porRy = porRx * b.portal.flatten;
  return {
    eyeRx, eyeRy, porRx, porRy,
    eyeX: b.spacing / 2 * unit,                 // eye centre to the midline
    porOff: b.portal_y.default * eyeRy,         // portal centre from eye centre (rest)
    portalYRatio: b.portal_y.default,           // in eye half-heights
    unitFu: b.unit_fu,
  };
}
