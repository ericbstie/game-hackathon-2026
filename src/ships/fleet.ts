// All ships, and all docks that they can go to.
import type * as THREE from "three";
import { setLevel } from "../assets";
import type { Dust } from "../effects";
import type { Dock } from "./dock";
import { nameOfPort } from "./schedule";
import { Ship } from "./ship";

export class Fleet {
  readonly ships: Ship[] = [];
  readonly docks: Dock[] = [];

  constructor(
    private readonly scene: THREE.Scene,
    private readonly dust: Dust,
    private readonly obstacles: () => THREE.Sphere[],
  ) {}

  /** A name for a dock on this planet that no other has. */
  nameFor(planet: string) {
    return nameOfPort(
      planet,
      this.docks.map(({ name }) => name),
    );
  }
  /** Adds a dock, with a ship that belongs there if there is a model for one. */
  add(dock: Dock, model?: THREE.Object3D) {
    this.docks.push(dock);
    if (!model) return null;
    this.scene.add(model);
    const isBusy = (dock: Dock, but: Ship) =>
      this.ships.some(
        ({ schedule }) =>
          schedule !== but.schedule && schedule.isOn && schedule.stops.some(({ port }) => port === dock),
      );
    const ship = new Ship(model, dock, this.dust, this.obstacles, isBusy);
    this.ships.push(ship);
    return ship;
  }
  /** Removes a dock with the ship that belongs there. Other ships leave it out. */
  remove(dock: Dock) {
    this.docks.splice(this.docks.indexOf(dock), 1);
    for (const ship of [...this.ships]) {
      if (ship.home === dock) {
        ship.remove();
        this.ships.splice(this.ships.indexOf(ship), 1);
      } else ship.lose(dock);
    }
  }

  update(dt: number, eye: THREE.Vector3) {
    for (const ship of this.ships) {
      ship.update(dt, eye);
      const far = ship.model.position.distanceTo(eye);
      setLevel(ship.model, far < 45 ? 0 : far < 160 ? 1 : 2);
    }
  }
}
