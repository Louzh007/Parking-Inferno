import * as THREE from "three";

// Bake tileable turbulence once. Three texture reads per pixel replace a
// multi-octave noise loop on the main view, both mirrors and surround camera.
export function turbulence() {
  const size = 256;
  const cells = Float32Array.from({length:size*size}, () => Math.random()-.5);
  const data = new Uint8Array(cells.length);
  function sample(x:number, y:number, n:number) {
    const i = Math.floor(x), j = Math.floor(y);
    const u = THREE.MathUtils.smoothstep(x-i,0,1), v = THREE.MathUtils.smoothstep(y-j,0,1);
    const k = (i+1)%n, a = j*size, b = (j+1)%n*size;
    return (1-v)*((1-u)*cells[a+i]+u*cells[a+k]) + v*((1-u)*cells[b+i]+u*cells[b+k]);
  }
  for (let y=0; y<size; y++) for (let x=0; x<size; x++) {
    let amp=.64, sum=.5;
    for (let n=4; n<=size; n*=2) {
      sum += amp*sample(x*n/size,y*n/size,n);
      amp *= .59;
    }
    data[y*size+x] = Math.min(255, Math.max(0, sum*255));
  }
  const texture = new THREE.DataTexture(data,size,size,THREE.RedFormat);
  texture.wrapS = texture.wrapT = THREE.RepeatWrapping;
  texture.magFilter = THREE.LinearFilter;
  texture.minFilter = THREE.LinearMipmapLinearFilter;
  texture.generateMipmaps = true;
  texture.needsUpdate = true;
  return texture;
}
