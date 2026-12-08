import * as THREE from 'three';
import { mergeGeometries } from 'three/examples/jsm/utils/BufferGeometryUtils.js';

/**
 * Normalizes a cloned BufferGeometry so mergeGeometries succeeds reliably
 * across mixed primitive types (Box, Cylinder, Cone, Torus, Sphere, Octahedron).
 */
function prepareGeometryForMerge(
  source: THREE.BufferGeometry,
  matrix: THREE.Matrix4,
): THREE.BufferGeometry {
  const geo = source.index ? source.toNonIndexed() : source.clone();
  geo.applyMatrix4(matrix);

  if (!geo.attributes.normal) {
    geo.computeVertexNormals();
  }

  const posCount = geo.attributes.position.count;
  if (!geo.attributes.uv) {
    geo.setAttribute('uv', new THREE.BufferAttribute(new Float32Array(posCount * 2), 2));
  }

  // Keep only standard position/normal/uv attributes so all geometries in a material bucket match
  for (const attrName of Object.keys(geo.attributes)) {
    if (attrName !== 'position' && attrName !== 'normal' && attrName !== 'uv') {
      geo.deleteAttribute(attrName);
    }
  }

  return geo;
}

/**
 * Merges static Mesh descendants of `container` grouped by Material into minimal single draw calls.
 * Preserves exact world/local geometry, UVs, normals, materials, and shadow flags.
 * If `directChildrenOnly` is true, only merges direct Mesh children (leaving nested articulated bone Groups intact).
 */
export function mergeMeshesByMaterial(
  container: THREE.Object3D,
  disposables: Array<{ dispose: () => void }>,
  options: {
    directChildrenOnly?: boolean;
    freezeMatrix?: boolean;
  } = {},
): number {
  const { directChildrenOnly = false, freezeMatrix = false } = options;

  container.updateMatrixWorld(true);
  const invContainerWorld = new THREE.Matrix4().copy(container.matrixWorld).invert();
  const relMatrix = new THREE.Matrix4();

  const meshesToRemove: THREE.Mesh[] = [];
  const buckets = new Map<
    string,
    {
      material: THREE.Material;
      castShadow: boolean;
      receiveShadow: boolean;
      geometries: THREE.BufferGeometry[];
    }
  >();

  const collectMesh = (mesh: THREE.Mesh) => {
    if (Array.isArray(mesh.material)) return;
    if (mesh instanceof THREE.InstancedMesh) return;

    relMatrix.multiplyMatrices(invContainerWorld, mesh.matrixWorld);
    const prepared = prepareGeometryForMerge(mesh.geometry, relMatrix);
    const key = `${mesh.material.uuid}_${mesh.castShadow ? 1 : 0}_${mesh.receiveShadow ? 1 : 0}`;

    let bucket = buckets.get(key);
    if (!bucket) {
      bucket = {
        material: mesh.material,
        castShadow: mesh.castShadow,
        receiveShadow: mesh.receiveShadow,
        geometries: [],
      };
      buckets.set(key, bucket);
    }
    bucket.geometries.push(prepared);
    meshesToRemove.push(mesh);
  };

  if (directChildrenOnly) {
    for (let i = 0; i < container.children.length; i++) {
      const child = container.children[i];
      if ((child as THREE.Mesh).isMesh) {
        collectMesh(child as THREE.Mesh);
      }
    }
  } else {
    container.traverse((obj) => {
      if ((obj as THREE.Mesh).isMesh) {
        collectMesh(obj as THREE.Mesh);
      }
    });
  }

  if (meshesToRemove.length <= buckets.size) {
    // Nothing worthwhile to merge; clean up cloned geos
    for (const bucket of buckets.values()) {
      for (const g of bucket.geometries) g.dispose();
    }
    return 0;
  }

  for (let i = 0; i < meshesToRemove.length; i++) {
    const m = meshesToRemove[i];
    m.parent?.remove(m);
  }

  let createdMeshes = 0;
  for (const bucket of buckets.values()) {
    const merged = mergeGeometries(bucket.geometries, false);
    for (const g of bucket.geometries) g.dispose();
    if (!merged) continue;

    merged.computeBoundingSphere();
    disposables.push(merged);

    const mergedMesh = new THREE.Mesh(merged, bucket.material);
    mergedMesh.castShadow = bucket.castShadow;
    mergedMesh.receiveShadow = bucket.receiveShadow;
    if (freezeMatrix) {
      mergedMesh.matrixAutoUpdate = false;
      mergedMesh.updateMatrix();
    }
    container.add(mergedMesh);
    createdMeshes++;
  }

  return meshesToRemove.length - createdMeshes;
}
