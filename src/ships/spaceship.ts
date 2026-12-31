// The ship that you fly yourself, from the seat behind its window. It stands wherever you left it.
import * as THREE from "three";
import type { Building } from "../building/building";
import type { Dust } from "../effects";
import { HOVER } from "../machines/carrier";
import { Craft, DOOR, SEAT } from "../machines/craft";
import { clamp, ease, flatten, lerp, smoothstep, TAU, vec, type XYZ, Y } from "../math";
import type { Player } from "../player";
import type { Place, Planet } from "../world/planet";
import type { World } from "../world/world";

/** where its feet are around the middle, and how far it leans to stand on a slope, in metres and as an angle */
const FEET = 1.9;
const LEAN = 0.3;
/** how much higher or lower than the ship you can get out, and from how close by you get in, in metres */
const DOORSTEP = 2.5;
export const REACH = 7;
/** just under its hatch, that you go through */
const HATCH: XYZ = [0, 1.4, SEAT[2]];

export class Spaceship {
  /** whether you are in its seat */
  isIn = false;
  isLanded = true;
  private readonly craft: Craft;
  private readonly cockpit: THREE.Object3D | undefined;
  /** how it stands on the ground, which it eases into after it touches down */
  private readonly rest = { position: vec(), turn: new THREE.Quaternion() };
  /** seconds since it left the ground */
  private air = 0;

  constructor(
    readonly building: Building,
    private readonly world: World,
    private readonly player: Player,
    dust: Dust,
    private readonly harden: (building: Building) => void,
  ) {
    this.craft = new Craft(building.model, dust);
    this.cockpit = building.model.getObjectByName("cockpit");
    this.stand(building.place, building.model.position, building.model.quaternion);
  }

  get model() {
    return this.building.model;
  }
  get place() {
    return this.building.place;
  }
  get position() {
    return this.model.position;
  }
  /** where words hang while you sit in it */
  get projector() {
    return this.model.getObjectByName("projector");
  }
  get speed() {
    return this.isIn ? this.player.speed : 0;
  }
  /** metres above the ground */
  get high() {
    return this.isIn ? this.player.high : 0;
  }

  /** Puts it down somewhere. */
  stand(place: Place, position: THREE.Vector3, turn: THREE.Quaternion) {
    this.soften();
    this.building.place = place;
    this.model.position.copy(position);
    this.model.quaternion.copy(turn);
    this.rest.position.copy(position);
    this.rest.turn.copy(turn);
    this.model.updateMatrixWorld(true);
    this.harden(this.building);
  }
  private soften() {
    this.building.place.planet?.removeSolids(this.building.solids.splice(0));
  }
  /** Where something on it is, given in metres from the ground between its feet. */
  private at(...place: XYZ) {
    return vec(...place)
      .applyQuaternion(this.model.quaternion)
      .add(this.position);
  }

  /** Whether you are close enough to get in, and look at it. */
  isInReach(eye: THREE.Vector3, look: THREE.Vector3) {
    if (this.isIn) return false;
    const to = this.at(0, SEAT[1] * 0.7, 0).sub(eye);
    const far = to.length();
    return far < REACH && (far < 3 || to.angleTo(look) < Math.atan(3.2 / far));
  }
  enter() {
    this.soften();
    this.isIn = true;
    const ahead = vec(0, 0, 1).applyQuaternion(this.model.quaternion);
    this.player.sit(this.at(...SEAT), this.at(...HATCH), ahead);
  }
  /** Returns false when there is no room to stand beside it. */
  leave() {
    const at = this.doorstep();
    if (!at) return false;
    this.isIn = false;
    this.player.stepOut(at, this.at(...HATCH));
    this.harden(this.building);
    return true;
  }
  /** Where to stand outside, as close to the door as there is room. */
  private doorstep() {
    const { position } = this;
    const planet = this.world.nearest(position);
    const from = position.distanceTo(planet.centre);
    const [x, , z] = DOOR;
    const [far, angle] = [Math.hypot(x, z), Math.atan2(x, z)];
    for (const further of [1, 1.4, 1.9])
      for (const turn of [0, 1, -1, 2, -2, 3, -3, 4]) {
        const a = angle + (turn * TAU) / 8;
        const point = this.at(Math.sin(a) * far * further, 0, Math.cos(a) * far * further);
        const up = planet.upAt(point);
        const floor = planet.radiusAt(up, from + DOORSTEP);
        if (Math.abs(floor - from) < DOORSTEP && isFree(planet, up, floor)) return { up, planet, floor };
      }
    return null;
  }

  /** Call it after moving the player. */
  update(dt: number) {
    const { player, model, craft } = this;
    if (this.cockpit) this.cockpit.visible = this.isIn;
    if (!this.isIn) return craft.fly(dt, 0, 1);
    if (player.grounded && !this.isLanded) this.settle();
    this.isLanded = player.grounded;
    if (this.isLanded) {
      model.position.lerp(this.rest.position, ease(9, dt));
      model.quaternion.slerp(this.rest.turn, ease(9, dt));
      player.position.copy(this.at(...SEAT));
      this.air = 0;
      craft.fly(dt, 0, 1);
      craft.steer(0, 0);
    } else {
      this.air += dt;
      const landing = clamp(1 - player.high / HOVER, 0, 0.99);
      // it follows your eyes a little late, so that you feel its weight
      model.quaternion.slerp(this.attitude(landing), ease(lerp(2, 8, smoothstep(this.air, 0.2, 1.6)), dt));
      model.position.copy(player.position).sub(vec(...SEAT).applyQuaternion(model.quaternion));
      craft.fly(dt, player.thrust, landing);
      craft.steer(clamp((player.swing.x / dt) * 0.0012, -1, 1), clamp((player.swing.y / dt) * 0.0012, -1, 1));
    }
    model.updateMatrixWorld(true);
  }
  /** Its nose where you look, and more level the closer it is to the ground. */
  private attitude(landing: number) {
    const { look, head, up } = this.player;
    const level = smoothstep(landing, 0.55, 1) * 0.85;
    const flat = flatten(look.clone(), up);
    if (flat.lengthSq() < 1e-3) flatten(flat.copy(head), up);
    const ahead = look.clone().lerp(flat.normalize(), level).normalize();
    return facing(ahead, head.clone().lerp(up, level));
  }
  /** Finds out how it stands on the ground under it. */
  private settle() {
    const { position, model, player } = this;
    const planet = this.world.nearest(position);
    const up = planet.upAt(position);
    const floor = player.floor;
    const ahead = flatten(vec(0, 0, 1).applyQuaternion(model.quaternion), up).normalize();
    const side = vec().crossVectors(up, ahead);
    const heightAt = (x: number, z: number) => {
      const point = up.clone().multiplyScalar(floor).addScaledVector(side, x).addScaledVector(ahead, z);
      return planet.radiusAt(point.normalize(), floor + 1.5) - floor;
    };
    const [left, right, front, back] = [
      heightAt(FEET, 0),
      heightAt(-FEET, 0),
      heightAt(0, FEET),
      heightAt(0, -FEET),
    ] as const;
    const middle = heightAt(0, 0);
    // on top of a building it stands level
    const isOnGround = Math.abs(middle) < 0.6;
    const lean = (a: number, b: number) => (isOnGround ? clamp((a - b) / (2 * FEET), -LEAN, LEAN) : 0);
    const nose = ahead.clone().addScaledVector(up, lean(front, back));
    const wing = side.clone().addScaledVector(up, lean(left, right));
    const top = vec().crossVectors(nose, wing).normalize();
    this.rest.turn.copy(facing(nose.normalize(), top));
    const high = isOnGround ? Math.max(middle - 0.15, (left + right + front + back) / 4) : 0;
    this.rest.position
      .copy(up)
      .multiplyScalar(floor + high)
      .add(planet.centre);
    const turn = new THREE.Quaternion().setFromUnitVectors(Y, up);
    this.building.place = { planet, position: this.rest.position.clone(), up, turn };
  }
}

/** Turns something with its nose towards +z and its top towards +y. */
function facing(ahead: THREE.Vector3, top: THREE.Vector3) {
  const up = flatten(top.clone(), ahead).normalize();
  return new THREE.Quaternion().setFromRotationMatrix(
    new THREE.Matrix4().makeBasis(vec().crossVectors(up, ahead), up, ahead),
  );
}
/** Whether someone can stand there. */
function isFree(planet: Planet, up: THREE.Vector3, floor: number) {
  const at = up.clone().multiplyScalar(floor + 1);
  if (
    [0.7, 1.7].some((high) =>
      planet.isRock(
        up
          .clone()
          .multiplyScalar(floor + high)
          .add(planet.centre),
      ),
    )
  )
    return false;
  return !planet.solids.some(({ at: foot, r, scale, top, up: way }) => {
    const beside = vec().subVectors(at, foot);
    const high = beside.dot(way);
    return (
      high > -1 && high < top * scale + 1 && beside.addScaledVector(way, -high).length() < Math.max(...r) * scale + 0.5
    );
  });
}
