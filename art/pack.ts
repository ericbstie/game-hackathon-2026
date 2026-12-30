// Packs a model that art/model.py made into assets/models/<name>.json: three levels of detail that share their points,
// and an outline to bump into. src/assets.ts reads it.
import { deflateSync } from "node:zlib";
import { MeshoptSimplifier as simplifier } from "meshoptimizer";
import { Triangle, Vector3 } from "three";

interface Painted {
  position: number[];
  normal: number[];
  uv: number[];
  /** `lods`: the triangles of each level of detail, in a model that makes its own */
  groups: { name: string; index: number[]; lods?: number[][] }[];
  levels: number[] | null;
  /** what you can stand on, for slabs of rock */
  layers: { outline: [number, number][]; top: number; bottom: number }[] | null;
  /** what is around each piece of glass */
  planes: number[] | null;
  /** six for each point: how far the edges around its triangle are, in the way of art/kit/rock.py */
  edges: number[] | null;
  lamps: number[][] | null;
}

type Find = (index: Uint32Array) => number;

/** Finds out which part of some triangles, by surface, runs from one piece of the texture into another and gets streaks. */
function streaks(all: number[], position: Float32Array): Find {
  const piece = Int32Array.from({ length: position.length / 3 }, (_, i) => i);
  const find = (i: number): number => (piece[i] === i ? i : (piece[i] = find(piece[i]!)));
  for (let i = 1; i < all.length; i++) if (i % 3) piece[find(all[i]!)] = find(all[i - 1]!);
  const point = (i: number) => new Vector3().fromArray(position, i * 3);
  return (index) => {
    let [wrong, total] = [0, 0];
    for (let t = 0; t < index.length; t += 3) {
      const [a, b, c] = [index[t]!, index[t + 1]!, index[t + 2]!];
      const area = new Triangle(point(a), point(b), point(c)).getArea();
      total += area;
      if (find(a) !== find(b) || find(b) !== find(c)) wrong += area;
    }
    return wrong / total;
  };
}

/** The same triangles, but fewer. Tries the prettiest way first, and settles for one that gets close to `wanted`. Keeps
 * more of them if there would be streaks. */
function simplify(index: Uint32Array, position: Float32Array, extra: Float32Array, streaky: Find, triangles: number) {
  const loose = [0.2, 0.2, 0.2, 0.2, 0.2];
  for (let wanted = Math.max(24, Math.round(triangles)) * 3; ; wanted = Math.round(wanted / 2.4) * 3) {
    if (wanted >= index.length) return index;
    const ways = [
      () => simplifier.simplifyWithAttributes(index, position, 3, extra, 5, [0.4, 0.4, 0.4, 0.6, 0.6], null, wanted, 1),
      () => simplifier.simplifyWithAttributes(index, position, 3, extra, 5, loose, null, wanted, 1, ["Permissive"]),
      () => simplifier.simplify(index, position, 3, wanted, 1, ["Prune"]),
      () => simplifier.simplifySloppy(index, position, 3, null, wanted, 1),
      () => simplifier.simplifySloppy(index, position, 3, null, wanted * 2, 1),
    ];
    const miss = (found: Uint32Array) => (found.length ? Math.abs(Math.log(found.length / wanted)) : 99);
    let best = index;
    for (const way of ways) {
      const [found] = way();
      if (miss(found) < miss(best)) best = found;
      if (miss(best) < 0.3) break;
    }
    if (streaky(best) < 0.002) return best;
  }
}

/** How wide it is at each height, leaving out what sticks out on one side only. */
function outline(index: number[], position: Float32Array) {
  const HEIGHTS = 20;
  const SIDES = 16;
  let top = 0;
  for (let i = 1; i < position.length; i += 3) top = Math.max(top, position[i]!);
  const widest = Array.from({ length: HEIGHTS }, () => new Float32Array(SIDES));
  for (let t = 0; t < index.length; t += 3)
    for (let a = 0; a <= 4; a++)
      for (let b = 0; a + b <= 4; b++) {
        const weights = [a / 4, b / 4, 1 - (a + b) / 4];
        const [x, y, z] = [0, 1, 2].map((k) =>
          weights.reduce((sum, weight, corner) => sum + weight * position[index[t + corner]! * 3 + k]!, 0),
        ) as [number, number, number];
        if (y <= 0) continue;
        const row = widest[Math.min(HEIGHTS - 1, Math.floor((y / top) * HEIGHTS))]!;
        const side = Math.floor(((Math.atan2(z, x) / Math.PI + 1) / 2) * SIDES) % SIDES;
        row[side] = Math.max(row[side]!, Math.hypot(x, z));
      }
  const middle = (row: Float32Array) => {
    const sorted = row.toSorted();
    return +((sorted[SIDES / 2 - 1]! + sorted[SIDES / 2]!) / 2).toFixed(3);
  };
  return { top: +top.toFixed(3), r: widest.map(middle) };
}

async function pack(name: string) {
  const model = (await Bun.file(new URL(`out/${name}.json`, import.meta.url)).json()) as Painted;
  const position = new Float32Array(model.position);
  const count = position.length / 3;
  const extra = new Float32Array(count * 5);
  for (let i = 0; i < count; i++)
    extra.set([...model.normal.slice(i * 3, i * 3 + 3), ...model.uv.slice(i * 2, i * 2 + 2)], i * 5);
  const all = model.groups.flatMap(({ index }) => index);
  const streaky = streaks(all, position);

  const chunks: ArrayBufferView[] = [];
  const add = (data: ArrayBufferView) => {
    chunks.push(data);
    if (data.byteLength % 2) chunks.push(new Uint8Array(1));
  };
  const parts = model.groups.map((group) => {
    const index = Uint32Array.from(group.index);
    const levels =
      group.lods?.map((lod) => Uint32Array.from(lod)) ??
      (model.levels ?? [Infinity]).map((triangles) =>
        simplify(index, position, extra, streaky, (triangles * index.length) / all.length),
      );
    // only the points that are used, in the order in which they are first needed
    const order: number[] = [];
    const place = new Map<number, number>();
    const short = levels.map((level) =>
      Uint16Array.from(level, (point) => {
        if (!place.has(point)) place.set(point, order.push(point) - 1);
        return place.get(point)!;
      }),
    );
    if (order.length > 65535) throw new Error(`${name} has too many points`);
    const lo = [0, 1, 2].map((k) => order.reduce((least, i) => Math.min(least, position[i * 3 + k]!), Infinity));
    const hi = [0, 1, 2].map((k) => order.reduce((most, i) => Math.max(most, position[i * 3 + k]!), -Infinity));
    const each = (width: number, value: (i: number, k: number) => number) =>
      order.flatMap((i) => Array.from({ length: width }, (_, k) => Math.round(value(i, k))));
    add(Uint16Array.from(each(3, (i, k) => ((position[i * 3 + k]! - lo[k]!) / (hi[k]! - lo[k]!)) * 65535)));
    add(Uint16Array.from(each(2, (i, k) => Math.min(Math.max(model.uv[i * 2 + k]!, 0), 1) * 65535)));
    short.forEach(add);
    add(Int8Array.from(each(3, (i, k) => model.normal[i * 3 + k]! * 127)));
    if (model.edges) add(Uint8Array.from(each(6, (i, k) => model.edges![i * 6 + k]!)));
    return { name: group.name, v: order.length, lo, hi, lods: short.map((level) => level.length) };
  });
  const data = deflateSync(await new Blob(chunks as BlobPart[]).bytes(), { level: 9 });
  const { layers, planes, lamps } = model;
  const file = {
    parts,
    solid: outline(all, position),
    layers,
    planes,
    edges: !!model.edges || undefined,
    lamps,
    data: Buffer.from(data).toString("base64"),
  };
  await Bun.write(new URL(`../assets/models/${name}.json`, import.meta.url), JSON.stringify(file));
  console.log(
    name,
    parts.map(({ name, lods }) => `${name}: ${lods.map((n) => n / 3).join(", ")} triangles`).join("; "),
  );
}

await simplifier.ready;
for (const name of process.argv.slice(2)) await pack(name);
