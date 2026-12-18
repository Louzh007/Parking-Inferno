import * as THREE from "three";

function stream(seed: number) {
  return () => (seed = seed*16807 % 2147483647) / 2147483647;
}

// Four repeating elevations, each six bays wide and four floors high. Channels
// store masonry, sky reflection and interior light for one filtered lookup.
let atlas: HTMLCanvasElement | undefined;
export function districtAtlas() {
  if (atlas) return new THREE.CanvasTexture(atlas);
  const canvas = document.createElement("canvas");
  canvas.width = canvas.height = 768;
  const c = canvas.getContext("2d")!;
  const rand = stream(394);
  function rect(x: number,y: number,w: number,h: number,r: number,g=0,b=0) {
    c.fillStyle = `rgb(${r},${g},${b})`;
    c.fillRect(x,y,w,h);
  }
  for (let style=0;style<4;style++) {
    for (let i=0;i<24;i++) {
      c.setTransform(1,0,0,1,384*(style%2)+64*(i%6),384*(style>>1)+96*Math.floor(i/6));
      rect(0,0,64,96,174+rand()*18);
      if (style===0 || style===2) {
        for (let y=0;y<96;y+=6) for (let x=y%12 ? -8 : 0;x<64;x+=16) {
          rect(Math.max(x,0),y,Math.min(x+15,64)-Math.max(x,0),5,119+rand()*51);
        }
      } else {
        rect(0,0,64,3,92);
        rect(0,90,64,5,219);
        rect(0,95,64,1,66);
        if (style===3) {
          rect(0,0,6,96,120);
          rect(1,0,3,96,242);
        }
      }
      const x=[15,10,6,13][style], y=16, w=64-2*x, h=[58,50,54,55][style];
      const reflection=32+rand()*94, glow=rand()<.36 ? 52+rand()*195 : 0;
      rect(x-4,y-5,w+8,h+10,73);
      rect(x-3,y-5,w+6,4,237);
      rect(x-2,y-2,w+4,h+5,24);
      for (let j=0;j<h;j+=2) {
        const shade=Math.min(1,.24+j*.095)*(1-j/h*.44);
        rect(x,y+j,w,2,9,reflection*shade,glow*shade);
      }
      // Drawn blinds and curtains break up large lit panes.
      if (rand()<.6) rect(x,y,w,6+rand()*27,51,reflection*.3,glow*.32);
      if (rand()<.6) rect(x,y,5+rand()*10,h,41,18,glow*.5);
      for(let j=0;j<5;j++) rect(x+rand()*(w-8),y+h,7,-rand()*12,16,10,glow*.07);
      const panes=style===2 ? 4 : 2;
      for(let k=1;k<panes;k++) rect(x+w*k/panes-1,y,2,h,24);
      rect(x,y+h*.33,w,2,24);
      rect(x-5,y+h+3,w+10,4,236);
      rect(x-5,y+h+7,w+10,4,76);
    }
  }
  atlas=canvas;
  return new THREE.CanvasTexture(canvas);
}

export function districtBlocks(radius: number) {
  const rand = stream(211);
  const matrices: THREE.Matrix4[] = [], materials: number[] = [];
  const color = new THREE.Color();
  const walls = [0x995f49,0xc2afa0,0x8a827a,0xaba38f];
  const iron = 0x514c47, stone = 0xaca290;
  for (let side=0;side<4;side++) {
    const turn = new THREE.Matrix4().makeRotationY(side*Math.PI/2);
    for (let row=0;row<2;row++) {
      const distance=radius+16+row*10;
      let cursor=-distance+2;
      while(cursor<distance-3) {
        const w=4+rand()*4, d=3.5+rand()*2;
        const x=cursor+w/2, z=distance+rand()*1.5;
        const style=Math.floor(rand()*4);
        const floors=row ? 5+Math.floor(rand()**2*9) : 3+Math.floor(rand()*4);
        const h=floors*1.43;
        function box(width:number,height:number,depth:number,y:number,tint:number,dx=0,dz=0,tile=-1) {
          const centre=new THREE.Vector3(x+dx,y+height/2,z+dz).applyMatrix4(turn);
          const size=side%2 ? [depth,height,width] as const : [width,height,depth] as const;
          matrices.push(new THREE.Matrix4().makeScale(...size).setPosition(centre));
          color.setHex(tint);
          materials.push(color.r,color.g,color.b,tile);
        }
        const wall=walls[style];
        box(w,h,d,0,wall,0,0,style);
        box(w+.16,.13,d+.16,h,stone);
        box(w+.05,.12,d+.05,h+.13,iron);
        if (!row && style!==2) {
          // Downpipes, vertical piers and a projecting string course.
          for (const sign of [-1,1]) {
            box(.16,h,d+.18,0,wall,sign*(w/2-.08));
            box(.049,h,.05,0,iron,sign*(w/2-.2),-d/2-.028);
          }
          box(w+.08,.086,d+.19,h-1.43,stone);
        }
        const setback = (rand()-.5)*w*.52, top=h+.25;
        const penthouse=rand()<.36 ? 1.43 : .48+rand()*.46;
        box(w*.42,penthouse,d*.46,top,wall,setback,0,penthouse===1.43 ? style : -1);
        box(w*.42+.09,.08,d*.46+.09,top+penthouse,iron,setback);
        if(rand()<.53) {
          const mast=top+penthouse+.08;
          box(.045,1.45,.045,mast,iron,setback);
          for (let k=0;k<3;k++) box(.84-k*.14,.035,.035,mast+.88+k*.21,iron,setback);
        }
        if(rand()<.65) {
          const chimney=w*(setback>0 ? -.35 : .35);
          for(let j=0;j<2;j++) {
            const height=.73+rand()*.84;
            box(.3,height,.35,top,0x815448,chimney,j*.54);
            box(.38,.11,.43,top+height,iron,chimney,j*.54);
          }
        }
        cursor+=w+.48+rand()*(row ? 1.7 : 2.2);
      }
    }
  }
  const geometry = new THREE.BoxGeometry();
  geometry.setAttribute("facade",new THREE.InstancedBufferAttribute(new Float32Array(materials),4));
  return { matrices, geometry };
}

export const facadeVertex = /* glsl */ `
  attribute vec4 facade;
  varying vec3 world, masonry, glass;
  varying vec2 grid, tile;
  uniform vec3 sun, sunlight, fill, horizon;
  void main() {
    world=(instanceMatrix*vec4(position,1.)).xyz;
    vec3 size=vec3(instanceMatrix[0].x,instanceMatrix[1].y,instanceMatrix[2].z);
    float width=abs(normal.z)*size.x+abs(normal.x)*size.z;
    float seed=fract(float(gl_InstanceID)*.618034);
    vec2 count=round(vec2(width/(facade.w==2. ? 1.4 : .96),size.y/1.43));
    grid=(uv*count+floor(vec2(seed*6.,fract(seed*9.)*4.)))/vec2(6.,4.);
    tile=vec2(mod(facade.w,2.),1.-floor(facade.w*.5));
    if(facade.w<0. || abs(normal.y)>.5) tile.x=-1.;
    float key=max(0.,dot(normal,sun));
    masonry=facade.rgb*(fill*(.83+.33*seed+.32*normal.y)+sunlight*key);
    glass=horizon*(.055+.11*uv.y+.035*key);
    gl_Position=projectionMatrix*viewMatrix*vec4(world,1.);
  }
`;

export const facadeFragment = /* glsl */ `
  varying vec3 world, masonry, glass;
  varying vec2 grid, tile;
  uniform vec3 haze;
  uniform float lights, visibility;
  uniform sampler2D facades;
  void main() {
    vec3 col=masonry;
    if(tile.x>=0.) {
      // Offset by whole bays only, preserving the continuous masonry courses.
      float level=floor(grid.y*4.);
      float shift=floor(fract(level*(.3183+.092*level))*6.);
      vec2 p=(tile+fract(grid+vec2(shift/6.,0.)))*.5;
      vec3 tex=textureGrad(facades,p,dFdx(grid)*.5,dFdy(grid)*.5).rgb;
      vec3 lamp=tile.y<.5 && tile.x<.5 ? vec3(.62,.78,1.) : vec3(1.,.58,.24);
      col=masonry*tex.r+glass*tex.g+lamp*tex.b*lights*.91;
    }
    col*=.53+.47*smoothstep(.2,7.,world.y);
    float fog=smoothstep(14.,visibility*1.04,length(world-cameraPosition));
    gl_FragColor=vec4(mix(col,haze,fog*.92),1.);
    #include <tonemapping_fragment>
    #include <colorspace_fragment>
  }
`;
