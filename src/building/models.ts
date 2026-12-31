import * as THREE from "three";
import type { Outline } from "../assets";
import { loadItem } from "../look/items";
import { loadModel, takePictures } from "../look/paint";
import { loadCarrier } from "../machines/carrier";
import { loadCraft } from "../machines/craft";
import { fitElectric } from "../machines/electric";
import { fitEngine } from "../machines/engine";
import { fitHarvester, loadCoil } from "../machines/harvester";
import { fitMixer } from "../machines/mixer";
import { fitSolar } from "../machines/solar";
import { fitStation } from "../machines/station";
import { fitStore } from "../machines/store";
import { along, lineThrough } from "../pipes/line";
import { spoutGeometry, stillMesh } from "../pipes/paint";
import { Shape } from "../pipes/shape";
import { vec, Y } from "../math";
import type { Tool } from "./hud";
import type { Structure } from "./structures";

export type Id = Structure["id"];
export interface StructureModel {
  model: THREE.Object3D;
  solid: Outline;
  /** what is placed after it, of something in two parts */
  second?: THREE.Object3D;
}

/** The painted model of a structure with its moving part, its pipe entries and what you see behind its glass. */
export async function loadStructure({ id, moving, spouts, scale }: Structure): Promise<StructureModel> {
  if (id === "spaceship") return { model: await loadCraft(), solid: { r: [], top: 0 } };
  const [{ model, solid }, part] = await Promise.all([loadModel(id), moving && loadModel(moving.model)]);
  if (moving && part) {
    part.model.position.set(...moving.at);
    part.model.userData.spin = moving.spin;
    model.add(part.model);
  }
  if (["filter", "station", "solar", "harvester", "electricdrill"].includes(id)) calmStrokes(model);
  for (const spout of spouts) {
    const { geometry, length } = spoutGeometry(spout);
    const mesh = stillMesh(geometry);
    mesh.scale.setScalar(1 / scale);
    Object.assign(mesh.userData, { length, inlet: spout.inlet });
    model.add(mesh);
  }
  if (id === "fastdrill") fitEngine(model, (await loadModel("cap")).model);
  if (id === "electricdrill") fitElectric(model, await loadItem("cube"));
  if (id === "mixer") fitMixer(model);
  if (id === "store") fitStore(model);
  if (id === "station") fitStation(model, await loadCarrier());
  if (id === "solar") {
    fitSolar(model, (await loadModel("lever")).model);
  }
  if (id !== "harvester") return { model, solid };
  await fitHarvester(model);
  return { model, solid, second: await loadCoil() };
}

/** Broad flat surfaces turn blotchy under full brush strokes. */
function calmStrokes(model: THREE.Object3D) {
  model.traverse((o) => {
    if (o instanceof THREE.Mesh && o.material instanceof THREE.MeshToonMaterial) o.material.normalScale.setScalar(0.35);
  });
}

export function pictureStructures(models: Map<Structure, StructureModel>) {
  const all = [...models];
  const take = (some: typeof all, low?: number) =>
    takePictures(Object.fromEntries(some.map(([{ id }, { model }]) => [id, model.clone()])), 192, {
      turn: -0.6,
      high: 0.35,
      near: 0.9,
      low,
    });
  // without the bases that go into the ground
  const isDeep = ([{ foot }]: (typeof all)[number]) => foot !== undefined;
  return {
    ...take(all.filter(isDeep), -0.12),
    ...take(all.filter((one) => !isDeep(one))),
  } as Record<Id, string>;
}

/** The tool itself, and a piece of pipe with a bend in it. */
export async function pictureTools(): Promise<Record<Tool, string>> {
  const { model } = await loadModel("builder");
  const bend = new THREE.CatmullRomCurve3([vec(-2.2, 0, 0), vec(-0.6, 0, 0), vec(0, 0, 0.6), vec(0, 0, 2.2)]);
  const line = lineThrough(bend.getPoints(40), () => Y);
  const shape = new Shape(vec());
  shape.tube(line);
  const [from, to] = [along(line, 0), along(line, line.length)];
  from.way.negate();
  for (const end of [from, to]) for (const name of ["rim", "sleeve", "throat"] as const) shape.add(name, end);
  return {
    ...takePictures({ build: model }, 144, { turn: -0.9, high: 0.3, near: 0.86 }),
    ...takePictures({ pipe: stillMesh(shape.keep()) }, 144, { turn: 0.5, high: 0.5, near: 0.86 }),
  };
}
