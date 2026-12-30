// First-person astronaut: walks on small planets, lifts off, flies around them and back. One continuous motion, no modes to pick.
import * as THREE from "three";
import { clamp, ease, flatten, lerp, smoothstep, vec } from "./math";
import { play } from "./sound";
import type { Planet } from "./world/planet";
import type { World } from "./world/world";

const EYE = 1.7;
const WALK = 6.2;
const RUN = 10.5;
const GRAVITY = 15;
const JUMP = 6.6;
/** the highest step you walk up without jumping, and how wide you are */
const STEP = 0.55;
const GIRTH = 0.38;
/** the deepest step you walk down without falling */
const DROP = 0.5;
/** steeper than this and you have to fly */
const CLIFF = 1.6;
/** in flight you go over what is no higher than this above your feet; of anything higher you hit the side */
const HOP = 5;
const LOOK = 0.0021;
// the speed limit in flight rises with how far off the nearest thing is
const CRUISE = { floor: 13, gain: 0.62, top: 62 };
const BOOST = { floor: 22, gain: 1.05, top: 125 };

/** Just above the feet of someone with their eyes here, both measured from the middle of the planet. */
const feetOf = (eyes: THREE.Vector3) => eyes.clone().setLength(eyes.length() - EYE + STEP);

export class Player {
  readonly position = vec();
  readonly velocity = vec();
  /** where you look, and which way your head points */
  readonly look = vec();
  readonly head = vec(0, 1, 0);
  readonly up = vec(0, 1, 0);
  near!: Planet;
  grounded = true;
  flying = false;
  /** seconds since your feet left the ground */
  air = 0;
  /** metres above the ground */
  high = 0;
  speed = 0;
  /** metres walked this frame */
  moved = 0;
  thrust = 0;
  boost = 0;
  shake = 0;
  /** mouse movement of this frame, in pixels */
  readonly swing = new THREE.Vector2();
  readonly did = { fly: false, travel: false };
  onLand: (strength: number) => void = () => {};

  /** 1 close to a planet, where its up is yours; 0 in space, where there is none */
  private pull = 1;
  private readonly turned = new THREE.Vector2();
  private jumped = false;
  private settle = 0;
  private aimDown = 0;
  private stride = 0;
  private dip = 0;
  private dipSpeed = 0;
  private lift = 0;
  private bank = 0;
  private widen = 0;
  private time = 0;
  private readonly held = vec();
  private wedged = 0;

  constructor(private readonly world: World) {}

  /** Stand on a planet in direction `up` from its middle, facing `target`. */
  stand(planet: Planet, up: THREE.Vector3, target: THREE.Vector3) {
    this.near = planet;
    this.up.copy(up).normalize();
    this.position.copy(planet.surface(this.up, EYE));
    this.look.copy(target).sub(this.position).normalize();
    flatten(this.head.copy(this.up), this.look).normalize();
    this.velocity.set(0, 0, 0);
    this.grounded = true;
    this.flying = false;
    this.pull = 1;
    this.high = 0;
  }

  /** Mouse movement in pixels. */
  turn(dx: number, dy: number) {
    this.turned.x += dx;
    this.turned.y += dy;
  }

  private get elevation() {
    return Math.asin(clamp(this.look.dot(this.up), -1, 1));
  }
  private pitch(angle: number) {
    const turn = new THREE.Quaternion().setFromAxisAngle(vec().crossVectors(this.look, this.head).normalize(), angle);
    this.look.applyQuaternion(turn);
    this.head.applyQuaternion(turn);
  }
  private applyTurn(dt: number) {
    this.swing.copy(this.turned);
    this.turned.set(0, 0);
    const axis = vec().copy(this.head).lerp(this.up, this.pull).normalize();
    const yaw = new THREE.Quaternion().setFromAxisAngle(axis, -this.swing.x * LOOK);
    this.look.applyQuaternion(yaw);
    this.head.applyQuaternion(yaw);
    let pitch = -this.swing.y * LOOK;
    if (this.pull > 0.5) pitch = clamp(pitch, Math.min(0, -1.5 - this.elevation), Math.max(0, 1.5 - this.elevation));
    this.pitch(pitch);
    this.aimDown = lerp(this.aimDown, Math.max(this.swing.y, 0), ease(6, dt));
    this.level(dt);
    // after coming down looking at your feet, the view eases up to the horizon by itself, unless you take over
    if (this.settle > 0) {
      this.settle -= dt;
      if (Math.abs(this.swing.x) + Math.abs(this.swing.y) > 3) this.settle = 0;
      else if (this.elevation < -0.18) this.pitch((-0.18 - this.elevation) * ease(4.5, dt));
    }
  }
  /** Rolls until the head points away from the planet. */
  private level(dt: number) {
    const wanted = vec().crossVectors(this.look, this.up);
    const side = wanted.length();
    if (side > 1e-4) {
      wanted.divideScalar(side);
      const right = vec().crossVectors(this.look, this.head).normalize();
      const roll = Math.atan2(vec().crossVectors(right, wanted).dot(this.look), right.dot(wanted));
      const rate = this.grounded ? 14 : 3.2 * this.pull * smoothstep(side, 0.04, 0.4);
      this.head.applyAxisAngle(this.look, roll * ease(rate, dt));
    }
    this.look.normalize();
    flatten(this.head, this.look).normalize();
  }

  /** How steep the way up is just ahead. Slabs don't count, they stop you themselves. */
  private slope(planet: Planet, at: THREE.Vector3, way: THREE.Vector3) {
    const ahead = vec()
      .copy(at)
      .addScaledVector(way, 0.6 / way.length());
    return (planet.ground.radiusAt(ahead) - (at.length() - EYE)) / 0.6;
  }
  /** Turns `way` along the foot of a cliff that it runs into. Returns how steep it is that way. */
  private slide(planet: Planet, at: THREE.Vector3, way: THREE.Vector3) {
    const slope = this.slope(planet, at, way);
    if (slope < CLIFF) return slope;
    const ahead = vec()
      .copy(at)
      .addScaledVector(way, 0.6 / way.length());
    const down = flatten(planet.ground.normalAt(ahead), this.up).normalize();
    way.addScaledVector(down, Math.max(0, -way.dot(down)));
    return way.length() > 0.1 ? this.slope(planet, at, way) : 0;
  }

  /** Pushes `at` (your eyes, from the middle of the planet) out of solid things, and returns the height of what is under your feet. */
  private bump(planet: Planet, at: THREE.Vector3, dt: number, push = true) {
    let floor = 0;
    const side = vec();
    for (const { at: foot, up, scale, top: tall, r } of planet.solids) {
      const reach = scale * 1.4 + 8;
      if (Math.abs(foot.x - at.x) > reach || Math.abs(foot.y - at.y) > reach || Math.abs(foot.z - at.z) > reach)
        continue;
      side.copy(at).addScaledVector(this.up, -EYE).sub(foot);
      const y = side.dot(up);
      const top = tall * scale;
      if (y > top + 1.5 || y < -3) continue;
      const far = side.addScaledVector(up, -y).length();
      const slice = top / r.length;
      let wall = 0;
      for (let k = Math.max(0, Math.floor((y + STEP) / slice)); k < r.length && k * slice < y + EYE + 0.15; k++)
        wall = Math.max(wall, r[k]! * scale);
      if (wall && far < wall + GIRTH) {
        if (push)
          at.addScaledVector(
            side.divideScalar(Math.max(far, 0.01)),
            Math.min(wall + GIRTH - far, Math.max(dt * 9, 0.12)),
          );
        else floor = Math.max(floor, at.length() - EYE + top - y);
        continue;
      }
      for (let k = r.length - 1; k >= 0; k--) {
        const height = (k + 1) * slice;
        if (height > y + STEP || r[k]! * scale <= far - 0.08) continue;
        floor = Math.max(floor, at.length() - EYE + height - y);
        break;
      }
    }
    return floor;
  }

  /** Goes along with a station in orbit that is close by. */
  ride() {
    for (const orbit of this.world.orbits) orbit.carry(this.position, [this.look, this.head, this.velocity]);
  }

  update(dt: number, keys: Set<string>) {
    this.time += dt;
    const held = (...codes: string[]) => (codes.some((code) => keys.has(code)) ? 1 : 0);
    const go = held("KeyW", "ArrowUp") - held("KeyS", "ArrowDown");
    const strafe = held("KeyD", "ArrowRight") - held("KeyA", "ArrowLeft");
    const rise = held("Space") - held("KeyC");
    const fast = !!held("ShiftLeft", "ShiftRight");

    const planet = (this.near = this.world.nearest(this.position));
    const { up, velocity } = this;
    const at = vec().subVectors(this.position, planet.centre);
    up.copy(at).normalize();
    const reach = at.length() - EYE + STEP;
    const high = Math.max(0, at.length() - EYE - planet.radiusAt(up, reach));
    this.pull = this.grounded ? 1 : 1 - smoothstep(high, 32, 115);
    this.applyTurn(dt);

    let thrust = 0;
    if (this.flying) thrust = this.fly(dt, planet, at, high, { go, strafe, rise, fast });
    else {
      const ahead = flatten(vec().copy(this.look), up);
      if (ahead.lengthSq() < 1e-4) flatten(ahead.copy(this.head), up);
      ahead.normalize();
      const wanted = vec()
        .addScaledVector(ahead, go)
        .addScaledVector(vec().crossVectors(ahead, up).normalize(), strafe);
      if (wanted.lengthSq() > 1) wanted.normalize();
      wanted.multiplyScalar(fast ? RUN : WALK);
      if (this.grounded) this.walk(dt, planet, at, wanted, rise);
      else this.fall(dt, planet, at, high, wanted, rise);
    }

    // move, carrying your view around the curve of the planet when you are close to it
    const elevation = this.elevation;
    const before = up.clone();
    planet.move(at, velocity, dt, EYE);
    const unpushed = at.clone();
    const under = high < 25 ? this.bump(planet, at, dt) : 0;
    const push = vec().subVectors(at, unpushed);
    if (push.lengthSq() > 1e-8) {
      push.normalize();
      velocity.addScaledVector(push, -Math.min(0, velocity.dot(push)));
    }
    up.copy(at).normalize();
    const carry = this.grounded ? 1 : (1 - smoothstep(high, 14, 60)) * (1 - smoothstep(elevation, 0.2, 0.65));
    if (carry > 0) {
      const curve = new THREE.Quaternion().slerp(new THREE.Quaternion().setFromUnitVectors(before, up), carry);
      for (const v of [this.look, this.head, velocity]) v.applyQuaternion(curve);
    }
    const feet = at.length() - EYE;
    const floor = Math.max(planet.radiusAt(up, Math.max(reach, feet + STEP)), under);
    if (this.grounded) {
      if (feet - floor > Math.max(DROP, this.speed * dt * 1.5)) {
        this.grounded = this.jumped = false;
        this.air = 0.3;
      } else {
        this.lift += feet - floor; // hides small steps by easing the eye after them
        at.setLength(floor + EYE);
      }
    } else if (feet <= floor + 0.02) {
      const down = -velocity.dot(up);
      at.setLength(Math.max(floor, feet) + EYE);
      if (!this.flying || go <= 0 || elevation < -0.95 || rise < 0)
        this.land(down, clamp(feet - floor, -1, 0), elevation);
      if (down > 0) velocity.addScaledVector(up, down);
    }
    const from = this.position.clone();
    this.position.copy(at).add(planet.centre);
    this.world.sun.repel(this.position, velocity, dt);
    this.world.block(this.position, from, velocity);
    // slabs can hold you so tightly that you can't even jump, and then you come out on top of them
    this.wedged += dt;
    if (rise <= 0 || high > 1.5 || this.position.distanceTo(this.held) > 0.3) {
      this.held.copy(this.position);
      this.wedged = 0;
    } else if (this.wedged > 1.5) this.position.copy(planet.surface(up, EYE));
    this.high = at.length() - EYE - floor;
    this.feel(dt, strafe, thrust, fast);
  }

  private walk(dt: number, planet: Planet, at: THREE.Vector3, wanted: THREE.Vector3, rise: number) {
    if (wanted.length() > 0.1) {
      const slope = this.slide(planet, at, wanted);
      if (slope > 0) wanted.multiplyScalar(clamp(1 - (slope - CLIFF) * 3, 0, 1) / Math.sqrt(1 + slope * slope));
    }
    flatten(this.velocity.lerp(wanted, ease(11, dt)), this.up);
    if (rise <= 0) return;
    this.velocity.addScaledVector(this.up, JUMP);
    this.grounded = false;
    this.jumped = true;
    this.air = 0;
    play("jump");
  }

  private fall(dt: number, planet: Planet, at: THREE.Vector3, high: number, wanted: THREE.Vector3, rise: number) {
    const { velocity, up } = this;
    this.air += dt;
    if (rise <= 0) this.jumped = false;
    const climb = velocity.dot(up);
    flatten(velocity, up).lerp(wanted, ease(wanted.lengthSq() ? 4 : 0.8, dt));
    if (velocity.length() > 0.5 && high < 1.2 && this.slide(planet, at, velocity) > CLIFF) velocity.set(0, 0, 0); // bumped into a cliff
    velocity.addScaledVector(up, Math.max(climb - GRAVITY * dt, -26));
    if (rise > 0 && (this.air > 0.2 || !this.jumped)) {
      this.flying = this.did.fly = true;
      this.shake = 1;
      play("ignite");
    }
  }

  private fly(
    dt: number,
    planet: Planet,
    at: THREE.Vector3,
    high: number,
    { go, strafe, rise, fast }: { go: number; strafe: number; rise: number; fast: boolean },
  ) {
    const { velocity, up, elevation } = this;
    this.air += dt;
    const { floor, gain, top } = fast ? BOOST : CRUISE;
    const free = Math.min(high - 1.5, this.world.roomAt(this.position));
    const limit = Math.min(top, floor + Math.max(free, 0) * gain);
    const wanted = vec()
      .addScaledVector(this.look, go > 0 ? 1 : go * 0.6)
      .addScaledVector(vec().crossVectors(this.look, this.head).normalize(), strafe * 0.7)
      .addScaledVector(vec().copy(this.head).lerp(up, this.pull).normalize(), rise * (go > 0 ? 0.5 : 0.8));
    if (wanted.lengthSq() > 1) wanted.normalize();
    const thrust = Math.min(wanted.length(), 1);
    if (go > 0 && this.air > 0.6) this.did.travel = true;
    if (thrust) {
      // swoop out of a dive instead of diving into the ground, unless you are steering down yourself
      const close = 1 - smoothstep(high, 5, 46);
      const lowest = -lerp(1.5, 0.12, close);
      if (go > 0 && rise >= 0 && elevation < lowest && close > 0) {
        const sinking = smoothstep(-velocity.dot(up), 1.5, 6);
        this.pitch((lowest - elevation) * ease(2.8 * close * sinking * (1 - smoothstep(this.aimDown, 0.5, 4)), dt));
      }
      velocity.lerp(
        wanted.multiplyScalar(limit),
        ease(velocity.length() > limit * 1.05 ? 4.2 : lerp(3.6, 1.7, smoothstep(high, 4, 90)), dt),
      );
    } else {
      // let go near a planet and you settle down onto it; let go in space and you float
      velocity.multiplyScalar(Math.exp(-dt * lerp(1.5, 0.7, smoothstep(high, 5, 80))));
      velocity.addScaledVector(up, -(1 - smoothstep(high, 24, 60)) * 8 * dt);
    }
    // ride over hills and buildings in the way
    const soon = vec().copy(at).addScaledVector(velocity, 0.38);
    const building = velocity.lengthSq() > 30 ? this.bump(planet, soon, 0, false) : 0;
    const room = thrust && elevation > -0.9 && rise >= 0 ? 2.1 : 0;
    // rock counts when you are about to fly into it, unless there is a roof over your head
    const isBlocked = planet.isRockBetween(at, soon) || planet.isRockBetween(feetOf(at), feetOf(soon));
    const highest = Math.min(
      soon.length() - EYE + (isBlocked ? HOP : STEP),
      at.length() + Math.max(0, planet.roomAbove(at) - 1),
    );
    const missing = Math.max(planet.radiusAt(soon, highest), building) + EYE + room - soon.length();
    if (missing > 0 && high < 40) velocity.addScaledVector(up, Math.min(missing * 9, 60) * dt * (thrust ? 1.6 : 0.5));
    return thrust;
  }

  private land(down: number, lift: number, elevation: number) {
    const strength = clamp(down / 16, 0, 1);
    this.dipSpeed -= 1 + strength * 5;
    play("land", strength);
    this.onLand(strength);
    this.lift = lift;
    if (elevation < -0.6 && this.air > 2.5) this.settle = 1.4;
    this.grounded = true;
    this.flying = false;
  }

  /** How moving feels: stride, landing, leaning, a view that widens with speed. */
  private feel(dt: number, strafe: number, thrust: number, fast: boolean) {
    this.speed = this.velocity.length();
    this.thrust += (thrust - this.thrust) * ease(8, dt);
    this.boost += ((thrust && fast ? 1 : 0) - this.boost) * ease(3, dt);
    this.moved = this.grounded ? this.speed * dt : 0;
    const step = Math.floor(this.stride);
    this.stride += this.moved / 1.9;
    if (Math.floor(this.stride) !== step && this.speed > 1.5) play("step");
    this.dipSpeed += (-this.dip * 170 - this.dipSpeed * 17) * dt;
    this.dip = clamp(this.dip + this.dipSpeed * dt, -0.6, 0.3);
    this.lift *= Math.exp(-dt * 13);
    this.shake *= Math.exp(-dt * 5);
    const turning = (this.swing.x / dt) * 0.00005 * clamp(this.speed / 30, 0, 1);
    const lean = this.flying ? clamp(strafe * 0.07 + turning, -0.2, 0.2) : strafe * this.speed * 0.0018;
    this.bank += (lean - this.bank) * ease(4, dt);
    this.widen += (clamp((this.speed - 10) / 105, 0, 1) - this.widen) * ease(3.5, dt);
  }

  /** Puts the camera where the eyes are. `still` leaves out the bobbing and shaking. */
  aim(camera: THREE.PerspectiveCamera, still: boolean) {
    const right = vec().crossVectors(this.look, this.head).normalize();
    const walk = this.grounded && !still ? Math.min(this.speed / RUN, 1) : 0;
    const stride = this.stride * Math.PI;
    camera.position
      .copy(this.position)
      .addScaledVector(this.up, this.dip + clamp(this.lift, -1, 1) + Math.abs(Math.sin(stride)) * 0.055 * walk)
      .addScaledVector(right, Math.cos(stride) * 0.028 * walk);
    if (!still) {
      const rumble = this.shake * 0.02 + this.boost * 0.0035 * this.thrust;
      camera.position
        .addScaledVector(right, Math.sin(this.time * 61) * rumble)
        .addScaledVector(this.head, Math.sin(this.time * 47 + 1) * rumble);
    }
    const head = vec()
      .copy(this.head)
      .applyAxisAngle(this.look, still ? 0 : this.bank);
    camera.matrix.makeBasis(vec().crossVectors(this.look, head).normalize(), head, vec().copy(this.look).negate());
    camera.quaternion.setFromRotationMatrix(camera.matrix);
    camera.fov = 70 + (still ? 0 : this.widen * 20) + this.shake * 2;
    camera.updateProjectionMatrix();
    camera.updateMatrixWorld();
  }
}
