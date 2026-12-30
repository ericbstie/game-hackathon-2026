// Everything that stands on the planets, and what happens when something is built or removed.
import * as THREE from "three";
import { setLevel } from "../assets";
import type { Dust } from "../effects";
import { Engine } from "../machines/engine";
import { Filter } from "../machines/filter";
import { isTank, type Machine, type Source } from "../machines/machine";
import { Mixer } from "../machines/mixer";
import { SolarStation } from "../machines/solar";
import { Station } from "../machines/station";
import { Store } from "../machines/store";
import { Teleporter } from "../machines/teleporter";
import { vec } from "../math";
import { Pipes } from "../pipes/pipes";
import type { Resource } from "../resources";
import { playAt } from "../sound";
import { Hull } from "../world/hitbox";
import { Orbit } from "../world/orbit";
import type { Place, Planet, Spot } from "../world/planet";
import type { World } from "../world/world";
import type { Building } from "./building";
import { BuildEffects } from "./effects";
import type { StructureModel } from "./models";
import type { Body, Structure } from "./structures";

/** the top of the chimney of the extractor, in model units, and how thick its smoke is */
const CHIMNEY = vec(-0.19, 2.1, -0.19);
const CHIMNEY_SMOKE = 3.6;

/** Where a building is put: its place, and the way it faces there. */
export interface Seat {
  place: Place;
  spot?: Spot;
  position: THREE.Vector3;
  turn: THREE.Quaternion;
  /** what stands there now, and makes room */
  old?: Building;
}

export class Buildings {
  readonly all: Building[] = [];
  readonly pipes: Pipes;
  /** something was sent to you */
  onTeleport = (_: Resource) => {};
  private readonly effects: BuildEffects;
  private time = 0;

  constructor(
    private readonly scene: THREE.Scene,
    private readonly dust: Dust,
    private readonly models: Map<Structure, StructureModel>,
    private readonly world: World,
  ) {
    this.effects = new BuildEffects(scene);
    this.pipes = new Pipes(
      scene,
      dust,
      (building, resource, input) => {
        const { machine, structure, place } = building;
        machine!.take(resource, input);
        if (structure.id !== "mixer") this.effects.heave(building);
        playAt("gulp", place.position, isTank(machine) ? 0.4 : 1);
      },
      (building) => this.effects.heave(building),
    );
  }

  on(spot: Spot) {
    return this.all.find((building) => building.spot === spot);
  }
  /** Whether it is on this planet, or in orbit when that is where it belongs. */
  has(structure: Structure, planet?: Planet) {
    return this.all.some((building) => building.structure === structure && building.place.planet === planet);
  }
  ageOf(building: Building) {
    return this.time - building.builtAt;
  }

  add(structure: Structure, { place, spot, position, turn, old }: Seat) {
    if (old) this.clear(old);
    const { model: original, solid } = this.models.get(structure)!;
    const model = original.clone();
    model.position.copy(position);
    model.quaternion.copy(turn);
    model.scale.setScalar(structure.scale);
    model.updateMatrixWorld(true);
    this.scene.add(model);

    const building: Building = { structure, place, spot, model, solids: [], builtAt: this.time };
    if (place instanceof Orbit) this.launch(building, place);
    else this.harden(building, structure.bodies ?? [{ x: 0, z: 0, ...solid }]);
    building.machine = this.makeMachine(building);
    this.all.push(building);
    if (old) this.pipes.pass(old, building, sourceOf(building));
    else this.pipes.connect(building, sourceOf(building));
    if (structure.id === "extractor")
      spot?.smoke?.redirect(model.localToWorld(CHIMNEY.clone()).sub(spot.planet.centre), CHIMNEY_SMOKE);
    this.effects.place(building);
    return building;
  }
  private launch(building: Building, orbit: Orbit) {
    const { scale, hitboxes } = building.structure;
    building.hull = new Hull(orbit, scale, hitboxes ?? []);
    this.world.orbits.add(orbit);
    this.world.obstacles.add(building.hull);
  }
  /** Gives a building something to bump into. */
  private harden({ structure: { scale }, place: { planet, up }, model, solids }: Building, bodies: Body[]) {
    if (!planet) return;
    for (const { x, z, r, top } of bodies) {
      const at = vec(x, 0, z).multiplyScalar(scale).applyQuaternion(model.quaternion).add(model.position);
      const solid = { at: at.sub(planet.centre), up, scale, top, r };
      planet.solids.push(solid);
      solids.push(solid);
    }
  }
  private makeMachine(building: Building): Machine | undefined {
    const { structure, model } = building;
    switch (structure.id) {
      case "drill":
      case "fastdrill":
        return new Engine(model, this.dust, structure.id);
      case "filter":
        return new Filter(model, this.dust);
      case "mixer":
        return new Mixer(model);
      case "store":
        return new Store(model);
      case "teleporter":
        return new Teleporter(model, (resource) => this.onTeleport(resource));
      case "station":
        return new Station(model, this.dust, (bodies) => this.harden(building, bodies));
      case "solar":
        return new SolarStation(model, this.world.sphere, (...solid) => building.hull?.add(...solid));
    }
  }

  remove(building: Building) {
    this.clear(building);
    this.pipes.disconnect(building);
  }
  private clear(building: Building) {
    this.all.splice(this.all.indexOf(building), 1);
    const { place, hull } = building;
    place.planet?.removeSolids(building.solids);
    if (place instanceof Orbit) this.world.orbits.delete(place);
    if (hull) this.world.obstacles.delete(hull);
    building.machine?.remove?.();
    building.spot?.smoke?.reset();
    this.effects.remove(building);
  }

  /** Someone landed. */
  shake(at: THREE.Vector3, strength: number) {
    for (const { place, machine } of this.all) {
      const far = place.position.distanceTo(at);
      if (far < 12) machine?.shake?.((0.3 + strength) * (1 - far / 12));
    }
  }

  update(dt: number, eye: THREE.Vector3) {
    this.time += dt;
    this.pipes.update(dt, eye);
    for (const { model, place, machine } of this.all) {
      const far = place.position.distanceTo(eye);
      setLevel(model, far < 45 ? 0 : far < 160 ? 1 : 2);
      if (place instanceof Orbit) {
        model.position.copy(place.position);
        model.quaternion.copy(place.turn);
        model.updateMatrixWorld(true);
      }
      machine?.update(dt, eye);
      for (const part of model.children) if (part.userData.spin) part.rotation.y += part.userData.spin * dt;
    }
    this.effects.update(dt);
  }
}

function sourceOf({ structure, machine }: Building): Source | undefined {
  if (machine instanceof Mixer || machine instanceof Store) return machine;
  const { gives, every } = structure;
  const draw = () => machine instanceof Engine && machine.stroke();
  return gives && { offers: () => [gives], every, draw };
}
