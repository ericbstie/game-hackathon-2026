import * as THREE from "three";
import { Bag } from "./bag";
import { Builder } from "./building/builder";
import type { Building } from "./building/building";
import { Buildings } from "./building/buildings";
import { Hand } from "./building/hand";
import { loadStructure, pictureTools, type StructureModel } from "./building/models";
import type { Tool } from "./building/hud";
import { STRUCTURES, type Structure } from "./building/structures";
import { Dust, Stardust } from "./effects";
import { Guide } from "./guide/guide";
import { Pane } from "./guide/pane";
import { Hud } from "./hud";
import { Inventory } from "./inventory";
import { markForRemoval } from "./look/hologram";
import { letIn, NIGHT_SKY } from "./look/daylight";
import { lightFrom, updateInk } from "./look/paint";
import { Filter } from "./machines/filter";
import { CARRIER, Carrier, HOLD } from "./machines/carrier";
import { Electric } from "./machines/electric";
import { Harvester, makeWire } from "./machines/harvester";
import { isTank, type Tank } from "./machines/machine";
import { Mixer } from "./machines/mixer";
import { SolarStation } from "./machines/solar";
import { Station } from "./machines/station";
import { lerp, vec } from "./math";
import { lineThrough } from "./pipes/line";
import { LivePipe } from "./pipes/paint";
import { loadPipeKit, Shape } from "./pipes/shape";
import { Overlay } from "./overlay";
import { loadPictures } from "./pictures";
import { Player } from "./player";
import { entriesOf, RECIPES, type Resource, RESOURCES } from "./resources";
import type { Screen } from "./screen";
import { listenFrom, loadSounds, play } from "./sound";
import { hearEnding, updateAmbience } from "./sound/ambience";
import { music } from "./sound/music";
import { Ship } from "./ships/ship";
import { Story } from "./story";
import { Orbit } from "./world/orbit";
import { World } from "./world/world";

/** how close by a tank opens, and how far off a building says what it is doing, in metres */
const REACH = 12;
/** the same for the solar station, which is large: from the edge of its ring it is this far to its middle */
const REACH_SOLAR = 18;
/** and for its lever */
const REACH_LEVER = 22;
/** and for a ship, which stands on a deck, from the ground beside that */
const REACH_SHIP = 18;
/** how far beside the grip of the lever you can look, in metres */
const LEVER = 4;
/** how high above the ground the blades of a universe filter end */
const TIPS = 19;
/** how high above a planet you still stand on it */
const GROUNDED = 3;
/** while a mixer or a storage chest is open */
const NO_KEYS = new Set<string>();
const isStill = matchMedia("(prefers-reduced-motion: reduce)").matches;
/** Whether all that is left to do there is to pull the lever. */
const hasLever = (machine: Building["machine"]) => machine instanceof SolarStation && machine.canPull;

export class Game {
  readonly keys = new Set<string>();
  readonly player: Player;
  readonly buildings: Buildings;
  readonly builder: Builder;
  isPlaying = false;
  private readonly dust: Dust;
  private readonly stardust: Stardust;
  private readonly hud = new Hud();
  readonly overlay: Overlay;
  private readonly guide: Guide;
  private time = 0;

  private constructor(
    private readonly screen: Screen,
    readonly scene: THREE.Scene,
    readonly world: World,
    readonly inventory: Inventory,
    readonly bag: Bag,
    readonly story: Story,
    private readonly hand: Hand,
    models: Map<Structure, StructureModel>,
    tools: Record<Tool, string>,
    parent: HTMLElement,
    pane: Pane,
  ) {
    this.guide = new Guide(scene, pane, hand);
    this.dust = new Dust(scene);
    this.stardust = new Stardust(scene);
    this.player = new Player(world);
    this.buildings = new Buildings(scene, this.dust, models, world, this.player);
    this.builder = new Builder(scene, screen.camera, parent, world, this.buildings, hand, bag, models, tools, story);
    this.overlay = new Overlay(parent, bag, screen.camera, isStill);
    this.overlay.onPick = (resource) => inventory.put(resource);
    inventory.onSieve = () => this.buildings.pipes.reconsider();
    this.player.onLand = (strength) => {
      const { position, up, tall } = this.player;
      this.dust.ring(position.clone().addScaledVector(up, 0.1 - tall), up, strength);
      this.buildings.shake(position, strength);
    };
    const [planet] = world.planets;
    const [deposit] = planet!.spots;
    this.player.stand(planet!, planet!.start, deposit!.position.clone().addScaledVector(deposit!.up, 3));
    // what is here from the start is not news
    this.meet();
    this.story.fresh.clear();
    this.story.onOffer = () => play("offer");
    this.builder.setTool("build");
    this.warmUp(models);
    world.fog.thick = 1;
  }
  static async load(screen: Screen, parent: HTMLElement) {
    const scene = new THREE.Scene();
    const [world, hand, pane] = await Promise.all([
      World.load(scene),
      Hand.load(),
      Pane.load(),
      loadPictures(),
      loadPipeKit(),
      loadSounds(),
    ]);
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
    const canGet = (resource: Resource): boolean =>
      structures.some(({ gives }) => gives === resource) ||
      RECIPES.some(({ from, makes }) => makes === resource && entriesOf(from).every(([other]) => canGet(other)));
    const bag = new Bag();
    const story = new Story(
      structures.map(({ id }) => id),
      world.planets,
    );
    const inventory = new Inventory(parent, RESOURCES.filter(canGet), story.met, bag);
    return new Game(screen, scene, world, inventory, bag, story, hand, models, await pictureTools(), parent, pane);
  }

  get camera() {
    return this.screen.camera;
  }

  /** Draws one of everything behind the loading screen, so nothing stutters the first time it appears. */
  private warmUp(models: Map<Structure, StructureModel>) {
    this.player.aim(this.camera, isStill);
    const at = this.camera.localToWorld(vec(0, 0, -14));
    const samples = new THREE.Group();
    for (const [{ id }, { model, second }] of models) {
      const copy = model.clone();
      markForRemoval(copy);
      if (id === "filter") {
        const filter = new Filter(copy, this.dust);
        filter.take("ore");
        filter.update(0, at);
      }
      if (id === "mixer") new Mixer(copy);
      if (id === "station") {
        copy.add(new Carrier(new Station(copy, () => {}, "").ship).model);
      }
      if (id === "electricdrill") new Electric(copy, this.dust);
      if (id === "harvester") {
        const wire = makeWire(new THREE.LineCurve3(vec(), vec(0, 3, 0)));
        const rod = { bolt: { mesh: copy, pull() {} }, slot: 0 };
        copy.add(second!.clone(), wire);
        new Harvester(copy, copy, wire, rod, this.dust);
      }
      if (id === "solar")
        new SolarStation(
          copy,
          this.world.sphere,
          () => {},
          () => {},
          new Orbit(vec(0, 1, 0)),
          "",
        );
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
    this.world.move(dt);
    player.ride();
    if (this.isPlaying) player.update(dt, this.inventory.isOpen ? NO_KEYS : this.keys);
    this.craft?.update(dt);
    player.aim(camera, isStill);
    listenFrom(camera);
    this.world.guide(this.story.next, this.story.visited, camera.position, dt);
    this.world.update(this.time, camera.position);
    this.world.sphere.update(dt, camera.position);
    this.end(dt);
    const tank = this.tankInReach();
    builder.key = this.inventory.isOpen
      ? ""
      : this.leverInReach()
        ? "<kbd>E</kbd> Pull"
        : this.canBoard
          ? "<kbd>E</kbd> Get in"
          : tank
            ? "<kbd>E</kbd> Open"
            : "";
    builder.note = this.inventory.isOpen ? "" : this.describe(tank);
    builder.update(
      dt,
      this.isPlaying ? { moved: player.moved, turned: player.swing } : { moved: 0, turned: new THREE.Vector2() },
    );
    this.buildings.update(dt, camera.position);
    this.meet();
    this.inventory.update();
    const { inventory } = this;
    if (inventory.isOpen) this.overlay.update(inventory.change, (resource) => inventory.fits(resource));
    else this.overlay.update(builder.change, null);
    this.stardust.update(camera.position, player.velocity, player.high, isStill);
    this.dust.update(dt);
    if (this.isPlaying) {
      this.hud.update(dt, this);
      this.guide.update(dt, this, isStill);
    }
    updateAmbience(dt, player, this.world.sphere, this.isPlaying);
    music.update(this.isPlaying ? dt : 0, this.world.sphere);
  }
  draw() {
    const { renderer } = this.screen;
    const { planets } = this.world;
    updateInk(this.time, this.camera, innerHeight);
    lightFrom(this.world.lightAt, this.camera);
    const day = letIn((point) => this.world.dayAt(point), planets, this.camera);
    this.scene.backgroundIntensity = lerp(NIGHT_SKY, 1, day) * (1 + 0.45 * this.world.ending.swell);
    this.world.drawFog(renderer, this.camera, this.time, day);
    renderer.render(this.scene, this.camera);
    lightFrom(null, this.camera);
    if (!this.craft?.isIn) this.hand.render(renderer);
  }

  private end(dt: number) {
    const { world, buildings } = this;
    const filters = buildings.all.flatMap(({ machine, place }) =>
      machine instanceof Filter && machine.eaten ? [{ machine, place }] : [],
    );
    world.end(
      dt,
      filters.map(({ place }) => place.position.clone().addScaledVector(place.up, TIPS)),
      music.since,
    );
    for (const { machine } of filters) machine.drive = world.ending.drive;
    hearEnding(world.ending.drive, world.fog.thick * world.fog.gloom);
  }
  private meet() {
    const { story, bag, buildings, player, world } = this;
    story.update(bag, buildings, player.high < GROUNDED ? world.nearest(player.position) : undefined);
  }
  /** Pulls the lever in front of you, or opens the mixing chamber or the storage chest there. */
  interact() {
    const lever = this.leverInReach();
    if (lever) return lever.pull();
    const { craft: ship } = this;
    if (ship?.isLanded && (ship.isIn || this.canBoard)) {
      this.builder.setTool(null);
      if (!ship.isIn) {
        ship.enter();
        return play("open");
      }
      return play(ship.leave() ? "close" : "deny");
    }
    const tank = this.tankInReach();
    if (!tank) return;
    this.builder.release();
    this.builder.closeCircle();
    const { fleet, pipes } = this.buildings;
    if (tank instanceof Ship) this.inventory.openShip(tank, () => fleet.docks);
    else this.inventory.open(tank.structure.name, tank.machine as Tank, () => pipes.comingTo(tank));
  }
  /** the one that you fly yourself */
  get craft() {
    return this.buildings.craft;
  }
  private get canBoard() {
    return !!this.craft?.isInReach(this.camera.position, this.player.look);
  }
  private leverInReach() {
    const to = vec();
    for (const { machine } of this.buildings.all) {
      if (!(machine instanceof SolarStation) || !machine.canPull) continue;
      const far = to.subVectors(machine.lever, this.camera.position).length();
      if (far < REACH_LEVER && to.angleTo(this.player.look) < Math.atan(LEVER / far)) return machine;
    }
    return null;
  }
  private tankInReach(): Ship | Building | null {
    const { look } = this.player;
    const isAimed = ({ model }: Ship) => {
      const to = model.localToWorld(vec(0, HOLD.middle, 0)).sub(this.camera.position);
      return to.length() < REACH_SHIP && to.angleTo(look) < Math.atan(CARRIER / to.length());
    };
    const isSeated = !!this.craft?.isIn;
    const ship = isSeated ? null : this.buildings.fleet.ships.find(isAimed);
    if (ship) return ship;
    // from your seat you only get at what is in space
    return this.nearestAimed(REACH_SOLAR, ({ machine, structure: { heights, scale, girth, place } }) =>
      isTank(machine) && !hasLever(machine) && (!isSeated || place === "orbit")
        ? {
            reach: machine instanceof SolarStation ? REACH_SOLAR : REACH,
            heights: [...heights, 1.45].map((height) => height * scale),
            wide: girth * scale * 1.2,
          }
        : null,
    );
  }
  /** What a building that you look at is doing. */
  private describe(tank: Ship | Building | null) {
    if (this.canBoard) return "<b>Spaceship</b><kbd>E</kbd> Get in";
    if (this.leverInReach()) return "<b>Solar station</b><kbd>E</kbd> Pull the lever";
    if (tank) {
      const [name, words] =
        tank instanceof Ship ? ["Cargo ship", tank.words] : [tank.structure.name, tank.machine!.words!];
      return `<b>${name}</b><kbd>E</kbd> Open, ${words[0]!.toLowerCase()}${words.slice(1)}`;
    }
    if (this.builder.isBusy) return "";
    if (this.world.sun.isTooHotAt(this.player.position)) return "<b>Sun</b>Too hot to go any closer";
    const building = this.nearestAimed(60, ({ machine, structure, place }) => {
      const { heights, scale, girth } = structure;
      if (!machine?.words || (this.player.isSeated && structure.place !== "orbit")) return null;
      const isLarge = machine instanceof Filter || machine instanceof SolarStation;
      if (!isLarge && place.position.distanceTo(this.camera.position) > 34) return null;
      return { heights: heights.map((height) => height * scale), wide: girth * scale };
    });
    if (!building) return "";
    const { structure, machine } = building;
    return `<b>${structure.name}</b>${isTank(machine) && !hasLever(machine) ? "Come closer to open it<br>" : ""}${machine!.words}`;
  }
  /** The nearest building that you look at. `sizeOf` says where to look, how far beside it still counts and how close by you have to be, in metres. */
  private nearestAimed(
    range: number,
    sizeOf: (building: Building) => { heights: number[]; wide: number; reach?: number } | null,
  ) {
    let best: Building | null = null;
    let near = range;
    const to = vec();
    for (const building of this.buildings.all) {
      const size = sizeOf(building);
      const { position, up } = building.place;
      for (const height of size?.heights ?? []) {
        to.copy(position).addScaledVector(up, height).sub(this.camera.position);
        const far = to.length();
        if (
          far >= Math.min(near, size!.reach ?? Infinity) ||
          to.angleTo(this.player.look) > Math.atan(size!.wide / far)
        )
          continue;
        near = far;
        best = building;
      }
    }
    return best;
  }
}
