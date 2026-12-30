import * as THREE from "three";
import { loadTexture, setLevel, type Outline } from "../assets";
import { loadDeposit } from "../look/glass";
import { groundMaterial, loadModel } from "../look/paint";
import { vec, Y } from "../math";
import { atmosphere } from "./atmosphere";
import { Ground, type PlanetFile, type SpotKind } from "./ground";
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

export class Planet {
  readonly group = new THREE.Group();
  readonly solids: Solid[] = [];
  readonly spots: Spot[] = [];
  private readonly models: THREE.Object3D[] = [];
  private readonly pieces;
  private level = -1;

  private constructor(
    readonly file: PlanetFile,
    readonly ground: Ground,
    readonly centre: THREE.Vector3,
    paint: THREE.Material,
  ) {
    this.group.position.copy(centre);
    this.pieces = ground.pieces().map(({ geometry, levels }) => {
      const mesh = new THREE.Mesh(geometry, paint);
      mesh.receiveShadow = mesh.castShadow = true;
      this.group.add(mesh);
      return { mesh, levels };
    });
    this.group.add(atmosphere(file.radius, file.air, file.radius + file.heightMin - 1));
  }

  static async load(name: string, centre: THREE.Vector3) {
    const path = `planets/${name}`;
    const [ground, map, normalMap, emissiveMap, strokes] = await Promise.all([
      Ground.load(name),
      loadTexture(`${path}_base.jpg`, true),
      loadTexture(`${path}_normal.jpg`),
      loadTexture(`${path}_glow.jpg`, true),
      loadTexture("planets/strokes.jpg"),
    ]);
    strokes.wrapS = strokes.wrapT = THREE.RepeatWrapping;
    const paint = groundMaterial(
      {
        map,
        normalMap,
        normalMapType: THREE.ObjectSpaceNormalMap,
        emissive: "#ffffff",
        emissiveMap,
        emissiveIntensity: 0.45,
      },
      strokes,
    );
    const planet = new Planet(ground.file, ground, centre, paint);
    await Promise.all(ground.file.spots.map((spot) => planet.addSpot(spot)));
    return planet;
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
    if (kind === "volcano") return;
    const { model, bodies } = await (kind === "outcrop" ? loadDeposit("mound") : loadGeyser());
    model.position.copy(at);
    model.quaternion.copy(turn);
    model.scale.setScalar(scale);
    this.group.add(model);
    this.models.push(model);
    for (const { x, z, top, r } of bodies) {
      const beside = vec(x, 0, z).multiplyScalar(scale).applyQuaternion(turn).add(at);
      this.solids.push({ at: beside, up, scale, top, r });
    }
  }

  get radius() {
    return this.file.radius;
  }
  radiusAt(direction: THREE.Vector3) {
    return this.ground.radiusAt(direction);
  }
  upAt(position: THREE.Vector3) {
    return vec().subVectors(position, this.centre).normalize();
  }
  /** The place on the ground in this direction, or `high` metres above it. */
  surface(up: THREE.Vector3, high = 0) {
    return up
      .clone()
      .normalize()
      .multiplyScalar(this.radiusAt(up) + high)
      .add(this.centre);
  }
  raycast(ray: THREE.Ray) {
    const hit = this.ground.raycast(new THREE.Ray(ray.origin.clone().sub(this.centre), ray.direction));
    hit?.point.add(this.centre);
    return hit;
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
    for (const model of this.models) {
      const far = model.position.distanceTo(vec().subVectors(eye, this.centre));
      setLevel(model, far < 26 ? 0 : far < 80 ? 1 : 2);
    }
    for (const { smoke } of this.spots) smoke?.update(time);
  }
}
