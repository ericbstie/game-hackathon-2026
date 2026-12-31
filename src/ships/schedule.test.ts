import { describe, expect, test } from "bun:test";
import { type Load, nameOfPort, Schedule } from "./schedule";

const prism = { name: "Prism" };
const tempest = { name: "Tempest" };
const load = (change: Partial<Load> = {}): Load => ({ port: prism, full: 0, out: 0, idle: 0, ...change });

describe("a schedule", () => {
  test("fills up at the first stop, empties at the next, and starts again", () => {
    const schedule = new Schedule();
    expect(schedule.to).toBeNull();
    schedule.add(prism);
    schedule.add(tempest);
    expect(schedule.to).toBe(prism);
    schedule.update(load({ port: null, full: 1 }));
    schedule.update(load({ full: 0.9 }));
    expect(schedule.to).toBe(prism);
    schedule.update(load({ full: 1 }));
    expect(schedule.to).toBe(tempest);
    schedule.update(load({ port: tempest, full: 0.1, out: 0.9 }));
    expect(schedule.to).toBe(tempest);
    schedule.update(load({ port: tempest, out: 1 }));
    expect(schedule.to).toBe(prism);
  });

  test("fills up where it can, whichever stop you choose first", () => {
    const schedule = new Schedule();
    for (const port of [{ name: "Solar station", isEnd: true }, prism, tempest]) schedule.add(port);
    expect(schedule.stops.map(({ waits }) => waits[0]!.until)).toEqual(["empty", "full", "empty"]);
  });

  test("waits until one row of what belongs together is over", () => {
    const schedule = new Schedule();
    schedule.add(prism);
    const [stop] = schedule.stops as [(typeof schedule.stops)[number]];
    schedule.addWait(stop, "still");
    schedule.addWait(stop, "empty");
    stop.waits[2]!.and = true;
    // full, or still and empty
    expect(schedule.isDone(stop, load())).toBe(false);
    expect(schedule.isDone(stop, load({ full: 1 }))).toBe(true);
    expect(schedule.isDone(stop, load({ idle: 5 }))).toBe(false);
    expect(schedule.isDone(stop, load({ out: 1 }))).toBe(false);
    expect(schedule.isDone(stop, load({ idle: 5, out: 1 }))).toBe(true);
    stop.waits = [];
    expect(schedule.isDone(stop, load())).toBe(true);
  });

  test("stays where it is when it is off, and goes where you send it", () => {
    const schedule = new Schedule();
    schedule.add(prism);
    schedule.add(tempest);
    schedule.isOn = false;
    schedule.update(load({ full: 1 }));
    expect(schedule.at).toBe(0);
    expect(schedule.to).toBeNull();
    schedule.goTo(schedule.stops[1]!);
    expect(schedule.to).toBe(tempest);
  });

  test("goes on to the same port when a stop before it is gone, and forgets ports that are gone", () => {
    const schedule = new Schedule();
    for (const port of [prism, tempest, prism, tempest]) schedule.add(port);
    schedule.at = 3;
    schedule.forget(prism);
    expect(schedule.stops).toHaveLength(2);
    expect(schedule.at).toBe(1);
    expect(schedule.to).toBe(tempest);
    schedule.forget(tempest);
    expect(schedule.to).toBeNull();
  });
});

test("a second port on a planet gets a number, and the first one that is free", () => {
  expect(nameOfPort("Prism", [])).toBe("Prism");
  expect(nameOfPort("Prism", ["Prism", "Tempest"])).toBe("Prism 2");
  expect(nameOfPort("Prism", ["Prism 2"])).toBe("Prism");
});
