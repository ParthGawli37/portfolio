import * as THREE from "three";

const SIZE = 32;

/**
 * Random values in a small repeating block. Looking them up, rather than working
 * them out in the shader, takes the shaders from many seconds to compile on some
 * Windows graphics cards to almost nothing.
 */
function grains() {
  const data = new Uint8Array(SIZE ** 3 * 4);
  let s = 20261226;
  for (let i = 0; i < data.length; i++) {
    s = (s * 16807) % 2147483647;
    data[i] = s >> 12;
  }
  const texture = new THREE.Data3DTexture(data, SIZE, SIZE, SIZE);
  texture.wrapS = texture.wrapT = texture.wrapR = THREE.RepeatWrapping;
  texture.minFilter = texture.magFilter = THREE.LinearFilter;
  texture.needsUpdate = true;
  return texture;
}

/** Every material that uses NOISE needs these among its uniforms. */
export const NOISE_UNIFORMS = { grains: { value: grains() } };

export const NOISE = `
  uniform highp sampler3D grains;
  float hash(vec3 p) {
    p = fract(p * 0.3183099 + vec3(0.71, 0.113, 0.419));
    p *= 17.0;
    return fract(p.x * p.y * p.z * (p.x + p.y + p.z));
  }
  float noise(vec3 x) {
    vec3 i = floor(x), f = fract(x);
    f = f * f * f * (f * (f * 6.0 - 15.0) + 10.0);
    return textureLod(grains, (i + f + 0.5) / ${SIZE}.0, 0.0).r;
  }
  float fbm(vec3 p) {
    float sum = 0.0, amp = 0.5;
    for (int i = 0; i < 7; i++) { sum += amp * noise(p); p = p.yzx * 2.03 + 3.1; amp *= 0.5; }
    return sum;
  }
  float ridge(vec3 p) {
    float sum = 0.0, amp = 0.5;
    for (int i = 0; i < 6; i++) { float n = 1.0 - abs(noise(p) * 2.0 - 1.0); sum += amp * n * n; p = p.yzx * 2.1 + 1.7; amp *= 0.5; }
    return sum;
  }
  /** How far a point is from the edge of its cell. */
  float cells(vec3 x) {
    vec3 i = floor(x), f = fract(x);
    float a = 8.0, b = 8.0;
    for (int n = 0; n < 27; n++) {
      vec3 g = vec3(float(n % 3), float((n / 3) % 3), float(n / 9)) - 1.0;
      vec3 r = g + textureLod(grains, (i + g + 0.5) / ${SIZE}.0, 0.0).gba - f;
      float d = dot(r, r);
      if (d < a) { b = a; a = d; } else if (d < b) b = d;
    }
    return sqrt(b) - sqrt(a);
  }`;
