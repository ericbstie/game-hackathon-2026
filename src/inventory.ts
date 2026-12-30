// What you see when you open a mixing chamber or a storage tank: its layers, how much there is of everything, and the filters
// of its entries. A click on a layer takes it with you, and a click on something in your bag puts it in.
import type { Bag } from "./bag";
import type { Tank } from "./machines/machine";
import { Store } from "./machines/store";
import type { Change } from "./overlay";
import { pictureOf } from "./pictures";
import { CSS, entriesOf, nameOf, RECIPES, type Resource, SHINE, sum } from "./resources";
import { play } from "./sound";

const WAYS = [
  { way: "in", title: "Lets in" },
  { way: "out", title: "Lets out" },
] as const;

export class Inventory {
  /** after you changed a filter, and after it closed */
  onSieve = () => {};
  onClose = () => {};
  private readonly element = document.createElement("div");
  private readonly board = document.createElement("div");
  private tank: Tank | null = null;
  private coming = (): Resource[] => [];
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
    this.tank = tank;
    this.coming = coming;
    tank.isOpen = true;
    this.element.ariaLabel = name;
    this.draw(tank);
    this.element.hidden = false;
    document.body.classList.add("looking");
    play("hatch");
    this.update();
  }
  private draw(tank: Tank) {
    this.resources = this.all.filter((resource) => this.met.has(resource));
    const { layer, way, pass } = (document.activeElement as HTMLElement).dataset;
    this.board.innerHTML = this.build(this.element.ariaLabel!, tank);
    this.shown = "";
    this.showSieves(tank);
    // the button that you were on is still there
    if (layer ?? way)
      [...this.board.querySelectorAll("button")]
        .find(({ dataset }) => dataset.layer === layer && dataset.way === way && dataset.pass === pass)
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
  /** How much of something in your bag a click would put in. */
  fits(resource: Resource) {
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
    const isStore = tank instanceof Store;
    const layers = kinds.map(
      (resource) =>
        `<button type="button" data-layer="${resource}" style="--stuff:${CSS[resource]}">${pictureOf(resource)}<span>${nameOf(resource)}</span><b></b></button>`,
    );
    // with two there is nothing to choose
    const [into, out] = (kinds.length > 2 ? WAYS : []).map(
      ({ way, title }) =>
        `<div class="sieve ${way}" role="group" aria-label="${title}"><h2>${title}</h2><button type="button" data-way="${way}">Anything</button>${kinds.map((resource) => `<button type="button" data-way="${way}" data-pass="${resource}" style="--stuff:${SHINE[resource]}">${pictureOf(resource)}${nameOf(resource)}</button>`).join("")}</div>`,
    );
    const amountOf = (count: number) => (count > 1 ? `<small>${count}</small>` : "");
    const recipes = RECIPES.map(({ from, makes }) => ({ parts: entriesOf(from), makes }))
      .filter(({ parts }) => !isStore && parts.every(([resource]) => this.resources.includes(resource)))
      .map(({ parts, makes }) => {
        const said = parts.map(([resource, count]) => `${count} ${nameOf(resource).toLowerCase()}`).join(" and ");
        const shown = parts.map(([resource, count]) => pictureOf(resource) + amountOf(count)).join("<span>+</span>");
        return `<div class="recipe" data-makes="${makes}" role="img" aria-label="${said} make ${nameOf(makes)}" style="--stuff:${SHINE[makes]}">${shown}<s><u></u></s>${pictureOf(makes)}</div>`;
      });
    return `<header><b>${name}</b><span></span></header>
      <section>${into ?? ""}<div class="tank"><i></i><i></i><div class="layers"><p>Nothing in here yet</p>${layers.join("")}</div></div>${out ?? ""}</section>
      <footer>${isStore ? "<small>Click a layer to take it with you</small>" : `<div>${recipes.join("")}</div>`}<button type="button" data-close><kbd>Esc</kbd> Close</button></footer>`;
  }

  private press(button: HTMLElement) {
    const { tank } = this;
    const { layer, way, pass, close } = button.dataset;
    if (!tank) return;
    if (close !== undefined) return this.close();
    if (way) {
      const sieve = tank.sieves[way as "in" | "out"];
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
      tank.handle(resource, -count);
      this.bag.add({ [resource]: count }, button.getBoundingClientRect());
    }
  }

  private showSieves({ sieves }: Tank) {
    for (const button of this.element.querySelectorAll<HTMLElement>("[data-way]")) {
      const { way, pass } = button.dataset;
      const sieve = sieves[way as "in" | "out"];
      button.ariaPressed = String(pass ? sieve.has(pass as Resource) : !sieve.size);
    }
  }
  /** Keeps up with what comes and goes while it is open. */
  update() {
    const { tank, element } = this;
    if (!tank) return;
    if (this.all.some((resource) => this.met.has(resource) && !this.resources.includes(resource))) this.draw(tank);
    for (const recipe of element.querySelectorAll<HTMLElement>(".recipe")) {
      const isMaking = tank.making?.makes === recipe.dataset.makes;
      recipe.style.setProperty("--done", String(isMaking ? tank.progress : 0));
    }
    const { counts, space } = tank;
    const now = JSON.stringify(counts);
    if (now === this.shown) return;
    const isFirst = !this.shown;
    this.shown = now;
    const total = sum(counts);
    element.querySelector("header span")!.textContent = `${total} of ${space}`;
    element.querySelector("p")!.hidden = total > 0;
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
