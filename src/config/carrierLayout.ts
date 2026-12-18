import type { Zone } from "./drivingChallenges";

// World coordinates, 1 unit = 2 m. The only through route runs towards -Z.
export const runwayHalfWidth = 3.1;
export const jetOffset = 7.5;
export const jetRows = [12, 4.5, -3, -10.5, -18] as const;
export const refuges = jetRows.slice(1).map((z,i) => (z + jetRows[i])/2);
export const parkingZ = -30;
export const bayWidth = 1.16;
export const bayX = runwayHalfWidth + bayWidth/2;
export const deckEdge = 5.1;
const curb = runwayHalfWidth + bayWidth + .03;

// Trace the inside face of each shoulder around the blue refuges. Both the
// steelwork and the collision rectangles come from these same corners.
export const refugeHalfLength = 2.25;
export const railWidth = .2;
const halfRail = railWidth/2;
type Corner = readonly [x: number, z: number];
function shoulder(side: number) {
  const lane = side*(runwayHalfWidth+halfRail);
  const outer = side*(deckEdge+halfRail);
  const row = side*(curb+halfRail);
  const end = refugeHalfLength+halfRail;
  const path: Corner[] = [[outer,54-halfRail], [outer,21+halfRail]];
  if (side > 0) {
    // Leave the whole starting apron open to the runway.
    path.push([9-halfRail,21+halfRail], [9-halfRail,15-halfRail], [lane,15-halfRail]);
  } else {
    path.push([lane,21+halfRail]);
  }
  for (const z of refuges) {
    path.push([lane,z+end], [outer,z+end], [outer,z-end], [lane,z-end]);
  }
  path.push([lane,-20-halfRail], [row,-20-halfRail],
    [row,-40+halfRail], [outer,-40+halfRail], [outer,-74+halfRail]);
  return path;
}

export const railPath = [...shoulder(1), ...shoulder(-1).reverse()];
export const deckStops: Zone[] = railPath.map(([x,z],i) => {
  const [nextX,nextZ] = railPath[(i+1)%railPath.length];
  return [Math.min(x,nextX)-halfRail,Math.max(x,nextX)+halfRail,
    Math.min(z,nextZ)-halfRail,Math.max(z,nextZ)+halfRail];
});

export const freight = [
  [-5.04,-3.34,16.15,17.62], [-5.04,-3.34,18.56,20.05],
] as const;
export const towers = [[-6.88, 15.8], [11.7, 9], [-6.94,-24], [6.94,-33.8], [9.7,27], [-6.94,23]] as const;

export const parkedAircraftZones = jetRows.flatMap(z => {
  const spans: Zone[] = [];
  for (const [inner, depth] of [[3.15,.27],[4.35,.5]]) {
    spans.push([inner,jetOffset,z-depth,z+depth],[-jetOffset,-inner,z-depth,z+depth]);
  }
  return spans;
});
export const carrierBarriers = [
  ...deckStops, ...freight, ...parkedAircraftZones,
  ...towers.map(([x,z])=>[x-.27,x+.27,z-.27,z+.27] as const),
] as const;

export const perimeter = [
  [-7,-76],[-11,-66],[-11,-46],[-16,-40],[-16,-22],[-19,-21],[-19,20],
  [-13,24],[-13,39],[-9,56],[8,56],[11,43],[11,26],[18,24],[18,12],
  [12.4,10],[12.4,-22],[11,-25],[11,-58],[7,-76],
] as const;
