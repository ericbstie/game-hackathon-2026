// Loads the painted files in assets/. A "pack" is one painted model: a set of points shared by three levels of detail,
// its three textures, and an outline to bump into. art/pack.ts makes them.
import * as THREE from "three";

const FOLDER = "assets/";

/** How much has loaded, for the loading bar. */
export const progress = { done: 0, total: 0, onChange: () => {} };

const cache = new Map<string, Promise<unknown>>();
function once<T>(key: string, load: () => Promise<T>): Promise<T> {
  const known = cache.get(key) as Promise<T> | undefined;
  if (known) return known;
  progress.total++;
  const job = load().then((result) => {
    progress.done++;
    progress.onChange();
    return result;
  });
  cache.set(key, job);
  return job;
}

export async function get(path: string) {
  const response = await fetch(FOLDER + path);
  if (!response.ok) throw new Error(`${path}: ${response.status}`);
  return response;
}

export const loadJson = <T>(path: string) => once(path, async () => (await (await get(path)).json()) as T);

export const loadTexture = (path: string, colour = false) =>
  once(path, async () => {
    const image = await createImageBitmap(await (await get(path)).blob(), { colorSpaceConversion: "none" });
    const texture = new THREE.Texture(image);
    texture.flipY = false;
    texture.anisotropy = 8;
    texture.colorSpace = colour ? THREE.SRGBColorSpace : THREE.NoColorSpace;
    texture.needsUpdate = true;
    return texture;
  });

export const loadCube = (folder: string) =>
  once(folder, async () => {
    const faces = [0, 1, 2, 3, 4, 5].map((i) => `${FOLDER}${folder}/${i}.jpg`);
    const texture = await new THREE.CubeTextureLoader().loadAsync(faces);
    texture.colorSpace = THREE.SRGBColorSpace;
    return texture;
  });

/** Unpacks base64 text that was compressed with deflate. */
export async function inflate(text: string) {
  const packed = Uint8Array.from(atob(text), (c) => c.charCodeAt(0));
  return new Response(new Blob([packed]).stream().pipeThrough(new DecompressionStream("deflate"))).arrayBuffer();
}

/** How wide something is at evenly spaced heights, from the ground up to `top`. */
export interface Outline {
  top: number;
  r: number[];
}
/** One step of a slab of rock, in metres: a convex outline, with its corners as x and z. */
export interface Layer {
  outline: [number, number][];
  top: number;
  bottom: number;
}
export interface Pack {
  parts: { name: string; geometry: THREE.BufferGeometry }[];
  map: THREE.Texture;
  normalMap: THREE.Texture;
  gloss: THREE.Texture;
  solid: Outline;
  /** where the white tube is painted on the texture of the pipe kit: x0, y0, x1, y1 */
  tube?: [number, number, number, number];
  layers?: Layer[];
  /** around each piece of glass, twelve of them: the way each faces and how far it is */
  planes?: number[];
  /** what gives light in it: where, how strong, and how far away half of it is left */
  lamps?: [number, number, number, number, number][];
}
interface PackFile {
  parts: { name: string; v: number; lo: number[]; hi: number[]; lods: number[] }[];
  solid: Outline;
  tube?: [number, number, number, number];
  layers?: Layer[];
  planes?: number[];
  /** Whether every point knows how far the edges around it are: three outer ones, and three inner ones. */
  edges?: boolean;
  lamps?: Pack["lamps"];
  data: string;
}

/** Only the shape of a model, for what is painted in some other way. */
export const loadShape = (name: string) =>
  once(`shape ${name}`, async (): Promise<Pick<Pack, "parts" | "solid" | "tube" | "layers" | "planes" | "lamps">> => {
    const file = await loadJson<PackFile>(`models/${name}.json`);
    const buffer = await inflate(file.data);
    let at = 0;
    const take = <T extends Uint16Array | Int8Array | Uint8Array>(
      Kind: { new (b: ArrayBuffer, at: number, n: number): T; BYTES_PER_ELEMENT: number },
      count: number,
    ) => {
      const array = new Kind(buffer, at, count);
      at += count * Kind.BYTES_PER_ELEMENT;
      at += at % 2;
      return array;
    };
    const parts = file.parts.map(({ name, v, lo, hi, lods }) => {
      const packed = take(Uint16Array, v * 3);
      const uv = take(Uint16Array, v * 2);
      const indices = lods.map((n) => take(Uint16Array, n));
      const packedNormals = take(Int8Array, v * 3);
      const packedEdges = file.edges && take(Uint8Array, v * 6);
      const positions = new Float32Array(v * 3);
      const normals = new Int8Array(v * 4);
      for (let i = 0; i < v; i++) {
        for (let k = 0; k < 3; k++) {
          positions[i * 3 + k] = lo[k]! + (packed[i * 3 + k]! / 65535) * (hi[k]! - lo[k]!);
          normals[i * 4 + k] = packedNormals[i * 3 + k]!;
        }
      }
      const position = new THREE.BufferAttribute(positions, 3);
      const normal = new THREE.BufferAttribute(normals, 4, true);
      const uvs = new THREE.BufferAttribute(uv, 2, true);
      const edges = [0, 3].map((first) => {
        const three = new Uint8Array(packedEdges ? v * 4 : 0);
        if (packedEdges)
          for (let i = 0; i < v * 3; i++)
            three[i + Math.floor(i / 3)] = packedEdges[Math.floor(i / 3) * 6 + first + (i % 3)]!;
        return new THREE.BufferAttribute(three, 4, true);
      });
      const levels = indices.map((index) => {
        const geometry = new THREE.BufferGeometry();
        if (packedEdges) geometry.setAttribute("outer", edges[0]!).setAttribute("inner", edges[1]!);
        geometry.setAttribute("position", position);
        geometry.setAttribute("normal", normal);
        geometry.setAttribute("uv", uvs);
        geometry.setIndex(new THREE.BufferAttribute(index, 1));
        return geometry;
      });
      const full = levels[0]!;
      full.computeBoundingSphere();
      full.computeBoundingBox();
      for (const geometry of levels) {
        geometry.boundingSphere = full.boundingSphere;
        geometry.boundingBox = full.boundingBox;
        LEVELS.set(geometry, levels);
      }
      return { name, geometry: full };
    });
    const { solid, tube, layers, planes, lamps } = file;
    return { parts, solid, tube, layers, planes, lamps };
  });
export const loadPack = (name: string) =>
  once(`pack ${name}`, async (): Promise<Pack> => {
    const path = `models/${name}`;
    const [shape, map, normalMap, gloss] = await Promise.all([
      loadShape(name),
      loadTexture(`${path}_base.jpg`, true),
      loadTexture(`${path}_normal.jpg`),
      loadTexture(`${path}_gloss.jpg`),
    ]);
    return { ...shape, map, normalMap, gloss };
  });

const LEVELS = new WeakMap<THREE.BufferGeometry, THREE.BufferGeometry[]>();
/** The same shape at level 0 (close by) to 2 (far away). */
export const levelOf = (geometry: THREE.BufferGeometry, level: number) => LEVELS.get(geometry)?.[level] ?? geometry;
export function setLevel(object: THREE.Object3D, level: number) {
  if (object.userData.level === level) return;
  object.userData.level = level;
  object.traverse((o) => {
    if (o instanceof THREE.Mesh) o.geometry = levelOf(o.geometry, level);
  });
}
