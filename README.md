# Vectorization — Raster to Vector

Turn PNG/JPG images into clean, layered SVGs with smooth curves. The method follows
Kopf & Lischinski, **“Depixelizing Pixel Art”**, ACM SIGGRAPH 2011
([doi:10.1145/1964921.1964994](https://doi.org/10.1145/1964921.1964994)), extended so it also works on
illustrations and photos.

## What's here

| Path | What it is |
|---|---|
| `app/index.html` | The web app. Open it in a browser: drop an image, compare original vs SVG, download SVG or JPG. Runs entirely client-side in a Web Worker. |
| `app/engine.js` | The vectorization engine extracted from the app (no DOM), usable from Node. |
| `app/cli.js` | Command-line wrapper: `node app/cli.js in.png out.svg [pixel\|flat\|photo]` (run `npm install` first). |
| `python/depixelize_vectorizer.py` | First Python/OpenCV prototype of the pipeline (photo-oriented). |
| `examples/` | Sample inputs and their SVG outputs. |

## Pipeline

1. **Prepare** – optional downscale (with thin-line preservation), edge-preserving smoothing, rarity-weighted k-means palette in Lab, speck removal that spares thin strokes.
2. **Upscaled pixel art** – screenshots of sprites are detected and the original pixel grid is rebuilt before tracing.
3. **Similarity graph (paper §3.2)** – crossing diagonals resolved with the *curves*, *sparse pixels* and *islands* heuristics; pixel cells reshaped on a sub-pixel lattice.
4. **Planar boundary map (§3.3)** – every colour boundary is traced once and shared by both neighbouring regions, so shapes never overlap or leave gaps.
5. **Curve optimisation (§3.4)** – quadratic B-spline control points relaxed to minimise Σ|curvature| + ‖p − p₀‖⁴, with corner detection to keep real corners sharp; near-straight points decimated.
6. **Rendering (§3.5)** – flat fills, plus optional *soft shading*: regions joined by shading edges are blended with a Gaussian blur clipped to their contour, approximating the paper's smooth rendering.

## Presets

| Preset | Use for | Notes |
|---|---|---|
| Pixel art | sprites, icons | traces every pixel, soft shading on, paper's corner rule |
| Logo / flat art | illustrations, logos, ornaments | traces every pixel, keeps thin lines, colours sampled from the original |
| Photo / texture | photos, fabrics | downsamples 3.5×, more smoothing; soft shading off (similar shades chain together on photos) |

The app picks a preset automatically from the image's colour distribution.

## Running

- **Web app:** open `app/index.html` in any modern browser.
- **CLI:** `npm install && node app/cli.js examples/ornament.png out.svg flat`
- **Python prototype:** `pip install opencv-python numpy scikit-learn` then
  `python python/depixelize_vectorizer.py in.png out.svg 3.5 18 8`
