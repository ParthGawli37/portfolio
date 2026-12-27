"""planet.py <folder> <id> <growth> <shines>: what the shader of planets.ts does once for a grown planet, done beforehand."""
import sys
import numpy as np
from PIL import Image

folder, name, growth, shines = sys.argv[1], sys.argv[2], float(sys.argv[3]), sys.argv[4] == "1"
ground, shape = (np.fromfile(f"{folder}/{k}.raw", np.uint8).reshape(512, 1024, 4)[::-1].astype(np.float32) / 255 for k in (0, 1))
smooth = lambda a, b, x: (lambda k: k * k * (3 - 2 * k))(np.clip((x - a) / (b - a), 0, 1))

base = ground[..., :3] ** 2
land = (shape[..., 0] >= 0.505).astype(np.float32)
cover = 0.55 + 0.55 * smooth(0.0, 0.5, growth)
wild = (1 - smooth(cover - 0.12, cover + 0.04, shape[..., 3])) * land
built = smooth(0.35, 1.0, growth) * 0.9
town = shape[..., 2] * smooth(1.05 - built, 1.15 - built, shape[..., 3])
pale = base @ np.float32([0.3, 0.55, 0.15])
k = ((1 - wild) * land * 0.6 * (1 - smooth(0.45, 0.75, pale)))[..., None]
bare = pale[..., None] * 0.55 + np.float32([0.3, 0.2, 0.12]) * 0.45
base = base * (1 - k) + bare * k
lights = np.maximum(town, ground[..., 3]) if shines else town
save = lambda a, kind, q: Image.fromarray((np.clip(a, 0, 1) * 255 + 0.5).astype(np.uint8)).save(f"{folder}/{name}-{kind}.webp", quality=q, method=6)
save(np.sqrt(base), "ground", 80)
save(np.dstack([shape[..., 0], shape[..., 1], lights]), "shape", 82)
