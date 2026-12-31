// First-person astronaut: walks and jumps on small planets, and flies between them in the seat of the spaceship.
import * as THREE from "three";
import { SEAT } from "./machines/craft";
import { clamp, ease, flatten, lerp, smoothstep, vec } from "./math";
import { play } from "./sound";
import type { Planet } from "./world/planet";
import { SUN_AT } from "./world/sun";
import type { World } from "./world/world";

/** How high your eyes are, how far up you reach, and how wide you are. */
interface Body {
  eye: number;
  tall: number;
  wide: number;
}
const ON_FOOT: Body = { eye: 1.7, tall: 1.85, wide: 0.38 };
const EYE = ON_FOOT.eye;
/** the same with the ship around you */
const IN_SHIP: Body = { eye: SEAT[1], tall: 4.8, wide: 2.3 };
const WALK = 6.2;
const RUN = 10.5;
const GRAVITY = 15;
const JUMP = 6.6;
/** how much of the gravity is left while you hold on in a jump, and for how long, in seconds */
const FLOAT = 0.3;
const HOLD = 1.3;
/** the ship makes itself heard when it hits something and loses this much of its speed at once, in metres a second */
const THUD = 5;
/** how fast the ship leaves the ground */
const LIFT = 5;
/** the highest step you walk up without jumping */
const STEP = 0.55;
/** the deepest step you walk down without falling */
const DROP = 0.5;
/** too steep to walk up */
const CLIFF = 1.6;
/** in flight you go over what is no higher than this above your feet; of anything higher you hit the side */
const HOP = 5;
const LOOK = 0.0021;
/** higher than this you look at the planet while you go down to it, in metres */
const HOMING = 130;
/** this close to the middle of the sun you count as being at the solar station, in metres */
const AT_SUN = 450;
// the speed limit in flight rises with how far off the nearest thing is
const CRUISE = { floor: 13, gain: 0.62, top: 62 };
const BOOST = { floor: 22, gain: 1.05, top: 125 };
/** The ground of a small planet falls away so fast that you would only see sky over the dashboard. So near a planet the nose of
 * your ship points at the horizon by itself, at most this far down, and there it flies level. The further up or down you steer
 * from there, the more exactly it flies where you look, and it does once you steer up to another planet, this close to its
 * middle. */
const NOSE = { most: 1, high: 90, gone: 220, above: 1, below: 2, aim: 0.16, up: 0.08 };
/** it goes on flying level when you steer a little up or down, or you would soon lose the planet */
const LEVEL = { from: 0.15, to: 0.5 };
/** how long it takes to get in or out, in seconds */
const CLIMB = 0.8;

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
  /** how far what is under your feet is from the middle of the planet */
  floor = 0;
  speed = 0;
  /** metres walked this frame */
  moved = 0;
  thrust = 0;
  boost = 0;
  shake = 0;
  /** mouse movement of this frame, in pixels */
  readonly swing = new THREE.Vector2();
  readonly did = { board: false, fly: false, travel: false, rush: false, land: false };
  onLand: (strength: number) => void = () => {};

  /** 1 close to a planet, where its up is yours; 0 in space, where there is none */
  private pull = 1;
  /** metres above the ground in your ship, without the bumps */
  private over = 0;
  /** whether you steered your ship towards another planet or the sun, and how much of its own steering that takes away */
  private isAway = false;
  private away = 0;
  private readonly turned = new THREE.Vector2();
  private jumped = false;
  private body = ON_FOOT;
  /** on your way in or out: where from, around which corner, how far you turn on the way, and for how long it has gone on */
  private climb: { from: THREE.Vector3; via: THREE.Vector3; turn: number; age: number } | null = null;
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
  /** how long the ship has lain still on rock */
  private resting = 0;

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

  /** how high your eyes are above your feet, or above those of the ship */
  get tall() {
    return this.body.eye;
  }
  /** whether you are in the ship */
  get isSeated() {
    return this.body === IN_SHIP;
  }
  /** Gets into the ship, where your eyes come at `seat`, through its hatch. */
  sit(seat: THREE.Vector3, hatch: THREE.Vector3, ahead: THREE.Vector3) {
    const [from, to] = [this.look, ahead].map((way) => flatten(way.clone(), this.up).normalize());
    const turn = Math.atan2(vec().crossVectors(from!, to!).dot(this.up), from!.dot(to!));
    this.move(IN_SHIP, seat, hatch, turn);
    this.did.board = true;
  }
  /** Gets out of it. */
  stepOut({ planet, up, floor }: { planet: Planet; up: THREE.Vector3; floor: number }, hatch: THREE.Vector3) {
    this.move(
      ON_FOOT,
      vec()
        .copy(up)
        .setLength(floor + EYE)
        .add(planet.centre),
      hatch,
    );
  }
  private move(body: Body, to: THREE.Vector3, via: THREE.Vector3, turn = 0) {
    this.climb = { from: this.position.clone(), via, turn, age: 0 };
    this.body = body;
    this.position.copy(to);
    this.velocity.set(0, 0, 0);
    this.grounded = true;
    this.flying = false;
    this.lift = this.dip = this.dipSpeed = this.over = this.away = 0;
  }
  private get isClimbing() {
    return !!this.climb && this.climb.age < CLIMB;
  }
  /** Just above the feet of someone with their eyes here, both measured from the middle of the planet. */
  private feetOf(eyes: THREE.Vector3) {
    return eyes.clone().setLength(eyes.length() - this.body.eye + STEP);
  }

  /** Mouse movement in pixels. */
  turn(dx: number, dy: number) {
    this.turned.x += dx;
    this.turned.y += dy;
  }

  private get elevation() {
    return Math.asin(clamp(this.look.dot(this.up), -1, 1));
  }
  /** How much your ship steers by itself, from 0 to 1. */
  private get guided() {
    return (1 - smoothstep(this.over, NOSE.high, NOSE.gone)) * (1 - this.away);
  }
  /** How far down the nose of your ship points while it flies this much upwards. */
  private nose(planet: Planet, climb: number) {
    const dip = Math.acos(planet.radius / (planet.radius + this.over));
    return (
      Math.min(dip, NOSE.most) *
      this.guided *
      smoothstep(climb, -NOSE.below, 0) *
      (1 - smoothstep(climb, 0, NOSE.above))
    );
  }
  /** How much upwards your ship flies when you look where you look now. */
  private climbOf(planet: Planet) {
    let [low, top] = [this.elevation, this.elevation + NOSE.most];
    for (let i = 0; i < 16; i++) {
      const middle = (low + top) / 2;
      if (middle - this.nose(planet, middle) < this.elevation) low = middle;
      else top = middle;
    }
    return low;
  }
  /** Turns the nose along with the height, so that you go on flying the same way, and with W out of a dive close to the ground,
   * unless you are steering down yourself. */
  private nod(planet: Planet, high: number, dt: number, isDiving: boolean) {
    this.isAway = this.isAimedAway(planet) && (this.isAway || this.climbOf(planet) > NOSE.up);
    this.away += (Number(this.isAway) - this.away) * ease(3, dt);
    let climb = this.climbOf(planet);
    const isLow = 1 - smoothstep(high, 4, 20);
    if (climb < 0 && isDiving) climb *= Math.exp(-dt * 2 * isLow * (1 - smoothstep(this.aimDown, 0.5, 4)));
    this.over += (high - this.over) * ease(3, dt);
    this.pitch(climb - this.nose(planet, climb) - this.elevation);
  }
  /** Whether you look at another planet or the sun, above the horizon of this one. */
  private isAimedAway({ centre, radius }: Planet) {
    const horizon = -Math.acos(radius / (radius + this.over));
    return this.world.glows.some(({ at }) => {
      const way = vec().subVectors(at, this.position).normalize();
      return at !== centre && way.angleTo(this.look) < NOSE.aim && Math.asin(way.dot(this.up)) > horizon + NOSE.aim;
    });
  }
  private pitch(angle: number) {
    const turn = new THREE.Quaternion().setFromAxisAngle(vec().crossVectors(this.look, this.head).normalize(), angle);
    this.look.applyQuaternion(turn);
    this.head.applyQuaternion(turn);
  }
  /** Turns your eyes a part of the way there. */
  private turnTo(way: THREE.Vector3, part: number) {
    const axis = vec().crossVectors(this.look, way);
    if (axis.lengthSq() < 1e-6) return;
    const turn = new THREE.Quaternion().setFromAxisAngle(axis.normalize(), this.look.angleTo(way) * part);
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
    const { eye, tall: height, wide } = this.body;
    const side = vec();
    for (const { at: foot, up, scale, top: tall, r } of planet.solids) {
      const reach = scale * 1.4 + 8;
      if (Math.abs(foot.x - at.x) > reach || Math.abs(foot.y - at.y) > reach || Math.abs(foot.z - at.z) > reach)
        continue;
      side.copy(at).addScaledVector(this.up, -eye).sub(foot);
      const y = side.dot(up);
      const top = tall * scale;
      if (y > top + 1.5 || y < -3) continue;
      const far = side.addScaledVector(up, -y).length();
      const slice = top / r.length;
      let wall = 0;
      for (let k = Math.max(0, Math.floor((y + STEP) / slice)); k < r.length && k * slice < y + height; k++)
        wall = Math.max(wall, r[k]! * scale);
      if (wall && far < wall + wide) {
        if (push)
          at.addScaledVector(
            side.divideScalar(Math.max(far, 0.01)),
            Math.min(wall + wide - far, Math.max(dt * 9, 0.12)),
          );
        else floor = Math.max(floor, at.length() - eye + top - y);
        continue;
      }
      for (let k = r.length - 1; k >= 0; k--) {
        const step = (k + 1) * slice;
        if (step > y + STEP || r[k]! * scale <= far - 0.08) continue;
        floor = Math.max(floor, at.length() - eye + step - y);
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
    const rise = this.isClimbing ? 0 : held("Space") - (this.flying ? held("KeyC") : 0);
    const fast = !!held("ShiftLeft", "ShiftRight");

    this.near = this.world.nearest(this.position);
    const planet = this.isSeated ? this.near.open : this.near;
    const { up, velocity } = this;
    const at = vec().subVectors(this.position, planet.centre);
    up.copy(at).normalize();
    const { eye } = this.body;
    const reach = at.length() - eye + STEP;
    const high = Math.max(0, at.length() - eye - planet.radiusAt(up, reach));
    this.pull = this.grounded ? 1 : 1 - smoothstep(high, 32, 115);
    if (this.climb) this.climbOn(this.climb, dt);
    this.applyTurn(dt);
    if (this.isSeated) this.nod(planet, this.grounded ? 0 : high, dt, go > 0 && rise >= 0);
    if (this.isClimbing || (this.isSeated && this.grounded)) {
      velocity.set(0, 0, 0);
      this.high = 0;
      if (this.isSeated && rise > 0) this.takeOff();
      return this.feel(dt, 0, 0, false);
    }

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
    const pace = velocity.length();
    planet.move(at, velocity, dt, eye, this.isSeated ? this.body.wide : undefined);
    const unpushed = at.clone();
    const under = high < 25 ? this.bump(planet, at, dt) : 0;
    const push = vec().subVectors(at, unpushed);
    if (push.lengthSq() > 1e-8) {
      push.normalize();
      velocity.addScaledVector(push, -Math.min(0, velocity.dot(push)));
    }
    up.copy(at).normalize();
    const carry = this.grounded
      ? 1
      : (1 - smoothstep(high, ...(this.isSeated ? ([NOSE.high, NOSE.gone] as const) : ([14, 60] as const)))) *
        (1 - smoothstep(elevation, 0.2, 0.65)) *
        (1 - this.away);
    if (carry > 0) {
      const curve = new THREE.Quaternion().slerp(new THREE.Quaternion().setFromUnitVectors(before, up), carry);
      for (const v of [this.look, this.head, velocity]) v.applyQuaternion(curve);
    }
    const feet = at.length() - eye;
    const floor = Math.max(planet.radiusAt(up, Math.max(reach, feet + STEP)), under);
    if (this.grounded) {
      if (feet - floor > Math.max(DROP, this.speed * dt * 1.5)) {
        this.grounded = this.jumped = false;
        this.air = 0.3;
      } else {
        this.lift += feet - floor; // hides small steps by easing the eye after them
        at.setLength(floor + eye);
      }
    } else if (feet <= floor + 0.02) {
      const down = -velocity.dot(up);
      at.setLength(Math.max(floor, feet) + eye);
      if (!this.flying || (rise <= 0 && go <= 0) || elevation < -0.95 || rise < 0)
        this.land(down, clamp(feet - floor, -1, 0), elevation);
      if (down > 0) velocity.addScaledVector(up, down);
    }
    const from = this.position.clone();
    this.position.copy(at).add(planet.centre);
    this.world.sun.repel(this.position, velocity, dt);
    this.world.block(this.position, from, velocity, this.isSeated ? this.body.wide : undefined);
    const lost = pace - velocity.length();
    if (this.flying && lost > THUD) {
      this.shake = Math.min(2, lost / 12);
      play("land", clamp(lost / 25, 0, 1));
    }
    // slabs can hold you so tightly that you can't even jump, and then you come out on top of them
    this.wedged += dt;
    if (rise <= 0 || high > 1.5 || this.position.distanceTo(this.held) > 0.3) {
      this.held.copy(this.position);
      this.wedged = 0;
    } else if (this.wedged > 1.5) this.position.copy(planet.surface(up, eye));
    this.floor = floor;
    this.high = at.length() - eye - floor;
    const isComingDown = this.flying && !go && !strafe && rise <= 0;
    this.resting = isComingDown && this.high < 40 && this.position.distanceTo(from) < dt ? this.resting + dt : 0;
    if (this.resting > 0.5) {
      // on the edge of a rock it stays up there
      if (this.high > 2.5) this.floor += this.high;
      this.land(0, 0, elevation);
    }
    this.feel(dt, strafe, thrust, fast);
  }

  private climbOn(climb: NonNullable<Player["climb"]>, dt: number) {
    const share = (age: number) => smoothstep(age / CLIMB, 0, 1);
    const before = share(climb.age);
    climb.age += dt;
    const turn = climb.turn * (share(climb.age) - before);
    for (const way of [this.look, this.head]) way.applyAxisAngle(this.up, turn);
    if (climb.turn) this.pitch(-this.elevation * ease(5, dt));
    if (climb.age >= CLIMB) this.climb = null;
  }
  private takeOff() {
    this.velocity.copy(this.up).multiplyScalar(LIFT);
    this.grounded = false;
    this.flying = this.did.fly = true;
    this.air = 0;
    this.shake = 1;
    this.settle = 0;
    play("ignite");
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
    const isHeld = this.jumped && climb > 0 && this.air < HOLD;
    velocity.addScaledVector(up, Math.max(climb - GRAVITY * (isHeld ? FLOAT : 1) * dt, -26));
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
    const right = vec().crossVectors(this.look, this.head).normalize();
    const ahead = this.look.clone();
    if (this.isSeated) {
      const climb = this.climbOf(planet);
      const steered = lerp(1, smoothstep(Math.abs(climb), LEVEL.from, LEVEL.to), this.guided);
      ahead.applyAxisAngle(right, climb * steered - elevation);
    }
    // down is towards the planet, however far off it is, and you see it come closer; at the sun it is the ship's own down
    const isHoming = rise < 0 && this.position.distanceTo(SUN_AT) > AT_SUN;
    const over = isHoming ? up : vec().copy(this.head).lerp(up, this.pull).normalize();
    if (isHoming && go <= 0 && high > HOMING) this.turnTo(vec().copy(up).negate(), ease(0.9, dt));
    const wanted = vec()
      .addScaledVector(ahead, go > 0 ? 1 : go * 0.6)
      .addScaledVector(right, strafe * 0.7)
      .addScaledVector(over, rise * (go > 0 ? 0.5 : 0.8));
    if (wanted.lengthSq() > 1) wanted.normalize();
    const thrust = Math.min(wanted.length(), 1);
    if (go > 0 && this.air > 0.6) this.did.travel = true;
    if (go > 0 && fast && this.speed > CRUISE.floor * 2) this.did.rush = true;
    if (thrust) {
      // swoop out of a dive instead of diving into the ground, unless you are steering down yourself
      const close = 1 - smoothstep(high, 5, 46);
      const lowest = -lerp(1.5, 0.12, close) - (this.isSeated ? this.nose(planet, 0) : 0);
      if (go > 0 && rise >= 0 && elevation < lowest && close > 0) {
        const sinking = smoothstep(-velocity.dot(up), 1.5, 6);
        this.pitch((lowest - elevation) * ease(2.8 * close * sinking * (1 - smoothstep(this.aimDown, 0.5, 4)), dt));
      }
      velocity.lerp(
        wanted.multiplyScalar(limit),
        ease(velocity.length() > limit * 1.05 ? 3.6 : lerp(2.6, 1.1, smoothstep(high, 4, 90)), dt),
      );
    } else {
      // let go near a planet and you settle down onto it; let go in space and you float
      velocity.multiplyScalar(Math.exp(-dt * lerp(1.4, 0.5, smoothstep(high, 5, 80))));
      velocity.addScaledVector(up, -(1 - smoothstep(high, 24, 60)) * 8 * dt);
    }
    // ride over hills and buildings in the way
    const soon = vec().copy(at).addScaledVector(velocity, 0.38);
    const building = velocity.lengthSq() > 30 ? this.bump(planet, soon, 0, false) : 0;
    const room = thrust && elevation > -0.9 && rise >= 0 ? 2.1 : 0;
    // rock counts when you are about to fly into it, unless there is a roof over your head
    const isBlocked = planet.isRockBetween(at, soon) || planet.isRockBetween(this.feetOf(at), this.feetOf(soon));
    const highest = Math.min(
      soon.length() - this.body.eye + (isBlocked ? HOP : STEP),
      at.length() + Math.max(0, planet.roomAbove(at) - 1),
    );
    const missing = Math.max(planet.radiusAt(soon, highest), building) + this.body.eye + room - soon.length();
    if (missing > 0 && high < 40) velocity.addScaledVector(up, Math.min(missing * 9, 60) * dt * (thrust ? 1.6 : 0.5));
    return thrust;
  }

  private land(down: number, lift: number, elevation: number) {
    const strength = clamp(down / 16, 0, 1);
    this.dipSpeed -= 1 + strength * 5;
    play("land", strength);
    this.onLand(strength);
    this.lift = lift;
    if (this.isSeated || (elevation < -0.6 && this.air > 2.5)) this.settle = 1.4;
    if (this.flying) this.did.land = true;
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
    const walk = this.grounded && !this.isSeated && !still ? Math.min(this.speed / RUN, 1) : 0;
    const stride = this.stride * Math.PI;
    camera.position.copy(this.position);
    if (this.climb) {
      const k = smoothstep(this.climb.age / CLIMB, 0, 1);
      const { from, via } = this.climb;
      camera.position
        .multiplyScalar(k * k)
        .addScaledVector(from, (1 - k) ** 2)
        .addScaledVector(via, 2 * k * (1 - k));
    }
    camera.position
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
