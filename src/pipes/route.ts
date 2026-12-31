// Finds a way for a pipe over the curve of a planet.
import * as THREE from "three";
import { clamp, flatten, lerp, smoothstep, vec } from "../math";
import type { Planet } from "../world/planet";
import { type Point, flatWays } from "./flat";
import { type Line, lineThrough } from "./line";
import { type Joint, joins, type Network } from "./network";
import { CLEAR, RADIUS } from "./shape";

/** metres of pipe in one go */
export const LONGEST = 40;
/** the smallest radius a pipe may bend with */
const TIGHT = 0.95;
/** how many other ways round to try when something is in the way */
const TRIES = 7;
/** how much it goes up or down between two points of its way at most, in metres */
const CLIMB = 0.3;
/** what is this much higher than both its ends is a roof that it goes under, in metres */
const ROOF = 14;
/** what comes out of a machine needs this much room ahead, in metres */
const AHEAD = 3;
/** how high above the ground it may hang, in metres */
const HIGHEST = 16;

export const PROBLEMS = {
  far: "Too far for one piece",
  tight: "Too tight a bend",
  pipe: "Another pipe is in the way",
  solid: "Something is in the way",
  exit: "This would block a way out",
  outputs: "Things come out of both of these",
};
export type Problem = keyof typeof PROBLEMS;
export interface Way {
  line: Line;
  problem?: Problem;
}

/** From one joint to another: a bend at either end and straight in between, over the ground and over other pipes. */
export function findWay(from: Joint & { out: THREE.Vector3 }, to: Joint, planet: Planet, network: Network): Way {
  const { runs } = network;
  const { centre, radius } = planet;
  const a = vec().subVectors(from.at, centre);
  const b = vec().subVectors(to.at, centre);
  const upA = a.clone().normalize();
  const upB = b.clone().normalize();
  const leave = from.out.clone();
  let arrive: THREE.Vector3 | null = null; // the way a pipe would leave the far end, so it faces the pipe
  if (to.out) arrive = flatten(to.out.clone(), upB).normalize();
  else if (to.turn) arrive = flatten(vec().subVectors(a, b), upB).normalize().applyAxisAngle(upB, to.turn);

  // flatten the ground around the middle of the way, where great circles become straight lines
  const north = vec().addVectors(upA, upB).normalize();
  const x = flatten(vec().subVectors(b, a), north).normalize();
  const y = vec().crossVectors(north, x);
  const toMap = (p: THREE.Vector3): Point => [(p.dot(x) * radius) / p.dot(north), (p.dot(y) * radius) / p.dot(north)];
  const heading = ([x1, y1]: Point, [x2, y2]: Point) => Math.atan2(y2 - y1, x2 - x1);

  // a short straight piece at either end
  const lead = Math.min(1, a.distanceTo(b) * 0.2);
  const start = a.clone().addScaledVector(leave, lead);
  const end = arrive ? b.clone().addScaledVector(arrive, lead) : b.clone();
  const p = toMap(start);
  const q = toMap(end);
  const ways = flatWays(
    p,
    heading(p, toMap(start.clone().addScaledVector(leave, 0.1))),
    q,
    arrive && heading(q, toMap(end.clone().addScaledVector(arrive, -0.1))),
  );

  const isRoofed = [a, b].some((at) => planet.radiusAt(at) > at.length());
  let first: Way | undefined;
  for (const flat of ways.slice(0, TRIES)) {
    const directions = flat
      .points()
      .map(([u, v]) => north.clone().multiplyScalar(radius).addScaledVector(x, u).addScaledVector(y, v).normalize());
    const { ground, isUnder } = groundAlong(directions, start.length(), end.length(), planet, isRoofed);
    const { heights, blocked } = lift(directions, ground, start.length(), end.length(), from, to, planet, runs);
    const points = [
      from.at.clone(),
      ...directions.map((d, i) => d.clone().multiplyScalar(heights[i]!).add(centre)),
      to.at.clone(),
    ];
    const line = lineThrough(points, (point) => planet.upAt(point));
    line.frames[0]!.way.copy(leave);
    if (arrive) line.frames[line.last]!.way.copy(arrive).negate();
    let problem = findProblem(line, from, to, planet, runs, blocked);
    if (heights.some((height, i) => height - ground[i]! > HIGHEST)) problem ??= "far";
    if (isUnder && line.frames.some(({ at }) => planet.isRock(at))) problem ??= "solid";
    if (blocksExit(line, from, to, planet, network)) problem ??= "exit";
    const way = { line, problem };
    if (!way.problem) return way;
    first ??= way;
  }
  return first ?? { line: lineThrough([from.at.clone(), to.at.clone()], () => upA), problem: "tight" };
}

/** The only ways out of machines that have no pipe yet. */
export function exits(planet: Planet, { nodes }: Network) {
  const outs = [...nodes].filter((node) => node.role === "out" && node.planet === planet);
  return outs.filter(
    (node) => !node.links.length && !outs.some((other) => other !== node && other.building === node.building),
  );
}
/** Whether it runs right in front of one of those. */
function blocksExit({ frames }: Line, from: Joint, to: Joint, planet: Planet, network: Network) {
  const near = vec();
  return exits(planet, network).some((node) => {
    if (node === from || node === to) return false;
    return frames.some(({ at }) => {
      const ahead = clamp(near.subVectors(at, node.at).dot(node.out), 0, AHEAD);
      return near.copy(node.at).addScaledVector(node.out, ahead).distanceTo(at) < 2.1 * RADIUS;
    });
  });
}

/** What the pipe lies on along the way: whatever is on top, unless one of its ends is under a roof. Then it is the way over
 * the floors above each other that goes up and down the least. */
function groundAlong(
  directions: THREE.Vector3[],
  startHeight: number,
  endHeight: number,
  planet: Planet,
  isRoofed: boolean,
) {
  const tops = directions.map((d) => planet.radiusAt(d));
  if (!isRoofed && Math.max(...tops) < Math.max(startHeight, endHeight) + ROOF) return { ground: tops, isUnder: false };
  const floors = directions.map((d, i) => {
    const all = planet.floorsAt(d);
    return all.length ? all : [tops[i]!];
  });
  let costs = floors[0]!.map((floor) => Math.abs(floor + CLEAR - startHeight));
  const from = floors.slice(1).map((here, i) => {
    const before = floors[i]!;
    const best = here.map((floor) => {
      const sums = before.map((other, k) => costs[k]! + Math.abs(floor - other));
      return sums.indexOf(Math.min(...sums));
    });
    costs = here.map((floor, k) => costs[best[k]!]! + Math.abs(floor - before[best[k]!]!));
    return best;
  });
  costs = costs.map((cost, k) => cost + Math.abs(floors.at(-1)![k]! + CLEAR - endHeight));
  let k = costs.indexOf(Math.min(...costs));
  const ground = [floors.at(-1)![k]!];
  for (let i = from.length - 1; i >= 0; i--) {
    k = from[i]![k]!;
    ground.unshift(floors[i]![k]!);
  }
  return { ground, isUnder: ground.some((floor, i) => floor < tops[i]!) };
}

/** How high the pipe is along the way: above the ground, and over any pipe that isn't high enough to pass under. */
function lift(
  directions: THREE.Vector3[],
  ground: number[],
  startHeight: number,
  endHeight: number,
  from: Joint,
  to: Joint,
  planet: Planet,
  runs: Network["runs"],
) {
  const { centre } = planet;
  let heights = ground.map((g) => g + CLEAR);
  const lowest = ground.map((g) => g + RADIUS + 0.12);
  const last = heights.length - 1;
  const middle = vec().addVectors(from.at, to.at).multiplyScalar(0.5);
  const spread = from.at.distanceTo(to.at) / 2 + 14;
  const here = vec();
  const away = vec();
  for (const run of runs) {
    if (run.planet !== planet || run.middle.distanceTo(middle) > run.reach + spread) continue;
    const joined = [from, to].filter((joint) => joins(joint, run));
    directions.forEach((direction, i) => {
      here
        .copy(direction)
        .multiplyScalar(ground[i]! + CLEAR)
        .add(centre);
      if (joined.some((joint) => joint.at.distanceTo(here) < 3)) return;
      for (let k = 0; k <= run.line.last; k += 3) {
        away.subVectors(run.line.frames[k]!.at, here);
        const far = away.lengthSq();
        const above = away.dot(direction);
        if (far > 25 || far - above * above > 1.7 || above > 2 * RADIUS + 0.1) continue;
        const over = ground[i]! + CLEAR + above + 2 * RADIUS + 0.08;
        lowest[i] = Math.max(lowest[i]!, over);
        heights[i] = Math.max(heights[i]!, over);
      }
    });
  }
  const own = [...lowest];
  // start to climb well before a ledge, and come down after it
  for (const order of [heights.keys(), [...heights.keys()].reverse()]) {
    let before = -Infinity;
    for (const i of order) {
      before = lowest[i] = Math.max(lowest[i]!, before - CLIMB);
      heights[i] = Math.max(heights[i]!, before);
    }
  }
  // pull it smooth, without letting it sink into anything
  heights[0] = startHeight;
  heights[last] = endHeight;
  for (let round = 0; round < 46; round++)
    heights = heights.map((h, i) =>
      i === 0 || i === last ? h : Math.max(lowest[i]!, h * 0.4 + (heights[i - 1]! + heights[i + 1]!) * 0.3),
    );
  let blocked = false;
  for (let i = 1; i < Math.min(5, last); i++) {
    if (own[i]! - startHeight > 0.5 && own[i]! > ground[i]! + RADIUS + 0.2) blocked = true;
    heights[i] = lerp(startHeight, heights[i]!, smoothstep(i, 0, 5));
    heights[last - i] = lerp(endHeight, heights[last - i]!, smoothstep(i, 0, 5));
  }
  return { heights, blocked };
}

function findProblem(
  line: Line,
  from: Joint,
  to: Joint,
  planet: Planet,
  runs: Network["runs"],
  blocked: boolean,
): Problem | undefined {
  if (line.length > LONGEST + 0.5) return "far";
  const step = line.length / line.last;
  const window = Math.max(1, Math.round(0.7 / step));
  for (let i = window; i + window <= line.last; i++)
    if (line.frames[i - window]!.way.angleTo(line.frames[i + window]!.way) > (2 * window * step) / TIGHT)
      return "tight";
  if (blocked || touchesPipe(line, from, to, planet, runs)) return "pipe";
  return touchesSolid(line, from, to, planet) ? "solid" : undefined;
}

function touchesSolid(line: Line, from: Joint, to: Joint, planet: Planet) {
  const step = line.length / line.last;
  const isPort = (joint: Joint) => joint.kind === "port";
  const here = vec();
  for (const { at, up, scale, top: tall, r, isPipe } of planet.solids) {
    if (isPipe) continue;
    const top = tall * scale;
    const slice = top / r.length;
    const wide = r[0]! * scale + 2;
    for (let i = 0; i <= line.last; i += 2) {
      here.subVectors(line.frames[i]!.at, planet.centre).sub(at);
      const high = here.dot(up);
      if (high < -1.5 || high > top + RADIUS || here.length() > wide + top) continue;
      // where it leaves its own machine doesn't count
      if ((i * step < 1.4 && isPort(from)) || ((line.last - i) * step < 1.4 && isPort(to))) continue;
      const body = Math.max(
        0,
        ...r.map((width, k) => (Math.abs((k + 0.5) * slice - high) < RADIUS + slice ? width * scale : 0)),
      );
      if (body && flatten(here, up).length() < body + RADIUS * 0.8) return true;
    }
  }
  return false;
}

/** Whether it runs into another pipe or into itself. Where it joins one doesn't count. */
function touchesPipe({ frames, last, length }: Line, from: Joint, to: Joint, planet: Planet, runs: Network["runs"]) {
  const isClose = (p: THREE.Vector3, q: THREE.Vector3) => p.distanceToSquared(q) < (1.8 * RADIUS) ** 2;
  const step = length / last;
  for (let i = 0; i <= last; i += 2)
    for (let k = i + 2; k <= last; k += 2)
      if ((k - i) * step > 3.2 && isClose(frames[i]!.at, frames[k]!.at)) return true;
  const middle = frames[last >> 1]!.at;
  for (const run of runs) {
    if (run.planet !== planet || run.middle.distanceTo(middle) > run.reach + length / 2 + 2) continue;
    const joined = [from, to].filter((joint) => joins(joint, run));
    for (const { at } of frames) {
      if (joined.some((joint) => joint.at.distanceTo(at) < 2.1 * RADIUS)) continue;
      for (let k = 0; k <= run.line.last; k += 2) if (isClose(at, run.line.frames[k]!.at)) return true;
    }
  }
  return false;
}
