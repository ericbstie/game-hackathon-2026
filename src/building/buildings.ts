// Everything that stands on the planets, and what happens when something is built or removed.
import * as THREE from "three";
import { setLevel } from "../assets";
import type { Dust } from "../effects";
import { Electric } from "../machines/electric";
import { Engine } from "../machines/engine";
import { Filter } from "../machines/filter";
import { COIL_SCALE, Harvester, makeWire } from "../machines/harvester";
import type { Machine, Source } from "../machines/machine";
import { Mixer } from "../machines/mixer";
import { SolarStation } from "../machines/solar";
import { Station } from "../machines/station";
import { Store } from "../machines/store";
import { vec } from "../math";
import type { Player } from "../player";
import { Fleet } from "../ships/fleet";
import { Spaceship } from "../ships/spaceship";
import { Pipes } from "../pipes/pipes";
import { playAt } from "../sound";
import { Hull } from "../world/hitbox";
import { Orbit } from "../world/orbit";
import type { Place, Planet, Rod, Spot } from "../world/planet";
import type { World } from "../world/world";
import type { Building } from "./building";
import { coilOn, wireFrom } from "./coil";
import { BuildEffects } from "./effects";
import type { StructureModel } from "./models";
import type { Body, Structure } from "./structures";

/** the top of the chimney of the extractor, in model units, and how thick its smoke is */
const CHIMNEY = vec(-0.19, 2.1, -0.19);
const CHIMNEY_SMOKE = 3.6;

/** What you bump into on the coil of a harvester, in metres. */
const COIL = { r: [0.7], top: 1.5 };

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
  readonly fleet: Fleet;
  /** the one that you fly yourself */
  craft: Spaceship | null = null;
  private readonly effects: BuildEffects;
  private time = 0;

  constructor(
    private readonly scene: THREE.Scene,
    private readonly dust: Dust,
    private readonly models: Map<Structure, StructureModel>,
    private readonly world: World,
    private readonly player: Player,
  ) {
    this.effects = new BuildEffects(scene);
    this.fleet = new Fleet(scene, dust, () => world.inTheWay);
    this.pipes = new Pipes(scene, dust, (building, resource, input) => {
      const { machine, place } = building;
      machine!.take(resource, input);
      playAt("gulp", place.position, machine!.sieves ? 0.4 : 1);
    });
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
    else {
      const bodies = structure.bodies ?? [{ x: 0, z: 0, ...solid }];
      this.harden(building, bodies);
      if (structure.foot) this.harden(building, bodies, structure.foot);
    }
    building.machine = this.makeMachine(building);
    this.all.push(building);
    if (old) this.pipes.pass(old, building, sourceOf(building));
    else this.pipes.connect(building, sourceOf(building));
    if (structure.id === "extractor")
      spot?.smoke?.redirect(model.localToWorld(CHIMNEY.clone()).sub(spot.planet.centre), CHIMNEY_SMOKE);
    this.effects.place(building);
    return building;
  }
  /** Puts the spaceship down. There is only one, so it comes from wherever it was. */
  park(structure: Structure, { place, position, turn }: Seat) {
    if (this.craft) {
      this.effects.puff(this.craft.position, this.craft.model.quaternion, structure.scale);
      this.craft.stand(place, position, turn);
    } else {
      const model = this.models.get(structure)!.model.clone();
      model.position.copy(position);
      model.quaternion.copy(turn);
      model.scale.setScalar(structure.scale);
      this.scene.add(model);
      const building: Building = { structure, place, model, solids: [], builtAt: this.time };
      this.craft = new Spaceship(building, this.world, this.player, this.dust, (it) =>
        this.harden(it, structure.bodies!),
      );
    }
    this.effects.place(this.craft.building);
  }
  isTaken(rod: Rod) {
    return this.all.some((building) => building.rod === rod);
  }
  /** Puts the coil of a harvester around a bolt, and then it works. */
  attach(building: Building, rod: Rod) {
    const { structure, model, solids, place } = building;
    const seated = coilOn(rod, model.position);
    const coil = this.models.get(structure)!.second!.clone();
    coil.position.copy(seated.position);
    coil.quaternion.copy(seated.turn);
    coil.scale.setScalar(COIL_SCALE);
    coil.updateMatrixWorld(true);
    const wire = makeWire(wireFrom(building, seated));
    this.scene.add(coil, wire);
    building.rod = rod;
    building.parts = [coil, wire];
    building.machine = new Harvester(model, coil, wire, rod, this.dust);
    const at = seated.position.clone().sub(place.planet!.centre);
    const solid = { at: at.addScaledVector(rod.way, -COIL.top / 2), up: rod.way, scale: 1, ...COIL };
    place.planet!.solids.push(solid);
    solids.push(solid);
    this.effects.puff(seated.position, seated.turn, 2);
  }
  private launch(building: Building, orbit: Orbit) {
    const { scale, hitboxes } = building.structure;
    building.hull = new Hull(orbit, scale, hitboxes ?? []);
    this.world.orbits.add(orbit);
    this.world.obstacles.add(building.hull);
  }
  /** Gives a building something to bump into, or its base, which goes `deep` metres into the ground. */
  private harden({ structure: { scale }, place: { planet, up }, model, solids }: Building, bodies: Body[], deep = 0) {
    if (!planet) return;
    for (const { x, z, r, top } of bodies) {
      const at = vec(x, 0, z).multiplyScalar(scale).applyQuaternion(model.quaternion).add(model.position);
      at.sub(planet.centre).addScaledVector(up, -deep);
      const solid = deep ? { at, up, scale, top: deep / scale, r: [r[0]!] } : { at, up, scale, top, r };
      planet.solids.push(solid);
      solids.push(solid);
    }
  }
  /** A station with the ship that comes with it. */
  private open(building: Building) {
    const { model, place, solids } = building;
    const { planet } = place;
    const still = solids.length;
    const station = new Station(
      model,
      (bodies) => {
        planet!.removeSolids(solids.splice(still));
        this.harden(building, bodies);
      },
      this.fleet.nameFor(planet!.file.label),
    );
    station.own = this.fleet.add(station.dock, station.ship);
    return station;
  }
  private makeMachine(building: Building): Machine | undefined {
    const { structure, model } = building;
    switch (structure.id) {
      case "drill":
      case "fastdrill":
        return new Engine(model, this.dust, structure.id);
      case "electricdrill":
        return new Electric(model, this.dust);
      case "filter":
        return new Filter(model, this.dust);
      case "mixer":
        return new Mixer(model);
      case "store":
        return new Store(model);
      case "station":
        return this.open(building);
      case "solar": {
        const { hull, place } = building;
        const station = new SolarStation(
          model,
          this.world.sphere,
          (...solid) => hull!.add(...solid),
          (hitboxes) => hull!.park(hitboxes),
          place as Orbit,
          structure.name,
        );
        this.fleet.add(station.dock);
        return station;
      }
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
    if (building.machine instanceof Station || building.machine instanceof SolarStation) {
      const { dock, own: ship } = building.machine;
      if (ship) this.effects.puff(ship.model.position, ship.model.quaternion, 3);
      this.fleet.remove(dock);
    }
    for (const part of building.parts ?? []) part.removeFromParent();
    if (building.rod) this.effects.puff(building.rod.position, building.parts![0]!.quaternion, 2);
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
    for (const building of this.all) {
      const { model, place, machine, parts } = building;
      const far = place.position.distanceTo(eye);
      const isLost = !!place.planet && !place.planet.group.visible;
      if (isLost !== !!building.isLost) {
        building.isLost = isLost;
        for (const part of [model, ...(parts ?? [])]) part.visible = !isLost;
      }
      for (const part of [model, ...(parts ?? [])]) setLevel(part, far < 45 ? 0 : far < 160 ? 1 : 2);
      if (place instanceof Orbit) {
        model.position.copy(place.position);
        model.quaternion.copy(place.turn);
        model.updateMatrixWorld(true);
      }
      machine?.update(dt, eye);
      for (const part of model.children) if (part.userData.spin) part.rotation.y += part.userData.spin * dt;
    }
    this.fleet.update(dt, eye);
    if (this.craft) {
      const { model, isIn, place } = this.craft;
      model.visible = isIn || !!place.planet?.group.visible;
      setLevel(model, isIn || place.position.distanceTo(eye) < 45 ? 0 : place.position.distanceTo(eye) < 160 ? 1 : 2);
    }
    this.effects.update(dt);
  }
}

function sourceOf(building: Building): Source | undefined {
  if (building.machine instanceof Mixer || building.machine instanceof Station) return building.machine;
  const { gives, every, isWired } = building.structure;
  const draw = () => {
    const { machine } = building;
    if (machine instanceof Engine || machine instanceof Harvester) machine.stroke();
  };
  return gives && { offers: () => (isWired && !building.rod ? [] : [gives]), every, draw };
}
