import { deckEdge, perimeter, refugeHalfLength, refuges, runwayHalfWidth } from "../../../config/carrierLayout";
import { useEffect, useMemo } from "react";
import { useFrame } from "@react-three/fiber";
import * as THREE from "three";
import { useDrivingEnvironment } from "../../../config/drivingEnvironment";
import { applyParkingAsphaltUVs, getParkingAsphaltMaterial, updateParkingRain } from "../parkingAsphalt";

function deckSkin() {
  const base = getParkingAsphaltMaterial();
  const mat = base.clone();
  mat.name="carrier-nonskid";
  mat.metalness=.15;
  mat.roughness=.79;
  mat.onBeforeCompile=(shader,renderer)=>{
    base.onBeforeCompile(shader,renderer);
    shader.fragmentShader=shader.fragmentShader.replace("#include <color_fragment>", `
      #include <color_fragment>
      vec2 p = vParkingWorldXZ;
      vec2 halfPixel = max(fwidth(p)*.65, vec2(.002));
      vec2 grid = abs(fract(p/vec2(2.6,4.8)+.5)-.5)*vec2(2.6,4.8);
      vec2 seam = 1.-smoothstep(vec2(.0),halfPixel+.009,grid);
      float scuff = parkingShoreNoise*.42 + parkingWeather.r*.58;
      vec3 steel = mix(vec3(.067,.072,.084), vec3(.168,.165,.151), scuff);
      steel *= .48+.93*clamp(diffuseColor.g*5.,0.,1.);
      steel *= 1.0-.27*max(seam.x,seam.y);
      float ax=abs(p.x);
      float skid = abs(ax-.48-.09*sin(p.y*.78));
      steel *= 1.-.4*(1.-smoothstep(.038,.114,skid))*smoothstep(.3,.56,scuff);
      float lane=${runwayHalfWidth.toFixed(3)};
      float dash=1.-smoothstep(.54,.58+halfPixel.y,abs(mod(p.y,2.)-1.));
      float yellow=(1.-smoothstep(.068,.084+halfPixel.x,abs(ax-lane)))*dash;
      float white=(1.-smoothstep(.047,.065+halfPixel.x,ax))*step(.6,mod(p.y,3.6));
      float threshold=step(40.,abs(p.y))*step(.45,ax)*step(ax,lane-.28);
      white=max(white,threshold*step(.55,fract(2.*ax))*step(mod(p.y+2.,10.),1.5));
      vec2 pad=p-vec2(13.,18.);
      white=max(white,1.-smoothstep(.055,.076+halfPixel.y,abs(length(pad)-3.7)));
      // A blue hatched shoulder with twin outboard chevrons at each refuge.
      float dz=${refuges.map(z => 'abs(p.y-('+z.toFixed(3)+'))').reduce((a,b)=>'min('+a+','+b+')')};
      float outer=${deckEdge.toFixed(3)};
      float edge=max(max(lane+.13-ax,ax-outer+.12),dz-${(refugeHalfLength-.12).toFixed(3)});
      float pocket=1.-smoothstep(0.,halfPixel.x+halfPixel.y,edge);
      float hatch=1.-smoothstep(.058,.069+halfPixel.x+halfPixel.y,abs(mod(p.y+ax*.69,.58)-.29));
      float frame=1.-smoothstep(.06,.079+halfPixel.x+halfPixel.y,abs(edge));
      float cyan=max(frame,pocket*(.25+.38*hatch));
      steel=mix(steel,vec3(.018,.46,.72),cyan*(.8+.2*scuff));
      float arrow=ax+.78*dz;
      float chevrons=min(abs(arrow-4.17),abs(arrow-4.6));
      white=max(white,pocket*step(dz,.54)*(1.-smoothstep(.095,.122+halfPixel.x,chevrons)));
      float paint=max(white,yellow);
      vec3 ink=mix(vec3(.84,.81,.72),vec3(1.,.51,.035),yellow);
      steel=mix(steel,ink,paint*clamp(.47+.88*scuff-.42*parkingWeather.a,0.,.97));
      // Recessed tie-downs with recessed crossbars. Fade below one pixel.
      vec2 stud=(fract((p+.17)/1.44)-.5)*1.44;
      float r=length(stud);
      float aa=max(halfPixel.x,halfPixel.y);
      float fade=1.-smoothstep(.015,.064,aa);
      float rim=(1.-smoothstep(.004,.009+aa,abs(r-.052)))*fade;
      float pit=1.-smoothstep(.033,.046+aa,r);
      float crossbar=step(min(abs(stud.x),abs(stud.y)),.005);
      steel=mix(steel,vec3(.38),.62*rim);
      steel=mix(steel,vec3(.012+.14*crossbar),pit*fade);
      steel *= (.8+.32*scuff) * (1.-.26*parkingWeather.a);
      diffuseColor.rgb=steel*(1.-.35*rain);
    `);
  };
  mat.customProgramCacheKey=()=>"carrier-steel-v3";
  return mat;
}

export default function Deck(){
  const surface=useMemo(()=>{
    const rim=new THREE.Shape(perimeter.map(([x,z])=>new THREE.Vector2(x,-z)));
    const geometry=applyParkingAsphaltUVs(new THREE.ShapeGeometry(rim).rotateX(-Math.PI/2));
    return {geometry,material:deckSkin()};
  },[]);
  const rain=useDrivingEnvironment(s=>s.rain);
  useFrame(({clock})=>updateParkingRain(rain,clock.elapsedTime),-1);
  useEffect(()=>()=>{surface.geometry.dispose();surface.material.dispose();},[surface]);
  return <mesh {...surface} receiveShadow />;
}
