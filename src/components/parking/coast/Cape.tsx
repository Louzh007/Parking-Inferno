import { useEffect, useMemo } from "react";
import * as THREE from "three";
import CoastalGardens from "./CoastalGardens";
import { gardenBatch } from "./gardenBatch";
import { useDrivingEnvironment } from "../../../config/drivingEnvironment";

// One static mesh for the headland and village, one for lit panes and the beacon.
function headland() {
  let seed = 41527;
  const rand = () => (seed = seed * 16807 % 2147483647) / 2147483647;
  const pick = (values: number[]) => values[Math.floor(rand() * values.length)];
  const tau = Math.PI * 2;
  const batch = () => ({ p: [] as number[], n: [] as number[], c: [] as number[], surface: [] as number[], i: [] as number[] });
  const stone = batch(), lamps = batch();
  const box = new THREE.BoxGeometry();
  const gardens = gardenBatch();
  const { pine, bush } = gardens;
  // Shared chipped rock; keep duplicate triangle vertices coincident so cracks don't open.
  const crag = new THREE.IcosahedronGeometry(1,1);
  const points=crag.attributes.position;
  for (let i=0;i<points.count;i++) {
    const x=points.getX(i), y=points.getY(i), z=points.getZ(i);
    const bevel=(u: number)=>Math.sign(u)*Math.pow(Math.abs(u),.66);
    const ridge=1+.12*Math.sin(8*x+12*z+y)+.08*Math.sin(7*z-3*x-y*.6);
    points.setXYZ(i,bevel(x)*ridge+.13*y,bevel(y)+.11*Math.sin(8*x+4*z),bevel(z)*ridge);
  }
  crag.computeVertexNormals();
  const post = new THREE.CylinderGeometry(1,1,1,12);
  const tower = new THREE.CylinderGeometry(.65,1,1,24);
  const cone = new THREE.CylinderGeometry(.04,1,1,12);
  const pos = new THREE.Vector3(), size = new THREE.Vector3(), q = new THREE.Quaternion();
  const angles = new THREE.Euler(), matrix = new THREE.Matrix4(), normal = new THREE.Matrix3();
  const v = new THREE.Vector3(), color = new THREE.Color();
  function place(shape: THREE.BufferGeometry, tint: number, x:number,y:number,z:number,
    w:number,h:number,d:number, yaw=0, pitch=0, roll=0, light=0, rock=shape===crag, finish=0) {
    const b = light ? lamps : stone;
    const offset = b.p.length/3;
    q.setFromEuler(angles.set(pitch,yaw,roll,"YXZ"));
    matrix.compose(pos.set(x,y,z),q,size.set(w,h,d));
    normal.getNormalMatrix(matrix);
    color.setHex(tint).multiplyScalar(light || 1);
    const a = shape.attributes;
    for (let i=0;i<a.position.count;i++) {
      v.fromBufferAttribute(a.position,i).applyMatrix4(matrix);
      b.p.push(v.x,v.y,v.z);
      if (!light) b.surface.push(rock ? 1 : finish);
      v.fromBufferAttribute(a.normal,i).applyNormalMatrix(normal);
      b.n.push(v.x,v.y,v.z);
      const shade = light ? 1 : .86 + .24*a.position.getY(i) + rand()*.12;
      b.c.push(color.r*shade,color.g*shade,color.b*shade);
    }
    const indices = shape.index?.array;
    if (indices) for(const i of indices) b.i.push(offset+i);
    else for (let i=0;i<a.position.count;i++) b.i.push(offset+i);
  }

  const rocks = [0x716357,0x8d8174,0xae9580,0x675a52,0xa08670,0x665f5a];
  // Overlapping stone shoulders curve away from the promenade, falling into the bay.
  for (let i=0;i<=20;i++) {
    const t=i/20;
    const x=-18-13*t-1.3*Math.sin(7*t), z=-15-34*t;
    const top=2.15+1.75*t+.72*Math.sin(5*t)+rand()*.5;
    place(post,0x8d7766,x-4,top*.5-1,z,8,top+2,5,0,0,0,0,true);
    place(post,0x77854a,x-4,top-.1,z,8.1,.27,5.08);
    for (let j=0;j<4;j++) {
      const a=rand()*2-1;
      const rx=x+3.35+rand()*1.2-a*a, rz=z+a*3;
      place(crag,pick(rocks),rx,.11+rand()*.43,rz,.72+rand(),top*(.62+.29*rand()),.58+rand(),rand(),.13,rand()*.5-.25);
      place(crag,pick(rocks),rx+rand()*1.6,-.67,rz,.32+rand(),.22+rand(),.55+rand(),rand());
      bush(rx-1.7,top-.3,rz,.39+rand()*.45);
    }
    if (i<17) pine(x-1-rand()*4,top,z,.58+rand()*.71);
  }
  for (const [x,z,s] of [[-17,-29,1],[-21,-38,.66],[-19,-44,1.3],[-23,-52,.63],[-24,-57,.72]]) {
    for (let j=0;j<4;j++) place(crag,pick(rocks),x+rand()*2,-.96,z+rand(),s,s*(.54+rand()),s,rand(),.3);
  }

  // White tapered tower, vermilion daymark, gallery rail and Fresnel lantern.
  const lx=-24, lz=-49;
  place(post,0x83766e,lx-2,.86,lz,4.3,5.28,3.6,0,0,0,0,true);
  place(post,0x738448,lx-2,3.51,lz,4.35,.16,3.62);
  for (let j=0;j<28;j++){
    const a=j*.25;
    place(crag,pick(rocks),lx-2+Math.cos(a)*4.14,.17,lz+Math.sin(a)*3.63,1.5,2.4+rand()*1.33,1.7,rand(),.2);
  }
  const red=0xb73a32, iron=0x263340;
  const ring = (y:number,r:number,h:number,c:number) => place(post,c,lx,y,lz,r,h,r);
  ring(3.65,1.43,1.17,0xa79e8a);
  place(tower,0xfff9e5,lx,6.36,lz,.92,4.42,.92);
  ring(7.6,.702,.5,red);
  ring(8.57,.94,.21,iron);
  ring(8.78,.6,.22,0xfceadd);
  place(post,0xffdc82,lx,9.22,lz,.485,.73,.485,0,0,0,8);
  // Exterior lantern braces and subtle contrasting rings under the gallery.
  ring(4.24,.976,.15,0xbeb5a1);
  ring(8.35,.805,.17,0xcac6bb);
  ring(8.47,.876,.1,0xf8ecdd);
  for(let i=0;i<12;i++) {
    const a=tau*i/12;
    place(box,iron,lx+.84*Math.cos(a),8.85,lz+.84*Math.sin(a),.047,.48,.047);
    place(box,iron,lx+.814*Math.cos(a),9.08,lz+.814*Math.sin(a),.05,.05,.45,-a);
    place(box,iron,lx+.5*Math.cos(a),9.21,lz+.5*Math.sin(a),.052,.77,.052);
  }
  ring(9.61,.71,.14,iron);
  place(cone,red,lx,9.91,lz,.73,.52,.73);
  ring(10.34,.045,.64,iron);
  for (let i=0;i<3;i++) place(box,iron,lx,5.04+.87*i,lz+.87-.066*i,.19,.4,.05);

  function cottage(x:number,y:number,z:number,yaw:number) {
    const w=3.25+rand()*1.05, d=2.7+rand()*.67, floors=rand()<.28 ? 1 : 2;
    const h=floors*1.43+.23;
    const tile=pick([0x505964,0x665751,0x715047,0x53616b,0x454954]);
    const plaster=pick([0xdfceb0,0xc8bba5,0xaaa599,0xe7e1d4,0xb48970]);
    function part(c:number, dx:number, dy:number, dz:number, width:number, height:number, depth:number, pitch=0, light=0) {
      place(box,c,x+dx*Math.cos(yaw)+dz*Math.sin(yaw),y+dy,z-dx*Math.sin(yaw)+dz*Math.cos(yaw),
        width,height,depth,yaw,pitch,0,light,false,c===tile ? 2 : c===plaster ? 3 : 4);
    }
    part(0x796f62,0,-.45,0,w+.44,1.26,d+.4);
    part(plaster,0,h/2,0,w,h,d);
    part(0x634938,0,.29,0,w+.04,.27,d+.04);
    if (floors===2) part(0x664531,0,1.56,0,w+.055,.083,d+.055);
    // Shadow boards beneath the projecting tiled eaves.
    part(0x50392c,0,h-.12,0,w+.17,.15,d+.14);
    // Two sloping roof planes, stepped gable infill and ridge caps.
    for(let i=0;i<5;i++) part(plaster,0,h+i*.11,0,w,.11,d*(.85-i*.18));
    for(const sign of [-1,1]) {
      part(tile,0,h+.23,sign*d*.27,w+.49,.145,d*.65,sign*.36);
      part(tile,0,h-.096,sign*d*.565,w+.55,.14,.14);
      part(0x564538,sign*(w/2-.13),h/2,d/2,.115,h,.14);
    }
    part(tile,0,h+.61,0,w+.55,.17,.18);
    for(let row=0;row<floors;row++) {
      const wy=row*1.43+.91;
      for(let j=-1;j<=1;j++) {
        const wx=j*w*.283;
        const lit=rand()<.45;
        part(0x413735,wx,wy,d/2,.94,.81,.09);
        part(lit ? 0xffba67 : 0x526573,wx,wy,d/2+.05,.81,.67,.022,0,lit ? .44+rand()*.52 : 0);
        part(0x4b4038,wx,wy,d/2+.076,.042,.71,.035);
        part(0x493227,wx,wy+.15,d/2+.076,.82,.034,.035);
        part(0x604737,wx,wy-.42,d/2+.085,1.02,.06,.16);
        if(row===1) {
          part(0x49352b,wx,wy-.19,d/2+.235,.95,.047,.05);
          for(const side of [-1,1]) part(0x49352b,wx+side*.39,wy-.31,d/2+.235,.037,.29,.04);
        }
      }
      part(tile,0,wy+.53,d/2+.102,w+.08,.09,.45,.19);
    }
  }
  for (let side=0;side<3;side++) {
    const angle=[Math.PI*.5,-Math.PI*.5,Math.PI][side];
    const point = (s:number,r:number) => [s*Math.cos(angle)-r*Math.sin(angle),-s*Math.sin(angle)-r*Math.cos(angle)];
    // Only the street frontage needs solid roofs and corners. The hillside is on the backdrop.
    for (let i=-2;i<=2;i++) {
      const [x,z]=point(i*6,18.2);
      place(box,0x817968,x,-.31,z,6.12,.58,6.08,angle);
      if (rand()<.76) cottage(x,0,z,angle);
      const [tx,tz]=point(i*6+2.54,17.85);
      pine(tx,0,tz,1.02+rand()*.66);
    }
  }
  // Rock garden and pines soften the transition between the path and the headland.
  for (let i=0; i<42; i++) {
    const x=-18.8+rand()*5.4,z=-16.2-rand()*2.15;
    place(crag,pick(rocks),x,.07,z,.58+rand(),.52+rand()*1.74,.59+rand(),rand()*tau);
    bush(x,.22,z,.54+rand()*.64);
  }
  for (let i=0;i<9;i++) pine(-18+rand()*3,.55,-16.05-rand()*2,1.13+rand()*.65);
  for(let i=0;i<185;i++) {
    const side=i%3, r=12.7+rand()*2.4, along=rand()*27-14;
    const x=side===2 ? along : side===0 ? -r : r, z=side===2 ? r : along;
    if(z < -11.5) continue;
    const size=.21+.52*rand();
    bush(x,0,z,size);
  }
  // A low garden wall and staggered hedgerow break up the base of the painted hillside.
  for (let side=0;side<3;side++) {
    const point = (along:number,r:number) => side===2 ? [along,r] : [side===0 ? -r : r,along];
    const [cx,cz] = point(5,22.4);
    place(box,0x79736c,cx,.39,cz,side===2 ? 43 : .32,.9,side===2 ? .32 : 38);
    for (let j=0;j<37;j++) {
      const [x,z] = point(-13+j+rand()*.4,23.6+rand()*1.4);
      const size=.72+rand()*.55;
      bush(x,0,z,size*1.25);
      if(j%5===1) pine(x,.18,z,.95+rand()*.52);
    }
  }
  for (const g of [box,crag,post,tower,cone]) g.dispose();
  function mesh(b: ReturnType<typeof batch>) {
    const g = new THREE.BufferGeometry();
    g.setAttribute("position",new THREE.Float32BufferAttribute(b.p,3));
    g.setAttribute("normal",new THREE.Float32BufferAttribute(b.n,3));
    g.setAttribute("color",new THREE.Float32BufferAttribute(b.c,3));
    if (b.surface.length) g.setAttribute("surface", new THREE.Uint8BufferAttribute(b.surface,1));
    g.setIndex(b.i);
    return g;
  }
  return { main:mesh(stone), lights:mesh(lamps), plants:gardens.geometry() };
}

// Bake tiled fissures, sediment beds and grain once. Mipmapped R8, 85 KiB including all levels.
function strataMap() {
  const size=256;
  const pixels=new Uint8Array(size*size);
  let seed=306;
  const rand=()=> (seed=seed*16807%2147483647)/2147483647;
  const octaves=[4,8,16,32,64,128].map(n=>{
    const grid=Float32Array.from({length:n*n},rand);
    const sample=(x:number,y:number)=>grid[(x&(n-1))+n*(y&(n-1))];
    return (u:number,v:number)=>{
      const x=u*n, y=v*n, ix=Math.floor(x), iy=Math.floor(y);
      const a=x-ix, b=y-iy;
      const lower=sample(ix,iy)*(1-a)+sample(ix+1,iy)*a;
      const upper=sample(ix,iy+1)*(1-a)+sample(ix+1,iy+1)*a;
      return lower*(1-b)+upper*b;
    };
  });
  const [warp,vein,cut,rough,bed,dust]=octaves;
  for(let i=0;i<pixels.length;i++) {
    const u=(i%size)/size, v=Math.floor(i/size)/size;
    const x=u+.085*warp(v,u)+.022*rough(u,v);
    const y=v+.033*warp(u,v)+.007*rough(u,v);
    const joint=Math.abs(vein(x*2,y)-.5);
    const crack=Math.abs(cut(x,y)-.53);
    const height=60*warp(u,v)+62*cut(x,y)+46*rough(x,y)+48*bed(u,y)+31*dust(u,v)+41*rand();
    const shade=height-89*Math.max(0,1-joint*13)-53*Math.max(0,1-crack*25);
    pixels[i]=THREE.MathUtils.clamp(shade,10,255);
  }
  const map=new THREE.DataTexture(pixels,size,size,THREE.RedFormat);
  map.wrapS=map.wrapT=THREE.RepeatWrapping;
  map.magFilter=THREE.LinearFilter;
  map.minFilter=THREE.LinearMipmapLinearFilter;
  map.generateMipmaps=true;
  map.needsUpdate=true;
  return map;
}

function cliffMaterial() {
  const map=strataMap();
  const material=new THREE.MeshLambertMaterial({vertexColors:true});
  material.onBeforeCompile=shader=>{
    shader.uniforms.strataMap={value:map};
    shader.vertexShader="attribute float surface; varying vec4 cliffPoint; varying vec3 weights;\n"+shader.vertexShader
      .replace("#include <fog_vertex>", `
        #include <fog_vertex>
        #ifdef USE_FOG
          vFogDepth *= .82;
        #endif
      `)
      .replace("#include <begin_vertex>",`
        #include <begin_vertex>
        cliffPoint=vec4((modelMatrix*vec4(position,1.)).xyz,surface);
        vec3 axes=normal*normal;
        weights=axes*axes;
      `);
    shader.fragmentShader="uniform sampler2D strataMap; varying vec4 cliffPoint; varying vec3 weights;\n"+shader.fragmentShader
      .replace("#include <color_fragment>",`
        #include <color_fragment>
        // Project along the facade axis of each cottage. The village sits
        // on three orthogonal streets and each roof slopes away from its ridge.
        if (cliffPoint.w>1.5) {
          vec3 p = cliffPoint.xyz;
          vec2 wall = vec2(abs(p.x)>abs(p.z) ? p.z : p.x, p.y);
          if (cliffPoint.w<2.5) {
            float span = abs(p.x)>abs(p.z) ? p.x : p.z;
            vec2 tile = vec2(wall.x*5.6,span*4.7);
            vec2 aa = fwidth(tile);
            float rib = .5+.5*cos(tile.x*6.283185);
            float seam = smoothstep(.0,.18,fract(tile.y));
            vec2 strength = 1.-smoothstep(vec2(.15),vec2(.56),aa);
            diffuseColor.rgb *= 1.+.75*(rib-.5)*strength.x + .43*(seam-.91)*strength.y;
          } else if (cliffPoint.w<3.5) {
            float patina = texture2D(strataMap,wall*.42).r;
            float wash = smoothstep(.0,.65,p.y);
            diffuseColor.rgb *= (.87+.26*patina)*mix(.6,1.,wash);
          } else {
            float grain = texture2D(strataMap,wall*vec2(.29,1.65)).r;
            diffuseColor.rgb *= .73+.52*grain;
          }
        } else if (cliffPoint.w>.5) {
          // A shared geological projection crosses boulder seams and stays fixed during orbit.
          vec3 p=cliffPoint.xyz*.217;
          p.y+=.13*p.z-.07*p.x;
          vec3 faces=vec3(texture2D(strataMap,p.zy).r,texture2D(strataMap,p.xz).r,texture2D(strataMap,p.xy).r);
          float grain=dot(weights,faces)/max(.001,dot(weights,vec3(1.)));
          float dry=smoothstep(-.79,-.37,cliffPoint.y+.32*(grain-.5));
          diffuseColor.rgb*=mix(vec3(.36,.45,.50),vec3(1.),dry)*(.16+1.82*grain);
        }
      `);
  };
  return {material,map};
}

export default function Cape() {
  const {main,lights,plants}=useMemo(headland,[]);
  const {material,map}=useMemo(cliffMaterial,[]);
  const period=useDrivingEnvironment(s=>s.period);
  const glow={dawn:.65,day:.13,dusk:1.25,night:2.1}[period];
  useEffect(()=>()=>{ main.dispose(); lights.dispose(); plants.dispose(); material.dispose(); map.dispose(); },[main,lights,plants,material,map]);
  return <>
    <CoastalGardens geometry={plants} />
    <mesh geometry={main} material={material} />
    <mesh geometry={lights}><meshBasicMaterial vertexColors color={[glow,glow,glow]} /></mesh>
  </>;
}
