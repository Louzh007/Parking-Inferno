import { BufferGeometry, CylinderGeometry, Float32BufferAttribute } from "three";
import type { VehicleConfig } from "../config/vehicles";

// The collision hulls have straight sides up to roof height. Use a tapered
// silhouette for the light pass so low sun doesn't cast a box-shaped shadow.
// Only positions and indices are needed for the depth map.
export function vehicleShadow(vehicle: VehicleConfig) {
  const ultra = vehicle.id === "su7U2";
  const suv = vehicle.id === "xiaomi-yu7";
  const points: number[] = [], indices: number[] = [];
  function ring(y: number, back: number, front: number, width: number) {
    const n = points.length/3;
    const end = width*.66, radius = width*.37;
    points.push(back,y,-end, back+radius,y,-width, front-radius,y,-width, front,y,-end,
      front,y,end, front-radius,y,width, back+radius,y,width, back,y,end);
    if (n) for (let i=0;i<8;i++) {
      const a=n+i, b=n+(i+1)%8;
      indices.push(a-8,a,b, a-8,b,b-8);
    }
  }
  ring(.09, -1, 1.28, .43);
  ring(.29, ultra ? -1.12 : -1.05, ultra ? 1.41 : 1.32, ultra ? .48 : .46);
  ring(suv ? .51 : .46, -1, .98, .41);
  ring(suv ? .63 : .57, -.83, .52, .36);
  ring(ultra || suv ? .745 : .7, -.45, .19, .285);
  const top = points.length/3-8;
  for (let i=1;i<7;i++) indices.push(0,i,i+1, top,top+i+1,top+i);

  const radius = vehicle.wheelRadius;
  const wheel = new CylinderGeometry(radius,radius,.126,16).rotateX(Math.PI/2);
  const position = wheel.getAttribute("position");
  for (const x of [ultra ? -.59 : -.555, ultra ? .92 : .88]) {
    for (const side of [-1,1]) {
      const offset=points.length/3;
      for (let i=0;i<position.count;i++) {
        points.push(x+position.getX(i),radius+position.getY(i), side*.4+position.getZ(i));
      }
      for (const i of wheel.index!.array) indices.push(offset+i);
    }
  }
  wheel.dispose();
  const mesh = new BufferGeometry();
  mesh.setAttribute("position",new Float32BufferAttribute(points,3));
  mesh.setIndex(indices);
  return mesh;
}
