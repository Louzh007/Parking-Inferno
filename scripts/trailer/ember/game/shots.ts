import {shot as original} from '../../shots'
type Shot=ReturnType<typeof original>
const {sin,cos,PI:P,min,max}=Math
const smooth=(u:number)=>u*u*(3-2*u)

export function shot(t:number,l:number):Shot{
 if(l===7){
   if(t<2){
     const u=t/2, r=smooth(min(1,t/1.06)), x=3.97,z=9.13-.88*r
     const m=max(0,t-1.25)
     return {x,z,yaw:P/2,distance:r*.88,stop:t>.64,flight:7.837+.78*(t-1.26),
       eye:[9.69-.92*u,3.22-2.14*u+4.51*m,6.49+2.45*u+4.6*m],
       target:[1.53+.48*r,.35,10.57-1.89*u-6.6*m],roll:-.075+.12*u,fov:35+7*u+6*m}
   }
   if(t<4){
     const u=(t-2)/2
     return {x:4,z:8.25,yaw:P/2,distance:0,flight:13,eye:[-3.43-.22*u,10.8-4.7*(1-(1-u)**3)-.7*u,-30],
       target:[-3.68,0,-30],roll:.125*(1-u)**2,fov:33}
   }
   if(t<31){
     const u=(t-30.5)*2,z=12-11.8*u
     return {x:-.53,z,yaw:P/2,distance:-z,flight:13,eye:[-1.8+u,1.1,z+4.4],target:[0,.6,z-3.5],roll:-.08+.19*u,fov:43}
   }
   const a=(t-31)/5.5,u=smooth(a),s=original(30+(t-31)*4.4/4.5,7)
   const b=P*(.145+.39*u),r=7.6-3.88*u
   return {...s,flight:14,event:t,eye:[s.x+r*sin(b),2.82+5.84*u,s.z+r*cos(b)],
     target:[s.x-.72*(1-u),.2*(1-u),s.z+1.69*(1-u)-.15],fov:34-11.7*u,roll:.064*(1-a)}
 }
 if(l===1){
   if(t>=28){
      const u=(t-28)*2,x=1.34+4.45*u,z=5.85
      return {x,z,yaw:0,distance:x,eye:[x-3.32,1.8-u*.79,z+.36],target:[x+2,.6,z],fov:41}
   }
   const d=(t-9)*5.1,rad=2.72,angle=min(P/2,max(0,(d-9.4)/rad))
   const x=4.4-min(9.4,d)-rad*sin(angle),z=-5.85+rad*(1-cos(angle))+max(0,d-9.4-rad*P/2)
   const a=angle*.65-.18+(t-9)*.094
   return {x,z,yaw:P+angle,distance:d,steer:.47*sin(angle*2),eye:[x+4.23*cos(a),1.52+.76*angle,z-4.23*sin(a)],target:[x-.83*cos(angle),.59,z+sin(angle)*.96],roll:-.09*sin(2*angle),fov:35+3.24*angle}
 }
 if(l===2){
   const u=(t-13.5)/1.25,x=-5+9*u,z=-6.71
   return {x,z,yaw:0,distance:x,eye:[x-7+3.63*u,6.57-3.94*u,1.75-5.76*u],target:[x+.82,.49,-8.34],roll:.096-.146*u,fov:33+8*u}
 }
 if(l===3){
   if(t>=29){
      const u=(t-29)*2,x=-5+8*u,z=5.21
      return {x,z,yaw:0,event:2,distance:x,eye:[x+1,8-u*4,z+2],target:[x,.16,z],roll:u*.56,fov:38}
   }
   const u=(t-16)/1.75,x=-7.6+13.95*u,z=6.72
   return {x,z,yaw:0,event:1+u*1.8,distance:x,eye:[x-4.4+u,3.76-2.85*u,z-6.8+6.1*u],target:[x+1.2,.47,z],roll:.122-.18*u,fov:33+12*u}
 }
 if(l===4){
   if(t>=28.5)return original(13+(t-28.5)*1.95,4)
   const u=(t-12)/1.5,x=5.98-11.76*u,z=6.52
   return {x,z,yaw:P,distance:-x,eye:[x+4.02,1.59-.66*u,z+1.07-1.38*u],target:[x-1.32,.31,z],fov:36,roll:.074-.15*u}
 }
 if(l===5){
   const u=(t-29.5)*2
   return {x:-8.42,z:0,yaw:0,event:3.4+u*1.2,distance:0,stop:true,eye:[-14+u*3.7,5.6-u*1.2,-4.6],target:[-6.39,.82,-.32+.84*u],roll:.091-.184*u,fov:33}
 }
 if(t>=30){
   const u=(t-30)*2,x=1.7+6*u,z=7
   return {x,z,yaw:-.6+.58*u,distance:x,y:1.36-1.36*u*u,eye:[x-2.8,2.55,z+3.7],target:[x,1.10,z],fov:39,roll:.27-.36*u}
 }
 const u=(t-22)/1.5,x=-5.33+11.07*u,z=6.52-.67*sin(P*u)
 return {x,z,yaw:.62*sin(2*P*u),distance:x,steer:-.28*sin(2*P*u),eye:[x-4.84+4.6*u,.61+.13*u,z+3.17+1.13*u],target:[x+.77,.78,z],fov:38+6*u,roll:-.07+.143*u}
}
