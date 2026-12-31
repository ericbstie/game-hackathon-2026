// What you see when you open a mixing chamber, a storage chest, a universe filter or a ship: its layers, how much there is of
// everything, and what may come in and go out. A click on a layer takes it with you, and a click on something in your bag puts it
// in. A ship has its schedule on a second tab.
import { HEXAGON } from "./balance";
import type { Bag } from "./bag";
import { Filter } from "./machines/filter";
import type { Tank } from "./machines/machine";
import { Mixer } from "./machines/mixer";
import { SolarStation } from "./machines/solar";
import { Store } from "./machines/store";
import type { Change } from "./overlay";
import { pictureOf } from "./pictures";
import { CSS, entriesOf, nameOf, RECIPES, type Resource, SHINE, type Some, sum } from "./resources";
import type { Port } from "./ships/schedule";
import { type Ship, Timetable } from "./ships/timetable";
import { play } from "./sound";

const WAYS = [
  { way: "in", title: "From pipes" },
  { way: "out", title: "To pipes" },
] as const;

export class Inventory {
  /** how often you took something out */
  taken = 0;
  /** after you changed a filter, and after it closed */
  onSieve = () => {};
  onClose = () => {};
  private readonly element = document.createElement("div");
  private readonly board = document.createElement("div");
  tank: Tank | null = null;
  private coming = (): Resource[] => [];
  /** the schedule, when it is a ship, and whether that is what you look at */
  private timetable: Timetable | null = null;
  private isOnTime = false;
  /** how many of everything are on show */
  private shown = "";
  /** the resources that it is about, which are only those you have met */
  private resources: Resource[] = [];

  constructor(
    parent: HTMLElement,
    /** everything that can be found or made */
    private readonly all: Resource[],
    /** those of them that you know about */
    private readonly met: ReadonlySet<Resource>,
    private readonly bag: Bag,
  ) {
    this.element.className = "inventory";
    this.element.hidden = true;
    this.element.role = "dialog";
    this.element.append(this.board);
    parent.append(this.element);
    this.element.addEventListener("click", ({ target }) => {
      if (target === this.element) return this.close();
      const button = (target as Element).closest("button");
      if (button) this.press(button);
    });
  }

  get isOpen() {
    return !!this.tank;
  }
  /** `coming` says what is on its way to it. */
  open(name: string, tank: Tank, coming: () => Resource[]) {
    this.timetable = null;
    this.start(name, tank, coming);
  }
  /** `ports` are where it can go. */
  openShip(ship: Ship, ports: () => Port[]) {
    this.timetable = new Timetable(ship, ports);
    this.start("Cargo ship", ship, () => []);
  }
  private start(name: string, tank: Tank, coming: () => Resource[]) {
    this.tank = tank;
    this.isOnTime = false;
    this.coming = coming;
    tank.isOpen = true;
    this.board.classList.toggle("ship", !!this.timetable);
    this.element.ariaLabel = name;
    this.draw(tank);
    this.element.hidden = false;
    document.body.classList.add("looking");
    play("hatch");
    this.update();
  }
  private draw(tank: Tank) {
    this.resources = this.all.filter((resource) => this.met.has(resource));
    const { layer, way, pass, tab } = (document.activeElement as HTMLElement).dataset;
    this.board.innerHTML = this.build(this.element.ariaLabel!, tank);
    if (this.isOnTime) this.board.querySelector("section")!.replaceWith(this.timetable!.element);
    this.shown = "";
    this.showSieves(tank);
    // the button that you were on is still there
    if (layer ?? way ?? tab)
      [...this.board.querySelectorAll("button")]
        .find(({ dataset: d }) => d.layer === layer && d.way === way && d.pass === pass && d.tab === tab)
        ?.focus();
  }
  close() {
    if (!this.tank) return;
    this.tank.isOpen = false;
    this.tank = null;
    this.element.hidden = true;
    document.body.classList.remove("looking");
    play("shut");
    this.onClose();
  }

  /** Goes round the buttons, and never out to the browser's own, where the keys of the game would do nothing. */
  tab(isBack: boolean) {
    const buttons = [
      ...document.querySelectorAll<HTMLElement>(".inventory button:not(.none), .bag button:not([hidden])"),
    ];
    const at = buttons.indexOf(document.activeElement as HTMLElement);
    buttons.at(isBack ? Math.max(at, 0) - 1 : (at + 1) % buttons.length)?.focus();
  }

  private layerOf(resource: Resource) {
    return this.element.querySelector<HTMLElement>(`[data-layer=${resource}]`);
  }
  /** The recipes that you have met everything for. */
  private get recipes() {
    return RECIPES.filter(({ from }) => entriesOf(from).every(([resource]) => this.resources.includes(resource)));
  }
  /** How much of something in your bag a click would put in. A mixer only gets what it can mix, or one click would fill it up. */
  fits(resource: Resource) {
    if (this.isOnTime) return 0;
    if (this.tank instanceof Mixer && !this.recipes.some(({ from }) => from[resource])) return 0;
    return this.tank ? Math.min(this.bag.counts[resource], this.tank.roomFor(resource, this.coming())) : 0;
  }
  put(resource: Resource) {
    const count = this.fits(resource);
    if (!count) return;
    this.bag.pay({ [resource]: count }, this.layerOf(resource)?.getBoundingClientRect() ?? null);
    this.tank!.handle(resource, count);
  }
  /** What a click on the layer that you point at would take out. */
  get change(): Change | null {
    const layer = this.element.querySelector<HTMLElement>("[data-layer]:is(:hover, :focus-visible)");
    const resource = layer?.dataset.layer as Resource | undefined;
    return resource && this.tank ? { some: { [resource]: this.tank.counts[resource] }, way: 1 } : null;
  }

  private build(name: string, tank: Tank) {
    // the top layer first, as they lie on each other
    const kinds = [...this.resources].reverse();
    const layers = kinds.map(
      (resource) =>
        `<button type="button" data-layer="${resource}" style="--stuff:${CSS[resource]}">${pictureOf(resource)}<span>${nameOf(resource)}</span><b></b></button>`,
    );
    // with two there is nothing to choose
    const [into, out] = WAYS.filter(({ way }) => kinds.length > 2 && tank.sieves?.[way]).map(
      ({ way, title }) =>
        `<div class="sieve ${way}" role="group" aria-label="${title}"><h2>${title}</h2><button type="button" data-way="${way}">Anything</button>${kinds.map((resource) => `<button type="button" data-way="${way}" data-pass="${resource}" style="--stuff:${SHINE[resource]}">${pictureOf(resource)}<span>${nameOf(resource)}</span></button>`).join("")}</div>`,
    );
    const tab = (title: string, isOn: boolean, isFresh = false) =>
      `<button type="button" role="tab" class="${isFresh ? "fresh" : ""}" data-tab="${title}" aria-selected="${isOn}">${title}</button>`;
    const tabs = this.timetable
      ? `<div role="tablist">${tab("Storage", !this.isOnTime)}${tab("Schedule", this.isOnTime, this.timetable.isEmpty)}</div>`
      : "";
    const pipes =
      this.timetable || tank instanceof SolarStation ? "" : tank instanceof Mixer ? "<i></i><i></i>" : "<i></i>";
    return `<header><b>${name}</b>${tabs}<span></span></header>
      <section>${into ?? ""}<div class="tank">${pipes}<div class="layers"><p></p>${layers.join("")}</div></div>${out ?? ""}</section>
      <footer>${this.buildFoot(tank)}<button type="button" data-close><kbd>Esc</kbd> Close</button></footer>`;
  }
  /** What goes on in it: a bar for each thing it can make, or for what it burns. */
  private buildFoot(tank: Tank) {
    if (this.timetable || tank instanceof Store) return "<small></small>";
    const bar = (resource: Resource) => `<s style="--stuff:${SHINE[resource]}"><u></u></s>`;
    if (tank instanceof Filter)
      return `<div class="recipes"><div data-burns><span>${pictureOf("cube")}</span>${bar("cube")}<em></em></div></div>`;
    const said = (from: Some) =>
      entriesOf(from)
        .map(([resource, count]) => `${count} ${nameOf(resource).toLowerCase()}`)
        .join(" and ");
    const shown = (from: Some) =>
      entriesOf(from)
        .map(([resource, count]) => `${count > 1 ? `<b>${count}</b>` : ""}${pictureOf(resource)}`)
        .join("<i>+</i>");
    if (tank instanceof SolarStation)
      return `<div class="recipes"><div data-sphere role="img" aria-label="${said(HEXAGON)} make a hexagon"><span>${shown(HEXAGON)}</span>${bar("cube")}<em></em></div></div>`;
    const rows = this.recipes.map(
      ({ from, makes }) =>
        `<div data-makes="${makes}" role="img" aria-label="${said(from)} make ${nameOf(makes)}"><span>${shown(from)}</span>${bar(makes)}${pictureOf(makes)}</div>`,
    );
    return `<div class="recipes">${rows.join("")}</div>`;
  }

  private press(button: HTMLElement) {
    const { tank } = this;
    const { layer, way, pass, close, tab } = button.dataset;
    if (!tank) return;
    if (close !== undefined) return this.close();
    if (button.dataset.do) return this.timetable!.press(button);
    if (tab) {
      if ((tab === "Schedule") === this.isOnTime) return;
      this.isOnTime = !this.isOnTime;
      play("tick");
      this.draw(tank);
      return this.update();
    }
    if (way) {
      const sieve = tank.sieves![way as "in" | "out"]!;
      if (!pass) sieve.clear();
      else if (!sieve.delete(pass as Resource)) sieve.add(pass as Resource);
      // everything chosen is the same as nothing chosen
      if (sieve.size === this.resources.length) sieve.clear();
      this.showSieves(tank);
      this.onSieve();
      play("tick");
    } else if (layer) {
      const resource = layer as Resource;
      const count = tank.counts[resource];
      if (count) this.taken++;
      tank.handle(resource, -count);
      this.bag.add({ [resource]: count }, button.getBoundingClientRect());
    }
  }

  private showSieves({ sieves }: Tank) {
    for (const button of this.element.querySelectorAll<HTMLElement>("[data-way]")) {
      const { way, pass } = button.dataset;
      const sieve = sieves![way as "in" | "out"]!;
      button.ariaPressed = String(pass ? sieve.has(pass as Resource) : !sieve.size);
    }
  }
  /** Keeps up with what comes and goes while it is open. */
  update() {
    const { tank, element } = this;
    if (!tank) return;
    if (this.all.some((resource) => this.met.has(resource) && !this.resources.includes(resource))) this.draw(tank);
    for (const row of element.querySelectorAll<HTMLElement>("[data-makes]"))
      row.style.setProperty("--done", String(tank.making?.makes === row.dataset.makes ? tank.progress : 0));
    if (tank instanceof Filter) {
      const row = element.querySelector<HTMLElement>("[data-burns]")!;
      row.style.setProperty("--done", String(tank.counts.cube && 1 - tank.burned));
      row.querySelector("em")!.textContent = tank.words;
    }
    if (tank instanceof SolarStation) {
      const row = element.querySelector<HTMLElement>("[data-sphere]")!;
      row.style.setProperty("--done", String(tank.share));
      row.querySelector("em")!.textContent = `${Math.floor(tank.share * 100)}% of the Dyson sphere`;
    }
    if (this.isOnTime) {
      this.timetable!.update();
      element.querySelector("small")!.textContent = this.timetable!.hint;
    }
    const { counts, space } = tank;
    const now = JSON.stringify(counts);
    if (now === this.shown) return;
    const isFirst = !this.shown;
    this.shown = now;
    const total = sum(counts);
    element.querySelector("header span")!.textContent =
      tank instanceof SolarStation ? (space ? `${total} of the ${space} it still needs` : "") : `${total} of ${space}`;
    if (this.isOnTime) return;
    const empty = element.querySelector("p")!;
    empty.hidden = total > 0;
    const canFill = this.resources.some((resource) => this.fits(resource));
    empty.textContent = canFill ? "Empty. Click what you carry to put it in" : "Nothing in here yet";
    const small = element.querySelector("small");
    if (small) small.textContent = total ? "Click a layer to take it with you" : "";
    element
      .querySelector<HTMLElement>(".layers")!
      .style.setProperty("--kinds", String(Object.values(counts).filter((count) => count).length));
    for (const resource of this.resources) {
      const count = counts[resource];
      const layer = this.layerOf(resource)!;
      layer.classList.toggle("none", !count);
      layer.style.flexBasis = `${(count / Math.max(space, total)) * 100}%`;
      const number = layer.querySelector("b")!;
      if (number.textContent === String(count)) continue;
      number.textContent = String(count);
      if (!isFirst)
        layer.querySelector("img")!.animate([{ scale: 1 }, { scale: 1.2, offset: 0.35 }, { scale: 1 }], 350);
    }
  }
}
