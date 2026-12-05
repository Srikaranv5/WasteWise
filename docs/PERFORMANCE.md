# M21 performance verification

`npm run benchmark:city` measures a production build in headed Chromium. It samples eight seconds per view at a 1920×1080 CSS viewport, records the actual framebuffer resolution, and verifies GPU completion with WebGL fences. The browser report includes the adapter, frame-interval percentile, sampled renderer draw calls and triangles, and allocated geometry and texture counts. The Node report times dataset validation and the unchanged paired simulation separately. Geometry and texture counts describe allocations rather than bytes of dedicated memory.

For demo-machine sign-off, install Chromium with `npx playwright install chromium` and run `npm run benchmark:city -- --require-rtx4070` on Windows. The guard checks the browser-reported adapter before measuring. RTX 4070 Laptop testing remains pending access to that machine. Start the presentation in Balanced.


## Apple M1 Pro measurement

Headed Chromium 143.0.7499.4 reported ANGLE Metal on Apple M1 Pro. The canvas appeared in 2350.4 ms. The seven-day paired comparison took 130.8 ms cold and 58.4 ms at the warm median.

| Preset and view | Buffer | Cars | FPS | p95 frame interval | Draw calls | Triangles | Geometries / textures |
| --- | --- | ---: | ---: | ---: | ---: | ---: | ---: |
| Performance, overview orbit | 1536×864 | 32 | 114.4 | 9.2 ms | 157 | 428,985 | 78 / 3 |
| Performance, street | 1536×864 | 32 | 119.9 | 9.1 ms | 45 | 87,021 | 82 / 3 |
| Balanced, overview orbit | 1920×1080 | 48 | 120.0 | 9.1 ms | 210 | 435,601 | 81 / 3 |
| Balanced, street | 1920×1080 | 48 | 120.0 | 9.1 ms | 51 | 141,211 | 84 / 3 |
| Ultra, overview orbit | 1920×1080 | 144 | 117.9 | 9.2 ms | 211 | 439,443 | 82 / 5 |
| Ultra, street | 1920×1080 | 144 | 120.0 | 9.3 ms | 53 | 145,489 | 85 / 5 |
| Ultra, street at maximum density | 1920×1080 | 200 | 120.0 | 9.2 ms | 50 | 147,679 | 85 / 5 |
| Ultra, recorded truck follow | 1920×1080 | 144 | 120.0 | 9.3 ms | 99 | 321,435 | 80 / 5 |

The run recorded 0 browser console or page errors. Draw counts are a sampled frame and vary with camera visibility and shadow refresh.
