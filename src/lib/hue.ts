const toLinear = (v: number) => (v <= 0.04045 ? v / 12.92 : ((v + 0.055) / 1.055) ** 2.4);
const toScreen = (v: number) => (v <= 0.0031308 ? v * 12.92 : 1.055 * v ** (1 / 2.4) - 0.055);

/** Turns the hue of a colour by a part of the circle. Worked out in linear light, as three.js does it. */
export function turnHue(hex: string, by: number) {
  const [r, g, b] = [1, 3, 5].map((i) => toLinear(parseInt(hex.slice(i, i + 2), 16) / 255));
  const max = Math.max(r, g, b);
  const min = Math.min(r, g, b);
  const light = (max + min) / 2;
  const span = max - min;
  const strong = span === 0 ? 0 : light <= 0.5 ? span / (max + min) : span / (2 - max - min);
  let hue = span === 0 ? 0 : max === r ? (g - b) / span + (g < b ? 6 : 0) : max === g ? (b - r) / span + 2 : (r - g) / span + 4;
  hue = (((hue / 6 + by) % 1) + 1) % 1;
  const p = light <= 0.5 ? light * (1 + strong) : light + strong - light * strong;
  const q = 2 * light - p;
  const part = (at: number) => {
    const t = ((at % 1) + 1) % 1;
    if (t < 1 / 6) return q + (p - q) * 6 * t;
    if (t < 1 / 2) return p;
    return t < 2 / 3 ? q + (p - q) * 6 * (2 / 3 - t) : q;
  };
  return `#${[part(hue + 1 / 3), part(hue), part(hue - 1 / 3)].map((v) => Math.round(Math.min(1, Math.max(0, toScreen(v))) * 255).toString(16).padStart(2, "0")).join("")}`;
}
