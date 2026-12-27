/** The crash is a film, made from the big 3D scene by tools/pocket. The pictures stand in where a phone cannot draw the rooms. */
const clips = import.meta.glob<string>("./film/*.mp4", { eager: true, query: "?url", import: "default" });
const pictures = import.meta.glob<string>("./film/*.webp", { eager: true, query: "?url", import: "default" });
const grounds = import.meta.glob<string>("./planets/*.webp", { eager: true, query: "?url", import: "default" });

/** The planets that have been painted. One that came later borrows the ground of another. */
export const PAINTED = Object.keys(grounds).filter((path) => path.endsWith("-ground.webp")).map((path) => path.slice(10, -12));

export const clipOf = (name: string): string | undefined => clips[`./film/${name}.mp4`];
export const stillOf = (name: string): string | undefined => pictures[`./film/${name}.webp`];
/** The two maps of a painted planet: what lies on the ground, and its height, clouds and lights. */
export const mapsOf = (id: string) => (grounds[`./planets/${id}-ground.webp`] ? ([grounds[`./planets/${id}-ground.webp`], grounds[`./planets/${id}-shape.webp`]] as const) : null);

const KEEP = 10;
const kept = new Map<string, Promise<string>>();

/** Fetches a clip ahead of time, so that it starts at once. The oldest ones are let go. */
export function fetchAhead(url: string | undefined) {
  if (!url || kept.has(url)) return;
  const clip = fetch(url)
    .then((r) => (r.ok ? r.blob() : Promise.reject(new Error(url))))
    .then((data) => URL.createObjectURL(data));
  clip.catch(() => kept.delete(url));
  kept.set(url, clip);
  for (const [old, made] of kept) {
    if (kept.size <= KEEP) break;
    kept.delete(old);
    // Somebody may still be watching it.
    void made.then((at) => setTimeout(() => URL.revokeObjectURL(at), 60_000)).catch(() => {});
  }
}
/** Where a clip is by now: on this device, or still on the server. */
export const nearest = async (url: string) => (kept.has(url) ? kept.get(url)!.catch(() => url) : url);
