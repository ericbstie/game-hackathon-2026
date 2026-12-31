import * as THREE from "three";
import { loadJson, loadTexture, setLevel, type Outline } from "../assets";
import { type Bolt, makeBolt, updateBolts } from "../look/bolt";
import { loadDeposit } from "../look/glass";
import { groundMaterial, loadModel } from "../look/paint";
import { loadMarble, loadSlab } from "../look/slab";
import { fogMaterial, loadCloud } from "../look/storm";
import { loadWhale } from "../look/whale";
import { vec, Y } from "../math";
import { atmosphere } from "./atmosphere";
import { type BoltFile, Lightning } from "./bolt";
import { Carving, type Copied } from "./carving";
import { Ground, type PlanetFile, type SpotKind } from "./ground";
import { layOut } from "./layout";
import { type Rock, Rocks } from "./rocks";
import { Smoke } from "./smoke";

/** Something to bump into. Its place is measured from the middle of the planet; the outline is in model units. */
export interface Solid extends Outline {
  at: THREE.Vector3;
  up: THREE.Vector3;
  scale: number;
  isPipe?: boolean;
}
/** Somewhere to put something. */
export interface Place {
  position: THREE.Vector3;
  up: THREE.Vector3;
  /** turns something upright to stand here */
  turn: THREE.Quaternion;
  /** none in space */
  planet?: Planet;
}
async function loadGeyser() {
  const { model, solid } = await loadModel("geyser");
  return { model, bodies: [{ x: 0, z: 0, ...solid }] };
}

/** A place that something special can be built on. A volcano has no model of its own: it is part of the ground. */
export interface Spot extends Place {
  planet: Planet;
  kind: SpotKind;
  scale: number;
  smoke?: Smoke;
}

/** A straight piece of a bolt that a harvester fits around, by its number among the pieces. `way` is along it, upwards. */
export interface Rod {
  spot: Spot;
  bolt: Bolt;
  slot: number;
  position: THREE.Vector3;
  way: THREE.Vector3;
}

const SLABS = ["slab1", "slab2", "slab3", "slab4", "slab5", "slab6"];

async function loadPaint(name: string, rock?: string[]) {
  const path = `planets/${name}`;
  const [map, normalMap, emissiveMap, strokes] = await Promise.all([
    loadTexture(`${path}_base.jpg`, true),
    loadTexture(`${path}_normal.jpg`),
    loadTexture(`${path}_glow.jpg`, true),
    loadTexture("planets/strokes.jpg"),
  ]);
  strokes.wrapS = strokes.wrapT = THREE.RepeatWrapping;
  return groundMaterial(
    {
      map,
      normalMap,
      normalMapType: THREE.ObjectSpaceNormalMap,
      emissive: "#ffffff",
      emissiveMap,
      emissiveIntensity: 0.45,
    },
    strokes,
    rock,
  );
}

/** The fog near a bolt is warm, up to this many metres from it. */
const WARM = 17;
/** The lightning and the clouds of Tempest, with everything that is solid about them. */
async function loadStorm() {
  const file = await loadJson<{ bolts: BoltFile[]; clouds: (Copied & { name: string })[] }>("planets/storm.json");
  const bolts = file.bolts.map((bolt) => {
    const rock = new Lightning(bolt);
    const glass = makeBolt(rock.pieces);
    const model = new THREE.Group();
    model.add(glass.mesh);
    return { rock, glass, model };
  });
  const clouds = await Promise.all(
    file.clouds.map(async (cloud) => {
      const [rock, copy] = await Promise.all([Carving.load(cloud.name, cloud), loadCloud(cloud.name)]);
      const model = copy();
      model.scale.setScalar(cloud.scale);
      return { rock, model };
    }),
  );
  const warmAt = (at: THREE.Vector3) => {
    const far = Math.min(...bolts.map(({ rock }) => rock.position.distanceTo(at)));
    return Math.max(0, 1 - far / WARM);
  };
  return { bolts, clouds, warmAt };
}
type Slate = Awaited<ReturnType<typeof laySlabs>>;
async function laySlabs(ground: Ground) {
  const kinds = await Promise.all(SLABS.map(loadSlab));
  const shapes = Object.fromEntries(SLABS.map((name, i) => [name, kinds[i]!.layers]));
  const { laid, slabs, deposits, start } = layOut(shapes, ground.file.radius, (way) => ground.radiusAt(way));
  ground.sinkInto((way, below) => slabs.topAt(way, below)?.far ?? 0);
  return {
    slabs,
    start,
    laid: laid.map(({ name, slab }) => ({ slab, model: kinds[SLABS.indexOf(name)]!.model.clone() })),
    spots: deposits.map(({ position, up }) => ({
      kind: "outcrop" as const,
      position: position.toArray(),
      up: up.toArray(),
      scale: 1.6,
    })),
  };
}

export class Planet {
  readonly group = new THREE.Group();
  readonly solids: Solid[] = [];
  readonly spots: Spot[] = [];
  readonly rods: Rod[] = [];
  /** what ships fly around */
  readonly clouds: THREE.Sphere[] = [];
  /** The same planet for someone in a ship, who flies right through the clouds. */
  open: Planet = this;
  /** Right below this the fog is so thin that you see what is behind it. */
  thin?: THREE.Vector3;
  private readonly models: { model: THREE.Object3D; near: number; tall: number }[] = [];
  /** where someone starts, from its middle */
  readonly start: THREE.Vector3;
  /** what lies on its ground, or sticks out of it */
  private readonly rocks: Rocks;
  private readonly pieces;
  private readonly isSlate: boolean;
  private readonly moving: { update(time: number): void }[] = [];
  private level = -1;

  private constructor(
    readonly file: PlanetFile,
    readonly ground: Ground,
    readonly centre: THREE.Vector3,
    paint: THREE.Material,
    slate?: Slate,
    rocks?: Rock[],
  ) {
    this.group.position.copy(centre);
    this.rocks = slate?.slabs ?? new Rocks(rocks);
    this.isSlate = !!slate;
    this.start = slate?.start ?? vec(0, 1, 0);
    this.pieces = ground.pieces().map(({ geometry, levels }) => {
      if (slate) {
        geometry.setIndex(levels[0]!);
        geometry.computeVertexNormals();
        // for the paint of the slabs: far from an edge, and in their shade
        const { uv } = geometry.attributes;
        for (let i = 0; i < uv!.count; i++) uv!.setXY(i, 1, 0.45);
      }
      const mesh = new THREE.Mesh(geometry, paint);
      mesh.receiveShadow = mesh.castShadow = true;
      this.group.add(mesh);
      return { mesh, levels };
    });
    this.group.add(atmosphere(file.radius, file.air, file.radius + file.heightMin - 1));
  }

  static async load(name: string, centre: THREE.Vector3, { isSlate = false, hasWhale = false, hasStorm = false } = {}) {
    const ground = await Ground.load(name);
    const slate = isSlate ? await laySlabs(ground) : undefined;
    const whale = hasWhale ? { rock: await Carving.load("whale"), ...(await loadWhale()) } : undefined;
    const storm = hasStorm ? await loadStorm() : undefined;
    const planet = new Planet(
      ground.file,
      ground,
      centre,
      await (isSlate ? loadMarble() : loadPaint(name, ground.file.rock)),
      slate,
      whale ? [whale.rock] : storm && [...storm.bolts, ...storm.clouds].map(({ rock }) => rock),
    );
    for (const { model, slab } of slate?.laid ?? []) planet.show(model, slab.position, slab.turn, 45, slab.reach);
    if (whale) {
      planet.show(whale.model, whale.rock.position, whale.rock.turn, 90, whale.rock.reach);
      planet.moving.push(whale);
      planet.thin = whale.rock.middle
        .clone()
        .setLength(planet.radius + 75)
        .add(centre);
    }
    if (storm) {
      for (const { rock, model } of storm.bolts) planet.show(model, rock.position, rock.turn, 60, rock.reach);
      planet.open = Object.create(planet, { rocks: { value: new Rocks(storm.bolts.map(({ rock }) => rock)) } });
      for (const { rock, model } of storm.clouds) {
        planet.show(model, rock.position, rock.turn, 130, rock.reach);
        planet.clouds.push(new THREE.Sphere(rock.middle.clone().add(centre), rock.reach + 6));
      }
      planet.moving.push({ update: updateBolts });
      const paint = await fogMaterial();
      for (const { geometry, levels } of await ground.fog(storm.warmAt)) {
        const mesh = new THREE.Mesh(geometry, paint);
        // after the glass of the bolts, and before the air
        mesh.renderOrder = 2.5;
        planet.group.add(mesh);
        planet.pieces.push({ mesh, levels });
      }
    }
    await Promise.all([...ground.file.spots, ...(slate?.spots ?? [])].map((spot) => planet.addSpot(spot)));
    for (const { rock, glass } of storm?.bolts ?? []) {
      const foot = rock.position.clone().add(centre);
      const spot = planet.spots.find(({ position }) => position.distanceTo(foot) < 3)!;
      rock.pieces.forEach((piece, slot) => {
        if (!piece.slot) return;
        const [from, to] = [rock.at(piece.from), rock.at(piece.to)];
        const position = from.clone().add(to).multiplyScalar(0.5).add(centre);
        planet.rods.push({ spot, bolt: glass, slot, position, way: to.sub(from).normalize() });
      });
    }
    return planet;
  }
  /** Puts a model on it that is drawn in full from less than `near` metres, and reaches no further than `tall` metres. */
  private show(model: THREE.Object3D, at: THREE.Vector3, turn: THREE.Quaternion, near: number, tall: number) {
    model.position.copy(at);
    model.quaternion.copy(turn);
    this.group.add(model);
    this.models.push({ model, near, tall });
  }

  private async addSpot({ kind, position, up: upwards, scale }: PlanetFile["spots"][number]) {
    const at = vec(...position);
    const up = vec(...upwards);
    const turn = new THREE.Quaternion().setFromUnitVectors(Y, up);
    const spot: Spot = { planet: this, kind, position: at.clone().add(this.centre), up, turn, scale };
    this.spots.push(spot);
    if (kind === "volcano" || kind === "geyser") {
      spot.smoke = new Smoke(kind, at, up);
      this.group.add(spot.smoke.group);
    }
    if (kind === "volcano" || kind === "bolt") return;
    const rock = this.isSlate ? "marble" : "mound";
    const { model, bodies } = await (kind === "outcrop" ? loadDeposit(rock) : loadGeyser());
    model.scale.setScalar(scale);
    this.show(model, at, turn, 26, Math.max(...bodies.map(({ top }) => top)) * scale);
    for (const { x, z, top, r } of bodies) {
      const beside = vec(x, 0, z).multiplyScalar(scale).applyQuaternion(turn).add(at);
      this.solids.push({ at: beside, up, scale, top, r });
    }
  }

  get radius() {
    return this.file.radius;
  }
  /** How far the ground is from the middle, in a direction. With `below`, rocks that are higher than that don't count. */
  radiusAt(direction: THREE.Vector3, below = Infinity) {
    return Math.max(this.ground.radiusAt(direction), this.rocks.topAt(direction, below)?.far ?? 0);
  }
  upAt(position: THREE.Vector3) {
    return vec().subVectors(position, this.centre).normalize();
  }
  /** Everything in a direction that you can put a pipe on, as metres from the middle, from high to low. */
  floorsAt(direction: THREE.Vector3) {
    const ground = this.ground.radiusAt(direction);
    const floors = this.rocks.floorsAt(direction).filter((far) => far > ground);
    if (
      !this.rocks.holds(
        vec()
          .copy(direction)
          .setLength(ground + 1),
      )
    )
      floors.push(ground);
    return floors;
  }
  /** How far it is to the rock straight above a place, which is measured from the middle. */
  roomAbove(at: THREE.Vector3) {
    return this.rocks.raycast(new THREE.Ray(at, at.clone().normalize()))?.far ?? Infinity;
  }
  /** Whether rock is in the way from one place to another, both measured from the middle. */
  isRockBetween(from: THREE.Vector3, to: THREE.Vector3) {
    const way = vec().subVectors(to, from);
    const far = way.length();
    return far > 0 && (this.rocks.raycast(new THREE.Ray(from, way.divideScalar(far)))?.far ?? Infinity) < far + 0.5;
  }
  /** Whether a point is inside a rock. */
  isRock(point: THREE.Vector3) {
    return this.rocks.holds(vec().subVectors(point, this.centre));
  }
  /** The place on the ground in this direction, or `high` metres above it. `below` as for radiusAt. */
  surface(up: THREE.Vector3, high = 0, below = Infinity) {
    return up
      .clone()
      .normalize()
      .multiplyScalar(this.radiusAt(up, below) + high)
      .add(this.centre);
  }
  /** The way the rock faces that is on top here, or on top of what is no higher than `below`; null where there is none. */
  private rockAt(up: THREE.Vector3, below = Infinity) {
    const top = this.rocks.topAt(up, below);
    return top && top.far > this.ground.radiusAt(up) ? top.normal.clone() : null;
  }
  /** The same for a flat slab, that things can stand on without being upright. */
  slabAt(up: THREE.Vector3, below = Infinity) {
    return this.isSlate ? this.rockAt(up, below) : null;
  }
  /** The way the ground faces. */
  normalAt(up: THREE.Vector3, below = Infinity) {
    return this.rockAt(up, below) ?? this.ground.normalAt(vec().copy(up).multiplyScalar(this.radius));
  }
  raycast(ray: THREE.Ray) {
    const local = new THREE.Ray(ray.origin.clone().sub(this.centre), ray.direction);
    const slab = this.rocks.raycast(local);
    const hit = this.ground.raycast(local, Math.min(60, slab?.far ?? 60));
    if (hit) hit.point.add(this.centre);
    return hit ?? (slab && { point: ray.at(slab.far, vec()), normal: slab.normal });
  }
  /** Moves someone whose eyes are at `eyes`, from the middle of the planet, and `tall` metres above their feet. */
  move(eyes: THREE.Vector3, velocity: THREE.Vector3, dt: number, tall: number, wide?: number) {
    this.rocks.move(eyes, velocity, dt, tall, wide);
  }

  removeSolids(solids: Solid[]) {
    for (const solid of solids) this.solids.splice(this.solids.indexOf(solid), 1);
  }

  /** Draws it in the detail its distance needs. */
  update(time: number, eye: THREE.Vector3) {
    const high = eye.distanceTo(this.centre) - this.radius;
    const level = high < 110 ? 0 : high < 330 ? 1 : 2;
    if (level !== this.level) {
      this.level = level;
      for (const { mesh, levels } of this.pieces) mesh.geometry.setIndex(levels[level]!);
    }
    const from = vec().subVectors(eye, this.centre);
    // how far around the planet you can see, as an angle, and how much further what sticks out comes up over the horizon
    const lowest = this.radius + this.file.heightMin;
    const over = (far: number) => Math.acos(Math.min(1, lowest / far));
    const horizon = over(from.length());
    for (const { model, near, tall } of this.models) {
      const middle = model.position.length();
      model.visible = from.angleTo(model.position) < horizon + over(middle + tall) + tall / middle;
      if (!model.visible) continue;
      const far = model.position.distanceTo(from);
      setLevel(model, far < near ? 0 : far < near * 3 ? 1 : 2);
    }
    for (const { smoke } of this.spots) smoke?.update(time);
    for (const thing of this.moving) thing.update(time);
  }
}
