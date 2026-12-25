// The tool you hold: aims, shows a hologram of what you are about to build, and builds or removes on a click.
import * as THREE from "three";
import { FITS, FITS_SUN, hologram, markForRemoval, REFUSED, toHologram } from "../look/hologram";
import { clamp, ease, TAU, vec, Y } from "../math";
import type { Run } from "../pipes/network";
import { PipeTool, TURN } from "../pipes/tool";
import { play } from "../sound";
import type { Place, Spot } from "../world/planet";
import type { World } from "../world/world";
import type { Building } from "./building";
import type { Buildings, Seat } from "./buildings";
import { Circle } from "./circle";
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
/** how uneven the ground under something in the open may be, in metres */
const LEVEL = 1.25;
const CENTRE = new THREE.Vector2();

const taken = ({ place }: Structure) => (place === "orbit" ? "The sun" : "This planet") + " already has one";

type Target = { building: Building } | { run: Run };
const isSameTarget = (a: Target | null, b: Target | null) =>
  a === b ||
  (!!a && !!b && ("run" in a ? "run" in b && a.run === b.run : "building" in b && a.building === b.building));

export class Builder {
  tool: Tool | null = null;
  pick: Structure | null = null;
  readonly circle: Circle;
  /** what the game wants to say about what you look at with nothing picked, and what a key would do to it (both HTML) */
  note = "";
  key = "";
  private readonly hud: BuildHud;
  private readonly pipeTool: PipeTool;
  private readonly marks: Marks;
  private readonly material = hologram();
  private readonly ghosts: Map<Structure, THREE.Object3D>;
  private readonly caster = new THREE.Raycaster();
  /** the hologram that was there in the frame before this one */
  private shown: THREE.Object3D | null = null;
  /** where a click would build */
  private seat: Seat | null = null;
  private target: Target | null = null;
  private unmark = () => {};
  private isHolding = false;
  private held = 0;
  private turns = 0;
  private state: State = "";
  private time = 0;

  constructor(
    scene: THREE.Scene,
    private readonly camera: THREE.PerspectiveCamera,
    parent: HTMLElement,
    private readonly world: World,
    private readonly buildings: Buildings,
    private readonly hand: Hand,
    models: Map<Structure, StructureModel>,
  ) {
    this.hud = new BuildHud(parent);
    const refusal = (structure: Structure) => (this.isTaken(structure) ? taken(structure) : undefined);
    this.circle = new Circle(this.hud.element, [...models.keys()], pictureStructures(models), refusal);
    this.pipeTool = new PipeTool(scene, buildings.pipes, (ray, near, far) => this.footing(ray, near, far));
    this.marks = new Marks(scene);
    this.ghosts = new Map(
      [...models].map(([structure, { model }]) => {
        const ghost = toHologram(model, this.material);
        ghost.scale.setScalar(structure.scale);
        ghost.visible = false;
        scene.add(ghost);
        return [structure, ghost];
      }),
    );
  }

  /** whether you are choosing or using something, instead of only looking around */
  get isBusy() {
    return !!this.tool && (this.tool !== "build" || !!this.pick || this.circle.isOpen);
  }
  /** What the mouse would do now. */
  private get clicks(): Clicks {
    if (this.circle.isOpen) return { left: "Select", right: "Close" };
    if (this.tool === "remove") return { left: "Remove" };
    if (this.tool === "pipe" && !this.pipeTool.isLaying) return { left: "Start" };
    if (this.tool === "build" && !this.pick) return { left: "Select" };
    const canTurn = this.tool === "pipe" || this.pick?.place !== "orbit";
    return { left: "Place", right: "Unselect", wheel: canTurn ? "Rotate" : undefined };
  }

  // ---------- input ----------
  toggle(tool: Tool) {
    this.setTool(this.tool === tool ? null : tool);
  }
  setTool(tool: Tool | null) {
    this.circle.close();
    if (tool === this.tool) return;
    this.tool = tool;
    this.isHolding = false;
    this.seat = null;
    this.pipeTool.stop();
    this.hud.setTool(tool);
    if (tool) {
      this.hand.raise();
      play("equip");
    }
  }
  /** Takes what is pointed at on the circle. */
  private choose() {
    const { chosen } = this.circle;
    if (!chosen) return;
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
    else if (this.tool === "build") {
      if (this.pick) this.build(this.pick);
      else this.circle.open();
    } else if (this.tool === "pipe") {
      if (this.pipeTool.click()) this.hand.kick = 0.7;
      else this.hud.refuse();
    } else if (this.tool === "remove") {
      this.isHolding = true;
      if (this.target) play("charge");
    }
  }
  release() {
    this.isHolding = false;
  }
  /** Lets go of what you picked, and keeps the tool out. Returns false when there was nothing. */
  unselect() {
    if (this.circle.isOpen) this.closeCircle();
    else if (this.tool === "pipe") return this.pipeTool.cancel();
    else if (this.tool === "build" && this.pick) {
      this.pick = null;
      play("close");
    } else return false;
    return true;
  }
  /** One step back: what you picked, and then the tool. Returns false when your hands were empty. */
  back() {
    if (this.unselect()) return true;
    if (!this.tool) return false;
    this.setTool(null);
    play("close");
    return true;
  }
  /** Turns what is about to be placed. */
  scroll(steps: number) {
    if (!this.clicks.wheel) return;
    if (this.tool === "pipe") this.pipeTool.scroll(steps);
    else this.turns += steps;
    play("tick");
  }

  private build(structure: Structure) {
    if (!this.seat) {
      play("deny");
      return this.hud.refuse();
    }
    this.buildings.add(structure, this.seat);
    this.seat = null;
    this.hand.kick = 1;
    play("place");
  }
  private remove(target: Target) {
    this.unmark();
    this.target = null;
    if ("run" in target) this.buildings.pipes.remove(target.run);
    else this.buildings.remove(target.building);
    play("remove");
  }

  // ---------- aiming ----------
  /** The ground you point at, no nearer than `near` and no further than `far`. */
  private footing(ray: THREE.Ray, near: number, far: number) {
    const hit = this.world.aimAt(ray);
    const metres = hit ? hit.point.distanceTo(ray.origin) : Infinity;
    if (hit && metres >= near && metres <= far) return hit.point;
    return this.world.under(ray.at(clamp(metres, near, far), vec()))?.point ?? null;
  }
  /** The nearest thing that you aim at, of all that `structureAt` gives a structure for. */
  private aimedAt<T>(things: T[], placeOf: (thing: T) => Place, structureOf: (thing: T) => Structure) {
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
  private isTaken(structure: Structure) {
    const planet = structure.place === "orbit" ? undefined : this.world.nearest(this.camera.position);
    return !!structure.one && this.buildings.has(structure, planet);
  }
  /** A place in the open, and why the structure can't stand there. */
  private inTheOpen(structure: Structure): { place: Place; problem?: string } | null {
    const { wide, near } = structure;
    const at = this.footing(this.caster.ray, near, 26);
    if (!at) return null;
    const planet = this.world.nearest(at);
    const up = planet.upAt(at);
    const side = vec(1, 0, 0).cross(up).normalize();
    const heights = Array.from({ length: 8 }, (_, i) => {
      const edge = side
        .clone()
        .applyAxisAngle(up, (i / 8) * TAU)
        .multiplyScalar(wide);
      return planet.radiusAt(edge.addScaledVector(up, planet.radius));
    });
    const lowest = Math.min(...heights);
    const local = up.clone().multiplyScalar(lowest + 0.4);
    const place = {
      planet,
      position: local.clone().add(planet.centre),
      up,
      turn: new THREE.Quaternion().setFromUnitVectors(Y, up),
    };
    if (this.isTaken(structure)) return { place, problem: taken(structure) };
    if (Math.max(...heights) - lowest > LEVEL) return { place, problem: "Too steep here" };
    const isClose = planet.solids.some((solid) => solid.at.distanceTo(local) < wide + solid.r[0]! * solid.scale + 0.6);
    return { place, problem: isClose ? "Too close to something" : undefined };
  }
  private inOrbit(structure: Structure): { place: Place; problem?: string } | null {
    const place = this.world.orbitAt(this.caster.ray, structure.near);
    if (!place) return null;
    const isClose = place.position.distanceTo(this.camera.position) < structure.near * 0.8;
    return {
      place,
      problem: this.isTaken(structure) ? taken(structure) : isClose ? "Too close, move back" : undefined,
    };
  }
  /** Its front towards you, in steps, plus however far you turned it. */
  private seatOn(place: Place, { scale, lift, front, place: kind }: Structure, spot?: Spot): Seat {
    if (kind === "orbit") return { place, position: place.position.clone(), turn: place.turn.clone() };
    const to = vec().subVectors(this.camera.position, place.position).applyQuaternion(place.turn.clone().invert());
    const steps = Math.round((Math.atan2(to.x, to.z) - front) / TURN) + this.turns;
    return {
      place,
      spot,
      position: place.position.clone().addScaledVector(place.up, lift * scale),
      turn: place.turn.clone().multiply(new THREE.Quaternion().setFromAxisAngle(Y, steps * TURN)),
    };
  }

  // ---------- every frame ----------
  update(dt: number, { moved, turned }: { moved: number; turned: THREE.Vector2 }) {
    this.time += dt;
    this.caster.setFromCamera(CENTRE, this.camera);
    for (const ghost of this.ghosts.values()) ghost.visible = false;
    let words = "";
    this.state = "";
    if (this.tool === "build" && this.pick && !this.circle.isOpen) words = this.aimBuild(this.pick, dt);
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
    if (this.tool === "remove") words = this.aimRemove(dt);
    else this.setTarget(null);

    if (this.note && (!this.isBusy || (this.tool === "build" && this.state === "no"))) {
      words = this.note;
      this.state = "";
    } else if (this.key && this.tool === "build") words += `<br>${this.key}`;
    this.hud.say(this.circle.isOpen ? "" : words, this.state);
    this.hud.mouse.show(this.tool ? this.clicks : null);

    const pick = this.tool === "build" && !this.circle.isOpen ? this.pick : null;
    const spots = this.world.planets.flatMap((planet) => planet.spots);
    this.marks.update(
      dt,
      spots,
      this.camera.position,
      (spot) => (pick?.place !== spot.kind || this.buildings.on(spot) ? 0 : spot === this.seat?.spot ? 0.25 : 1),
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

  /** Shows where it would stand, and returns what to say about it. */
  private aimBuild(structure: Structure, dt: number) {
    const say = (words: string) => `<b>${structure.name}</b>${words}`;
    const isNew = (building: Building) =>
      building.structure === structure && this.buildings.ageOf(building) < structure.fresh;
    const before = this.seat;
    const wasShown = this.shown;
    this.seat = null;
    this.shown = null;
    let refusal = `Needs ${structure.where}`;
    let place: Place | undefined;
    let spot: Spot | undefined;
    if (structure.place === "open" || structure.place === "orbit") {
      const open = structure.place === "open" ? this.inTheOpen(structure) : this.inOrbit(structure);
      if (open?.problem && this.buildings.all.some(isNew)) return "";
      place = open?.place;
      if (open?.problem) refusal = open.problem;
      else if (open) this.seat = this.seatOn(open.place, structure);
    } else {
      const spots = this.world.planets.flatMap((planet) => planet.spots).filter(({ kind }) => kind === structure.place);
      spot =
        this.aimedAt(
          spots,
          (s) => s,
          () => structure,
        ) ?? undefined;
      const building = spot && this.buildings.on(spot);
      if (building) return isNew(building) ? "" : "Already built";
      place = spot;
      if (spot) this.seat = this.seatOn(spot, structure, spot);
    }
    if (this.seat && (!before || before.spot !== this.seat.spot)) play("valid");

    const ghost = this.ghosts.get(structure)!;
    this.shown = ghost;
    ghost.visible = true;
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
      !this.seat ? refusal : structure.place === "orbit" ? "Click to build" : "Click to build, scroll to turn",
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

  private aimRemove(dt: number) {
    const { ray } = this.caster;
    const building = this.aimedAt(
      this.buildings.all,
      ({ place }) => place,
      ({ structure }) => structure,
    );
    const pipe = this.buildings.pipes.aimedAt(ray, RANGE);
    const isPipeFirst = pipe && (!building || pipe.far < building.place.position.distanceTo(ray.origin) + 1);
    this.setTarget(isPipeFirst ? { run: pipe.run } : building && { building });
    const { target } = this;
    this.held = this.isHolding && target ? this.held + dt / HOLD : 0;
    this.hud.showHold(this.held);
    if (!target) return "Look at something you built";
    if (this.held >= 1) {
      this.held = 0;
      this.hud.showHold(0);
      this.remove(target);
      return "";
    }
    return `<b>${"run" in target ? "Pipe" : target.building.structure.name}</b>Hold to remove`;
  }
  private setTarget(target: Target | null) {
    if (isSameTarget(target, this.target)) return;
    this.unmark();
    this.unmark = target ? markForRemoval("run" in target ? target.run.live.mesh : target.building.model) : () => {};
    this.target = target;
    this.held = 0;
    this.hud.showHold(0);
    if (target && this.isHolding) play("charge");
  }
}
