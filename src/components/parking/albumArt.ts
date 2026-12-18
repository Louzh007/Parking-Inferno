const covers = new Map<boolean, HTMLCanvasElement>();

/** The two cockpit covers are painted lazily and reused across level changes. */
export function createAlbumArt(classic: boolean): HTMLCanvasElement {
  const cached = covers.get(classic);
  if (cached) return cached;
  const canvas = document.createElement("canvas");
  canvas.width = canvas.height = 300;
  const c = canvas.getContext("2d")!;
  let seed = classic ? 3291 : 423;
  const rand = () => (seed = (seed * 16807) % 2147483647) / 2147483647;
  const sky = classic ? ["#041631", "#096673", "#7cdacc", "#ffc889"]
    : ["#191447", "#6840aa", "#fb6986", "#ffba75"];
  const glow = classic ? "#ffbb44" : "#ff6073";
  const neon = classic ? "#5bffbc" : "#56d9ff";
  const gradient = (y: number, end: number, colors: string[]) => {
    const g = c.createLinearGradient(0, y, 0, end);
    colors.forEach((color, i) => g.addColorStop(i / (colors.length - 1), color));
    return g;
  };
  const horizon = 201;
  const sunX = classic ? 129 : 169;
  c.fillStyle = gradient(0, horizon, sky);
  c.fillRect(0, 0, 300, horizon);
  const halo = c.createRadialGradient(sunX, 112, 36, sunX, 112, 132);
  halo.addColorStop(0, "#ffba71de");
  halo.addColorStop(1, "#ff617300");
  c.fillStyle = halo;
  c.fillRect(0, 0, 300, horizon);
  c.fillStyle = gradient(57, 164, ["#fffdde", "#ffd592", glow]);
  c.beginPath();
  c.arc(sunX, 110, 53, 0, 2 * Math.PI);
  c.fill();
  for (let i = 0; i < 100; i++) {
    const x = rand() * 300, y = rand() * 148;
    c.fillStyle = i % 2 ? "#fff3e244" : "#392a7520";
    c.fillRect(x, y, rand() * y * .6, rand() * 1.8);
  }

  // Layer ridges and buildings, leaving an opening in front of the sun.
  for (let layer = 0; layer < 3; layer++) {
    const tint = classic ? ["#427782", "#154955", "#092937"] : ["#96518a", "#493b86", "#221951"];
    c.fillStyle = tint[layer];
    c.beginPath();
    c.moveTo(0, horizon);
    for (let x = 0; x <= 300; x += 3) {
      const y = 145 - Math.abs(x - sunX) * .32 + layer * 18;
      c.lineTo(x, y + 9 * Math.sin(x / 17 + layer * 9) + 4 * Math.sin(x / 6) + rand() * 4);
    }
    c.lineTo(300, horizon);
    c.fill();
    for (let x = -3; x < 300;) {
      const w = 6 + Math.floor(rand() * 9) + layer * 4;
      const h = 7 + rand() * 20 + Math.abs(x - sunX) * (.08 + rand() * .7);
      const y = horizon - Math.floor(h);
      const light = rand() < .5 ? glow : neon;
      c.fillStyle = [tint[1], tint[2], "#080e27"][layer];
      c.fillRect(x, y, w, h);
      c.fillRect(x + 2, y - 4, w * .54, 5);
      if (h > 70) c.fillRect(x + 5, y - 21, 1.4, 18);
      c.fillStyle = light;
      if (h > 70) c.fillRect(x + 4.5, y - 21, 2.5, 2.5);
      c.fillRect(x < sunX ? x+w-1 : x, y, 1, h * .7);
      for (let row = y + 4; row < horizon; row += 5) {
        if (rand() > .35) continue;
        c.fillStyle = rand() < .3 ? "#ffcc93" : light;
        c.fillRect(x + 2, row, rand() * (w - 4), 1.5);
      }
      x += w + 1 + rand() * 6;
    }
  }
  // Copy thin strips of skyline into the water, rippling the reflection.
  for (let i = 0; i < 300 - horizon; i++) {
    const dx = (rand() - .5) * (4 + i * .27);
    c.drawImage(canvas, 0, horizon - 1 - i, 300, 1, dx - 16, horizon + i, 332, 1);
  }
  c.fillStyle = gradient(horizon, 300, ["#080f2933", "#050a24eb"]);
  c.fillRect(0, horizon, 300, 300 - horizon);
  for (let i = 0; i < 300; i++) {
    const y = rand() * 98;
    const dx = (rand() - .5) * (18 + y * .85);
    c.fillStyle = i % 3 ? glow : "#ffe3b5";
    c.globalAlpha = .9 - y * .007;
    c.fillRect(sunX + dx - 6, horizon + y, 3 + rand() * 16, 1.5);
  }
  c.globalAlpha = 1;
  covers.set(classic, canvas);
  return canvas;
}
