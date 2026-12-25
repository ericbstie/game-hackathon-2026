import * as THREE from "three";
import { Builder } from "./building/builder";
import type { Building } from "./building/building";
import { Buildings } from "./building/buildings";
import { Hand } from "./building/hand";
import { loadStructure, pictureTools, type StructureModel } from "./building/models";
import { type Tool, TOOLS } from "./building/hud";
import { STRUCTURES, type Structure } from "./building/structures";
import { Dust, Stardust } from "./effects";
import { Hud } from "./hud";
import { Inventory, loadPictures } from "./inventory";
import { markForRemoval } from "./look/hologram";
import { lightFrom, updateInk } from "./look/paint";
import { Filter } from "./machines/filter";
import { isTank } from "./machines/machine";
import { Mixer } from "./machines/mixer";
import { SolarStation } from "./machines/solar";
import { Station } from "./machines/station";
import { Store } from "./machines/store";
import { smoothstep, vec } from "./math";
import { lineThrough } from "./pipes/line";
import { LivePipe } from "./pipes/paint";
import { loadPipeKit, Shape } from "./pipes/shape";
import { Player } from "./player";
import { Pockets } from "./pockets";
import { CSS, nameOf, RECIPES, RESOURCES } from "./resources";
import type { Screen } from "./screen";
import { listenFrom, setAir } from "./sound";
import { SUN_AT } from "./world/sun";
import { World } from "./world/world";

/** where you start, as a direction from the middle of the planet: a short walk from the volcano */
const START = vec(-0.31, 0.915, 0.2);
/** how close by a tank opens, and how far off a building says what it is doing, in metres */
const REACH = 8.5;
const isStill = matchMedia("(prefers-reduced-motion: reduce)").matches;

export class Game {
  readonly keys = new Set<string>();
  readonly player: Player;
  readonly buildings: Buildings;
  readonly builder: Builder;
  isPlaying = false;
  /** what you have done, for the tips */
  readonly did = { look: false, mix: false };
  private readonly dust: Dust;
  private readonly stardust: Stardust;
  private readonly hud = new Hud();
  private time = 0;

  private constructor(
    private readonly screen: Screen,
    readonly scene: THREE.Scene,
    readonly world: World,
    readonly inventory: Inventory,
    readonly pockets: Pockets,
    private readonly hand: Hand,
    models: Map<Structure, StructureModel>,
    tools: Record<Tool, string>,
    parent: HTMLElement,
  ) {
    this.dust = new Dust(scene);
    this.stardust = new Stardust(scene);
    this.buildings = new Buildings(scene, this.dust, models, world);
    this.builder = new Builder(scene, screen.camera, parent, world, this.buildings, hand, models, tools);
    inventory.onSieve = () => this.buildings.pipes.reconsider();
    this.player = new Player(world);
    this.player.onLand = (strength) => {
      const { position, up } = this.player;
      this.dust.ring(position.clone().addScaledVector(up, -1.6), up, strength);
      this.buildings.shake(position, strength);
    };
    const [planet] = world.planets;
    const volcano = planet!.spots.find(({ kind }) => kind === "volcano")!;
    this.player.stand(planet!, START, volcano.position.clone().addScaledVector(volcano.up, -4));
    this.warmUp(models);
  }
  static async load(screen: Screen, parent: HTMLElement) {
    const scene = new THREE.Scene();
    const [world, pictures, hand] = await Promise.all([World.load(scene), loadPictures(), Hand.load(), loadPipeKit()]);
    // only what has a place somewhere in the world
    const places = new Set<string>([
      "open",
      "orbit",
      ...world.planets.flatMap(({ spots }) => spots.map(({ kind }) => kind)),
    ]);
    const structures = STRUCTURES.filter(({ place }) => places.has(place));
    const models = new Map(
      await Promise.all(structures.map(async (structure) => [structure, await loadStructure(structure)] as const)),
    );
    const pockets = new Pockets();
    const resources = RESOURCES.filter(
      (resource) =>
        structures.some(({ gives }) => gives === resource) || RECIPES.some(({ makes }) => makes === resource),
    );
    const inventory = new Inventory(parent, pictures, resources, pockets);
    return new Game(screen, scene, world, inventory, pockets, hand, models, await pictureTools(), parent);
  }

  get camera() {
    return this.screen.camera;
  }

  /** Draws one of everything behind the loading screen, so nothing stutters the first time it appears. */
  private warmUp(models: Map<Structure, StructureModel>) {
    this.player.aim(this.camera, isStill);
    const at = this.camera.localToWorld(vec(0, 0, -14));
    const samples = new THREE.Group();
    for (const [{ id }, { model }] of models) {
      const copy = model.clone();
      markForRemoval(copy);
      if (id === "filter") {
        const filter = new Filter(copy, this.dust);
        filter.take("ore");
        filter.update(0, at);
      }
      if (id === "mixer") new Mixer(copy);
      if (id === "station") new Station(copy, this.dust, () => {});
      if (id === "solar") new SolarStation(copy, this.world.sphere, () => {});
      copy.position.copy(at);
      copy.scale.setScalar(0.2);
      samples.add(copy);
    }
    const shape = new Shape(vec());
    shape.tube(lineThrough([vec(), vec(4, 0, 0)], () => vec(0, 1, 0)));
    const pipe = new LivePipe(shape.keep());
    pipe.mesh.position.copy(at);
    samples.add(pipe.mesh);
    this.scene.add(samples);
    this.world.update(0, this.camera.position);
    // also what can't be seen yet, such as the Dyson sphere
    this.screen.renderer.compile(this.scene, this.camera);
    this.draw();
    samples.removeFromParent();
  }

  update(dt: number) {
    this.time += dt;
    const { player, camera, builder } = this;
    const isMoving = this.isPlaying && !this.inventory.isOpen;
    this.world.move(dt);
    player.ride();
    if (isMoving) player.update(dt, this.keys);
    player.aim(camera, isStill);
    listenFrom(camera.position);
    this.world.update(this.time, camera.position);
    this.world.sphere.update(dt, camera.position);
    const tank = this.tankInReach();
    builder.key = tank && !this.inventory.isOpen ? "<kbd>E</kbd> Open" : "";
    builder.note = this.inventory.isOpen ? "" : this.describe(tank);
    builder.update(
      dt,
      isMoving ? { moved: player.moved, turned: player.swing } : { moved: 0, turned: new THREE.Vector2() },
    );
    this.buildings.update(dt, camera.position);
    this.did.mix ||= this.buildings.all.some(({ machine }) => machine instanceof Mixer && machine.hasSent);
    this.inventory.update();
    this.pockets.slots.forEach((slot, i) => {
      const { hud } = this.builder;
      if (!slot) return hud.fill(TOOLS.length + i, null);
      const { resource, count } = slot;
      hud.fill(TOOLS.length + i, {
        picture: this.inventory.pictures[resource],
        name: nameOf(resource),
        count,
        colour: CSS[resource],
      });
    });
    this.stardust.update(camera.position, player.velocity, player.high, isStill);
    this.dust.update(dt);
    if (this.isPlaying) {
      const near = 1 - smoothstep(player.high, 10, 70);
      setAir({
        jet: player.thrust * (0.55 + 0.45 * player.boost),
        wind: near * smoothstep(player.speed, 7, 40),
        space: 1 - near,
        speed: smoothstep(player.speed, 5, 120),
      });
      this.hud.update(this);
    } else setAir({});
  }
  draw() {
    const { renderer } = this.screen;
    updateInk(this.time, this.camera, innerHeight);
    lightFrom(SUN_AT, this.camera);
    renderer.render(this.scene, this.camera);
    lightFrom(null, this.camera);
    this.hand.render(renderer);
  }

  /** Opens the mixing chamber or the storage tank in front of you. */
  openTank() {
    const { machine, structure } = this.tankInReach() ?? {};
    if (!structure || !isTank(machine)) return;
    this.builder.release();
    this.builder.closeCircle();
    this.inventory.open(structure.name, machine);
    if (machine instanceof Store && machine.eaten) this.did.look = true;
  }
  private tankInReach() {
    return this.nearestAimed(REACH, ({ machine, structure: { heights, scale, girth } }) =>
      isTank(machine)
        ? { heights: [...heights, 1.45].map((height) => height * scale), wide: girth * scale * 1.2 }
        : null,
    );
  }
  /** What a building that you look at is doing. */
  private describe(tank: Building | null) {
    if (tank) return `<b>${tank.structure.name}</b><kbd>E</kbd> Open, ${tank.machine!.words!.toLowerCase()}`;
    if (this.builder.isBusy) return "";
    if (this.world.sun.isTooHotAt(this.player.position)) return "<b>Sun</b>Too hot to go any closer";
    const building = this.nearestAimed(60, ({ machine, structure: { heights, scale, girth }, place }) => {
      if (!machine?.words) return null;
      const isLarge = machine instanceof Filter || machine instanceof SolarStation;
      if (!isLarge && place.position.distanceTo(this.camera.position) > 34) return null;
      return { heights: heights.map((height) => height * scale), wide: girth * scale };
    });
    return building ? `<b>${building.structure.name}</b>${building.machine!.words}` : "";
  }
  /** The nearest building that you look at. `sizeOf` says where to look and how far beside it still counts, in metres. */
  private nearestAimed(range: number, sizeOf: (building: Building) => { heights: number[]; wide: number } | null) {
    let best: Building | null = null;
    let near = range;
    const to = vec();
    for (const building of this.buildings.all) {
      const size = sizeOf(building);
      const { position, up } = building.place;
      for (const height of size?.heights ?? []) {
        to.copy(position).addScaledVector(up, height).sub(this.camera.position);
        const far = to.length();
        if (far >= near || to.angleTo(this.player.look) > Math.atan(size!.wide / far)) continue;
        near = far;
        best = building;
      }
    }
    return best;
  }
}
