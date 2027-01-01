# One house, six readers, and up to 34 m³ between them

An IFC file says what a building is made of, and software takes its quantities from it. Six geometry engines read the same small house and get between 26.7 and 60.7 m³. Every house is drawn from the triangles of its engine, with wrong parts in blue. 63 laws, 7,560 pairs, 34 sample files on which they agree, and a tool in the page that rewrites your own IFC file so that engines read it alike.

Open `index.html` through any web server (`python -m http.server`). The picture needs WebGL 2, and the rest works without it.

| File | What it is |
|---|---|
| `app.js` | the page |
| `house.json` | the triangles of six engines for ten writings |
| `data.json` | the laws and the sample files |
| `house.txt` | the house as IFC4, which the check opens first |
| `check.js` | finds and rewrites |
| `houses.js` | the picture |

## Limits

The engines ran before, and their triangles are part of the page. The tool knows five causes and no others. None of the 34 sample files uses a way of writing on which the engines part.

## Licences

three.js (MIT) and the font Archivo (SIL Open Font License) are in `v/`.
