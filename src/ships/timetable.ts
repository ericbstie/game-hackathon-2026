// The schedule in the menu of a ship: the stops one below the other, and under each what the ship waits for there. A bar fills
// up while a wait comes to its end.
import type { Tank } from "../machines/machine";
import { play } from "../sound";
import type { Load, Port, Schedule, Stop, Until, Wait } from "./schedule";

export interface Ship extends Tank, Load {
  readonly schedule: Schedule;
}

const WAITS: Record<Until, string> = {
  full: "Until it is full",
  empty: "Until it is unloaded",
  still: "Until nothing moves for",
};
const UNTILS = Object.keys(WAITS) as Until[];
/** seconds that you can choose from */
const TIMES = [5, 10, 30, 60];

export class Timetable {
  readonly element = document.createElement("section");
  /** what the choices are for: another wait at a stop, or another stop */
  private asking: Stop | "stop" | null = null;
  /** what is on show */
  private shown = "";

  constructor(
    private readonly ship: Ship,
    /** where it can go */
    private readonly ports: () => Port[],
  ) {
    this.element.className = "schedule";
  }

  private build() {
    const { stops, isOn } = this.ship.schedule;
    return `<div class="top"><button type="button" role="switch" aria-checked="${isOn}" aria-label="Automatic" data-do="switch"><span>Automatic</span><i></i><span>Stopped</span></button><em></em></div>
      <ol>${stops.map((stop, i) => this.buildStop(stop, i)).join("")}</ol>
      ${this.asking === "stop" || stops.length < 2 ? this.buildPorts() : '<button type="button" class="add" data-do="ask">+ Add a stop</button>'}`;
  }
  private buildPorts() {
    const ports = this.ports();
    const last = this.ship.schedule.stops.at(-1)?.port;
    const hint = ports.length < 2 ? "<span>A space station on another planet gives it somewhere to go</span>" : "";
    return `<div class="choices">${ports.map((port, i) => (port === last ? "" : `<button type="button" data-do="stop" data-pick="${i}">${port.name}</button>`)).join("")}${hint}</div>`;
  }
  private buildStop(stop: Stop, i: number) {
    const { schedule } = this.ship;
    const { port, waits } = stop;
    const isNext = schedule.at === i;
    const goes = isNext && schedule.isOn;
    const left = UNTILS.filter((until) => !waits.some((wait) => wait.until === until));
    const choices = left.map(
      (until) =>
        `<button type="button" data-do="wait" data-stop="${i}" data-pick="${until}">${WAITS[until]}${until === "still" ? " 5 s" : ""}</button>`,
    );
    const isAsking = this.asking === stop;
    const more = `<button type="button" class="add" data-do="ask" data-stop="${i}" aria-expanded="${isAsking}">+ Add a wait</button>`;
    return `<li${isNext ? ' class="next"' : ""}>
      <div class="port"><button type="button" class="${goes ? "halt" : "go"}" data-do="${goes ? "switch" : "go"}" data-stop="${i}" aria-label="${goes ? "Stop" : `Go to ${port.name} now`}"><i></i></button><b>${port.name}</b>${left.length ? more : ""}<button type="button" class="off" data-do="drop" data-stop="${i}" aria-label="Take out ${port.name}"></button></div>
      <ol>${waits.map((wait, j) => this.buildWait(wait, i, j)).join("")}</ol>
      ${isAsking ? `<div class="choices">${choices.join("")}</div>` : ""}</li>`;
  }
  private buildWait({ until, seconds, and }: Wait, i: number, j: number) {
    const at = `data-stop="${i}" data-wait="${j}"`;
    const join = j ? `<button type="button" class="join" data-do="join" ${at}>${and ? "and" : "or"}</button>` : "";
    const time = `<button type="button" data-do="time" ${at} aria-label="${seconds} seconds">${seconds} s</button>`;
    return `<li>${join}<div class="wait"><u></u><span>${WAITS[until]}</span>${until === "still" ? time : ""}<button type="button" class="off" data-do="cut" ${at} aria-label="Take out this wait"></button></div></li>`;
  }

  press({ dataset }: HTMLElement) {
    const { schedule } = this.ship;
    const stop = schedule.stops[Number(dataset.stop)] as Stop;
    const wait = stop?.waits[Number(dataset.wait)] as Wait;
    const { pick } = dataset;
    const { asking } = this;
    this.asking = null;
    if (dataset.do === "switch") schedule.isOn = !schedule.isOn;
    else if (dataset.do === "go") schedule.goTo(stop);
    else if (dataset.do === "drop") schedule.remove(stop);
    else if (dataset.do === "ask") this.asking = asking === (stop ?? "stop") ? null : (stop ?? "stop");
    else if (dataset.do === "stop") this.add(this.ports()[Number(pick)]!);
    else if (dataset.do === "wait") schedule.addWait(stop, pick as Until);
    else if (dataset.do === "join") wait.and = !wait.and;
    else if (dataset.do === "time") wait.seconds = TIMES[(TIMES.indexOf(wait.seconds) + 1) % TIMES.length]!;
    else stop.waits.splice(stop.waits.indexOf(wait), 1);
    play("tick");
    this.update();
    if (this.asking) this.element.querySelector<HTMLElement>(".choices button")?.focus();
  }

  private add(port: Port) {
    const { schedule, port: here } = this.ship;
    schedule.add(port);
    // it starts where it lies already
    if (port === here && schedule.stops.length === 2) schedule.at = 1;
  }

  /** How it works, as far as that matters for what is on show. */
  get hint() {
    const { stops } = this.ship.schedule;
    if (stops.some(({ waits }) => waits.length > 1))
      return "One of the waits is enough, unless there is an “and” between them";
    if (stops.length > 1) return "After the last stop it starts again";
    if (this.ports().length < 2) return "";
    return stops.length
      ? "Choose another stop to send it back and forth"
      : "Choose two stops, and it goes back and forth";
  }
  get isEmpty() {
    return !this.ship.schedule.stops.length;
  }
  /** Keeps up with the ship while it is on show. */
  update() {
    const { ship, element } = this;
    const { schedule } = ship;
    const { stops, at, isOn } = schedule;
    const asks =
      this.asking === "stop" || !stops.length ? this.ports().map(({ name }) => name) : stops.indexOf(this.asking!);
    const now = JSON.stringify([stops.map(({ port, waits }) => [port.name, waits]), at, isOn, asks]);
    if (now !== this.shown) this.draw(now);
    element.querySelector("em")!.textContent = ship.words ?? "";
    const stop = stops[at];
    const isHere = !!stop && ship.port === stop.port;
    element.querySelectorAll<HTMLElement>(".next .wait").forEach((row, j) => {
      const part = isHere ? schedule.part(stop!.waits[j]!, ship) : 0;
      row.style.setProperty("--done", String(part));
    });
  }
  private draw(now: string) {
    this.shown = now;
    const { activeElement } = document;
    const was = this.element.contains(activeElement) ? { ...(activeElement as HTMLElement).dataset } : null;
    const { scrollTop } = this.element;
    this.element.innerHTML = this.build();
    this.element.scrollTop = scrollTop;
    if (!was) return;
    // the button that you were on, or the one that took its place
    const buttons = [...this.element.querySelectorAll("button")];
    const same = (keys: string[]) => buttons.find(({ dataset }) => keys.every((key) => dataset[key] === was[key]));
    (same(["do", "stop", "wait", "pick"]) ?? same(["stop"]) ?? buttons.at(-1))?.focus();
  }
}
