// Batch the same wire frame into the trolley return and the playable aisle.
export function shoppingCart(
  part:(color:number,x:number,y:number,z:number,w:number,h:number,d:number)=>void,
  x:number,z:number,
){
  const red=0xb91e25,steel=0xa3a3a1,trim=0x646467,black=0x27272a;
  part(red,x,.55,z+.276,.385,.035,.036);
  for(const side of [-1,1]){
    const u=x+side*.168;
    part(steel,u,.112,z,.023,.021,.504);
    part(trim,u,.321,z+.238,.024,.45,.022);
    for(const v of [-.196,.202]) part(black,u,.055,z+v,.041,.098,.081);
    for(const y of [.24,.32,.396,.471]) part(steel,u,y,z,.011,.012,.461);
    for(let k=-3;k<=3;k++) part(steel,u,.353,z+k*.074,.009,.23,.009);
  }
  for(const y of [.24,.32,.396,.471]) part(steel,x,y,z+.225,.34,.011,.012);
  for(let k=-3;k<=3;k++) part(steel,x+k*.048,.353,z+.225,.009,.23,.009);
  for(const y of [.24,.32,.396,.471]) part(steel,x,y,z-.225,.34,.011,.012);
  part(red,x,.478,z-.225,.354,.022,.023);
}
