import * as THREE from "three";
import type { Visitors } from "../lib/visitors";
import { PLASTER, WALNUT, WORN, type createBronze } from "./bronze";

const [WIDE, HIGH] = [8.4, 3.1];
const [W, H] = [1680, 620];
const DIGITS = 5;
/** How long the flaps turn until the number stands. */
const ROLL = 2.2;

/** The board of flaps on the wall of the control room that says how many people have been here, and how often. It faces +z. */
export function createTally(bronze: ReturnType<typeof createBronze>) {
  const group = new THREE.Group();
  group.visible = false;
  const body = bronze.joiner();
  body.box(WIDE + 0.5, HIGH + 0.5, 0.24, 0, 0, -0.14, 0x5a3119, WALNUT, 0.06);
  for (const s of [-1, 1]) {
    body.rod(0.07, WIDE + 0.36, 0, s * (HIGH / 2 + 0.1), 0.02, "x", 0xc8944c);
    body.rod(0.07, HIGH + 0.2, s * (WIDE / 2 + 0.1), 0, 0.02, "y", 0xc8944c);
    for (const t of [-1, 1]) body.add(new THREE.SphereGeometry(0.13, 14, 10).translate(s * (WIDE / 2 + 0.1), t * (HIGH / 2 + 0.1), 0.04), 0xa06a34, WORN);
  }
  for (const x of [-2.6, 2.6]) body.box(0.12, 1.4, 0.12, x, HIGH / 2 + 0.85, -0.14, 0x3a2616, PLASTER);
  group.add(body.mesh());

  const canvas = Object.assign(document.createElement("canvas"), { width: W, height: H });
  const pen = canvas.getContext("2d")!;
  const map = new THREE.CanvasTexture(canvas);
  map.colorSpace = THREE.SRGBColorSpace;
  map.anisotropy = 4;
  const face = new THREE.Mesh(new THREE.PlaneGeometry(WIDE, HIGH), new THREE.MeshBasicMaterial({ map }));
  face.position.z = 0.01;
  group.add(face);

  let visitors: Visitors | null = null;
  let since = -1;
  let shown = "";

  /** The two numbers as they stand on the flaps, people and visits. */
  const digits = () => [visitors!.people, visitors!.visits].map((n) => String(n).padStart(DIGITS, "0"));

  function paint(both: string[]) {
    if (both.join() === shown) return;
    shown = both.join();
    pen.fillStyle = "#0d0805";
    pen.fillRect(0, 0, W, H);
    pen.textAlign = "center";
    pen.textBaseline = "middle";
    both.forEach((text, side) => {
      const middle = W * (side ? 0.745 : 0.255);
      pen.fillStyle = "#f0b469";
      pen.font = "600 88px Saira, sans-serif";
      pen.fillText(side ? "Visits" : "People", middle, 92);
      const step = 760 / text.length;
      const wide = step - 14;
      const first = text.search(/[1-9]/);
      [...text].forEach((digit, i) => {
        const x = middle + (i - (text.length - 1) / 2) * step;
        for (const [y, tint] of [[166, "#2b1d13"], [303, "#1f140c"]] as const) {
          pen.fillStyle = tint;
          pen.beginPath();
          pen.roundRect(x - wide / 2, y, wide, 133, 12);
          pen.fill();
        }
        pen.fillStyle = first < 0 || i < first ? "#6b4d31" : "#ffe9c4";
        pen.font = `800 ${Math.min(225, wide * 1.62)}px Saira, sans-serif`;
        pen.fillText(digit, x, 314);
        // The gap between the upper and the lower flap
        pen.fillStyle = "#0d0805";
        pen.fillRect(x - wide / 2, 298, wide, 6);
      });
    });
    pen.fillStyle = "#c79a66";
    pen.font = "500 62px Saira, sans-serif";
    pen.fillText(visitors?.owner ? "Your own visits are not counted" : "Thank you for coming by", W / 2, 530);
    map.needsUpdate = true;
  }

  return {
    group,
    set(value: Visitors | null) {
      visitors = value;
      group.visible = !!value;
      since = -1;
      shown = "";
      if (value) paint(digits().map((d) => "0".repeat(d.length)));
    },
    /** The flaps turn once somebody is in the room to see it. */
    update(now: number, calm: boolean, watched: boolean) {
      if (!visitors || !watched) return;
      if (since < 0) since = now;
      const done = calm ? 1 : Math.min(1, (now - since) / ROLL);
      if (done === 1) return paint(digits());
      // Each flap stops a little after the one on its right, and turns twelve times a second at most.
      const tick = Math.floor((now - since) * 12);
      paint(digits().map((end) => [...end].map((d, i) => (done > 1 - (i + 1) / (end.length + 1) ? d : String((Number(d) + tick * 3 + i * 7) % 10))).join("")));
    },
  };
}
