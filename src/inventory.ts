// What you see when you open a mixing chamber or a storage tank: its layers, how much there is of everything, and the filters
// of its entries. From a storage tank you can also take things with you.
import type * as THREE from "three";
import { brushStrokes, loadModel, takePictures } from "./look/paint";
import type { Tank } from "./machines/machine";
import { Store } from "./machines/store";
import { pictureOf } from "./building/hud";
import { type Pockets, STACK } from "./pockets";
import { CSS, nameOf, type Resource, RESOURCES, sum } from "./resources";
import { play } from "./sound";

type Pictures = Record<Resource, string>;
export async function loadPictures(): Promise<Pictures> {
  const entries = await Promise.all(RESOURCES.map(async (resource) => [resource, (await loadModel(resource)).model]));
  const objects = Object.fromEntries(entries) as Record<Resource, THREE.Group>;
  return takePictures(objects, 168, { turn: 0.5, high: 0.3, near: 0.86 });
}

const WAYS = [
  { way: "in", title: "Lets in" },
  { way: "out", title: "Lets out" },
] as const;

export class Inventory {
  /** after you changed a filter, and after it closed */
  onSieve = () => {};
  onClose = () => {};
  private readonly element = document.createElement("div");
  private tank: Tank | null = null;
  /** how many of everything are on show */
  private shown = "";

  constructor(
    parent: HTMLElement,
    readonly pictures: Pictures,
    /** everything that can be found or made */
    private readonly resources: Resource[],
    private readonly pockets: Pockets,
  ) {
    this.element.className = "inventory";
    this.element.hidden = true;
    this.element.role = "dialog";
    this.element.style.setProperty("--strokes", `url(${brushStrokes()})`);
    parent.append(this.element);
    this.element.addEventListener("click", ({ target, shiftKey }) => {
      if (target === this.element) return this.close();
      const button = (target as Element).closest("button");
      if (button) this.press(button.dataset, shiftKey);
    });
  }

  get isOpen() {
    return !!this.tank;
  }
  open(name: string, tank: Tank) {
    this.tank = tank;
    tank.isOpen = true;
    this.element.ariaLabel = name;
    this.element.innerHTML = this.build(name, tank);
    this.element.hidden = false;
    document.body.classList.add("looking");
    play("hatch");
    this.shown = "";
    this.showSieves(tank);
    this.update();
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
    const buttons = [...this.element.querySelectorAll<HTMLElement>("button:enabled:not(.none)")];
    const at = buttons.indexOf(document.activeElement as HTMLElement);
    buttons.at(isBack ? Math.max(at, 0) - 1 : (at + 1) % buttons.length)?.focus();
  }

  private build(name: string, tank: Tank) {
    const picture = (resource: Resource) => pictureOf(this.pictures[resource], CSS[resource]);
    // the top layer first, as they lie on each other
    const kinds = [...this.resources].reverse();
    const isStore = tank instanceof Store;
    const layers = kinds.map(
      (resource) =>
        `<button type="button" data-layer="${resource}" ${isStore ? `data-take="${resource}"` : "disabled"} style="--stuff:${CSS[resource]}">${picture(resource)}<span>${nameOf(resource)}</span><b></b></button>`,
    );
    const [into, out] = WAYS.map(
      ({ way, title }) =>
        `<div class="sieve ${way}" role="group" aria-label="${title}"><h2>${title}</h2><button type="button" data-way="${way}">Anything</button>${kinds.map((resource) => `<button type="button" data-way="${way}" data-pass="${resource}" style="--stuff:${CSS[resource]}">${picture(resource)}${nameOf(resource)}</button>`).join("")}</div>`,
    );
    const recipes = (tank.recipes ?? []).map(
      ({ from: [a, b], makes }) =>
        `<div class="recipe" role="img" aria-label="${nameOf(a)} and ${b} make ${makes}" style="--stuff:${CSS[makes]}">${picture(a)}<span>+</span>${picture(b)}<s><u></u></s>${picture(makes)}</div>`,
    );
    const pockets = this.pockets.slots.map((_, i) => `<li><button type="button" data-put="${i}"></button></li>`);
    return `<div><header><b>${name}</b><span></span></header>
      <section>${into}<div class="layers"><p>Nothing in here yet</p>${layers.join("")}</div>${out}</section>
      <footer>${isStore ? `<div class="bar"><ol>${pockets.join("")}</ol></div><small>Click takes one, <kbd>Shift</kbd> a stack</small>` : recipes.join("")}<button type="button" data-close><kbd>E</kbd> Close</button></footer></div>`;
  }

  private press({ take, way, pass, put, close }: DOMStringMap, isStack: boolean) {
    const { tank, pockets } = this;
    const most = isStack ? STACK : 1;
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
    } else if (take) {
      const resource = take as Resource;
      let taken = 0;
      while (taken < most && tank.counts[resource] && pockets.put(resource)) {
        tank.draw(resource);
        taken++;
      }
      play(taken ? "set" : "deny");
    } else if (put) {
      const slot = pockets.slots[Number(put)];
      if (!slot) return;
      let given = 0;
      while (given < most && sum(tank.counts) < tank.space && pockets.take(Number(put))) {
        tank.take(slot.resource, given % 2);
        given++;
      }
      if (!given) play("deny");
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
    element.querySelector<HTMLElement>(".recipe")?.style.setProperty("--done", String(tank.progress));
    const { counts, space } = tank;
    const now = JSON.stringify([counts, this.pockets.slots]);
    if (now === this.shown) return;
    const isFirst = !this.shown;
    this.shown = now;
    const total = sum(counts);
    element.querySelector("header span")!.textContent = `${total} of ${space}`;
    element.querySelector("p")!.hidden = total > 0;
    for (const resource of this.resources) {
      const count = counts[resource];
      const layer = element.querySelector<HTMLButtonElement>(`[data-layer=${resource}]`)!;
      layer.classList.toggle("none", !count);
      layer.style.flexBasis = `${(count / Math.max(space, total)) * 100}%`;
      const number = layer.querySelector("b")!;
      if (number.textContent === String(count)) continue;
      number.textContent = String(count);
      if (!isFirst)
        layer.querySelector("img")!.animate([{ scale: 1 }, { scale: 1.2, offset: 0.35 }, { scale: 1 }], 350);
    }
    this.pockets.slots.forEach((slot, i) => {
      const button = element.querySelector<HTMLElement>(`[data-put="${i}"]`);
      if (!button) return;
      button.innerHTML = slot
        ? `${pictureOf(this.pictures[slot.resource], CSS[slot.resource])}<b>${slot.count}</b>`
        : "";
      button.ariaLabel = slot ? `Put back ${slot.resource}` : "Empty slot";
    });
  }
}
