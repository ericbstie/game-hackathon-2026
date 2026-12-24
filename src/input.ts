// Turns the mouse and the keyboard into what the game does.
import type { Game } from "./game";
import { mute, unlockSound } from "./sound";

/** keys that would scroll the page or search in it */
const BROWSER_KEYS = ["Space", "ArrowUp", "ArrowDown", "Tab", "Quote", "Slash"];
/** how far to scroll for one step, in pixels */
const NOTCH = 45;
/** hold B longer than this, and letting go picks what you point at, in milliseconds */
const HELD = 260;

export class Input {
  private isLocked = false;
  private canLock = false;
  private isMuted = false;
  /** where the mouse is while you drag to look around, when it can't be locked */
  private drag: { x: number; y: number } | null = null;
  private scrolled = 0;
  private circleSince = 0;

  constructor(
    private readonly game: Game,
    private readonly canvas: HTMLCanvasElement,
    private readonly menu: HTMLElement,
    private readonly playButton: HTMLButtonElement,
  ) {
    playButton.addEventListener("click", () => this.play());
    document.addEventListener("keydown", (event) => this.keyDown(event));
    document.addEventListener("keyup", (event) => this.keyUp(event));
    addEventListener("blur", () => game.keys.clear());
    addEventListener("contextmenu", (event) => event.preventDefault());
    document.addEventListener("pointerup", () => {
      game.builder.release();
      this.drag = null;
    });
    document.addEventListener("pointermove", (event) => this.move(event));
    canvas.addEventListener("pointerdown", (event) => this.press(event));
    canvas.addEventListener("wheel", (event) => this.wheel(event), { passive: false });
    document.addEventListener("pointerlockchange", () => this.lockChanged());
    document.addEventListener("visibilitychange", () => {
      if (!document.hidden || !game.isPlaying) return;
      document.exitPointerLock();
      this.pause();
    });
  }

  private play() {
    unlockSound();
    this.setPlaying(true);
    this.lock();
  }
  private pause() {
    const { inventory, keys, builder } = this.game;
    this.setPlaying(false);
    inventory.close();
    keys.clear();
    builder.release();
    builder.closeCircle();
    this.playButton.textContent = "Keep playing";
    this.playButton.focus({ preventScroll: true });
  }
  private setPlaying(isPlaying: boolean) {
    this.game.isPlaying = isPlaying;
    document.body.classList.toggle("playing", isPlaying);
    this.menu.hidden = isPlaying;
  }
  private lock() {
    // some browsers refuse, and then you look around by dragging
    if (!this.isLocked) Promise.resolve(this.canvas.requestPointerLock()).catch(() => {});
  }
  private lockChanged() {
    const { inventory } = this.game;
    const wasLocked = this.isLocked;
    this.isLocked = document.pointerLockElement === this.canvas;
    this.canLock ||= this.isLocked;
    if (!wasLocked || this.isLocked) return;
    // Esc closes the tank before it pauses the game
    if (inventory.isOpen) {
      inventory.close();
      this.lock();
    } else this.pause();
  }

  private keyDown(event: KeyboardEvent) {
    const { game } = this;
    const { builder, inventory, keys } = game;
    const { code } = event;
    if (!game.isPlaying) return;
    if (BROWSER_KEYS.includes(code)) event.preventDefault();
    if (event.repeat) return;
    if (code === "KeyM") {
      this.isMuted = !this.isMuted;
      return mute(this.isMuted);
    }
    if (inventory.isOpen) {
      if (/^(Key[A-Z]|Digit\d|Arrow\w+|Space|Escape)$/.test(code)) inventory.close();
      if (code === "KeyE" || code === "Escape") return;
    }
    keys.add(code);
    if (code === "KeyB") {
      if (builder.circle.isOpen) return builder.choose();
      builder.openCircle();
      this.circleSince = event.timeStamp;
    } else if (code === "Digit1") builder.toggle("build");
    else if (code === "Digit2") builder.toggle("remove");
    else if (code === "Digit3") builder.toggle("pipe");
    else if (code === "KeyX" || code === "KeyQ") builder.setTool(null);
    else if (code === "KeyE") game.openStore();
    else if (code === "Escape" && !this.isLocked) this.pause();
  }
  private keyUp({ code, timeStamp }: KeyboardEvent) {
    const { keys, builder } = this.game;
    keys.delete(code);
    if (code === "KeyB" && builder.circle.isOpen && builder.circle.isAimed && timeStamp - this.circleSince > HELD)
      builder.choose();
  }

  private press(event: PointerEvent) {
    const { isPlaying, inventory, builder } = this.game;
    if (!isPlaying) return;
    if (inventory.isOpen) return inventory.close();
    if (!this.isLocked) {
      this.lock();
      if (this.canLock) return;
      this.canvas.setPointerCapture(event.pointerId);
    }
    if (event.button === 2) return builder.back();
    if (event.button !== 0) return;
    builder.press();
    if (!this.isLocked) this.drag = { x: event.clientX, y: event.clientY };
  }
  private move({ movementX, movementY, clientX, clientY }: PointerEvent) {
    const { isPlaying, inventory, builder, player } = this.game;
    if (!isPlaying || inventory.isOpen) return;
    if (this.isLocked) {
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
    event.preventDefault();
    if (!this.game.isPlaying || this.game.inventory.isOpen) return;
    this.scrolled += event.deltaY * (event.deltaMode ? 30 : 1);
    if (Math.abs(this.scrolled) < NOTCH) return;
    this.game.builder.scroll(Math.sign(this.scrolled));
    this.scrolled = 0;
  }
}
