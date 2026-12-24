// What you see when you open a storage tank: a slot for everything that has been piped in.
import type * as THREE from "three";
import { loadModel, takePictures } from "./look/paint";
import { mixedDrop, steamCloud } from "./look/stuff";
import type { Stack } from "./machines/hold";
import { SPACE, type Store } from "./machines/store";
import { blend, COLOURS, nameOf, recipe, type Resource, RESOURCES } from "./resources";
import { play } from "./sound";

const SLOTS = 8;
const MIXES = ["obsidian+crystal", "obsidian+steam", "crystal+steam", "obsidian+crystal+steam"];

export class Inventory {
  private readonly element = document.createElement("div");
  private readonly slots: HTMLElement[];
  private readonly sum: HTMLElement;
  private readonly bar: HTMLElement;
  private readonly note: HTMLElement;
  private store: Store | null = null;
  /** how many of each stack are on show */
  private shown = new Map<string, number>();

  private constructor(
    parent: HTMLElement,
    private readonly pictures: Record<string, string>,
  ) {
    this.element.className = "inventory";
    this.element.hidden = true;
    this.element.role = "dialog";
    this.element.ariaLabel = "Storage tank";
    this.element.innerHTML = `<div><header><b>Storage tank</b><span></span></header><p></p><ul>${"<li></li>".repeat(SLOTS)}</ul>
      <footer><span></span><button type="button"><kbd>E</kbd> Close</button></footer></div>`;
    parent.append(this.element);
    this.slots = [...this.element.querySelectorAll("li")];
    this.sum = this.element.querySelector("header span")!;
    this.bar = this.element.querySelector("p")!;
    this.note = this.element.querySelector("footer span")!;
    this.element.addEventListener("click", ({ target }) => {
      if (target === this.element || (target as Element).closest("button")) this.close();
    });
  }
  static async load(parent: HTMLElement) {
    const [obsidian, crystal] = await Promise.all([loadModel("obsidian"), loadModel("crystal")]);
    const objects: Record<string, THREE.Object3D> = {
      obsidian: obsidian.model,
      crystal: crystal.model,
      steam: steamCloud(),
    };
    for (const mix of MIXES) objects[mix] = mixedDrop(mix.split("+") as Resource[]);
    return new Inventory(parent, takePictures(objects, 168, { turn: 0.5, high: 0.3, near: 0.86 }));
  }

  get isOpen() {
    return !!this.store;
  }
  open(store: Store) {
    this.store = store;
    store.isOpen = true;
    this.shown.clear();
    for (const slot of this.slots) slot.replaceChildren();
    this.element.hidden = false;
    document.body.classList.add("looking");
    play("hatch");
    this.draw(store);
  }
  close() {
    if (!this.store) return;
    this.store.isOpen = false;
    this.store = null;
    this.element.hidden = true;
    document.body.classList.remove("looking");
    play("shut");
  }
  /** Keeps up with what comes in while it is open. */
  update() {
    if (!this.store) return;
    const seen = [...this.shown.values()].reduce((a, b) => a + b, 0);
    if (seen !== this.store.eaten) this.draw(this.store, true);
  }

  private draw({ stacks, eaten }: Store, isUpdate = false) {
    const list = [...stacks.values()];
    this.sum.textContent = `${eaten} of ${SPACE}`;
    this.note.textContent = eaten ? "" : "Nothing in here yet. Connect a pipe to either end.";
    this.bar.innerHTML = list
      .map(({ count, parts }) => `<i style="width:${(count / SPACE) * 100}%;background:${blend(parts).css}"></i>`)
      .join("");
    this.slots.forEach((slot, i) => {
      const stack = list[i];
      slot.classList.toggle("full", !!stack);
      if (!stack || this.shown.get(stack.key) === stack.count) return;
      this.shown.set(stack.key, stack.count);
      slot.style.setProperty("--stuff", blend(stack.parts).css);
      slot.innerHTML = this.drawStack(stack);
      if (isUpdate) slot.querySelector("img")!.animate([{ scale: 1 }, { scale: 1.2, offset: 0.35 }, { scale: 1 }], 350);
    });
  }
  private drawStack({ key, count, parts }: Stack) {
    const inside = RESOURCES.filter((resource) => parts[resource]);
    const shares = inside
      .map((resource) => `<i style="flex:${parts[resource]};background:${COLOURS[resource]}"></i>`)
      .join("");
    return `<img src="${this.pictures[key]}" alt=""><b>${count}</b><span>${nameOf(key)}</span>${inside.length > 1 ? `<em title="${recipe(parts)}">${shares}</em>` : ""}`;
  }
}
