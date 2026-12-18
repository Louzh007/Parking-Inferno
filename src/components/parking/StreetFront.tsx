import { useLayoutEffect, useMemo } from "react";
import * as THREE from "three";
import { getLighting, useDrivingEnvironment } from "../../config/drivingEnvironment";

function randomStream() {
  let s = 58431;
  return () => (s = s * 16807 % 2147483647) / 2147483647;
}

// Six shop bays, a sidewalk tile and a cutout for branches. Draw the atlas once
// rather than evaluating the brick, glazing and corrosion patterns on every frame.
let atlasCanvas: HTMLCanvasElement | undefined;
function streetAtlas() {
  const tex = new THREE.CanvasTexture(atlasCanvas ??= paintStreet());
  tex.colorSpace = THREE.SRGBColorSpace;
  tex.anisotropy = 4;
  return tex;
}
function paintStreet() {
  const random = randomStream();
  const canvas = document.createElement("canvas");
  canvas.width = 1536;
  canvas.height = 1536;
  const c = canvas.getContext("2d")!;
  function rect(x: number, y: number, w: number, h: number, paint: string | CanvasGradient) {
    c.fillStyle = paint;
    c.fillRect(x, y, w, h);
  }
  function shade(x: number, y: number, w: number, h: number, strength: number) {
    const grad = c.createLinearGradient(x,y,x,y+h);
    grad.addColorStop(0, `rgba(10,8,5,${strength})`);
    grad.addColorStop(1, "rgba(10,8,5,0)");
    rect(x,y,w,h,grad);
  }
  function window(x: number, y: number, w: number, h: number, warm: boolean) {
    rect(x-3,y-4,w+6,h+8,"#332f2c");
    const glass = c.createLinearGradient(x,y,x,y+h);
    glass.addColorStop(0, warm ? "#564332" : "#2a292a");
    glass.addColorStop(.4, warm ? "#ba9666" : "#454344");
    glass.addColorStop(1, "#292622");
    rect(x,y,w,h,glass);
    for (let k=0;k<14;k++) {
      const height = random()*h*.36;
      rect(x+random()*(w-14),y+h-height,6+random()*8,height,"#1e1d1c99");
    }
    if (warm) rect(x+14,y+h*.24,w*.52,3,"#efd8a3");
    for (let j=1;j<Math.ceil(w/52);j++)
      rect(x+j*w/Math.ceil(w/52),y,3,h,"#242122");
    rect(x,y+h*.29,w,3,"#211f1e");
    rect(x-5,y+h+4,w+10,4,"#9a9083");
    shade(x,y,w,h*.23,.72);
    shade(x-4,y+h+8,w+9,10,.62);
  }
  for (let i=0;i<7;i++) {
    c.save();
    c.translate((i%2)*768, Math.floor(i/2)*384);
    c.beginPath(); c.rect(0,0,768,384); c.clip();
    const shop = i%2===1;
    rect(0,0,768,384,["#a59987","#928375","#767269","#887462","#afaa9e","#786456","#908b82"][i]);
    if (shop || i===2) {
      for (let y=0;y<384;y+=8) for (let x=y%16?-11:0;x<768;x+=22) {
        const t = random()*35;
        rect(x,y,21,7,`rgb(${(shop?101:80)+t},${(shop?59:77)+t},${(shop?44:73)+t})`);
      }
    }
    if (i===6) {
      for(let j=0;j<=768;j+=96) rect(j,0,2,384,"#544b41");
      for(let j=0;j<=384;j+=96) rect(0,j,768,2,"#544b41");
      shade(0,0,768,80,.73);
    } else {
      for(let j=0;j<3;j++) window(50+j*246,36,164,77,random()<.14);
      if (shop) {
        window(60,193,318,147,i===1);
        window(393,193,78,180,false);
        window(528,193,181,128,i===5);
        rect(459,290,4,27,"#ada084");
        shade(40,161,690,98,.77);
      } else {
        const door = i===0?210:110;
        rect(door-5,207,262,178,"#292721");
        for(let y=209;y<384;y+=6) {
          rect(door,y,252,5,i===4?"#67564b":"#606262");
          rect(door,y,252,1,"#99958c");
        }
        shade(door,207,256,52,.88);
        rect(558,240,88,151,"#393730");
        rect(563,245,78,143,"#5d5951");
        rect(624,311,7,14,"#262624");
        rect(49,236,4,148,"#48433f");
        rect(40,259,25,24,"#60574d");
        rect(51,263,3,3,"#b0a17b");
        rect(door+269,252,36,19,"#9b4d3b");
        rect(door+272,255,30,3,"#c8c0a6");
      }
      rect(0,136,768,6,"#4a4841");
      shade(0,142,768,32,.51);
      shade(0,0,768,39,.66);
      shade(0,384,768,-75,.62);
      for(let j=0;j<340;j++) {
        const x = random()*768;
        const y = j%3===0?0:j%3===1?142:384;
        shade(x,y,random()*12+1,random()*(y===384?-85:105),random()*.3);
      }
    }
    // Weather patches at three spatial scales keep broad areas from reading flat.
    for (let j=0;j<2900;j++) {
      const x=random()*768, y=random()*384, r=.6+random()**6*28;
      const stain=c.createRadialGradient(x,y,0,x,y,r);
      stain.addColorStop(0,j%3?"#20150927":"#eee7cc1f");
      stain.addColorStop(1,"#30282000");
      rect(x-r,y-r,2*r,2*r,stain);
    }
    c.restore();
  }
  // Foliage clusters. A translucent silhouette remains between the leaf tips.
  for (let j=0;j<120;j++) {
    const a=random()*Math.PI*2, r=Math.sqrt(random())*136;
    const x=960+Math.cos(a)*r, y=1344+Math.sin(a)*r;
    for (let k=0;k<130;k++){
      const angle=random()*Math.PI*2, len=random()*42;
      const green=(1-(y-1152)/384)*45+random()*46+31;
      rect(x+Math.cos(angle)*len,y+Math.sin(angle)*len,3+random()*4,3+random()*4,
        `rgb(${green*.82},${green},${green*.47})`);
    }
  }
  return canvas;
}

type Point = [number,number,number];
function streetGeometry(radius: number) {
  const positions: number[] = [], colors: number[] = [], data: number[] = [], indices: number[] = [];
  const random=randomStream();
  const color = new THREE.Color();
  // Coordinates along, above, and away from the fence, rotated as one street.
  for (let side=0;side<4;side++) {
    const cos = Math.cos(side*Math.PI/2), sin = Math.sin(side*Math.PI/2);
    function quad(corners: Point[], tint: string, tile=-1, emit=0, shading=1) {
      const start = positions.length/3;
      color.set(tint).multiplyScalar(shading);
      corners.forEach(([x,y,z],i)=>{
        positions.push(cos*x-sin*(radius+z),y,-sin*x-cos*(radius+z));
        colors.push(color.r,color.g,color.b);
        data.push(i===1||i===2?1:0,i<2?0:1,tile,emit);
      });
      indices.push(start,start+1,start+2,start,start+2,start+3);
    }
    function plane(x:number,y:number,z:number,w:number,d:number,tint:string,tile=-1) {
      const a=x-w/2,b=x+w/2,e=z-d/2,f=z+d/2;
      quad([[a,y,e],[b,y,e],[b,y,f],[a,y,f]],tint,tile);
    }
    function box(x:number,y:number,z:number,w:number,h:number,d:number,tint:string,emit=0) {
      const a=x-w/2,b=x+w/2,e=z-d/2,f=z+d/2,t=y+h;
      quad([[a,y,e],[b,y,e],[b,t,e],[a,t,e]],tint,-1,emit);
      quad([[a,y,f],[b,y,f],[b,t,f],[a,t,f]],tint,-1,emit,.78);
      for(const u of [a,b]) quad([[u,y,e],[u,y,f],[u,t,f],[u,t,e]],tint,-1,emit,.64);
      quad([[a,t,e],[b,t,e],[b,t,f],[a,t,f]],tint,-1,emit,1.36);
    }
    function tree(x:number,z:number) {
      const h=1.45+random()*.35;
      box(x,.095,z,.47,.025,.48,"#3e372c");
      box(x,.12,z,.079,h,.078,"#514735");
      for(let j=0;j<10;j++) {
        const a=j*2.4, dx=.47*Math.cos(a), dz=.47*Math.sin(a), top=h+random()*.85;
        const size=.57+random()*.36;
        quad([[x-.025,h*.65,z],[x+.025,h*.65,z],[x+dx+.013,top,z+dz],[x+dx-.012,top,z+dz]],"#433828");
        const u=Math.cos(a+1)*size,v=Math.sin(a+1)*size;
        quad([[x+dx-u,top-.49,z+dz-v],[x+dx+u,top-.49,z+dz+v],
          [x+dx+u,top+.8,z+dz+v],[x+dx-u,top+.8,z+dz-v]],"#ffffff",7,0,.6+random()*.56);
      }
    }
    const n=Math.max(1,Math.round(radius/3.25)), span=2*radius/n;
    function bay(x:number,width:number,tile:number,corner=false) {
      const shop=tile%2===1, left=x-width/2,right=x+width/2;
      const h=corner ? 4.05 : 3.75+random()*.82;
      if(!corner) box(x,0,8.51,width,h,4.5,"#68645b");
      const zinc = shop?"#655444":"#746f64";
      quad([[left,.09,6.24],[right,.09,6.24],[right,h,6.24],[left,h,6.24]],"#ffffff",tile);
      box(x,h,6.59,width,.1,.98,zinc);
      box(x,h*.625,6.2,width,.073,.16,"#484945");
      box(left+.06,.1,6.2,.12,h-.1,.16,zinc);
      box(right-.18,.1,6.13,.047,h-.1,.061,"#4b463f");
      for(let i=0;i<4;i++) box(right-.18,.32+i*.91,6.13,.077,.032,.081,"#78756a");
      if(shop) {
        const awning=tile===1?"#344937":tile===3?"#68402f":"#363c3e";
        quad([[left+.26,h*.53,5.78],[right-.26,h*.53,5.78],
          [right-.26,h*.59,6.24],[left+.26,h*.59,6.24]],awning);
        box(x,h*.53-.096,5.78,width-.52,.096,.052,awning);
      } else {
        const lamp=x+width*((tile===0?336:236)/768-.5);
        box(lamp,h*.47,6.16,width*.35,.12,.21,"#575149");
        box(lamp,h*.512,6.16,.21,.079,.15,"#373633");
        box(lamp,h*.513,6.075,.134,.05,.03,"#fff2d7",12);
        for(const sign of [-1,1]) box(lamp+sign*width*.185,.1,5.99,.066,.48,.066,"#c39439");
      }
      box(x,.013,5.71,width,.078,1.42,"#74695b");
      plane(x,.094,5.71,width,1.42,"#ffffff",6);
      box(x,.02,5.05,width,.091,.117,"#a79d89");
      if(!corner && random()<.55) {
        box(right-.74,.1,5.87,.73,.51,.45,"#36483e");
        box(right-.74,.61,5.87,.77,.064,.49,"#2c3233");
        box(right-.74,.38,5.635,.23,.09,.031,"#a99980");
      }
      if(!corner && random()<.44) tree(left+.82,5.5);
      if(!corner && random()<.74) box(right-.99,h,7.62,1.05,.38,.79,"#534e48");
    }
    for(let i=0;i<n;i++) {
      const tile=(i*5+side*2)%6;
      bay(-radius+span*(i+.5),span,tile);
      plane(-radius+span*(i+.5),.095,.46,span,.6,"#a8a397",6);
      box(-radius+span*(i+.5),.01,.46,span,.081,.6,"#897e6c");
    }
    for (const sign of [-1,1]) {
      bay(sign*(radius+9.36),6.24,(side+3)%6,true);
      if(sign === -1) {
        box(-radius-.38,.01,.46,.76,.083,.6,"#837a68");
        box(-radius-.51,.01,.08,.5,.083,.16,"#837a68");
      }
      for (const offset of [-.39,5.65]) {
        const x=sign*(radius+offset);
        for (let j=0;j<13;j++) plane(x,.019,.94+j*.324,.81,.104,"#b2b0a7");
        plane(x+sign*(offset>0?.59:-.59),.017,2.87,.073,4.08,"#aaa89e");
      }
      const post=sign*(radius-.46);
      box(post,.1,5.27,.057,2.2,.058,"#4b4945");
      box(post,1.82,5.21,.155,.442,.127,"#242321");
      box(post,2.142,5.133,.074,.071,.032,side%2?"#ce3420":"#41976d",3);
    }
    box(-radius-9.37,0,9.37,6.22,4.05,6.22,"#6d6254");
    box(-radius-5.62,0,5.62,1.24,.09,1.24,"#837a68");
    tree(-radius-5.58,5.58);
    // Low planting beds between the lamp posts, using the existing foliage tile.
    if (radius >= 8) {
      for (const ratio of [-.88, -.36, .46]) {
        const centre = ratio * radius, length = Math.min(2.45, radius * .22);
        box(centre,.096,.44,length,.12,.54,"#6a6256");
        plane(centre,.218,.44,length-.08,.43,"#352e22");
        for (let j=0; j<8; j++) {
          const x = centre + (j-3.5) * length / 8;
          const height = .58 + .13 * Math.sin(3.8 * j + side + ratio);
          for (const skew of [-.22, .22]) {
            const z = .44;
            quad([[x-.32,.1,z-skew],[x+.32,.1,z+skew],
              [x+.32,height+.2,z+skew],[x-.32,height+.2,z-skew]], "#e3d295",7,0,1.35);
          }
        }
      }
    }
    for(let x=-radius+1.7;x<radius-1.2;x+=2.3) plane(x,.016,2.89,1.1,.037,"#ae9469");
  }
  const geometry=new THREE.BufferGeometry();
  geometry.setAttribute("position",new THREE.Float32BufferAttribute(positions,3));
  geometry.setAttribute("color",new THREE.Float32BufferAttribute(colors,3));
  geometry.setAttribute("detail",new THREE.Float32BufferAttribute(data,4));
  geometry.setIndex(indices);
  return geometry;
}

const vertexShader = /* glsl */ `
  attribute vec3 color;
  attribute vec4 detail;
  varying vec4 coords;
  varying vec3 tint, world;
  void main(){
    coords=detail;
    tint=color;
    world=position;
    gl_Position=projectionMatrix*modelViewMatrix*vec4(position,1.);
  }
`;
const fragmentShader = /* glsl */ `
  varying vec4 coords;
  varying vec3 tint, world;
  uniform sampler2D atlas;
  uniform vec3 haze, daylight;
  uniform float lights, visibility;
  void main() {
    vec2 uv=coords.xy;
    float tile=floor(coords.z+.5);
    vec3 albedo=tint;
    float intensity=0.;
    if(tile>=0.) {
      vec2 p=vec2(uv.x,1.-uv.y);
      if(tile>6.5) p.x*=.5;
      vec2 offset=vec2(mod(tile,2.),floor(tile*.5));
      vec2 tex=(offset+mix(vec2(.01,.02),vec2(.99,.98),p))*vec2(.5,.25);
      vec4 sampleCol=texture2D(atlas,vec2(tex.x,1.-tex.y));
      if (sampleCol.a<.47) discard;
      albedo*=sampleCol.rgb;
      if (tile<6.5) {
        float centre=tile==0.?.4375:.3073;
        vec2 d=uv-vec2(centre,.5);
        float light=exp(-5.*length(d*vec2(2.3,1.3)));
        if(tile==6.) intensity=.81*light;
        else if(mod(tile,2.)<.5) intensity=light*2.2;
        else intensity=.49*exp(-4.*length((uv-vec2(.3,.28))*vec2(1.7,1.)));
      }
    }
    vec3 col=albedo*(daylight+vec3(1.,.59,.27)*intensity*lights*2.2);
    col+=albedo*coords.w*(coords.w>5.?lights:1.);
    float fog=smoothstep(14.,visibility*1.15,length(world-cameraPosition));
    gl_FragColor=vec4(mix(col,haze,fog*.84),1.);
    #include <tonemapping_fragment>
    #include <colorspace_fragment>
  }
`;

export default function StreetFront({ radius }: { radius: number }) {
  const weather=useDrivingEnvironment();
  const geometry=useMemo(()=>streetGeometry(radius),[radius]);
  const uniforms=useMemo(()=>({
    atlas:{value:streetAtlas()},haze:{value:new THREE.Color()},daylight:{value:new THREE.Color()},
    lights:{value:0},visibility:{value:0},
  }),[]);
  useLayoutEffect(()=>{
    const light=getLighting(weather);
    uniforms.haze.value.set(light.haze);
    uniforms.daylight.value.set(light.fill).multiplyScalar(light.ambient*.44)
      .add(new THREE.Color(light.key).multiplyScalar(light.power*.07));
    uniforms.lights.value=light.windows;
    uniforms.visibility.value=light.distance;
  },[uniforms,weather]);
  useLayoutEffect(()=>()=>uniforms.atlas.value.dispose(),[uniforms]);
  useLayoutEffect(()=>()=>geometry.dispose(),[geometry]);
  return <mesh geometry={geometry} name="industrial-street">
    <shaderMaterial uniforms={uniforms} side={THREE.DoubleSide} vertexShader={vertexShader}
      fragmentShader={fragmentShader} />
  </mesh>;
}
