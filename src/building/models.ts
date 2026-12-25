import * as THREE from "three";
import type { Outline } from "../assets";
import { loadModel, takePictures } from "../look/paint";
import { fitMixer } from "../machines/mixer";
import { fitStation } from "../machines/station";
import { fitStore } from "../machines/store";
import { spoutGeometry, stillMesh } from "../pipes/paint";
import type { Structure } from "./structures";

export type Id = Structure["id"];
export interface StructureModel {
  model: THREE.Object3D;
  solid: Outline;
}

/** The painted model of a structure with its moving part, its pipe entries and what you see behind its glass. */
export async function loadStructure({ id, moving, spouts, scale }: Structure): Promise<StructureModel> {
  const [{ model, solid }, part] = await Promise.all([loadModel(id), moving && loadModel(moving.model)]);
  if (moving && part) {
    part.model.position.set(...moving.at);
    part.model.userData.spin = moving.spin;
    model.add(part.model);
  }
  if (id === "filter" || id === "station" || id === "solar") calmStrokes(model);
  if (id === "solar") {
    // it was made to stand on a rock, with the sun 30 degrees up
    const tilted = new THREE.Group().add(...model.children);
    tilted.rotation.x = Math.PI / 6;
    model.add(tilted);
  }
  for (const spout of spouts) {
    const { geometry, length } = spoutGeometry(spout);
    const mesh = stillMesh(geometry);
    mesh.scale.setScalar(1 / scale);
    Object.assign(mesh.userData, { length, inlet: spout.inlet });
    model.add(mesh);
  }
  if (id === "mixer") fitMixer(model);
  if (id === "store") fitStore(model);
  if (id === "station") fitStation(model, (await loadModel("carrier")).model);
  return { model, solid };
}

/** Broad flat surfaces turn blotchy under full brush strokes. */
function calmStrokes(model: THREE.Object3D) {
  model.traverse((o) => {
    if (o instanceof THREE.Mesh && o.material instanceof THREE.MeshToonMaterial) o.material.normalScale.setScalar(0.35);
  });
}

export function pictureStructures(models: Map<Structure, StructureModel>) {
  const objects = Object.fromEntries([...models].map(([{ id }, { model }]) => [id, model.clone()])) as Record<
    Id,
    THREE.Object3D
  >;
  return takePictures(objects, 192, { turn: 0.6, high: 0.35, near: 0.9 });
}
