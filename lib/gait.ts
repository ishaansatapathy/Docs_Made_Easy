// How far the figures really get with every drawing, so their feet stay where they touch the ground.
// All numbers are shares of the body height, measured on the strips: where the planted shoe is, seen from the head.

/** One step of the walk, and where in it each of its four drawings belongs. The other foot follows with drawings 4 to 7. */
const STEP = 0.42;
const WALK = [0, 0.135, 0.225, 0.39];

/** The walking drawing for a way of so many body heights. */
export function walkFrame(way: number): number {
  const step = Math.floor(way / STEP);
  const at = way - step * STEP;
  let best = 0;
  WALK.forEach((x, i) => {
    if (Math.abs(x - at) < Math.abs(WALK[best]! - at)) best = i;
  });
  const next = STEP - at < Math.abs(WALK[best]! - at);
  return ((((step + (next ? 1 : 0)) % 2) + 2) % 2) * 4 + (next ? 0 : best);
}

/** Stairs that fit his legs. */
export const RUN = 0.36;
export const RISE = 0.1;
/** For the four drawings of one stair: where the head and the lowest shoe are, seen from the stair below. */
const CLIMB: [x: number, y: number][] = [[0.26, 0], [0.275, 0.003], [0.42, RISE], [0.495, RISE]];

/** The climbing drawing and its place after so many stairs. */
export function climb(stairs: number): { frame: number; x: number; y: number } {
  const n = Math.floor(stairs);
  const i = Math.min(3, Math.floor((stairs - n) * 4));
  const [x, y] = CLIMB[i]!;
  return { frame: (n % 2) * 4 + i, x: n * RUN + x, y: n * RISE + y };
}
