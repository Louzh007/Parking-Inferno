import { useEffect, useMemo } from "react";
import { useFrame } from "@react-three/fiber";
import * as THREE from "three";
import { useDrivingEnvironment } from "../../../config/drivingEnvironment";
import { trees } from "./treeLayout";

// Both windblown clusters and loose petals reuse the same six-sided, notched silhouette.
function scatter() {
  let seed=69863;
  const random=()=> (seed=seed*16807%2147483647)/2147483647;
  const angle=()=>random()*Math.PI*2;
  const xyz:number[]=[], colors:number[]=[], indices:number[]=[];
  const outline=[[0,-1],[.71,.35],[.35,1],[0,.76],[-.38,1],[-.74,.21]];
  for(const [x,z] of trees) {
    for(let i=0;i<510;i++){
      const a=angle(), r=.14+random()**2*4.15;
      const cx=x+r*Math.cos(a)+.45, cz=z+r*Math.sin(a)+.5;
      if(Math.abs(cx)>11.4 || cz > 11.4 || cz < -14.36) continue;
      const yaw=angle(), size=.009+random()*.012;
      const tint=new THREE.Color(i%3 ? "#ffccd7" : "#ed94ad").multiplyScalar(.65+random()*.65);
      const start=xyz.length/3;
      for(const [u,v] of outline) {
        xyz.push(cx+size*(Math.cos(yaw)*u-Math.sin(yaw)*v),.006,
          cz+size*(Math.sin(yaw)*u+Math.cos(yaw)*v));
        colors.push(tint.r,tint.g,tint.b);
      }
      for(let j=1;j<5;j++) indices.push(start,start+j+1,start+j);
    }
  }
  const ground=new THREE.BufferGeometry();
  ground.setAttribute("position",new THREE.Float32BufferAttribute(xyz,3));
  ground.setAttribute("color",new THREE.Float32BufferAttribute(colors,3));
  ground.setIndex(indices);
  ground.computeVertexNormals();
  const seeds=[];
  for(const [x,z] of trees) {
    for(let i=0;i<35;i++) seeds.push(x+random()*2-1,random(),z+random()*2-1);
  }
  return {ground, seeds:new Float32Array(seeds)};
}

export default function Petals(){
  const rain=useDrivingEnvironment(s=>s.rain);
  const night=useDrivingEnvironment(s=>s.period==="night");
  const {ground,seeds}=useMemo(scatter,[]);
  const uniforms=useMemo(()=>({time:{value:0},brightness:{value:1}}),[]);
  useEffect(()=>()=>ground.dispose(),[ground]);
  useFrame(({clock})=>{
    uniforms.time.value=clock.elapsedTime;
    uniforms.brightness.value=night ? .32 : rain ? .57 : 1;
  });
  return <>
    <mesh geometry={ground} receiveShadow>
      <meshLambertMaterial vertexColors side={THREE.DoubleSide} />
    </mesh>
    <points frustumCulled={false}>
      <bufferGeometry><bufferAttribute attach="attributes-position" args={[seeds,3]}/></bufferGeometry>
      <shaderMaterial uniforms={uniforms} transparent depthWrite={false}
        vertexShader={`
          uniform float time;
          varying float phase, fade;
          void main(){
            float f=fract(position.y+time*(.114+.044*fract(43.*position.y)));
            phase=time*2.3+position.y*413.;
            vec3 p=position;
            p.x+=2.6*f+.49*sin(phase*.65);
            p.z+=2.9*f+.56*cos(phase*.72);
            p.y=(1.-f)*3.15+.086*sin(phase);
            vec4 view=modelViewMatrix*vec4(p,1.);
            fade=smoothstep(.04,.25,f)*(1.-smoothstep(.84,1.,f))*smoothstep(1.1,2.3,-view.z);
            gl_PointSize=clamp((42.+28.*fract(position.y*17.))/max(1.,-view.z),1.,22.);
            gl_Position=projectionMatrix*view;
          }`}
        fragmentShader={`
          uniform float brightness;
          varying float phase,fade;
          void main(){
            float c=cos(phase),s=sin(phase);
            vec2 p=mat2(c,s,-s,c)*(gl_PointCoord-.5);
            p.x/=.32+.44*abs(sin(.82*phase));
            float alpha=1.-smoothstep(.23,.48,length(p));
            gl_FragColor=vec4(vec3(1.,.58,.72)*brightness,alpha*fade*.88);
          }`} />
    </points>
  </>;
}
