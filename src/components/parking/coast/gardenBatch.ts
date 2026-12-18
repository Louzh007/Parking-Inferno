import * as THREE from "three";

// Each species was photographed from three directions, 60° apart. World-fixed
// cutouts retain depth on orbit and can be rendered together without sorting.
export function gardenBatch() {
  const positions: number[] = [], coords: number[] = [], indices: number[] = [], colors: number[] = [];
  let seed = 8311;
  const rand = () => (seed = seed * 16807 % 2147483647) / 2147483647;
  const corners = [[0,0],[1,0],[1,1],[0,1]];
  function plant(x:number,y:number,z:number,w:number,h:number,species:number) {
    const angle = rand()*Math.PI, tint = .63 + rand()*.38;
    for (let row=0;row<3;row++) {
      const a=angle + row*Math.PI/3, dx=w*Math.cos(a), dz=w*Math.sin(a);
      const first=positions.length/3;
      for(const [u,v] of corners) {
        positions.push(x+(u-.5)*dx, y+h*v, z+(u-.5)*dz);
        coords.push((species+u)/4, 1-(row+1-v)/3);
        const light = tint * (.36 + .97*v);
        colors.push(light,light,light);
      }
      indices.push(first, first+1, first+2, first, first+2, first+3);
    }
  }
  function pine(x:number,y:number,z:number,s:number) {
    const conifer = rand() < (z < -15 ? .74 : .37);
    plant(x,y-.05,z,s*(conifer ? 2.15 : 2.85),s*(conifer ? 3.62 : 3.12),conifer ? 2 : 3);
  }
  function bush(x:number,y:number,z:number,s:number) {
    const broad = rand()<.44;
    plant(x,y-.13*s,z,s*(broad ? 3.35 : 2.48),s*(1.66+rand()*.59),broad ? 1 : 0);
  }
  function geometry() {
    const g = new THREE.BufferGeometry();
    g.setAttribute("position",new THREE.Float32BufferAttribute(positions,3));
    g.setAttribute("uv",new THREE.Float32BufferAttribute(coords,2));
    g.setAttribute("color",new THREE.Float32BufferAttribute(colors,3));
    g.setIndex(indices);
    return g;
  }
  return { pine, bush, geometry };
}
