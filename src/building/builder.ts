// The tool you hold: aims, shows a hologram of what you are about to build, and builds or removes on a click.
import * as THREE from "three";
import type { Bag } from "../bag";
import { FITS, FITS_SUN, hologram, markForRemoval, REFUSED, toHologram } from "../look/hologram";
import { isTank } from "../machines/machine";
import { Station } from "../machines/station";
import { clamp, flatten, ease, TAU, vec, Y } from "../math";
import type { Change } from "../overlay";
import { priceOf } from "../pictures";
import type { Run } from "../pipes/network";
import { exits, findWay } from "../pipes/route";
import { PipeTool, TURN } from "../pipes/tool";
import { entriesOf, minus, nameOf, noCounts, shortOf, type Some } from "../resources";
import { play } from "../sound";
import type { Story } from "../story";
import { ORBIT } from "../world/orbit";
import type { Place, Planet, Spot } from "../world/planet";
import { SUN_AT } from "../world/sun";
import { REACH, type World } from "../world/world";
import type { Building } from "./building";
import type { Buildings, Seat } from "./buildings";
import { Circle } from "./circle";
import { Coil } from "./coil";
import type { Hand } from "./hand";
import { BuildHud, type State, type Tool } from "./hud";
import { Marks } from "./marks";
import { pictureStructures, type StructureModel } from "./models";
import type { Clicks } from "./mouse";
import type { Structure } from "./structures";

/** how far off you can aim at a place or a building, in metres */
const RANGE = 34;
/** seconds to hold the button to remove something */
const HOLD = 0.7;
/** how long it says so when you let go too soon, or click with nothing picked */
const REMINDER = 1.2;
const MENU = "Build menu";
/** how uneven the ground under something in the open may be, in metres, and how much a slab may lean */
const LEVEL = { open: 1.25, slab: 0.6 };
const STEEPEST = 0.5;
/** how far a machine reaches into the ground, in metres */
const FOOT = 0.4;
/** how far to the side of a lightning bolt the way out of a harvester points at least, as an angle */
const ASIDE = Math.PI / 2;
/** the room that a pipe needs to come out of a machine and bend, in metres */
const BEND = 4;
/** how far off a chest turns towards a way out, in metres */
const CLOSE_BY = 30;
/** how many ways round it tries, and the seconds until it looks again */
const WAYS = 8;
const AGAIN = 0.4;
/** how far from your feet it stands at least, as a part of how far off you can put it down */
const AT_FEET = 0.75;
/** why something can't stand somewhere, when it could a little further on */
const [STEEP, LOW, CLOSE] = ["Too steep here", "Not enough room above", "Too close to something"];
const CAN_MOVE = new Set([STEEP, LOW, CLOSE]);
/** when it can't stand where you aim, it looks for a good place this many times its own width away, and the nearest one wins */
const NEARBY = [0.5, 1, 1.5, 2].flatMap((far) =>
  Array.from({ length: 6 + far * 6 }, (_, i) => ({ far, turn: (i / (6 + far * 6)) * TAU })),
);
/** and no further to the side than this, seen from where you are, as an angle */
const IN_VIEW = 0.5;
/** what faces up less than this is a wall or a roof, and aiming at it means the ground this far in front of it, in metres */
const WALL = 0.25;
const BESIDE_WALL = 0.7;
/** what is this much higher than the place you aim at hangs over it, in metres */
const OVERHANG = 1.6;
const CENTRE = new THREE.Vector2();
/** the middle of something round, and places around its edge */
const ROUND = [[0, 0], ...Array.from({ length: 8 }, (_, i) => [Math.cos((i / 8) * TAU), Math.sin((i / 8) * TAU)])] as [
  number,
  number,
][];

/** how close to the middle of a coil you aim at it, in metres */
const AROUND_ROD = { heights: [0], girth: 1.7, scale: 1 };

const taken = ({ place }: Structure) => (place === "orbit" ? "The sun" : "This planet") + " already has one";

/** What you get for taking it down: all that it cost, and what is in it. */
function refundOf({ structure: { cost }, machine }: Building): Some {
  const some = { ...noCounts(), ...cost };
  if (isTank(machine)) {
    for (const [resource, count] of entriesOf(machine.counts)) some[resource] += count;
    for (const resource of machine.arriving ?? []) some[resource]++;
  }
  if (machine instanceof Station) for (const resource of machine.inside) some[resource]++;
  return Object.fromEntries(entriesOf(some));
}

type Target = { building: Building } | { run: Run };
const isSameTarget = (a: Target | null, b: Target | null) =>
  a === b ||
  (!!a && !!b && ("run" in a ? "run" in b && a.run === b.run : "building" in b && a.building === b.building));

export class Builder {
  tool: Tool | null = null;
  pick: Structure | null = null;
  readonly circle: Circle;
  readonly hud: BuildHud;
  /** what the game wants to say about what you look at with nothing picked, and what a key would do to it (both HTML) */
  note = "";
  key = "";
  /** what a click would do to what is in the bag */
  change: Change | null = null;
  readonly pipeTool: PipeTool;
  /** the second part of what you just placed */
  private readonly coil: Coil | undefined;
  private readonly marks: Marks;
  private readonly material = hologram();
  private readonly ghosts: Map<Structure, THREE.Object3D>;
  /** how high each reaches, in metres */
  private readonly tall: Map<Structure, number>;
  private readonly caster = new THREE.Raycaster();
  /** the hologram that was there in the frame before this one */
  private shown: THREE.Object3D | null = null;
  /** where a click would build */
  private seat: Seat | null = null;
  /** what you point at that would make room for it */
  private old: Building | undefined;
  /** where it goes when it can't stand where you aim */
  private nearby: THREE.Vector3 | null = null;
  /** what you would remove */
  private target: Target | null = null;
  private unmark = () => {};
  private isHolding = false;
  private held = 0;
  private reminder = 0;
  /** how long it still says how to pick something */
  private lost = 0;
  private turns = 0;
  /** how a chest was turned last towards what comes out of a machine */
  private towards: { at: THREE.Vector3; since: number; turn: number } | null = null;
  private state: State = "";
  private time = 0;

  constructor(
    scene: THREE.Scene,
    private readonly camera: THREE.PerspectiveCamera,
    parent: HTMLElement,
    private readonly world: World,
    private readonly buildings: Buildings,
    private readonly hand: Hand,
    private readonly bag: Bag,
    models: Map<Structure, StructureModel>,
    pictures: Record<Tool, string>,
    private readonly story: Story,
  ) {
    this.hud = new BuildHud(parent, pictures);
    const refusal = (structure: Structure) =>
      this.isTaken(structure)
        ? taken(structure)
        : buildings.craft?.isIn && structure.place !== "orbit"
          ? "Get out of the ship first"
          : undefined;
    this.circle = new Circle(
      this.hud.element,
      [...models.keys()],
      pictureStructures(models),
      refusal,
      (one) => this.costOf(one),
      bag,
      story,
    );
    this.pipeTool = new PipeTool(scene, buildings.pipes, (ray, near, far) => this.footing(ray, near, far));
    this.marks = new Marks(scene);
    const second = [...models.values()].find((model) => model.second)?.second;
    this.coil = second && new Coil(scene, buildings, second);
    this.ghosts = new Map(
      [...models].map(([structure, { model }]) => {
        const ghost = toHologram(model, this.material);
        ghost.scale.setScalar(structure.scale);
        ghost.visible = false;
        scene.add(ghost);
        return [structure, ghost];
      }),
    );
    this.tall = new Map(
      [...this.ghosts].map(([structure, ghost]) => [structure, new THREE.Box3().setFromObject(ghost).max.y]),
    );
  }

  /** whether you are choosing or using something, instead of only looking around */
  get isBusy() {
    return !!this.tool && (this.tool !== "build" || !!this.pick || this.circle.isOpen);
  }
  /** What waits for its second part. */
  private get half() {
    return this.coil?.building;
  }
  /** Where that can go. */
  get rods() {
    const place = this.half?.place;
    return place ? this.coil!.around(place.planet!, place.position, place.up) : [];
  }
  /** What the mouse would do now. */
  private get clicks(): Clicks {
    if (this.circle.isOpen) {
      const back = this.circle.isInside ? "Back" : "Close";
      return { left: "Select", right: back, escape: back };
    }
    if (this.half) return { left: "Attach", right: "Take back", escape: "Take back" };
    const right = this.target ? "Remove" : undefined;
    const isPipe = this.tool === "pipe";
    if (isPipe ? !this.pipeTool.isLaying : !this.pick)
      return { left: isPipe ? "Start" : undefined, right, menu: MENU, escape: "Put away" };
    const wheel = isPipe || (this.pick?.place !== "orbit" && !this.old) ? "Rotate" : undefined;
    return { left: "Place", right, wheel, menu: MENU, escape: "Unselect" };
  }

  // ---------- input ----------
  /** Takes out a tool, or puts it away again. */
  toggle(tool: Tool) {
    this.setTool(this.tool === tool ? null : tool);
  }
  setTool(tool: Tool | null) {
    if (tool === "pipe" && this.buildings.craft?.isIn) return play("deny");
    this.takeBack();
    this.circle.close();
    if (tool === this.tool) return;
    this.tool = tool;
    this.pick = null;
    this.stopRemoving();
    this.seat = null;
    this.pipeTool.stop();
    this.hud.setTool(tool);
    if (tool) this.hand.raise();
    play(tool ? "equip" : "close");
  }
  /** Opens the circle, whatever you have in your hands, or closes it again. */
  toggleCircle() {
    if (this.circle.isOpen) return this.closeCircle();
    this.takeBack();
    this.setTool("build");
    this.stopRemoving();
    this.circle.open();
  }
  /** Takes what is pointed at on the circle, or opens it when it is a group. */
  private choose() {
    const { chosen } = this.circle;
    if (!chosen) return this.circle.enter();
    if (this.buildings.craft?.isIn && chosen.place !== "orbit") return play("deny");
    this.circle.close();
    this.pick = chosen;
    this.seat = null;
    this.turns = 0;
    play("select");
  }
  closeCircle() {
    if (!this.circle.isOpen) return;
    this.circle.close();
    play("close");
  }
  press() {
    if (this.circle.isOpen) this.choose();
    else if (this.half) {
      if (!this.coil!.click()) {
        play("deny");
        return this.hud.refuse();
      }
      this.hand.kick = 1;
      play("place");
    } else if (this.tool === "build") {
      if (this.pick) return this.build(this.pick);
      this.lost = REMINDER;
      play("deny");
    } else if (this.tool === "pipe") {
      if (this.pipeTool.click()) this.hand.kick = 0.7;
      else this.hud.refuse();
    }
  }
  /** Starts to remove what you aim at. It goes when you hold on for long enough. `takesOut`: also with nothing in your hands. */
  pressRemove(takesOut = false) {
    if (this.circle.isOpen || this.half) return void this.unselect();
    if (takesOut && !this.tool && !this.buildings.craft?.isIn) this.setTool("build");
    this.isHolding = !!this.tool;
    this.markTarget();
  }
  release() {
    if (this.isHolding && this.target) this.reminder = REMINDER;
    this.isHolding = false;
    this.held = 0;
    this.hud.showHold(0);
    this.markTarget();
  }
  /** Lets go of what you picked, and keeps the tool out. Returns false when there was nothing. */
  private unselect() {
    if (this.circle.isOpen) this.circle.leave() || this.closeCircle();
    else if (this.half) this.takeBack();
    else if (this.tool === "pipe") return this.pipeTool.cancel();
    else if (this.tool === "build" && this.pick) {
      this.pick = null;
      play("close");
    } else return false;
    return true;
  }
  /** One step back: what you picked, and then the tool. Returns false when your hands were empty. */
  back() {
    this.stopRemoving();
    if (this.unselect()) return true;
    if (!this.tool) return false;
    this.setTool(null);
    return true;
  }
  /** Turns what is about to be placed. */
  scroll(steps: number) {
    if (!this.tool || !this.clicks.wheel) return;
    if (this.tool === "pipe") this.pipeTool.scroll(steps);
    else this.turns += steps;
    play("tick");
  }

  /** What you get back for what makes room for it is taken off. */
  private costOf({ id, cost }: Structure) {
    // you pay for the spaceship once, and then it comes to where you are
    if (id === "spaceship" && this.buildings.craft) return {};
    return this.old ? minus(cost, refundOf(this.old)) : cost;
  }
  private build(structure: Structure) {
    if (!this.seat || !this.bag.pay(this.costOf(structure), this.seat.position)) {
      play("deny");
      return this.hud.refuse();
    }
    if (structure.id === "spaceship") this.buildings.park(structure, this.seat);
    else {
      const building = this.buildings.add(structure, this.seat);
      if (structure.isWired) this.coil!.building = building;
    }
    if (structure.one || structure.id === "spaceship") this.pick = null;
    this.seat = null;
    this.hand.kick = 1;
    play("place");
  }
  /** Undoes the first part of something when you don't want to place the second. */
  private takeBack() {
    const { half } = this;
    if (!half) return;
    this.coil!.drop();
    this.remove({ building: half });
  }
  private remove(target: Target) {
    this.stopRemoving();
    if ("run" in target) this.buildings.pipes.remove(target.run);
    else {
      this.bag.add(refundOf(target.building), target.building.model.position);
      this.buildings.remove(target.building);
    }
    this.pipeTool.forget();
    play("remove");
  }

  // ---------- aiming ----------
  /** The ground you point at, no nearer than `near` and no further than `far`. */
  private footing(ray: THREE.Ray, near: number, far: number) {
    const hit = this.world.aimAt(ray);
    const metres = hit ? hit.point.distanceTo(ray.origin) : Infinity;
    if (hit && metres >= near && metres <= far) {
      const up = this.world.nearest(hit.point).upAt(hit.point);
      if (hit.normal.dot(up) > WALL) return hit.point;
      return this.world.under(hit.point.addScaledVector(hit.normal, BESIDE_WALL))?.point ?? null;
    }
    return this.world.under(ray.at(clamp(metres, near, far), vec()))?.point ?? null;
  }
  /** The nearest thing that you aim at, of all that `structureAt` gives a structure for. */
  private aimedAt<T>(
    things: T[],
    placeOf: (thing: T) => Pick<Place, "position" | "up">,
    structureOf: (thing: T) => Pick<Structure, "heights" | "girth" | "scale">,
  ) {
    const { ray } = this.caster;
    const at = vec();
    let best: T | null = null;
    let near = RANGE;
    for (const thing of things) {
      const { position, up } = placeOf(thing);
      const { heights, girth, scale } = structureOf(thing);
      for (const height of heights) {
        at.copy(position).addScaledVector(up, height * scale);
        const off = ray.distanceToPoint(at);
        const ahead = at.sub(ray.origin).dot(ray.direction);
        if (ahead < 0 || ahead > near || off > girth * scale + ahead * 0.03) continue;
        near = ahead;
        best = thing;
      }
    }
    return best;
  }
  /** Whether the place is free, or what stands there makes room. */
  private fits({ over }: Structure, spot: Spot) {
    const there = this.buildings.on(spot);
    return !there || !!over?.includes(there.structure.id);
  }
  /** Whether another harvester fits on a bolt. */
  private hasRoom(spot: Spot) {
    return spot.planet.rods.some((rod) => rod.spot === spot && !this.buildings.isTaken(rod));
  }
  private isTaken(structure: Structure) {
    const planet = structure.place === "orbit" ? undefined : this.world.nearest(this.camera.position);
    return !!structure.one && this.buildings.has(structure, planet);
  }
  private isNew(building: Building, structure: Structure) {
    return building.structure === structure && this.buildings.ageOf(building) < structure.fresh;
  }
  /** A place in the open where you aim or else close by, and why the structure can't stand there. */
  private inTheOpen(structure: Structure): { place: Place; problem?: string } | null {
    const aimed = this.footing(this.caster.ray, structure.near, 26);
    if (!aimed) return null;
    const at = this.beforeYou(aimed, structure.near * AT_FEET);
    const here = this.standAt(structure, at);
    if (!here.problem) this.nearby = null;
    if (!here.problem || !(CAN_MOVE.has(here.problem) || structure.isWired)) return here;
    if (here.problem === CLOSE && this.buildings.all.some((building) => this.isNew(building, structure))) return here;
    // it stays where it was for as long as that is close enough, or it would jump about
    if (this.nearby && this.nearby.distanceTo(at) < NEARBY.at(-1)!.far * structure.wide + 1) {
      const same = this.standAt(structure, this.nearby);
      if (!same.problem) return same;
    }
    this.nearby = null;
    const planet = this.world.nearest(at);
    const up = planet.upAt(at);
    const side = vec(1, 0, 0).cross(up).normalize();
    const way = vec().subVectors(at, this.camera.position);
    for (const { far: times, turn } of NEARBY) {
      const far = times * structure.wide;
      const beside = side.clone().applyAxisAngle(up, turn).multiplyScalar(far).add(at);
      const point = planet.surface(planet.upAt(beside), 0, at.distanceTo(planet.centre) + OVERHANG + far);
      const away = point.clone().sub(this.camera.position);
      if (away.length() < structure.near || away.angleTo(way) > IN_VIEW) continue;
      const there = this.standAt(structure, point);
      if (there.problem) continue;
      this.nearby = point;
      return there;
    }
    return here;
  }
  /** The same place, or one straight ahead when that is right at your feet, where what you build would be all around you. */
  private beforeYou(at: THREE.Vector3, least: number) {
    const { position } = this.camera;
    if (at.distanceTo(position) >= least) return at;
    const planet = this.world.nearest(at);
    const up = planet.upAt(position);
    // looking straight down, ahead is where the top of the picture is
    const ahead = flatten(this.caster.ray.direction.clone(), up);
    if (ahead.length() < 0.2) flatten(ahead.set(0, 1, 0).applyQuaternion(this.camera.quaternion), up);
    const point = ahead.setLength(least).add(position);
    return planet.surface(planet.upAt(point), 0, position.distanceTo(planet.centre) + OVERHANG);
  }
  /** Flat on the slab that is there, or else upright. */
  private standAt(structure: Structure, at: THREE.Vector3): { place: Place; problem?: string } {
    const planet = this.world.nearest(at);
    const slab = planet.slabAt(planet.upAt(at), at.distanceTo(planet.centre) + OVERHANG);
    const flat = slab && this.standOn(structure, at, slab);
    return flat && flat.problem !== STEEP ? flat : this.standOn(structure, at);
  }
  private standOn(structure: Structure, at: THREE.Vector3, slab?: THREE.Vector3): { place: Place; problem?: string } {
    const { wide, foot = FOOT } = structure;
    const planet = this.world.nearest(at);
    const straight = planet.upAt(at);
    const ground = (from: THREE.Vector3) => planet.surface(from, 0, from.length() + OVERHANG);
    const up = slab ?? straight;
    const side = vec(1, 0, 0).cross(up).normalize();
    const middle = vec().subVectors(at, planet.centre);
    // how far the ground around it is above the level that it would stand on
    const around = Array.from({ length: 16 }, (_, i) => {
      const edge = side
        .clone()
        .applyAxisAngle(up, (i / 8) * TAU)
        .multiplyScalar(i < 8 ? wide : wide / 2)
        .add(middle);
      return ground(edge).sub(at).dot(up);
    });
    const heights = [0, ground(middle).sub(at).dot(up), ...around];
    const lowest = Math.min(...heights);
    const highest = Math.max(...heights);
    const local = middle.addScaledVector(up, Math.min(Math.max(0, highest - 0.3), lowest + foot));
    const place = {
      planet,
      position: local.clone().add(planet.centre),
      up,
      turn: new THREE.Quaternion().setFromUnitVectors(Y, up),
    };
    if (this.isTaken(structure)) return { place, problem: taken(structure) };
    if (structure.isWired && !this.coil!.around(planet, place.position, up).length)
      return { place, problem: `Needs ${structure.where}` };
    const isLevel = highest - lowest < (slab ? LEVEL.slab : LEVEL.open + foot - FOOT);
    if (!isLevel || up.angleTo(straight) > STEEPEST) return { place, problem: STEEP };
    if (this.isUnderRock(structure, place, planet)) return { place, problem: LOW };
    const isClose = planet.solids.some((solid) => solid.at.distanceTo(local) < wide + solid.r[0]! * solid.scale + 0.6);
    const isBlocking = exits(planet, this.buildings.pipes.network).some(
      ({ at: mouth, out }) =>
        mouth
          .clone()
          .addScaledVector(out, BEND / 2)
          .distanceTo(place.position) <
        wide + BEND,
    );
    return { place, problem: isClose || isBlocking ? CLOSE : undefined };
  }
  /** Whether rock is in the way of it above the ground. */
  private isUnderRock(structure: Structure, { position, turn }: Place, planet: Planet) {
    const point = vec();
    const { wide } = structure;
    for (let high = OVERHANG; high < this.tall.get(structure)!; high += 0.8)
      for (const [x, z] of ROUND)
        if (
          planet.isRock(
            point
              .set(x * wide, high, z * wide)
              .applyQuaternion(turn)
              .add(position),
          )
        )
          return true;
    return false;
  }
  private inOrbit(structure: Structure): { place?: Place; problem?: string } {
    const { ray } = this.caster;
    const toSun = vec().subVectors(SUN_AT, ray.origin);
    const far = toSun.length();
    const place = this.world.orbitAt(ray, structure.near);
    if (far > ORBIT.far && (!place || toSun.dot(ray.direction) < 0))
      return { problem: far > ORBIT.far + REACH ? "Fly closer to the sun" : "Aim at the sun" };
    if (!place) return { problem: "Too close to the sun, move back" };
    const isClose = place.position.distanceTo(this.camera.position) < structure.near * 0.8;
    return {
      place,
      problem: this.isTaken(structure) ? taken(structure) : isClose ? "Too close, move back" : undefined,
    };
  }
  /** Its front towards you, in steps, plus however far you turned it. A lightning bolt is never right in front of it. */
  private seatOn(place: Place, structure: Structure, spot?: Spot): Seat {
    const { scale, lift, front, place: kind, isWired, ports } = structure;
    if (kind === "orbit") return { place, position: place.position.clone(), turn: place.turn.clone() };
    if (this.old) {
      const { position, quaternion } = this.old.model;
      return { place, spot, position: position.clone(), turn: quaternion.clone(), old: this.old };
    }
    const angleTo = (point: THREE.Vector3) => {
      const to = vec().subVectors(point, place.position).applyQuaternion(place.turn.clone().invert());
      return Math.atan2(to.x, to.z);
    };
    let faces = angleTo(this.camera.position);
    if (isWired) {
      const bolts = this.world.planets.flatMap(({ spots }) => spots).filter((other) => other.kind === "bolt");
      const far = (bolt: Spot) => bolt.position.distanceTo(place.position);
      const bolt = angleTo(bolts.reduce((best, other) => (far(other) < far(best) ? other : best)).position);
      const beside = Math.atan2(Math.sin(faces - bolt), Math.cos(faces - bolt));
      if (Math.abs(beside) < ASIDE) faces = bolt + (beside < 0 ? -ASIDE : ASIDE);
    }
    if (ports.length === 1 && ports[0]!.role === "in") faces += this.towardsPipe(structure, place, faces - front);
    const steps = Math.round((faces - front) / TURN) + this.turns;
    return {
      place,
      spot,
      position: place.position.clone().addScaledVector(place.up, lift * scale),
      turn: place.turn.clone().multiply(new THREE.Quaternion().setFromAxisAngle(Y, steps * TURN)),
    };
  }

  /** How much further something with only one way in turns, for the shortest pipe from the closest way out. */
  private towardsPipe({ ports, scale, lift }: Structure, place: Place, turn: number) {
    const { planet, position, up } = place;
    const last = this.towards;
    if (last && this.time - last.since < AGAIN && last.at.distanceTo(position) < 2) return last.turn - turn;
    const { network } = this.buildings.pipes;
    const far = ({ at }: { at: THREE.Vector3 }) => at.distanceTo(position);
    const from = exits(planet!, network)
      .filter((node) => far(node) < CLOSE_BY)
      .sort((a, b) => far(a) - far(b))[0];
    let best = { turn, length: Infinity };
    for (let i = 0; from && i < WAYS; i++) {
      const angle = turn + (i * TAU) / WAYS;
      const seat = place.turn.clone().multiply(new THREE.Quaternion().setFromAxisAngle(Y, angle));
      const [{ at, out }] = ports as [Structure["ports"][0]];
      const end = {
        kind: "port" as const,
        planet: planet!,
        up,
        at: vec(...at)
          .setY(at[1] + lift)
          .multiplyScalar(scale)
          .applyQuaternion(seat)
          .add(position),
        out: vec(...out).applyQuaternion(seat),
      };
      const { line, problem } = findWay(from, end, planet!, network);
      // it would run through the thing itself
      const isThrough = line.frames.some((frame) => frame.at.distanceTo(position) < end.at.distanceTo(position) - 0.5);
      if (!problem && !isThrough && line.length < best.length) best = { turn: angle, length: line.length };
    }
    this.towards = { at: position.clone(), since: this.time, turn: best.turn };
    return best.turn - turn;
  }

  // ---------- every frame ----------
  update(dt: number, { moved, turned }: { moved: number; turned: THREE.Vector2 }) {
    this.time += dt;
    this.caster.setFromCamera(CENTRE, this.camera);
    if (this.old) this.old.model.visible = true;
    this.old = undefined;
    for (const ghost of this.ghosts.values()) ghost.visible = false;
    let words = "";
    this.state = "";
    this.setTarget(this.tool && !this.circle.isOpen && !this.half ? this.removable() : null);
    const isRemoving = this.isHolding && !!this.target;
    const removal = this.updateRemoval(dt);
    if (this.half) words = this.aimCoil(this.half, dt);
    else if (this.tool === "build" && this.pick && !this.circle.isOpen && !isRemoving)
      words = this.aimBuild(this.pick, dt);
    else {
      this.seat = null;
      this.shown = null;
    }
    if (this.tool === "pipe") {
      this.pipeTool.aim(this.caster.ray, dt, this.world.nearest(this.camera.position));
      words = this.pipeTool.hint;
      this.state = this.pipeTool.state;
    }
    this.pipeTool.update(dt, this.camera.position, this.tool === "pipe");
    this.circle.update();
    this.hud.glow("build", !!this.story.fresh.size);

    this.lost -= dt;
    if (removal) {
      words = removal;
      this.state = "";
    } else if (this.lost > 0 && this.tool === "build" && !this.pick) {
      words = `<kbd>B</kbd> ${MENU}`;
    } else if (this.note && (!this.isBusy || (this.tool === "build" && this.state === "no"))) {
      words = this.note;
      this.state = "";
    } else if (this.key && this.tool === "build") words += `<br>${this.key}`;
    this.hud.say(this.circle.isOpen ? "" : words, this.state);
    this.hud.mouse.show(this.tool ? this.clicks : null);

    const pick = this.tool === "build" && !this.circle.isOpen ? this.pick : null;
    const wanted = this.circle.isOpen ? this.circle.chosen : pick;
    const goes = removal && this.target && "building" in this.target ? this.target.building : null;
    const cost = this.half ? undefined : wanted && this.costOf(wanted);
    this.change = goes ? { some: refundOf(goes), way: 1 } : cost ? { some: cost, way: -1 } : null;
    const spots = this.world.planets.flatMap((planet) => planet.spots);
    this.marks.update(
      dt,
      spots,
      this.camera.position,
      (spot) => {
        if (pick?.isWired) return !this.half && this.hasRoom(spot) ? 1 : 0;
        return !pick || !isMeantFor(pick, spot) || !this.fits(pick, spot) ? 0 : spot === this.seat?.spot ? 0.25 : 1;
      },
      ({ kind, scale }) => {
        const structure = [...this.ghosts.keys()].find(({ place }) => place === kind);
        return structure ? (structure.mark ?? structure.lift) * scale : 0;
      },
    );
    this.hand.update(dt, {
      isOut: !!this.tool,
      isAiming: this.state === "ok",
      isChoosing: this.circle.isOpen,
      moved,
      turned,
    });
  }

  /** Shows where the second part would go, and returns what to say about it. */
  private aimCoil({ structure }: Building, dt: number) {
    this.seat = null;
    this.shown = null;
    const fits = this.coil!.aim(this.caster.ray, this.camera, dt, this.time);
    this.state = fits ? "ok" : "no";
    return `<b>${structure.name}</b>${fits ? "Click to put the coil on it" : "Aim at a lightning bolt close by"}`;
  }
  /** Shows where it would stand, and returns what to say about it. */
  private aimBuild(structure: Structure, dt: number) {
    const say = (words: string) => `<b>${structure.name}${priceOf(this.costOf(structure), this.bag)}</b>${words}`;
    const before = this.seat;
    const wasShown = this.shown;
    this.seat = null;
    this.shown = null;
    let refusal = `Needs ${structure.where}`;
    let place: Place | undefined;
    let spot: Spot | undefined;
    if (structure.place === "open" || structure.place === "orbit") {
      const open = structure.place === "open" ? this.inTheOpen(structure) : this.inOrbit(structure);
      if (open?.problem && this.buildings.all.some((building) => this.isNew(building, structure))) return "";
      place = open?.place;
      if (open?.problem) refusal = open.problem;
      else if (place) this.seat = this.seatOn(place, structure);
    } else {
      const spots = this.world.planets.flatMap((planet) => planet.spots).filter((s) => isMeantFor(structure, s));
      spot =
        this.aimedAt(
          spots,
          (s) => s,
          () => structure,
        ) ?? undefined;
      const building = spot && this.buildings.on(spot);
      if (spot && !this.fits(structure, spot)) return this.isNew(building!, structure) ? "" : "Already built";
      this.old = building;
      place = spot;
      if (spot) this.seat = this.seatOn(spot, structure, spot);
    }
    const short = entriesOf(shortOf(this.bag.counts, this.costOf(structure)));
    if (this.seat && short.length) {
      this.seat = null;
      refusal = `Needs ${short.map(([resource, count]) => `${count} more ${nameOf(resource).toLowerCase()}`).join(" and ")}`;
    }
    if (this.seat && (!before || before.spot !== this.seat.spot)) play("valid");

    const ghost = this.ghosts.get(structure)!;
    this.shown = ghost;
    ghost.visible = true;
    if (this.old) this.old.model.visible = false;
    const slide = ({ position, turn }: { position: THREE.Vector3; turn: THREE.Quaternion }, rate: number) => {
      const k = wasShown === ghost && ghost.position.distanceTo(position) < 30 ? ease(rate, dt) : 1;
      ghost.position.lerp(position, k);
      ghost.quaternion.slerp(turn, k);
    };
    const { color, strength, time } = this.material.uniforms;
    time!.value = this.time;
    const isAtSun = structure.place === "orbit";
    color!.value.set(!this.seat ? REFUSED : isAtSun ? FITS_SUN : FITS);
    strength!.value = this.seat ? (isAtSun ? 1.7 : 1.2) + 0.15 * Math.sin(this.time * 5) : 1.9;
    slide(place ? this.seatOn(place, structure, spot) : this.inFrontOfYou(structure), place ? 20 : 26);
    this.state = this.seat ? "ok" : "no";
    return say(
      !this.seat
        ? refusal
        : structure.place === "orbit" || this.old
          ? "Click to build"
          : "Click to build, scroll to turn",
    );
  }
  /** Nowhere to build: it follows the aim over the ground, far enough off that it never fills the view, or hangs in front of you. */
  private inFrontOfYou({ scale, place, near }: Structure) {
    const { ray } = this.caster;
    if (place === "orbit") return { position: ray.at(near, vec()), turn: this.camera.quaternion };
    const hit = this.world.aimAt(ray);
    const metres = clamp(hit ? hit.point.distanceTo(ray.origin) : 9, 4 + scale * 2, 16);
    const under = this.world.under(ray.at(metres, vec()));
    if (!under) return { position: ray.at(6 + scale * 3, vec()), turn: this.camera.quaternion };
    const up = under.up.clone().lerp(under.normal, 0.3).normalize();
    return { position: under.point, turn: new THREE.Quaternion().setFromUnitVectors(Y, up) };
  }

  /** What you built that you aim at. */
  private removable(): Target | null {
    const { ray } = this.caster;
    // a coil is aimed at by itself, but belongs to its harvester
    const things = this.buildings.all.flatMap((building) => {
      const { place, structure, rod } = building;
      const itself = { building, place, structure };
      return rod
        ? [itself, { building, place: { position: rod.position, up: rod.way }, structure: AROUND_ROD }]
        : [itself];
    });
    const thing = this.aimedAt(
      things,
      ({ place }) => place,
      ({ structure }) => structure,
    );
    const building = thing?.building;
    const pipe = this.buildings.pipes.aimedAt(ray, RANGE);
    const isPipeFirst = pipe && (!building || pipe.far < thing!.place.position.distanceTo(ray.origin) + 1);
    return isPipeFirst ? { run: pipe.run } : building ? { building } : null;
  }
  private stopRemoving() {
    this.isHolding = false;
    this.setTarget(null);
  }
  private setTarget(target: Target | null) {
    if (isSameTarget(target, this.target)) return;
    this.target = target;
    this.held = this.reminder = 0;
    this.hud.showHold(0);
    this.markTarget();
  }
  /** Paints what you are removing for as long as you hold the button. */
  private markTarget() {
    const { target } = this;
    this.unmark();
    this.unmark = () => {};
    if (!target || !this.isHolding) return;
    const marks = (
      "run" in target ? [target.run.live.mesh] : [target.building.model, ...(target.building.parts ?? [])]
    ).map(markForRemoval);
    this.unmark = () => marks.forEach((unmark) => unmark());
    play("charge");
  }
  /** Removes it once you held the button for long enough, and returns what to say until then. */
  private updateRemoval(dt: number) {
    const { target } = this;
    this.reminder -= dt;
    if (!target || (!this.isHolding && this.reminder <= 0)) return "";
    if (this.isHolding) this.held += dt / HOLD;
    if (this.held >= 1) {
      this.remove(target);
      return "";
    }
    this.hud.showHold(this.held);
    return `<b>${"run" in target ? "Pipe" : target.building.structure.name}</b>${this.isHolding ? "Hold to remove" : "Hold right click or <kbd>X</kbd> to remove"}`;
  }
}

const isMeantFor = ({ place, beside }: Structure, { kind, planet }: Spot) =>
  kind === place && (!beside || planet.spots.some((other) => other.kind === beside));
