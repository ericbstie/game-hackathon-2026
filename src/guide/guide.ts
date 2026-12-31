// Tells you what to do next, one thing at a time: in light above the builder tool, and by lighting up in the world what it is
// about.
import * as THREE from "three";
import type { Hand } from "../building/hand";
import type { Game } from "../game";
import { CARRIER } from "../machines/carrier";
import { vec } from "../math";
import { play } from "../sound";
import { Beacon, type Lit } from "./beacon";
import { type Line, LINES, type Thing } from "./lines";
import { Pane } from "./pane";

/** something else has to be this much closer before that is lit up instead */
const RATHER = 0.6;
/** you find it yourself when it is this close, in metres, and no further than this from where you look */
const CLOSE = 45;
const ASIDE = 0.55;

const positionOf = (thing: Thing) =>
  thing instanceof THREE.Vector3
    ? thing
    : "centre" in thing
      ? thing.centre
      : "place" in thing
        ? thing.place.position
        : "schedule" in thing
          ? thing.model.position
          : thing.position;
function litOf(thing: Thing): Lit | null {
  if (thing instanceof THREE.Vector3 || "centre" in thing) return null;
  if ("schedule" in thing) {
    const { position, quaternion } = thing.model;
    return { position, turn: quaternion, wide: CARRIER * 1.1, model: thing.model };
  }
  if (!("place" in thing)) return { position: thing.position, turn: thing.turn, wide: thing.scale * 1.35 };
  const { place, structure, model } = thing;
  if (structure.place === "orbit") return null;
  return { position: place.position, turn: place.turn, wide: structure.girth * structure.scale * 1.15, model };
}

export class Guide {
  private step = 0;
  private things: Thing[] = [];
  private readonly beacons: Beacon[] = [];

  constructor(
    private readonly scene: THREE.Scene,
    private readonly pane: Pane,
    hand: Hand,
  ) {
    hand.tip.add(pane.group);
  }

  private get line(): Line | undefined {
    return LINES[this.step];
  }
  update(dt: number, game: Game, isStill: boolean) {
    const { story, builder, inventory, camera } = game;
    const before = this.step;
    while (this.line?.follows && !LINES[this.step - 1]!.isDone(game)) this.step--;
    while (this.line?.isDone(game)) this.step++;
    if (this.step > before && before) play("valid");
    // the next thing can take a while to come
    const line = this.line?.takes && !story.offers.has(this.line.takes) ? undefined : this.line;
    this.things = line?.about?.(game).flatMap((some) => this.nearest(some, camera.position) ?? []) ?? [];
    builder.circle.lead(line?.takes);
    builder.hud.glow("pipe", line?.tool === "pipe" && builder.tool !== "pipe");
    const isBusy = builder.circle.isOpen || inventory.isOpen;
    this.pane.say(line && !isBusy ? line.words : "");
    this.pane.update(dt, this.way(camera), !!builder.tool, isStill);
    this.light(dt, camera.position);
  }

  private nearest(things: Thing[], eye: THREE.Vector3) {
    const farTo = (thing: Thing) => positionOf(thing).distanceTo(eye) * (this.things.includes(thing) ? RATHER : 1);
    return things.reduce<Thing | null>((best, thing) => (best && farTo(best) <= farTo(thing) ? best : thing), null);
  }
  /** Where the first of them is, as seen by the eye, unless you look at it from close by. */
  private way(camera: THREE.PerspectiveCamera) {
    const [thing] = this.things;
    if (!thing) return null;
    const way = vec().subVectors(positionOf(thing), camera.position);
    const far = way.length();
    way.applyQuaternion(camera.quaternion.clone().invert());
    return far < CLOSE && way.angleTo(vec(0, 0, -1)) < ASIDE ? null : way;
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
