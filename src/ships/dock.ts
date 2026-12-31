// Where a ship lies at a station: it holds on to one ship at a time with its arm, and things go through that both ways.
import * as THREE from "three";
import type { Arm } from "../machines/carrier";
import { vec } from "../math";
import { COLOURS, type Resource } from "../resources";
import { playAt } from "../sound";
import type { Frame } from "../world/hitbox";
import type { Port } from "./schedule";
import type { Ship } from "./ship";

/** seconds for the arm to go out or in, metres a second through it, and seconds between two lumps */
const REACH = 0.7;
const SPEED = 6.5;
export const APART = 0.15;
/** how far to the side of the way out ships leave and come in, in metres */
const LANE = 16;

export interface Berth {
  /** the station that it is part of, which can move, and where that will be after some seconds */
  frame: Frame;
  ahead?(seconds: number): Frame;
  /** where a ship lies, in metres from the middle of the station, and how it is turned */
  at: THREE.Vector3;
  turn: THREE.Quaternion;
  /** the way out from there, from near to far, and where a ship waits that makes room */
  out: THREE.Vector3[];
  aside: THREE.Vector3;
  arm: Arm;
  /** Whether it takes something out of a ship at all. What it never takes stays on board. */
  takes(resource: Resource): boolean;
  /** Whether something can come out of the ship now, when this is already on its way. */
  accepts(resource: Resource, coming: Resource[]): boolean;
  /** Something came out of the ship. */
  take(resource: Resource): void;
  /** Makes the ship solid that lies here, or not any more. */
  harden(isThere: boolean): void;
}

export class Dock implements Port {
  /** the ship that lies here, or that is coming down or leaving */
  ship: Ship | null = null;
  /** those that are on their way here, the first one first */
  readonly queue: Ship[] = [];
  private reach = 0;
  private isWanted = false;
  private since = 0;
  private lumps: { resource: Resource; s: number; isLoading: boolean }[] = [];

  constructor(
    readonly name: string,
    readonly berth: Berth,
  ) {}

  get isEnd() {
    return !!this.berth.ahead;
  }
  /** Whether the arm holds on to the ship. */
  get isHolding() {
    return this.reach === 1 && this.isWanted;
  }
  /** Whether the arm is in, with nothing on its way. */
  get isFree() {
    return this.reach === 0;
  }
  /** What is on its way through the arm. */
  get lumpsInside() {
    return this.lumps.map(({ resource }) => resource);
  }
  /** how many more lumps the ship here can take */
  get room() {
    if (!this.isHolding) return 0;
    return this.ship!.room - this.lumps.filter(({ isLoading }) => isLoading).length;
  }

  /** Whether this ship can come down now. From then on the place is for that ship. */
  asks(ship: Ship) {
    if (!this.ship && (this.queue[0] ?? ship) === ship) this.ship = ship;
    return this.ship === ship;
  }
  expect(ship: Ship) {
    if (!this.queue.includes(ship)) this.queue.push(ship);
  }
  /** This ship isn't coming, or it has left. */
  forget(ship: Ship) {
    const at = this.queue.indexOf(ship);
    if (at >= 0) this.queue.splice(at, 1);
    if (this.ship === ship) this.ship = null;
  }
  /** Reaches out to the ship that is here, or lets it go once nothing is on its way any more. */
  hold(isWanted: boolean) {
    this.isWanted = isWanted;
  }
  /** Something goes on board. */
  load(resource: Resource) {
    this.lumps.push({ resource, s: 0, isLoading: true });
  }

  /** A place and a turn there, from the frame of the station to the world. */
  place(at: THREE.Vector3, { position, turn } = this.berth.frame): Frame {
    return {
      position: at.clone().applyQuaternion(turn).add(position),
      turn: turn.clone().multiply(this.berth.turn),
    };
  }
  /** The way out from where the ship lies. Ships leave on one side and come in on the other. */
  way(side: 1 | -1, frame = this.berth.frame) {
    const { at, out } = this.berth;
    const far = out.at(-1)!.clone();
    far.x += side * LANE;
    return [at, ...out.slice(0, -1), far].map((point) => this.place(point, frame).position);
  }

  update(dt: number) {
    const { arm, accepts, take } = this.berth;
    const wasHolding = this.reach === 1;
    if (this.isWanted) this.reach = Math.min(1, this.reach + dt / REACH);
    else if (!this.lumps.length) this.reach = Math.max(0, this.reach - dt / REACH);
    arm.slide(this.reach);
    if (this.reach === 1 && !wasHolding) {
      playAt("dock", arm.live.mesh.getWorldPosition(vec()));
      this.ship?.shake(0.5);
    }

    this.since += dt;
    if (this.isHolding && this.since > APART) {
      const out = this.ship!.unload((resource) => accepts(resource, this.lumpsInside));
      if (out) {
        playAt("unload", this.ship!.model.position, 0.7);
        this.since = 0;
        this.lumps.push({ resource: out, s: arm.length, isLoading: false });
      }
    }
    arm.live.clear();
    this.lumps = this.lumps.filter((lump) => {
      lump.s += (lump.isLoading ? SPEED : -SPEED) * dt;
      arm.live.show(lump.s, 1, COLOURS[lump.resource]);
      if (lump.s > 0 && lump.s < arm.length) return true;
      if (lump.isLoading) this.ship?.load(lump.resource);
      else take(lump.resource);
      return false;
    });
  }
}
