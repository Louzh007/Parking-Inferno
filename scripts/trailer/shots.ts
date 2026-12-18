type V=[number,number,number]
type Shot={x:number,z:number,yaw:number,eye:V,target:V,fov:number,distance:number,y?:number,pitch?:number,roll?:number,flight?:number,event?:number,steer?:number,stop?:boolean,reverse?:boolean}
const P=Math.PI
export function shot(t:number,l:number):Shot{
 if(l===2){
   const x=-1.03,z=-9.24,u=t/1.5
   const base={x,z,yaw:P/4,distance:0}
   if(t<1.5)return {...base,eye:[-3.55+.96*u,1.16-.48*u,-5.45-.98*u],target:[x,.47,z],fov:28-3*u}
   const v=(t-1.5)/2.5
   return {...base,eye:[-10.5+8*v,.85+1.2*v,-24-3*v],target:[-8.7+6.6*v,1.67-.8*v,-46],fov:24+2*v}
 }
 if(l===1){
   const u=(t-10)/2,x=5.7-11.6*u,z=-5.85
   return {x,z,yaw:P,distance:-x,eye:[x-3.5+1.6*u,.32+.62*u,z+.6+1.1*u],target:[x-.4,.35,z],roll:.036-.077*u,fov:29+6*u}
 }
 if(l===4){
   const u=t>=28?(t-28)*2:(t-12)/2,z=6.53,x=5-10*u
   const base={x,z,yaw:P,distance:-x}
   if(t>=28)return {...base,eye:[x-2,.18,z-1.04],target:[x-.7,.26,z],fov:22+14*u}
   if(t<13)return {...base,eye:[x+3.1-u,.54+.4*u,z-1.42+1.6*u],target:[x-.48,.35,z],fov:26+7*u}
   return {...base,eye:[x+.04,.58,z+.19],target:[x-1,.49,z+.16-.45*(u-.5)],fov:62-10*u}
 }
 if(l===3){
   const u=t>=28?(t-28.5)*2:(t-14)/3,x=-7+14*u,z=6.82
   const base={x,z,yaw:0,distance:x,event:1.38+3.72*u}
   if(t>=28)return {...base,event:2,eye:[x-1.91,.21,z+.99],target:[x-.34,.28,z],fov:32+11*u}
   if(t<15.5)return {...base,eye:[x+3.5-4*u,.26+.52*u,z+1.46+2*u],target:[x+.28,.42,z],fov:24+18*u,roll:.035-.1*u}
   return {...base,eye:[x-3.15,.64+.51*u,z+.55-1.6*u],target:[x+1.1,.29,z],fov:39+4*u}
 }
 if(l===5){
   const u=(t-17)/3,x=-9.62+1.44*(1-(1-u)**3),z=0
   const base={x,z,yaw:0,distance:x,event:1.7+3.33*u,stop:u>.46}
   if(t<18.5)return {...base,eye:[-21+19*u,11-12*u,9+5*u],target:[-2-6*u,1,0],fov:42-8*u,roll:.07-.16*u}
   return {...base,eye:[x-3.04+1.16*u,.82+.54*u,-1.38+.89*u],target:[-6.57,.4,.24],fov:39+4*u}
 }
 if(l===6){
   const u=t>=29?(t-29)*2:(t-20)/4,x=-7.8+15.6*u,z=7.4-1*Math.sin(P*u)
   const mid=(u-.734)/.216, air=Math.max(0,1-mid*mid)
   const base={x,z,y:air*1.4,yaw:.52*Math.sin(2*P*u),steer:-.26*Math.sin(2*P*u),distance:x,pitch:-mid*air*.34}
   if(t>=29)return {...base,eye:[x-1.9,2.85,z+.65],target:[x,.3,z],fov:35,roll:u*.22}
   if(t<22)return {...base,eye:[x+3.65-6.4*u,.19+.36*u,z+1.69+2.82*u],target:[x,.66,z],fov:34-7*u,roll:-.04+.15*u}
   return {...base,eye:[x-2.4+4.5*(u-.5),.28+.2*air,z+3.12],target:[x+.16,.61+air*1.09,z],fov:35-3*air,roll:.062-.12*(u-.5)}
 }
 if(t<28){
   const u=(t-24)/4,flight=6.32+3.24*u,x=4.04,z=8.25
   const base={x,z,yaw:P/2,distance:0,flight}
   if(t<25.5)return {...base,eye:[-32+55*u,10-12*u,32-52*u],target:[0,1,2-14*u],fov:39+12*u,roll:.084-.23*u}
   if(t<26.5)return {...base,eye:[5.6-1.8*(u-.375),.59+.41*u,5.32],target:[2.46,.69,10.7-2.65*(u-.375)],fov:45}
   const jet=42-10*(flight-6)**2
   return {...base,eye:[-4.3+3*u,3.8,jet+10+4*u],target:[0,1+Math.max(0,-jet-47)**2*.004,jet-1],fov:32+9*u,roll:.18*(u-.65)}
 }
 if(t<30){
   const u=(t-29.5)*2,z=-12-u*8
   return {x:-.75,z,yaw:P/2,distance:-z,eye:[-1.46,.28,z+2.3],target:[-.55,.36,z-2],fov:31+6*u}
 }
 if(t>=36){
   const u=(t-36)/4
   return {x:-3.68,z:-29.66,yaw:P/2,distance:0,stop:true,eye:[55+23*u,22+12*u,-58-8*u],target:[0,4+5*u,-14],fov:39+5*u}
 }
 // Two tangent arcs at the rear axle. Ease steering through the change of lock.
 const u=Math.min(1,(t-30)/4.4), a=(t-30)/6
 const v=u-Math.sin(4*P*u)*.72/(4*P)
 const lock=1.12,r=1.48,turn=lock*(1-Math.abs(2*v-1))
 const yaw=P/2-turn
 const axleX=-3.68+r*(v<.5?1-2*Math.cos(lock)+Math.cos(turn):1-Math.cos(turn))
 const axleZ=-29.06-r*(v<.5?2*Math.sin(lock)-Math.sin(turn):Math.sin(turn))
 const x=axleX+.60*Math.sin(turn),z=axleZ-.60*Math.cos(turn)
 const base={x,z,yaw,distance:-2*r*lock*v,steer:.68*Math.tanh(24*(v-.5))*Math.min(1,(1-u)*10),reverse:u<1,stop:u>=1}
 return {...base,eye:[x+4.72-3.92*a,4.8+2.6*a,z+1.8-4.25*a],target:[x-.46*(1-v),.11,z+.97*(1-v)-.16],fov:39-12*a,roll:.047*(1-a)}
}
