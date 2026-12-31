// Tells you what to do next, one thing at a time: in light above the builder tool, and by lighting up in the world what it is
// about.
import * as THREE from "three";
import { COSTS } from "../balance";
import type { Hand } from "../building/hand";
import type { Game } from "../game";
import { CARRIER } from "../machines/carrier";
import { flatten, vec } from "../math";
import { entriesOf, nameOf, shortOf } from "../resources";
import { play } from "../sound";
import type { World } from "../world/world";
import { Beacon, type Lit } from "./beacon";
import { type Line, LINES, type Thing } from "./lines";
import { Pane } from "./pane";
import { firstOf } from "./travel";

/** something else has to be this much closer before that is lit up instead */
const RATHER = 0.6;
/** how high something is that you can still see over the horizon, in metres, and how much further away it counts as when not */
const HIGH = 4;
const BEHIND = 2.5;
/** You look at something when it is no further than this from the middle, for close by and for far away, and it stays that way
 * for a little more. */
const CLOSE = 45;
const ASIDE = { close: 0.5, far: 0.2, more: 1.25 };
/** how wide the light around a piece of a bolt is, in metres */
const AROUND_ROD = 1.7;
/** from here on, or behind the horizon, it says how far away it is, in metres */
const FAR = 90;

const positionOf = (thing: Thing) =>
  "centre" in thing
    ? thing.centre
    : "place" in thing
      ? thing.place.position
      : "schedule" in thing
        ? thing.model.position
        : thing.position;
/** The planet it is on, or that it is, and for a cargo ship the one that it belongs to. */
function planetOf(thing: Thing, world: World) {
  if ("file" in thing) return thing;
  const isInSpace = "centre" in thing || ("structure" in thing && thing.structure.place === "orbit");
  if (isInSpace) return undefined;
  return world.nearest("schedule" in thing ? thing.home.place(thing.home.berth.at).position : positionOf(thing));
}
function litOf(thing: Thing): Lit | null {
  if ("centre" in thing) return null;
  if ("building" in thing) return litOf(thing.building);
  if ("schedule" in thing) {
    const { position, quaternion } = thing.model;
    return { position, turn: quaternion, wide: CARRIER * 1.1, model: thing.model };
  }
  if ("way" in thing) {
    const { position, way } = thing;
    const turn = new THREE.Quaternion().setFromUnitVectors(vec(0, 1, 0), way);
    return { position: position.clone().addScaledVector(way, -1), turn, wide: AROUND_ROD };
  }
  if (!("place" in thing)) return { position: thing.position, turn: thing.turn, wide: thing.scale * 1.35 };
  const { place, structure, model } = thing;
  if (structure.place === "orbit") return null;
  return { position: place.position, turn: place.turn, wide: structure.girth * structure.scale * 1.15, model };
}
/** The planet it is at, when that is between you and it. */
function planetBefore(thing: Thing, eye: THREE.Vector3, world: World) {
  if ("centre" in thing) return undefined;
  const planet = world.nearest(positionOf(thing));
  const from = vec().subVectors(eye, planet.centre);
  const to = vec().subVectors(positionOf(thing), planet.centre);
  const ground = Math.min(planet.radius, from.length(), to.length());
  const horizon = Math.acos(ground / from.length()) + Math.acos(ground / (to.length() + HIGH));
  return from.angleTo(to) > horizon ? planet : undefined;
}
/** From your eye to it, or to where it would rise over the horizon. */
function wayTo(thing: Thing, eye: THREE.Vector3, world: World) {
  const way = vec().subVectors(positionOf(thing), eye);
  const planet = planetBefore(thing, eye, world);
  if (!planet) return way;
  const up = vec().subVectors(eye, planet.centre);
  const edge = Math.min(1, planet.radius / up.length());
  up.normalize();
  const far = way.length();
  return flatten(way, up)
    .setLength(far * edge)
    .addScaledVector(up, -far * Math.sqrt(1 - edge * edge));
}

export class Guide {
  private step = 0;
  private isAimed = false;
  private things: Thing[] = [];
  private readonly beacons: Beacon[] = [];
  /** where the words come from in your spaceship */
  private projector: THREE.Object3D | null = null;

  constructor(
    private readonly scene: THREE.Scene,
    private readonly pane: Pane,
    private readonly hand: Hand,
  ) {
    pane.standOn(hand.tip, false);
  }

  private get line(): Line | undefined {
    return LINES[this.step];
  }
  update(dt: number, game: Game, isStill: boolean) {
    const { story, builder, inventory, overlay, camera, world } = game;
    const before = this.step;
    while (this.line?.follows && !LINES[this.step - 1]!.isDone(game)) this.step--;
    while (this.line?.isDone(game)) this.step++;
    if (this.step > before && before) play("valid");
    // the next thing can take a while to come
    const next = this.line?.takes && !story.offers.has(this.line.takes) ? undefined : this.line;
    this.things = next?.about?.(game).flatMap((some) => this.nearest(some, camera.position, world) ?? []) ?? [];
    const [thing] = this.things;
    const first = next && firstOf(next, thing, thing && planetOf(thing, world), game);
    if (first) this.things = first.about ? [first.about] : [];
    const line = first ?? next;
    const isMeant = (thing: Thing) =>
      thing === inventory.tank || ("machine" in thing && thing.machine === inventory.tank);
    overlay.lead = (next?.about?.(game).flat().some(isMeant) && next.puts) || [];
    builder.circle.lead(line?.takes);
    builder.pipeTool.lead = this.things.filter((thing) => "structure" in thing);
    builder.hud.glow("pipe", !first && next?.tool === "pipe" && builder.tool !== "pipe");
    const isSeated = !!game.craft?.isIn;
    const projector = (isSeated && game.craft!.projector) || null;
    if (projector !== this.projector) this.pane.standOn((this.projector = projector) ?? this.hand.tip, !!projector);
    const isBusy = builder.circle.isOpen || inventory.isOpen;
    const way = this.way(camera, world);
    if (line && !isBusy) this.pane.say(line.words, first ? this.farTo(first.about, game) : this.noteOn(next!, game));
    else this.pane.say("");
    this.pane.update(dt, way && this.turnTo(way, camera), this.isAimed, isSeated || !!builder.tool, isStill);
    this.light(dt, camera.position);
  }

  private nearest(things: Thing[], eye: THREE.Vector3, world: World) {
    const farTo = (thing: Thing) =>
      positionOf(thing).distanceTo(eye) *
      (this.things.includes(thing) ? RATHER : 1) *
      (planetBefore(thing, eye, world) ? BEHIND : 1);
    return things.reduce<Thing | null>((best, thing) => (best && farTo(best) <= farTo(thing) ? best : thing), null);
  }
  /** Where the first of them is, as seen by the eye. */
  private way(camera: THREE.PerspectiveCamera, world: World) {
    const [thing] = this.things;
    if (!thing) return null;
    const way = wayTo(thing, camera.position, world);
    const far = way.length();
    way.applyQuaternion(camera.quaternion.clone().invert());
    const size = "centre" in thing ? thing.radius / far : 0;
    const aside = far < CLOSE ? ASIDE.close : Math.max(ASIDE.far, size);
    this.isAimed = way.angleTo(vec(0, 0, -1)) < aside * (this.isAimed ? ASIDE.more : 1);
    return way;
  }
  /** Which way the arrow points on the screen: at what is in front of you, and else to the side where you have to turn. */
  private turnTo({ x, y, z }: THREE.Vector3, camera: THREE.PerspectiveCamera) {
    if (z > 0) return new THREE.Vector2(Math.hypot(x, z) * (Math.sign(x) || 1), y);
    const { fov, aspect } = camera;
    const high = Math.tan(THREE.MathUtils.degToRad(fov / 2));
    const { sign } = this.pane;
    const from = this.projector ? sign.getWorldPosition(vec()).project(camera) : this.hand.onScreen(sign);
    return new THREE.Vector2(x + z * from.x * high * aspect, y + z * from.y * high);
  }
  private noteOn({ needs: own, note, takes }: Line, game: Game) {
    if (note) return note(game);
    const { counts } = game.bag;
    const needs = own ?? (takes && COSTS[takes]);
    const [short] = needs ? entriesOf(shortOf(counts, needs)) : [];
    if (needs && short) {
      const [resource] = short;
      const count = `${counts[resource]} of ${needs[resource]}`;
      return own ? count : `${nameOf(resource)}: ${count}`;
    }
    return this.farTo(this.things[0], game);
  }
  private farTo(thing: Thing | undefined, game: Game) {
    if (!thing) return "";
    const { position } = game.camera;
    const far = positionOf(thing).distanceTo(position) - ("centre" in thing ? thing.radius : 0);
    return far > FAR || planetBefore(thing, position, game.world) ? `${Math.round(far / 10) * 10} m` : "";
  }
  private light(dt: number, eye: THREE.Vector3) {
    for (const beacon of this.beacons) if (!this.things.includes(beacon.thing as Thing)) beacon.stop();
    for (const thing of this.things) {
      if (this.beacons.some((beacon) => beacon.thing === thing)) continue;
      const lit = litOf(thing);
      if (!lit) continue;
      let beacon = this.beacons.find(({ isFree }) => isFree);
      if (!beacon) this.beacons.push((beacon = new Beacon(this.scene)));
      beacon.start(thing, lit);
    }
    for (const beacon of this.beacons) beacon.update(dt, eye);
  }
}
