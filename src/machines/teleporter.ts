// Whatever is piped into the teleporter goes straight to your bag, wherever you are.
import type { Resource } from "../resources";
import { type Machine, TAKES } from "./machine";

export class Teleporter implements Machine {
  eaten = 0;

  constructor(private readonly send: (resource: Resource) => void) {}

  wants() {
    return TAKES;
  }
  take(resource: Resource) {
    this.eaten++;
    this.send(resource);
  }
  update() {}
  get words() {
    return this.eaten ? `Sent you ${this.eaten}` : "Connect a pipe to it";
  }
}
