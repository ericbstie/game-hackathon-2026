// Where a ship goes, and what it waits for there, like the schedule of a train in Factorio.
export interface Port {
  readonly name: string;
  /** whether ships only bring something there */
  readonly isEnd?: boolean;
}
export type Until = "full" | "empty" | "still";
export interface Wait {
  until: Until;
  /** how long nothing goes in or out, for "still" */
  seconds: number;
  /** whether the wait before it has to be over too. "And" goes before "or". */
  and: boolean;
}
export interface Stop {
  port: Port;
  waits: Wait[];
}
/** What a schedule has to know about the ship. */
export interface Load {
  /** where it is docked */
  readonly port: Port | null;
  /** how full it is, and how much of what it brought is out, from 0 to 1 */
  readonly full: number;
  readonly out: number;
  /** seconds since something went in or out, or since it docked */
  readonly idle: number;
}

/** What a port on a planet is called, when these names are taken. */
export function nameOfPort(planet: string, taken: string[]) {
  for (let n = 1; ; n++) {
    const name = n === 1 ? planet : `${planet} ${n}`;
    if (!taken.includes(name)) return name;
  }
}

export class Schedule {
  stops: Stop[] = [];
  /** the stop that it is at, or on its way to */
  at = 0;
  isOn = true;

  /** Where it should be, unless it can stay where it is. */
  get to() {
    return this.isOn ? (this.stops[this.at]?.port ?? null) : null;
  }

  /** Fills up at the first stop where it can, and brings that to the others. */
  add(port: Port) {
    const fills = this.stops.some(({ waits }) => waits.some(({ until }) => until === "full"));
    this.stops.push({ port, waits: [] });
    this.addWait(this.stops.at(-1)!, port.isEnd || fills ? "empty" : "full");
  }
  addWait({ waits }: Stop, until: Until) {
    waits.push({ until, seconds: 5, and: false });
  }
  remove(stop: Stop) {
    const i = this.stops.indexOf(stop);
    this.stops.splice(i, 1);
    if (i < this.at) this.at--;
    if (this.at >= this.stops.length) this.at = 0;
  }
  /** Leaves out a port that is gone. */
  forget(port: Port) {
    for (const stop of this.stops.filter((stop) => stop.port === port)) this.remove(stop);
  }
  goTo(stop: Stop) {
    this.at = this.stops.indexOf(stop);
    this.isOn = true;
  }

  /** How far a wait is, from 0 to 1. */
  part({ until, seconds }: Wait, { full, out, idle }: Load) {
    return until === "full" ? full : until === "empty" ? out : Math.min(1, idle / seconds);
  }
  /** Whether it can leave: one row of waits that belong together is over, or there is nothing to wait for. */
  isDone({ waits }: Stop, load: Load) {
    let isRow = true;
    for (const wait of waits) {
      if (!wait.and && wait !== waits[0]) {
        if (isRow) return true;
        isRow = true;
      }
      isRow &&= this.part(wait, load) >= 1;
    }
    return isRow;
  }

  /** On to the next stop, once it has waited long enough at this one. */
  update(load: Load) {
    const stop = this.stops[this.at];
    if (this.isOn && stop && load.port === stop.port && this.isDone(stop, load))
      this.at = (this.at + 1) % this.stops.length;
  }
}
