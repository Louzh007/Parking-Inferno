import { Material, Mesh, Object3D } from "three";

/** Keep wheel/door poses and paint changes out of useGLTF's shared asset cache. */
export function cloneVehicleScene<T extends Object3D>(source: T): T {
  const scene = source.clone(true);
  const materials = new Map<Material, Material>();
  const cloneMaterial = (material: Material) => {
    let copy = materials.get(material);
    if (!copy) {
      copy = material.clone();
      materials.set(material, copy);
    }
    return copy;
  };
  scene.traverse((node) => {
    if (!(node instanceof Mesh)) return;
    node.material = Array.isArray(node.material)
      ? node.material.map(cloneMaterial)
      : cloneMaterial(node.material);
  });
  return scene;
}

/** Geometry and textures belong to useGLTF; only these per-instance materials are owned. */
export function disposeVehicleScene(scene: Object3D) {
  const materials = new Set<Material>();
  const collect = (value: Material | Material[] | undefined) => {
    if (!value) return;
    for (const material of Array.isArray(value) ? value : [value]) {
      materials.add(material);
    }
  };
  scene.traverse((node) => {
    if (!(node instanceof Mesh)) return;
    collect(node.material);
    collect(node.userData.yuanshiMaterial);
  });
  materials.forEach((material) => material.dispose());
}
