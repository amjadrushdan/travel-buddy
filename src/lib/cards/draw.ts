// Draws the photo cards (Polaroid styles) on a canvas, in the browser. Sizes are in output
// pixels: 1080 wide, for Instagram posts (4:5) and stories (9:16).

export type CardStyle = "print" | "day" | "stack";

export const CARD_SIZE: Record<CardStyle, { w: number; h: number }> = {
  print: { w: 1080, h: 1350 },
  day: { w: 1080, h: 1920 },
  stack: { w: 1080, h: 1920 },
};

export type Shot = { img: HTMLImageElement; caption: string };

export type CardInput =
  | { style: "print"; shot: Shot | null; date: string; footer: string }
  | { style: "day"; title: string; shots: Shot[]; footer: string }
  | { style: "stack"; shots: Shot[]; caption: string; name: string; stamp: [string, string] };

type Ctx = CanvasRenderingContext2D;

/** Draw `img` to fill the box, cropping the overflow (like object-fit: cover). */
function cover(ctx: Ctx, img: HTMLImageElement, x: number, y: number, w: number, h: number) {
  const s = Math.max(w / img.naturalWidth, h / img.naturalHeight);
  const sw = w / s;
  const sh = h / s;
  ctx.drawImage(img, (img.naturalWidth - sw) / 2, (img.naturalHeight - sh) / 2, sw, sh, x, y, w, h);
}

/** Shrink the font until the text fits the width. */
function fit(ctx: Ctx, text: string, size: number, family: string, maxW: number, min = 24): number {
  let s = size;
  ctx.font = `${s}px ${family}`;
  while (s > min && ctx.measureText(text).width > maxW) {
    s -= 2;
    ctx.font = `${s}px ${family}`;
  }
  return s;
}

/**
 * One Polaroid print, centred on (cx, cy) and turned by `deg`. The photo is `w` wide and
 * `w / ratio` tall; the white border is thicker at the bottom, where the caption goes.
 */
function polaroid(
  ctx: Ctx,
  o: { cx: number; cy: number; w: number; ratio: number; deg: number; shot: Shot | null; hand: string; capSize: number; sub?: string },
) {
  const pad = Math.round(o.w * 0.05);
  const ph = Math.round(o.w / o.ratio);
  const bottom = o.shot?.caption || o.sub ? Math.round(o.capSize * 2.1 + (o.sub ? o.capSize * 0.9 : 0)) : pad * 3;
  const fw = o.w + pad * 2;
  const fh = pad + ph + bottom;
  ctx.save();
  ctx.translate(o.cx, o.cy);
  ctx.rotate((o.deg * Math.PI) / 180);
  ctx.shadowColor = "rgba(0,0,0,.28)";
  ctx.shadowBlur = 34;
  ctx.shadowOffsetY = 14;
  ctx.fillStyle = "#fdfcf9";
  ctx.fillRect(-fw / 2, -fh / 2, fw, fh);
  ctx.shadowColor = "transparent";
  const px = -fw / 2 + pad;
  const py = -fh / 2 + pad;
  if (o.shot) cover(ctx, o.shot.img, px, py, o.w, ph);
  else {
    ctx.fillStyle = "#d3d1c7";
    ctx.fillRect(px, py, o.w, ph);
  }
  ctx.textAlign = "center";
  ctx.textBaseline = "middle";
  const capY = py + ph + bottom / 2 - (o.sub ? o.capSize * 0.45 : 0);
  if (o.shot?.caption) {
    ctx.fillStyle = "#2c2c2a";
    fit(ctx, o.shot.caption, o.capSize, o.hand, o.w - pad);
    ctx.fillText(o.shot.caption, 0, capY);
  }
  if (o.sub) {
    ctx.fillStyle = "#888780";
    fit(ctx, o.sub, Math.round(o.capSize * 0.62), o.hand, o.w - pad);
    ctx.fillText(o.sub, 0, capY + o.capSize * 0.95);
  }
  ctx.restore();
  return fh;
}

export function drawCard(canvas: HTMLCanvasElement, input: CardInput, hand: string, sans: string) {
  const { w, h } = CARD_SIZE[input.style];
  canvas.width = w;
  canvas.height = h;
  const ctx = canvas.getContext("2d")!;
  ctx.textAlign = "center";
  ctx.textBaseline = "alphabetic";

  if (input.style === "print") {
    // A · one hero print on cream paper
    ctx.fillStyle = "#ebe6da";
    ctx.fillRect(0, 0, w, h);
    polaroid(ctx, { cx: w / 2, cy: h / 2 - 30, w: 760, ratio: 1, deg: -3, shot: input.shot, hand, capSize: 76, sub: input.date });
    if (input.footer) {
      ctx.fillStyle = "#888780";
      ctx.font = `600 26px ${sans}`;
      ctx.fillText(input.footer.toUpperCase(), w / 2, h - 60);
    }
    return;
  }

  if (input.style === "day") {
    // D · the day's prints, in order, down a warm grey page
    ctx.fillStyle = "#d9d6cc";
    ctx.fillRect(0, 0, w, h);
    ctx.fillStyle = "#2c2c2a";
    ctx.textAlign = "left";
    fit(ctx, input.title, 104, hand, w - 160);
    ctx.fillText(input.title, 80, 190);
    const shots = input.shots.slice(0, 3);
    const n = Math.max(1, shots.length);
    const pw = n === 1 ? 820 : n === 2 ? 680 : 600;
    const ratio = n === 1 ? 0.85 : n === 2 ? 1.3 : 1.45;
    const top = 270;
    const room = h - top - 150;
    const slot = room / n;
    const tilt = [-2.2, 2, -1.2];
    const shift = [-50, 60, -30];
    // Bottom print first, so each print overlaps the top of the next one, never its caption.
    for (let k = shots.length - 1; k >= 0; k--)
      polaroid(ctx, { cx: w / 2 + (n > 1 ? shift[k] : 0), cy: top + slot * k + slot / 2, w: pw, ratio, deg: tilt[k], shot: shots[k], hand, capSize: 58 });
    if (shots.length === 0) polaroid(ctx, { cx: w / 2, cy: h / 2, w: pw, ratio, deg: -2, shot: null, hand, capSize: 58 });
    if (input.footer) {
      ctx.textAlign = "center";
      ctx.fillStyle = "#5f5e5a";
      ctx.font = `600 26px ${sans}`;
      ctx.fillText(input.footer.toUpperCase(), w / 2, h - 70);
    }
    return;
  }

  // E · a pile of prints with a passport stamp
  ctx.fillStyle = "#2a2a28";
  ctx.fillRect(0, 0, w, h);
  const shots = input.shots.slice(0, 3);
  const spots = [
    { cx: 470, cy: 840, deg: -9 },
    { cx: 610, cy: 940, deg: 6 },
    { cx: 540, cy: 1070, deg: -2 },
  ];
  // Back to front: the first chosen photo ends up on top, with the caption.
  const order = shots.length ? shots.map((_, k) => k).reverse() : [0];
  order.forEach((k, j) => {
    const spot = spots[spots.length - order.length + j];
    const top = j === order.length - 1;
    polaroid(ctx, {
      ...spot,
      w: 700,
      ratio: 1,
      shot: shots[k] ? { img: shots[k].img, caption: top ? input.caption : "" } : null,
      hand,
      capSize: 70,
    });
  });
  // name, bottom left
  ctx.textAlign = "left";
  ctx.fillStyle = "#ffffff";
  fit(ctx, input.name, 120, hand, 640);
  ctx.fillText(input.name, 90, h - 150);
  // stamp, bottom right
  ctx.save();
  ctx.translate(w - 210, h - 250);
  ctx.rotate((12 * Math.PI) / 180);
  ctx.strokeStyle = "rgba(240,149,149,.9)";
  ctx.fillStyle = "rgba(240,149,149,.95)";
  ctx.lineWidth = 7;
  ctx.beginPath();
  ctx.arc(0, 0, 118, 0, Math.PI * 2);
  ctx.stroke();
  ctx.lineWidth = 3;
  ctx.beginPath();
  ctx.arc(0, 0, 100, 0, Math.PI * 2);
  ctx.stroke();
  ctx.textAlign = "center";
  ctx.textBaseline = "middle";
  const s0 = fit(ctx, input.stamp[0], 40, sans, 170, 20);
  ctx.font = `700 ${s0}px ${sans}`;
  ctx.fillText(input.stamp[0], 0, -18);
  ctx.font = `600 28px ${sans}`;
  ctx.fillText(input.stamp[1], 0, 26);
  ctx.restore();
}
