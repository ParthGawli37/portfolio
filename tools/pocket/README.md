# The multiverse for phones

A phone draws its own light version of the 3D scene (`src/pocket/walk.ts`): the same rooms, tree and battle, without mirrors, shadows or effects over the whole picture. Two things are made here beforehand, from the big scene:

- `src/pocket/film`: the collision and the crash as short silent videos, and one picture of each place for phones that cannot draw 3D.
- `src/pocket/planets`: two small maps for the planet of each project.

Make them again when the crash or the look of the planets changes. The pictures only need it when a room looks very different.

```bash
npx vite --config tools/pocket/vite.config.mjs          # leave it running
node tools/pocket/film.cjs /tmp/pocket smash collision  # or planets, or a room such as about
cp /tmp/pocket/{collision,smash}.{mp4,webp} src/pocket/film/
cp /tmp/pocket/planets/*.webp src/pocket/planets/       # after `planets`
```

Of a room, copy only the `.webp`. It needs `playwright`, `ffmpeg` with libx264, and Python with Pillow and numpy.

- `vite.config.mjs` gives the camera crew a few handles in `world.ts` while filming. The site itself is not changed. It stops with an error if `world.ts` no longer has one of the lines it hooks into.
- A new repository needs nothing: it gets its own star, and its planet borrows the maps of another one until the planets are painted again.
