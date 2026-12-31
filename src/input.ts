// Turns the mouse and the keyboard into what the game does.
import { TOOLS } from "./building/hud";
import type { Game } from "./game";
import { mute, unlockSound } from "./sound";

/** keys that would scroll the page or search in it */
const BROWSER_KEYS = ["Space", "ArrowUp", "ArrowDown", "Tab", "Quote", "Slash"];
/** how far to scroll for one step, in pixels */
const NOTCH = 45;
/** how long Chrome refuses to lock the mouse again after Esc, and a little more, in milliseconds */
const COOLDOWN = 1300;
/** a mouse let go of this soon wasn't let go of by you, in milliseconds */
const TOO_SOON = 200;
/** a step back this soon after the last one is still the same press of Esc, in milliseconds */
const SAME_PRESS = 100;
/** a page around the game that takes the keyboard this soon after Esc does so because of it, in milliseconds */
const TAKEN = 1000;

export class Input {
  private isLocked = false;
  private canLock = false;
  private lockedAt = 0;
  private steppedAt = -Infinity;
  private isMuted = false;
  /** Esc is down: the browser would take a locked mouse away again */
  private isEscaping = false;
  /** where the mouse is while you drag to look around, when it can't be locked */
  private drag: { x: number; y: number } | null = null;
  private scrolled = 0;

  constructor(
    private readonly game: Game,
    private readonly canvas: HTMLCanvasElement,
    private readonly menu: HTMLElement,
    private readonly playButton: HTMLButtonElement,
  ) {
    playButton.addEventListener("click", () => this.play());
    game.inventory.onClose = () => {
      if (game.isPlaying) this.lock();
    };
    document.addEventListener("keydown", (event) => this.keyDown(event));
    document.addEventListener("keyup", ({ code }) => {
      game.keys.delete(code);
      if (code === "KeyX") game.builder.release();
      if (code !== "Escape") return;
      this.isEscaping = false;
      if (this.isLoose) this.lock();
    });
    addEventListener("blur", () => {
      game.keys.clear();
      this.isEscaping = false;
      if (game.isPlaying && !game.inventory.isOpen) this.leave();
    });
    addEventListener("contextmenu", (event) => event.preventDefault());
    document.addEventListener("mouseup", ({ button }) => {
      game.builder.release();
      if (button !== 2) this.drag = null;
    });
    document.addEventListener("pointermove", (event) => this.move(event));
    canvas.addEventListener("mousedown", (event) => this.press(event));
    canvas.addEventListener("wheel", (event) => this.wheel(event), { passive: false });
    document.addEventListener("pointerlockchange", () => this.lockChanged());
    document.addEventListener("visibilitychange", () => {
      if (!document.hidden || !game.isPlaying) return;
      this.pause();
    });
  }

  /** Esc let go of the mouse while you play on. It still looks around, but it can run off the screen. */
  private get isLoose() {
    const { isPlaying, inventory } = this.game;
    return isPlaying && this.canLock && !this.isLocked && !inventory.isOpen;
  }

  private play() {
    unlockSound();
    this.setPlaying(true);
    this.lock();
  }
  private pause() {
    const { inventory, keys, builder } = this.game;
    this.setPlaying(false);
    document.exitPointerLock();
    inventory.close();
    keys.clear();
    builder.release();
    builder.closeCircle();
    this.playButton.textContent = "Keep playing";
    this.playButton.focus({ preventScroll: true });
  }
  /** The keys go somewhere else now. */
  private leave() {
    if (performance.now() - this.steppedAt > TAKEN) return this.pause();
    // a page around the game may listen to Esc too, and then the game takes the keyboard back
    setTimeout(() => focus());
    setTimeout(() => document.hasFocus() || this.pause(), SAME_PRESS);
  }
  private setPlaying(isPlaying: boolean) {
    this.game.isPlaying = isPlaying;
    document.body.classList.toggle("playing", isPlaying);
    this.menu.hidden = isPlaying;
  }
  private lock() {
    // some browsers refuse, and then you look around by dragging
    if (!this.isLocked && !this.isEscaping) Promise.resolve(this.canvas.requestPointerLock()).catch(() => {});
  }
  private lockChanged() {
    const wasLocked = this.isLocked;
    this.isLocked = document.pointerLockElement === this.canvas;
    if (this.isLocked) {
      this.canLock = true;
      this.lockedAt = performance.now();
      this.canvas.style.cursor = "none";
      // it was on its way when you opened something that needs the mouse
      if (this.game.inventory.isOpen) document.exitPointerLock();
    } else if (wasLocked && this.game.isPlaying && !this.game.inventory.isOpen) {
      // the browser keeps Esc to itself while the mouse is locked, so this is how you notice it
      if (!document.hasFocus()) this.leave();
      // a busy Chrome sometimes locks the mouse after Esc and takes it away again at once
      else if (performance.now() - this.lockedAt > TOO_SOON) this.escape();
    }
  }
  /** One step back, and a pause when there is nothing left to step back from. */
  private escape() {
    const { inventory, builder } = this.game;
    const now = performance.now();
    if (now - this.steppedAt < SAME_PRESS) return;
    this.steppedAt = now;
    if (inventory.isOpen) inventory.close();
    else if (!builder.back()) this.pause();
    setTimeout(() => this.isLoose && this.lock(), COOLDOWN);
  }

  private keyDown(event: KeyboardEvent) {
    const { game } = this;
    const { builder, inventory, keys } = game;
    const { code } = event;
    if (code === "Escape") this.isEscaping = true;
    if (!game.isPlaying) return;
    // Space presses a button there
    if (BROWSER_KEYS.includes(code) && !(inventory.isOpen && code === "Space")) event.preventDefault();
    if (code === "Tab" && inventory.isOpen) return inventory.tab(event.shiftKey);
    if (this.isLoose && code !== "Escape") this.lock();
    if (event.repeat) return;
    // a Mac doesn't say when you let go of a key while Command is down
    if (event.metaKey) return builder.release();
    if (code === "Escape") {
      if (!this.isLocked) this.escape();
      return;
    }
    if (code === "KeyM") {
      this.isMuted = !this.isMuted;
      return mute(this.isMuted);
    }
    // to try out what comes later without playing up to it
    if (code === "KeyU") return game.story.skip();
    keys.add(code);
    if (inventory.isOpen) return;
    const tool = TOOLS[Number(code.match(/^Digit(\d)$/)?.[1]) - 1];
    if (tool) builder.toggle(tool);
    else if (code === "KeyB") builder.toggleCircle();
    else if (code === "KeyQ") builder.setTool(null);
    // on a trackpad you can't hold a right click
    else if (code === "KeyX") builder.pressRemove(true);
    else if (code === "KeyE") {
      game.interact();
      // you need the mouse to choose something
      if (inventory.isOpen) document.exitPointerLock();
    }
  }

  private press({ button, ctrlKey, clientX, clientY }: MouseEvent) {
    const { isPlaying, inventory, builder } = this.game;
    if (!isPlaying) return;
    if (inventory.isOpen) return inventory.close();
    this.lock();
    // Control and a click is a right click on a Mac
    if (button === 2 || (button === 0 && ctrlKey)) return builder.pressRemove();
    if (button !== 0) return;
    builder.press();
    if (!this.canLock) this.drag = { x: clientX, y: clientY };
  }
  private move({ movementX, movementY, clientX, clientY }: PointerEvent) {
    const { isPlaying, inventory, builder, player } = this.game;
    if (!isPlaying || inventory.isOpen) return;
    if (this.canLock) {
      if (Math.abs(movementX) > 400 || Math.abs(movementY) > 400) return; // some browsers report a jump now and then
      if (builder.circle.isOpen) builder.circle.move(movementX, movementY);
      else player.turn(movementX, movementY);
    } else if (builder.circle.isOpen) builder.circle.point(clientX - innerWidth / 2, clientY - innerHeight / 2);
    else if (this.drag) {
      player.turn((clientX - this.drag.x) * 1.6, (clientY - this.drag.y) * 1.6);
      this.drag = { x: clientX, y: clientY };
    }
  }
  private wheel(event: WheelEvent) {
    if (this.game.inventory.isOpen) return;
    event.preventDefault();
    if (!this.game.isPlaying) return;
    this.scrolled += event.deltaY * (event.deltaMode ? 30 : 1);
    if (Math.abs(this.scrolled) < NOTCH) return;
    this.game.builder.scroll(Math.sign(this.scrolled));
    this.scrolled = 0;
  }
}
