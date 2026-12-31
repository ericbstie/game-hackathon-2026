// A ship: it flies from station to station by its schedule. What it brings to a station goes out there, and what it takes in
// there stays on board until the next one.
import * as THREE from "three";
import { SHIP_ROOM } from "../balance";
import type { Dust } from "../effects";
import { CARRIER, Carrier, HOVER } from "../machines/carrier";
import { Hold } from "../machines/hold";
import { FULL, TAKES, type Tank } from "../machines/machine";
import { clamp, ease, flatten, smoothstep, vec } from "../math";
import { entriesOf, noCounts, type Resource, RESOURCES, sum } from "../resources";
import { hum, playAt } from "../sound";
import type { Frame } from "../world/hitbox";
import type { Dock } from "./dock";
import { Route } from "./route";
import { type Load, Schedule } from "./schedule";

/** its fastest, how fast it gets there and how it slows down again, in metres and seconds */
const TOP = 110;
const FASTER = 13;
const SLOWER = 12;
/** seconds that its engines are on before it lifts off */
const WARM = 1;
/** how fast it goes for every metre above a dock, on its way up and down */
const RISE = 0.6;
const SINK = 0.45;
/** the most that it turns in a second, as an angle */
const TURNS = 1.5;
/** how far from the dock it waits for its turn, and how much further for every ship before it */
const WAITS = 105;
const BEHIND = 18;
/** so far from the dock it is out of the way of the next one */
const CLEAR = 70;
/** so far from the dock it moves along with the station */
const WITH = { all: 140, none: 300 };
/** seconds without anything going in or out before it says so */
const QUIET = 8;

/** How fast it may go, `gone` metres after it left and `left` metres before it lands. */
const limit = (gone: number, left: number) =>
  Math.min(
    TOP,
    1 + gone * RISE,
    Math.sqrt(1 + 2 * FASTER * gone),
    0.8 + left * SINK,
    Math.sqrt(0.6 + 2 * SLOWER * left),
  );
/** Seconds until it lands. */
function timeFor(length: number) {
  let seconds = 0;
  const step = length / 300;
  for (let i = 0; i < 300; i++) seconds += step / limit((i + 0.5) * step, length - (i + 0.5) * step);
  return seconds;
}

interface Flight {
  to: Dock;
  /** beside the dock, to make room */
  isAside: boolean;
  route: Route;
  /** metres that it has gone, and how fast it goes */
  gone: number;
  speed: number;
  /** the station that it left, and where that was then, and where the one it goes to will be */
  from?: { dock: Dock; frame: Frame; isClear?: boolean };
  end: Frame;
}
const copyOf = ({ position, turn }: Frame): Frame => ({ position: position.clone(), turn: turn.clone() });
/** Moves a point along with something that was at `then` and is now at `now`. */
const along = (point: THREE.Vector3, then: Frame, now: Frame) =>
  point
    .clone()
    .sub(then.position)
    .applyQuaternion(then.turn.clone().invert())
    .applyQuaternion(now.turn)
    .add(now.position);

export class Ship implements Tank, Load {
  readonly schedule = new Schedule();
  readonly space = SHIP_ROOM;
  eaten = 0;
  isOpen = false;
  /** where it lies, and how long ago something moved */
  private dock: Dock | null = null;
  idle = 0;
  /** how long its engines have been on before it lifts off */
  private warm = 0;
  private flight: Flight | null = null;
  private readonly hold: Hold;
  private readonly look: Carrier;
  /** what it brought to where it is, that isn't out yet, and how much that was */
  private readonly brought = noCounts();
  private broughtAll = 0;
  private time = Math.random() * 9;

  constructor(
    readonly model: THREE.Object3D,
    /** where it belongs, when it has nothing to do */
    readonly home: Dock,
    private readonly dust: Dust,
    private readonly obstacles: () => THREE.Sphere[],
    /** Whether other ships come to a dock. */
    private readonly isBusy: (dock: Dock, but: Ship) => boolean,
  ) {
    model.scale.setScalar(CARRIER);
    this.look = new Carrier(model, dust);
    this.hold = new Hold(model, SHIP_ROOM);
    // it comes out of the sky
    const way = home.way(-1);
    const high = way.at(-1)!.clone().sub(way[0]!).setLength(150).add(way[0]!);
    model.position.copy(high);
    model.quaternion.copy(home.place(home.berth.at).turn);
    this.fly({ to: home, isAside: false }, [high]);
    this.flight!.speed = 60;
    this.flight!.gone = 1;
    playAt("descend", high, 1.4);
  }

  // ---------- what is in it ----------
  get counts() {
    return this.hold.counts;
  }
  get room() {
    return SHIP_ROOM - this.hold.count;
  }
  get full() {
    return this.hold.count / SHIP_ROOM;
  }
  get out() {
    const left = sum(this.brought);
    return left ? 1 - left / this.broughtAll : 1;
  }
  get port() {
    return this.dock?.isHolding ? this.dock : null;
  }
  wants(resource: Resource, coming: Resource[]) {
    return this.roomFor(resource, coming) ? TAKES : FULL;
  }
  roomFor(_: Resource, coming: Resource[]) {
    return Math.max(0, (this.port ? this.port.room : this.room) - coming.length);
  }
  take(resource: Resource) {
    this.load(resource);
  }
  /** Something comes on board, and stays there until the next stop. */
  load(resource: Resource) {
    this.eaten++;
    this.idle = 0;
    this.hold.add(resource, 0.7);
    playAt("splash", this.model.position, 0.6);
  }
  /** Takes out a lump of what it brought, of what `accepts` says yes to. */
  unload(accepts: (resource: Resource) => boolean) {
    const [resource] = entriesOf(this.brought)
      .map(([resource]) => resource)
      .filter(accepts);
    if (!resource) return null;
    this.brought[resource]--;
    this.idle = 0;
    return this.hold.take(-0.7, resource);
  }
  handle(resource: Resource, by: number) {
    this.counts[resource] += by;
    this.brought[resource] = Math.min(this.brought[resource], this.counts[resource]);
    this.idle = 0;
    this.shake(1);
    playAt("splash", this.model.position, 0.6);
  }
  shake(strength: number) {
    this.hold.shake(strength);
  }
  get words() {
    const { flight, dock } = this;
    if (dock) {
      const isIdle = this.idle > QUIET;
      // the sun has no pipes: what waits there is what the sphere needs later
      if (this.out < 1)
        return isIdle && !dock.isEnd
          ? `Can't unload at ${dock.name}, no pipe takes it away`
          : `Unloading at ${dock.name}`;
      if (!this.schedule.stops.length && isIdle) return "Has no schedule yet";
      if (!this.room) return `Full, at ${dock.name}`;
      return `${isIdle ? "Nothing to load" : "Loading"} at ${dock.name}`;
    }
    if (!flight) return "";
    const { to, isAside, speed, gone } = flight;
    if (isAside) return `Making room at ${to.name}`;
    return `${speed < 1 && gone > 30 && to.ship !== this ? "Waiting for the dock at" : "On its way to"} ${to.name}`;
  }

  // ---------- where it goes ----------
  /** where it should be now */
  private get goal() {
    const { to } = this.schedule;
    if (to) return { to: to as Dock, isAside: false };
    return { to: this.home, isAside: this.isBusy(this.home, this) };
  }
  isLeaving(dock: Dock) {
    const { to, isAside } = this.goal;
    return this.flight ? this.flight.from?.dock === dock : isAside || to !== dock;
  }
  /** The place where it lies, or that it goes to, is gone. */
  lose(dock: Dock) {
    this.schedule.forget(dock);
    if (this.dock === dock) this.dock = null;
  }

  update(dt: number, eye: THREE.Vector3) {
    this.time += dt;
    this.idle += dt;
    this.schedule.update(this);
    const { goal, dock, flight } = this;
    if (dock) {
      // while there is only one stop in the open menu you are still planning
      const isPlanning = this.isOpen && this.schedule.stops.length === 1;
      const stays = isPlanning || (goal.to === dock && !goal.isAside);
      dock.hold(stays);
      if (stays || !dock.isFree) this.warm = 0;
      else if ((this.warm += dt) > WARM) this.leave(dock, goal);
    } else if (!flight) this.fly(goal, [this.model.position.clone()]);
    else if (flight.to !== goal.to || flight.isAside !== goal.isAside) this.turnTo(goal, flight);
    if (this.flight) this.move(this.flight, dt);
    else if (this.dock) {
      const { position, turn } = this.dock.place(this.dock.berth.at);
      this.model.position.copy(position);
      this.model.quaternion.copy(turn);
      this.look.fly(dt, this.warm ? 0.8 : 0, 1);
    }
    this.model.updateMatrixWorld(true);
    this.hold.update(dt, this.model.position.distanceTo(eye) < 260);
  }

  private leave(dock: Dock, goal: Ship["goal"]) {
    dock.berth.harden(false);
    this.dock = null;
    this.fly(goal, goal.isAside ? dock.way(1).slice(0, 2) : dock.way(1), dock);
    playAt("launch", this.model.position, 1.4);
  }
  /** Somewhere else than where it was going. */
  private turnTo(goal: Ship["goal"], { to, from, speed, gone, route }: Flight) {
    to.forget(this);
    from?.dock.forget(this);
    const { position, quaternion } = this.model;
    const way = vec(0, 0, 1).applyQuaternion(quaternion);
    const isUp = gone > 60 && route.length - gone > 60;
    this.fly(
      goal,
      isUp ? [position.clone(), position.clone().addScaledVector(way, 10 + speed * 0.9)] : [position.clone()],
    );
    this.flight!.speed = speed;
    this.flight!.gone = isUp ? speed ** 2 / 2 / FASTER : 0;
  }
  private fly({ to, isAside }: Ship["goal"], out: THREE.Vector3[], dock?: Dock) {
    const { frame, ahead } = to.berth;
    const plan = (end: Frame) => {
      const inwards = isAside ? [to.place(to.berth.aside, end).position] : to.way(-1, end).reverse();
      const isNear = out.at(-1)!.distanceTo(inwards[0]!) < 60;
      return new Route(out, inwards, isNear ? [new THREE.Sphere(end.position, 1)] : this.obstacles());
    };
    let end = copyOf(frame);
    let route = plan(end);
    if (ahead) {
      end = ahead(timeFor(route.length));
      route = plan(end);
    }
    const from = dock && { dock, frame: copyOf(dock.berth.frame) };
    this.flight = { to, isAside, route, gone: 0, speed: 0, from, end };
    if (!isAside) to.expect(this);
  }

  private move(flight: Flight, dt: number) {
    const { model } = this;
    const { route, to, isAside, from, end } = flight;
    const { length } = route;
    let left = length - flight.gone;
    // the place is asked for in time, so that it only slows down when another ship is there
    const isFree = isAside || (left < 420 && to.asks(this));
    const wait = isFree ? 0 : WAITS + BEHIND * Math.max(0, to.queue.indexOf(this) - (to.ship ? 0 : 1));
    const most = isFree
      ? limit(flight.gone, left)
      : Math.min(
          limit(flight.gone, left),
          Math.max(0, (left - wait) * SINK),
          Math.sqrt(2 * SLOWER * Math.max(0, left - wait)),
        );
    const before = flight.speed;
    flight.speed += clamp(most - before, -40 * dt, FASTER * dt);
    flight.gone = Math.min(length, flight.gone + flight.speed * dt);
    left = length - flight.gone;

    const at = (metres: number) => {
      const point = route.at(clamp(metres, 0, length));
      if (from)
        point.lerp(along(point, from.frame, from.dock.berth.frame), 1 - smoothstep(metres, WITH.all, WITH.none));
      return point.lerp(along(point, end, to.berth.frame), 1 - smoothstep(length - metres, WITH.all, WITH.none));
    };
    const { gone } = flight;
    if (from && !from.isClear && (gone > CLEAR || left < 1)) {
      from.isClear = true;
      from.dock.forget(this);
    }
    const position = at(gone);
    // which way is up changes along the way from that of the one station to that of the other
    const up = vec(0, 1, 0).applyQuaternion((from?.dock ?? to).berth.frame.turn);
    up.lerp(vec(0, 1, 0).applyQuaternion(to.berth.frame.turn), smoothstep(gone / length, 0.2, 0.8)).normalize();
    const reach = 14;
    const ahead = at(gone + reach)
      .sub(at(gone - reach))
      .normalize();
    const bend = at(gone + 45)
      .add(at(gone - 45))
      .addScaledVector(position, -2)
      .divideScalar(45 * 45);

    // close to a dock it lies flat, and turns the way it lies there
    const low = (metres: number) => 1 - smoothstep(metres, 12, 95);
    const nose = ahead.clone().addScaledVector(up, -ahead.dot(up) * Math.max(low(gone), low(left)));
    const turn =
      nose.length() > 0.2
        ? facing(nose, up, clamp(bend.dot(vec().crossVectors(up, nose)) * flight.speed * -7, -0.6, 0.6))
        : model.quaternion.clone();
    if (from) turn.slerp(from.dock.place(vec()).turn, 1 - smoothstep(gone, 7, 45));
    turn.slerp(to.place(vec()).turn, isAside ? 1 - smoothstep(left, 0, 25) : 1 - smoothstep(left, 10, 55));
    const angle = model.quaternion.angleTo(turn);
    model.quaternion.rotateTowards(turn, left < 0.5 ? angle : Math.min(angle * ease(4, dt), TURNS * dt));
    // it is never quite still in the air
    const floats = (1 - smoothstep(flight.speed, 1, 12)) * smoothstep(Math.min(gone, isAside ? 99 : left), 6, 20);
    model.position.copy(position).addScaledVector(up, 0.35 * Math.sin(this.time * 1.3) * floats);

    const push = clamp((flight.speed - before) / dt / FASTER, -1, 1);
    // the end that is close by, if it has ground
    const near = gone < left ? from?.dock : isAside ? undefined : to;
    this.look.dust = near && !near.berth.ahead ? this.dust : undefined;
    const thrust = clamp(0.45 + 0.55 * push, isAside && left < 1 ? 0.12 : 0.25, 1);
    hum("ship", model.position, thrust, 90);
    this.look.fly(dt, thrust, near ? clamp(1 - Math.min(gone, left) / HOVER, 0, 0.999) : 0);
    if (!isAside && left < 0.02) this.land(to);
  }
  private land(dock: Dock) {
    this.flight = null;
    this.dock = dock;
    this.idle = 0;
    const at = dock.queue.indexOf(this);
    if (at >= 0) dock.queue.splice(at, 1);
    for (const resource of RESOURCES) this.brought[resource] = dock.berth.takes(resource) ? this.counts[resource] : 0;
    this.broughtAll = sum(this.brought);
    dock.berth.harden(true);
    this.shake(0.8);
    playAt("land", this.model.position, 1.5);
  }
  remove() {
    this.flight?.to.forget(this);
    this.flight?.from?.dock.forget(this);
    this.dock?.forget(this);
    this.model.removeFromParent();
  }
}

/** Turns +z along `nose`, with `up` as far up as that goes, and rolled over by an angle. */
function facing(nose: THREE.Vector3, up: THREE.Vector3, roll: number) {
  const z = nose.clone().normalize();
  const y = flatten(up.clone(), z).normalize();
  const turn = new THREE.Quaternion().setFromRotationMatrix(
    new THREE.Matrix4().makeBasis(vec().crossVectors(y, z), y, z),
  );
  return turn.multiply(new THREE.Quaternion().setFromAxisAngle(vec(0, 0, 1), roll));
}
