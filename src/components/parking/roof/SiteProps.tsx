import { useEffect, useMemo } from "react";
import * as THREE from "three";
import { useDrivingEnvironment } from "../../../config/drivingEnvironment";
import { siteStripZ } from "../../../config/roofLayout";
import { barrierMaterials } from "../concreteMaterials";

const iron = 0x353637, oak = 0xbb8a58, red = 0xd45527, white = 0xf6e6ce;
const cement = 0xb3afa4, yellow = 0xeca928;
const cabinX = -5.34, cabinZ = -9.95;

// Bake the shed, lumber and site equipment into one indexed mesh. The lamp's
// warm bounce is stored per vertex, so it doesn't add a scene-wide light.
function buildSite() {
  const points: number[] = [], indices: number[] = [], colors: number[] = [];
  const normals: number[] = [], uvs: number[] = [], tungsten: number[] = [];
  const cube = new THREE.BoxGeometry(), drum = new THREE.CylinderGeometry(1, 1, 1, 12);
  const taper = new THREE.CylinderGeometry(.18, 1, 1, 12);
  const point = new THREE.Vector3(), normal = new THREE.Vector3();
  const turn = new THREE.Euler(), tint = new THREE.Color();
  let seed = 7309;
  const rand = () => (seed = seed * 16807 % 2147483647) / 2147483647;
  function part(shape: THREE.BufferGeometry, color: number, x: number, y: number, z: number,
    width: number, height: number, depth: number, yaw = 0, roll = 0, lamp = false) {
    const first = points.length / 3;
    const value = .84 + .25 * rand();
    turn.set(0, yaw, roll, "YXZ");
    tint.setHex(color);
    const a = shape.attributes;
    for (let i=0; i<a.position.count; i++) {
      point.fromBufferAttribute(a.position,i);
      const shade = value * (.93 + .25 * point.y);
      point.set(point.x*width,point.y*height,point.z*depth).applyEuler(turn);
      normal.fromBufferAttribute(a.normal,i).applyEuler(turn);
      const px = x+point.x, py = y+point.y, pz = z+point.z;
      points.push(px,py,pz);
      normals.push(normal.x,normal.y,normal.z);
      colors.push(tint.r*shade,tint.g*shade,tint.b*shade);
      // Vary the grain direction on planks and sheet steel.
      const timber = color===oak;
      uvs.push((px+.47*pz)*(timber ? .41 : 1.5), (py+.61*pz)*(timber ? 5 : 1.5));
      const d2 = (px-cabinX)**2 + (py-1.21)**2 + (pz-cabinZ)**2;
      const bounce = .036 + .071 * Math.max(0,normal.y) + .032 * normal.z;
      const inside = Math.abs(x-cabinX)<1.26 && z>=cabinZ-.8 && z<cabinZ+.85 && y<1.45;
      tungsten.push(lamp ? 4 : bounce + (inside ? .59/(.34+d2) : 0));
    }
    for (const index of shape.index!.array) indices.push(index+first);
  }
  function box(c:number,x:number,y:number,z:number,w:number,h:number,d:number,yaw=0,roll=0) {
    part(cube,c,x,y,z,w,h,d,yaw,roll);
  }
  function barrel(x:number,z:number,c=red) {
    part(drum,c,x,.258,z,.165,.51,.165);
    for(const y of [.02,.177,.338,.512]) part(drum,iron,x,y,z,.173,.015,.173);
    if(c===red) for(const y of [.14,.38]) part(drum,white,x,y,z,.167,.066,.167);
    part(drum,c,x,.521,z,.155,.01,.155);
    part(drum,iron,x+.077,.529,z,.026,.012,.026);
  }
  function cone(x:number,z:number,y=0) {
    box(iron,x,y+.02,z,.285,.04,.285,.12);
    part(taper,red,x,y+.238,z,.117,.4,.117);
    part(drum,white,x,y+.249,z,.07,.061,.07);
    part(drum,red,x,y+.432,z,.028,.033,.028);
  }
  function pallet(x:number,z:number,w:number,d:number) {
    for(const u of [-.43,0,.43]) box(0x825f41,x+w*u,.055,z,.086,.11,d);
    for(let i=0;i<6;i++) box(oak,x,.124,z+d*(i-2.5)/6,w,.04,d*.15);
  }
  function boards(x:number,z:number,w:number,d:number,rows:number) {
    pallet(x,z,w,d);
    for(let i=0;i<rows;i++) {
      box(oak,x,.174+i*.061,z,w-.012,.057,d-.025);
    }
    const top=.144+rows*.061;
    for(const u of [-.325,.325]) {
      box(iron,x+w*u,top,z,.035,.009,d);
      for(const f of [-1,1]) box(iron,x+w*u,top/2,z+f*(d*.5-.005),.035,top,.012);
    }
  }
  function blocks(x:number,z:number,rows:number) {
    pallet(x,z,.87,.74);
    for(let r=0;r<rows;r++) for(let i=0;i<3;i++) for(let j=0;j<4;j++) {
      const bx=x+(i-1)*.27, by=.218+r*.151, bz=z+(j-1.5)*.171;
      box(cement,bx,by,bz,.263,.146,.164);
      if(r===rows-1) for(const u of [-.06,.06]) box(0x434242,bx+u,by+.074,bz,.091,.003,.109);
    }
  }
  function barricade(x:number,z:number) {
    for(const u of [-.39,.39]) box(iron,x+u,.079,z,.12,.158,.31);
    box(yellow,x,.231,z,1.06,.24,.081);
    for(let i=-3;i<=3;i++) {
      for(const f of [-1,1]) box(0x282525,x+i*.14,.23,z+f*.044,.072,.238,.012,0,-.56);
    }
    for(const u of [-.45,.45]) box(white,x+u,.23,z+.055,.03,.036,.012);
  }
  function rebar(x:number,z:number,h:number) {
    box(0x989387,x,.22,z,.256,.44,.256);
    for(const dx of [-.085,.085]) for(const dz of [-.085,.085]) {
      const l=h-.45+rand()*.11;
      box(0x604436,x+dx,.43+l*.5,z+dz,.019,l,.019);
    }
    for(let y=.53;y<h;y+=.205) for(const f of [-1,1]) {
      box(iron,x+f*.094,y,z,.009,.013,.19);
      box(iron,x,y,z+f*.094,.19,.013,.009);
    }
  }

  // Corrugated site cabin with a sliding door and a little illuminated workbench.
  const cx=cabinX, cz=cabinZ;
  const zinc=0x9b9c94, trim=0x50585a;
  box(trim,cx,.054,cz,2.59,.108,1.66);
  for(let i=-6;i<=6;i++) box(0x978878,cx+i*.19,.111,cz,.187,.01,1.625);
  box(zinc,cx,.79,cz-.78,2.52,1.42,.064);
  box(zinc,cx,1.51,cz,2.68,.09,1.8);
  for(let i=-14;i<=14;i++) box(0xbab8a7,cx+i*.09,1.565,cz,.04,.028,1.79);
  for(const f of [-1,1]) {
    box(zinc,cx+1.24*f,.8,cz,.058,1.42,1.57);
    for(let i=-8;i<=8;i++) box(0x727979,cx+1.275*f,.8,cz+i*.087,.032,1.4,.035);
    for(const r of [-1,1]) box(trim,cx+f*1.25,.8,cz+r*.79,.085,1.46,.085);
    box(trim,cx+f*1.296,1.45,cz,.07,.071,1.74);
    box(trim,cx,1.436,cz+f*.836,2.66,.105,.055);
  }
  box(zinc,cx-.77,.788,cz+.791,.94,1.35,.055);
  for(let i=0;i<11;i++) box(0x717778,cx-1.19+i*.083,.788,cz+.83,.039,1.35,.042);
  box(iron,cx-.29,.77,cz+.83,.05,1.32,.07);
  box(white,cx-.76,.902,cz+.858,.49,.28,.02);
  box(yellow,cx-.76,.985,cz+.876,.463,.079,.018);
  for(let i=0;i<3;i++) box(iron,cx-.76,.92-i*.049,cz+.875,.35-.05*i,.025,.018);
  box(iron,cx+.37,1.389,cz+.89,.82,.076,.076);
  part(cube,0xffefc3,cx+.37,1.353,cz+.925,.77,.039,.035,0,0,true);
  box(iron,cx-.02,1.408,cz+.41,1.15,.074,.135);
  part(cube,0xffe2ad,cx-.02,1.355,cz+.43,1.09,.051,.1,0,0,true);
  box(oak,cx+.18,.58,cz-.435,1.76,.056,.48);
  for(const u of [-.61,.93]) for(const v of [-.61,-.26]) box(trim,cx+u,.346,cz+v,.053,.5,.055);
  box(0x815336,cx+.47,.826,cz-.697,1.07,.4,.035);
  for(let i=0;i<4;i++) box(white,cx+.14+i*.195,.825,cz-.668,.155,.221,.018,0,rand()*.4-.2);
  for(let i=0;i<3;i++) {
    box(0xa6764d,cx-.69,.257+i*.295,cz+.31,.61,.29,.44);
    box(0x805639,cx-.382,.257+i*.295,cz+.31,.016,.29,.081);
  }
  box(red,cx+.16,.678,cz-.42,.312,.139,.17);
  box(iron,cx+.16,.757,cz-.42,.32,.023,.177);
  barrel(-6.89,-9.15);
  barrel(-7.25,-9.5,0x525e56);
  barrel(-6.46,-8.72);
  boards(-3.565,-9.49,.94,.93,10);
  cone(-3.7,-8.74);
  cone(-5.9,-8.75);

  // Move this batch of steel and lumber with the lift shaft.
  const bundles = points.length;
  for (const x of [-5.06,-3.18]) box(oak,x,.056,-1.03,.133,.11,.87);
  for (let i=0;i<4;i++) for(let j=0;j<2;j++) {
    const z=-1.36+i*.219, y=.11+j*.18;
    const x=-4.11+rand()*.078;
    box(0x6e4030,x,y+.09,z,2.65,.16,.034);
    for(const f of [.013,.167]) box(0x9d5936,x,y+f,z,2.65,.026,.184);
  }
  barricade(-4.92,-.383);
  rebar(-2.06,-.48,1.44);
  cone(-2.38,-1.21);
  cone(-1.94,-1.29);
  boards(2.71,-1.04,1.63,.94,8);
  blocks(4.14,-1.054,4);
  blocks(5.21,-.936,2);
  cone(5.33,-.98,.446);
  rebar(3.92,-.396,1.21);
  barricade(2.58,-.384);

  for (let i=bundles+2; i<points.length; i+=3) points[i] += siteStripZ;

  // Plywood windbreak and a rack of site supplies in the far corner.
  for(let i=0;i<3;i++) {
    const x=8.99+i*.756;
    box(oak,x,.84,-10.67,.747,1.68,.048);
    box(0x875333,x-.325,.85,-10.619,.068,1.7,.058);
    for(const y of [.11,1.46]) box(0x825635,x,y,-10.603,.743,.083,.074);
  }
  boards(9.17,-9.94,1.16,.89,5);
  barrel(10.57,-10.15,0x973b29);
  barrel(10.13,-9.88,0x606e36);
  barrel(10.54,-9.62,0xce9131);
  blocks(9.08,-8.89,3);
  barricade(9.26,-8.111);
  cone(10.47,-8.28);
  cone(10.1,-8.7);
  for (const shape of [cube,drum,taper]) shape.dispose();
  const g = new THREE.BufferGeometry();
  g.setIndex(indices);
  g.setAttribute("position",new THREE.Float32BufferAttribute(points,3));
  g.setAttribute("normal",new THREE.Float32BufferAttribute(normals,3));
  g.setAttribute("color",new THREE.Float32BufferAttribute(colors,3));
  g.setAttribute("uv",new THREE.Float32BufferAttribute(uvs,2));
  g.setAttribute("tungsten",new THREE.Float32BufferAttribute(tungsten,1));
  return g;
}

export default function SiteProps() {
  const geometry=useMemo(buildSite,[]);
  const period=useDrivingEnvironment(s=>s.period);
  const material=useMemo(()=>{
    const mat=new THREE.MeshLambertMaterial({map:barrierMaterials().concrete.map,vertexColors:true,color:0xffffff});
    const lamp={value:1};
    mat.onBeforeCompile=shader=>{
      shader.uniforms.lamp=lamp;
      shader.vertexShader="attribute float tungsten; varying float lightSpill;\n"+shader.vertexShader
        .replace("#include <begin_vertex>", "#include <begin_vertex>\nlightSpill=tungsten;");
      shader.fragmentShader="uniform float lamp; varying float lightSpill;\n"+shader.fragmentShader
        .replace("#include <opaque_fragment>", `
          outgoingLight += vColor.rgb * lightSpill * lamp * vec3(1.,.69,.4);
          #include <opaque_fragment>
        `);
    };
    return {mat,lamp};
  },[]);
  useEffect(()=>()=>{ geometry.dispose(); material.mat.dispose(); },[geometry,material]);
  useEffect(()=>{material.lamp.value={day:.23,dawn:.8,dusk:1.1,night:1.32}[period];},[period,material]);
  return <mesh name="roof-site-equipment" castShadow receiveShadow geometry={geometry} material={material.mat} />;
}
