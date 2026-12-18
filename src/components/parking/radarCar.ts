// The same local 78 × 168 outline is used on the launcher and in the live view.
// Cache the curves so steering and light updates only change the moving parts.
const paths = new Map<string, Path2D>();
function curve(data: string) {
  let path = paths.get(data);
  if (!path) {
    path = new Path2D(data);
    paths.set(data, path);
  }
  return path;
}

export function drawRadarCar(c: CanvasRenderingContext2D, steering: number, reverse: boolean) {
  const fill = (path: string, paint: CanvasGradient | string) => {
    c.fillStyle = paint;
    c.fill(curve(path));
  };
  const stroke = (path: string, paint: string, width: number) => {
    c.strokeStyle = paint;
    c.lineWidth = width;
    c.stroke(curve(path));
  };

  c.save();
  c.lineJoin = "round";
  c.lineCap = "round";
  for (const side of [-1, 1]) {
    c.save();
    c.translate(side * 32, -49);
    c.rotate(-steering);
    fill("M-5 -11 Q-5 -13 -3 -13 H3 Q5 -13 5 -11 V11 Q5 13 3 13 H-3 Q-5 13 -5 11Z", "#080d16");
    c.restore();
  }

  const body = "M0 -84 C16 -84 31 -80 35 -68 Q39 -56 37 -34 L37 26 Q39 44 38 62 C37 78 33 84 0 84 C-33 84 -37 78 -38 62 Q-39 44 -37 26 L-37 -34 Q-39 -56 -35 -68 C-31 -80 -16 -84 0 -84Z";
  const paint = c.createLinearGradient(-38, 0, 38, 0);
  paint.addColorStop(0, "#8092aa");
  paint.addColorStop(.06, "#f5fcff");
  paint.addColorStop(.16, "#dae8f5");
  paint.addColorStop(.32, "#ffffff");
  paint.addColorStop(.72, "#e9f0f6");
  paint.addColorStop(.86, "#fff");
  paint.addColorStop(.95, "#acbccd");
  paint.addColorStop(1, "#516077");
  fill(body, paint);

  const glass = c.createLinearGradient(-29, -48, 29, 60);
  glass.addColorStop(0, "#657b96");
  glass.addColorStop(.24, "#25334a");
  glass.addColorStop(.26, "#142339");
  glass.addColorStop(.56, "#091323");
  glass.addColorStop(.77, "#293c55");
  glass.addColorStop(1, "#09111f");
  fill("M-31 -36 Q-30 -48 0 -48 Q30 -48 31 -36 Q31 -31 26 -12 L25 29 Q26 40 28 52 Q29 62 0 63 Q-29 62 -28 52 Q-26 40 -25 29 L-26 -12 Q-31 -31 -31 -36Z", glass);
  stroke("M-23 -14 Q0 -20 23 -14 M-23 31 Q0 36 23 31", "#080f1c", 2);
  stroke("M-23 -11 Q0 -17 23 -11 L22 28", "#41546e", 1);
  stroke("M-25 54 Q0 62 25 54", "#41546e", 1);
  fill("M-10 -48 Q0 -51 10 -48 L7 -43 H-7Z", "#142030");
  fill("M-3 -77 H3 L2 -73 H-2Z", "#8b9daf");

  for (const side of [-1, 1]) {
    c.save();
    c.scale(side, 1);
    // Hood creases, swept headlights, side glazing and mirror caps.
    stroke("M18 -70 Q25 -62 25 -46 M7 -79 Q20 -78 24 -75", "#94a8bc", 1);
    fill("M18 -75 Q31 -77 34 -60 Q24 -65 18 -75Z", "#384961");
    stroke("M22 -73 Q29 -71 31 -64", "#fff", 3);
    fill("M33 -29 Q26 -9 28 23 L32 43 Q36 35 35 11 L35 -17Z", "#19283c");
    stroke("M34 4 H29 M34 28 L30 25", "#08111c", 2);
    stroke("M35 -16 L35 24", "#697e96", 1);
    fill("M32 -28 Q46 -27 46 -20 Q44 -16 33 -20Z", "#0a1422");
    fill("M35 -28 Q45 -28 46 -21 L36 -23Z", "#f5fcff");
    stroke("M27 50 Q34 60 32 70 L21 74", "#a1b3c7", 1.3);
    c.restore();
  }
  // The narrow red bridge remains illuminated between the reverse lamps.
  const tail = "M-34 69 Q-32 78 -22 78 Q0 80 22 78 Q32 78 34 69";
  stroke(tail, "#541529", 5);
  stroke(tail, "#ff343c", 3);
  stroke("M-31 72 Q-28 76 -19 76 M31 72 Q28 76 19 76",
    reverse ? "#ffffff" : "#ff604b", reverse ? 4 : 2);
  c.restore();
}
