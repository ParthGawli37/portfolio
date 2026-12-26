# The guide

Everything here was used once, by hand. The site itself needs none of it, and no server: `src/multiverse/guide/` holds the results.

- `body.glsl`, `moves.json`, `draw.cjs`, `pack.py`: her body, drawn in 72 pictures and packed into `guide.webp` and `frames.json`. The face is drawn live by `face.ts`.
- `speak.py <answers.json> <out> 0 1`: speaks every answer with Kokoro-82M (Apache-2.0), voice `af_heart`, as one mp3 per answer. Run it again after a change to a `say` text in `answers.json`.
- `mind.json` and `mind.txt` hold a small network that understands questions. all-MiniLM-L6-v2 (Apache-2.0) judged 29,000 made-up questions, and the network learned from it. The training scripts are not in this repository. A new `say` text needs only a new recording; a new topic needs the network trained again.

The scripts expect the models and their working files in `/tmp`; the paths stand at the top of each.
