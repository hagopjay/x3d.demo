# Three witnesses

A proof of concept: one command judges an X3D scene by its words, its numbers and by light, and a rule proved in Lean 4 gives the verdict.

Open `index.html` through any web server (`python -m http.server`). It needs WebGL 2 and nothing else: no library, no build.

| File | What it is |
|---|---|
| `viewer.js` | the viewer: a Gaussian splat with an error bar on every pixel, an X3D reader, and the rule, all in WebGL 2 |
| `app.js` | the page |
| `data.json` | every measured number that the page shows |
| `drill/`, `bottle/` | for each object: the splat (`splats.json`, one base64 string with 48 bytes a splat, and `cloud.json`, which says how to read them), and the two X3D scenes with their prints. The scenes are X3D 4.1 in XML, with the ending `.xml` so that any server sends them as text |
| `eng/` | one stand of the 40, drawn by five engines and by the splat |

The library that did the judging is `x3dsure` 0.3, in a repository of its own (`COURT.md` explains the method, `light/` holds the scripts, `lean/` the proofs).

## Data

Photographs, scans and object names come from the [YCB Object and Model Set](https://registry.opendata.aws/ycb-benchmarks) (Calli et al.), licensed CC BY 4.0. I changed them: the photographs were cropped and turned into splats, the scans were cut into named parts and written as X3D, and the mended scenes take their print from the photographs. Product names on the objects belong to their owners and appear because the objects carry them.

The font is Archivo (SIL Open Font License).
