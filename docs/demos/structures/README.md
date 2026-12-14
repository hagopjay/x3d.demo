# Structures Observatory

Four X3D 4.0 engineering masterclasses (Eiffel Tower, cable-stayed viaduct, observation wheel, tensegrity campus),
each given a structural analysis that runs in the page and is painted back onto the X3D scene.

| page | scene | analysis |
|---|---|---|
| [eiffel/](eiffel/index.html) | `eiffel_engineering.x3d` | 3-D frame, 5,500 members; EN 1991-1-4 wind (any speed, any direction) re-solved live; ULS/SLS/EQU combinations; leg uplift; modes; buckling; Koechlin's tangent principle |
| [bridge/](bridge/index.html) | `bridge_engineering.x3d` | 88 stays tuned (continuous-beam method, relaxation, masts plumbed exactly), sized to 45% GUTS; a full FE solve every frame under the scene's own convoy; influence lines; modes; vortex onset; stay string frequencies (audible, x512) |
| [ferris/](ferris/index.html) | `ferris_engineering.x3d` | spoke prestress designed so no spoke slackens at any angle; spoke tension through a revolution by 36-fold symmetry, synced to the scene's rotation; prestress window (slack vs Sturm stability); fatigue range; wind |
| [tensegrity/](tensegrity/index.html) | `tensegrity_engineering.x3d` | equilibrium-matrix SVD (rank, self-stress states, mechanisms); feasible prestress by alternating projections; prestress stability (Sturm count); f against prestress; strut buckling with a live strut-wall what-if |

`classic.html` in each folder is the masterclass's own page, unchanged.

## How it works

1. **Geometry from the generator, not a remodel.** Each masterclass generator draws every member through
   `MeshBucket.add_beam` (or `add_tapered_strut`). The pipeline records those calls, lets the generator build its
   X3D, walks the result (Transform, Group, Switch `whichChoice`, DEF/USE) and emits each member in world
   coordinates. The analysis model therefore lines up with the scene.
2. **Engineering the drawing does not say.** Which members carry load and which are only mass (arches,
   railings, capsules, decorative accents), materials, sections (calibrated where the masterclass states a mass),
   supports, and stiff connectors where drawn members almost meet. Every choice is listed on each page.
3. **One kernel, `lib/x3d-struct.mjs`.** 3-D Euler-Bernoulli frames, trusses, prestressed tension-only cables;
   skyline LDL^T (COLSOL) on a reverse Cuthill-McKee order; subspace iteration for modes; Sturm-count bisection and
   subspace iteration for buckling; one-sided Jacobi SVD for self-stress. `node lib/test.mjs` checks it against
   closed-form answers (cantilever deflection and twist, simply supported beam, Euler column, cantilever
   frequency, two-bar truss, slack cable, collinear-bar self-stress).
4. **Back into X3D.** `lib/observatory.js` loads the scene in X_ITE, wraps it in one Group, adds an overlay of
   IndexedLineSets through SAI, and updates colours and coordinates per frame. On the wheel the overlay is ROUTEd
   from the scene's own `Wheel_Spin_Interp`; on the bridge the page reads `Convoy_A` and `Convoy_B` each frame.

## Findings worth keeping

- The T-icosahedron's equilibrium matrix matches the masterclass's SciPy receipt exactly: rank 29, one self-stress
  state, one mechanism. Its first frequency grows as the square root of the prestress (0.55, 0.77, 1.08, 1.51 Hz
  at 0.25, 0.5, 1 and 2 times the design prestress).
- The source bridge scene DEFs its tower where it is defined (x = 0) and USEs it at x = +/-210 m, so the original
  scene draws a third pylon with 44 stays at mid-span; the canonical deck bay is doubled the same way. This
  folder's copy moves both DEFs into their first instance.
- A wheel held at its hub hangs its rim from the lower spokes (up to 1.6 MN at the bottom, under 0.2 MN at the
  top), the reverse of the bicycle-wheel picture in the masterclass text.
- The bridge's masts can be held plumb only with back-stays 3.6 to 4 times their deck share, which lifts the side
  spans 240 mm; its torsion mode sits below its vertical mode (ratio 0.81).
- 116 of the helix's drawn tendons cannot be pre-tensioned in any self-stress state of that geometry; 92 of them
  carry compression and would have to be rods.

Educational reconstructions, not for construction or structural certification. Pipeline (extraction, model
building, Node receipts) in [hagsmac/x3d.physics-arena](https://github.com/hagsmac/x3d.physics-arena), folder
`structures/`.
