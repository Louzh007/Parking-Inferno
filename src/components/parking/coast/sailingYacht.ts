import * as THREE from "three";

// One vertex-coloured mesh, with the bow facing +X and the waterline at Y=0.
export function sailingYacht() {
  type Point = [number, number, number];
  const position: number[] = [], color: number[] = [], indices: number[] = [];
  const tint = new THREE.Color();
  const navy = 0x153856, white = 0xfff8e6, coral = 0xf16247, teak = 0xb27d52;
  function quad(a: Point,b: Point,c: Point,d: Point,hex: number) {
    const i = position.length / 3;
    position.push(...a,...b,...c,...d);
    tint.setHex(hex);
    for (let n=0;n<4;n++) color.push(tint.r,tint.g,tint.b);
    indices.push(i,i+1,i+2,i,i+2,i+3);
  }
  // Loft the hull and cabin between transverse sections.
  function loft(stations: Point[], bands: Point[]) {
    // Station [x, beam/2, sheer], band [height, width multiplier, colour above].
    const point = (k:number,j:number,side:number): Point => {
      const [x,w,y] = stations[k], [h,m] = bands[j];
      return [x,y+h,w*m*side];
    };
    for (let i=1;i<stations.length;i++) {
      const top = bands.length-1;
      for (const s of [-1,1]) for (let j=0;j<top;j++) {
        quad(point(i-1,j,s),point(i,j,s),point(i,j+1,s),point(i-1,j+1,s),bands[j][2]);
      }
      quad(point(i-1,top,1),point(i,top,1),point(i,top,-1),point(i-1,top,-1),bands[top][2]);
    }
    for (const k of [0,stations.length-1]) for(let j=0;j<bands.length-1;j++) {
      quad(point(k,j,-1),point(k,j,1),point(k,j+1,1),point(k,j+1,-1),bands[j][2]);
    }
  }
  loft([[-2.12,.43,.02],[-1.46,.63,0],[-.48,.72,0],[.44,.65,.014],
    [1.28,.45,.043],[1.9,.19,.09],[2.31,.012,.15]], [
    [-.39,.38,navy],[-.05,.89,navy],[.09,.96,white],[.29,1,navy],[.34,1,teak],
  ]);
  loft([[-1.23,.4,0],[-.95,.47,.075],[.19,.42,.07],[.79,.26,0]], [
    [.26,1,white],[.39,.92,navy],[.51,.85,white],[.55,.9,white],
  ]);
  // Thin spars and rigging are visible in silhouette even at shore distance.
  function spar(a:Point,b:Point,r:number,hex:number) {
    for (const [dx,dy,dz] of [[r,0,0],[0,r,0],[0,0,r]]) {
      const side = ([x,y,z]:Point,s:number):Point => [x+s*dx,y+s*dy,z+s*dz];
      quad(side(a,-1),side(b,-1),side(b,1),side(a,1),hex);
    }
  }
  const head:Point = [.16,5.74,0];
  spar([.16,.52,0],head,.027,navy);
  spar([.16,.88,0],[-1.99,.83,.18],.032,navy);
  spar(head,[2.26,.49,0],.011,navy);
  spar(head,[-2.04,.38,0],.009,navy);
  spar(head,[.22,5.17,0],.012,navy);
  spar([2.07,.65,-.18],[2.26,.49,0],.012,navy);
  spar([.46,.93,0],[-.59,.35,-.61],.009,navy);
  for(const side of [-1,1]) {
    spar([.16,4,0],[-.27,.35,.65*side],.008,navy);
    spar([.16,3.29,0],[.16,3.29,.55*side],.019,navy);
  }
  quad([.12,5.72,0],[-.51,5.63,.05],[-.46,5.54,.04],[.12,5.52,0],coral);

  // Both sails have a cambered cross section and a different cut at the foot.
  for (const jib of [true,false]) {
    const panel = (i:number,j:number):Point => {
      const u=i/8, v=j/16, taper=1-v;
      const x=jib ? .22+taper*(.24+u*1.61) : .09-u*(.075+2*taper**.8);
      const y=jib ? .65+v*4.52+.28*(1-u)*taper : .92+v*4.6-.05*u*taper;
      const z=(.38*Math.sin(Math.PI*u)+.18*u)*taper*(jib?-1:1);
      return [x,y,z];
    };
    for (let j=0;j<16;j++) for(let i=0;i<8;i++) {
      const cloth = jib ? (j===1 || j===10 ? white : j>10 ? 0xffae6e : coral)
        : j===1 ? navy : j===2 || j===13 ? coral : white;
      quad(panel(i,j),panel(i+1,j),panel(i+1,j+1),panel(i,j+1),cloth);
    }
  }
  const geometry = new THREE.BufferGeometry();
  geometry.setAttribute("position",new THREE.Float32BufferAttribute(position,3));
  geometry.setAttribute("color",new THREE.Float32BufferAttribute(color,3));
  geometry.setIndex(indices);
  geometry.computeVertexNormals();
  return geometry;
}
