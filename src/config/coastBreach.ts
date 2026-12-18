// World coordinates shared by the shot, sea shader and rig. The parking lot
// ends at z=-14.55, leaving an open stretch of sea in front of the whale.
export const WHALE_X = -5.7;
export const WHALE_Z = -46;
export const SEA_HEIGHT = -.82;
export const BREACH_SECONDS = 5.6;
export const TAKEOFF = 1.12;
// The snout breaks the surface first. The shoulder impact drives the main wash.
export const NOSE_ENTRY = 2.88;
export const LANDING = 3;
export const TAIL_ENTRY = 3.4;
export const WAKE_X = -3.05;
export const SPLASH_X = 2.55;
export const NOSE_X = 5.16;
export const TAIL_X = -.18;

export const APEX = 2.35;
export const FORWARD_SPEED = 3.8;

function ease(time: number, start: number, end: number) {
  const u = Math.max(0, Math.min(1, (time-start)/(end-start)));
  return u*u*(3-2*u);
}

// The final kick travels from the lumbar spine to the flukes. On descent
// the shoulders tip first, the back arches, then the tail follows through.
// All angles are local to the preceding joint, not rotations of the whole animal.
function flex(t: number) {
  return -.24*ease(t,1.19,1.62)
    + .38*ease(t,1.62,1.99)
    - .46*ease(t,1.99,2.4)
    + .51*ease(t,2.4,3.11)
    - .49*ease(t,3.11,3.67);
}

export function breachPose(seconds: number) {
  const dt = seconds - APEX;
  const contact = Math.max(0, seconds - LANDING);
  // Water resistance builds up as the shoulders submerge.
  const drag = contact*contact/(.36+contact);
  return {
    x: FORWARD_SPEED*(dt-.58*drag), y: 2.28 - 3.36*dt*dt + 2.45*drag,
    pitch: .36 - .76*dt - .24*ease(seconds,2.13,2.86) + .17*ease(seconds,3,3.49),
    roll: .28 - 1.01*ease(seconds,1.63,2.96) + .47*ease(seconds,2.96,3.75),
    back: flex(seconds),
    tail: flex(seconds-.15)*.91,
    flukes: flex(seconds-.31)*1.36,
    stroke: ease(seconds,1.08,3.65),
  };
}
