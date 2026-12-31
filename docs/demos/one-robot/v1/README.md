# One robot file. Let go of it, and it falls three ways

A robot is described once, in ROS's URDF format, and every simulator reads that file. One arm is read by twelve routes, among them Gazebo, MuJoCo, Drake, PyBullet and Newton, and then let go. Nine readings fall alike, and three do not. 29 laws, 6,960 pairs, 71 real robots, and a check for your own URDF file that runs in the page.

Open `index.html` through any web server (`python -m http.server`). The picture needs WebGL 2, and the rest works without it.

| File | What it is |
|---|---|
| `app.js` | the page |
| `arm.json` | the falling arm for every writing and reading |
| `data.json` | the laws and the 71 real robots |
| `check.js` | the check of your own file |
| `arm.js` | the picture |

## Limits

All arms are moved by one common integrator, so only the reading differs. Contacts, meshes and motors are not compared. The repair of urdf2mjcf was tested in a copy, and its library's own tests were not run.

## Licences

three.js (MIT) and the font Overpass (SIL Open Font License) are in `v/`. The real robots are from example-robot-data by Gepetto. Only figures of them are here.
