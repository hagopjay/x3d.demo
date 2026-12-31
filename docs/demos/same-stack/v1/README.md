# Stack it another way, and the lamp changes colour

A USD scene is a stack of files, and the same desk can be stacked in 48 ways that must look the same. Three libraries read it: Pixar OpenUSD, a Rust library and LightUSD. The desk is drawn from what each one says, so a wrong reading shows as a lamp of another colour or a clock with another time. 48 laws, 40 of them resting on a theorem in Lean 4, 1,897 pairs for each library, and a repair that brings the Rust library from 4 broken laws to none.

Open `index.html` through any web server (`python -m http.server`). The picture needs WebGL 2, and the rest works without it.

| File | What it is |
|---|---|
| `app.js` | the page |
| `desk.json` | the answers of every library for the 48 writings, the laws and the counts |
| `desk.js` | the picture |

## Limits

The answers were computed before and are part of the page. No USD library runs in the browser. Only what layers say is compared, not materials or physics.

## Licences

three.js (MIT) and the font Familjen Grotesk (SIL Open Font License) are in `v/`.
