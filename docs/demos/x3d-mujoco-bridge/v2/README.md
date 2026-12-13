# X3D ↔ MuJoCo bridge · v2

Two pages, both fully offline (MuJoCo 3.17.0 WebAssembly and X_ITE 16.7.0 are bundled):

- **`rigidbody.html`** (new): a general RigidBodyPhysics profile. Any X3D 4.0 `RigidBodyCollection` (the nine
  conformance scenes in `scenes/`, or a file you load) is parsed in the browser, converted to MJCF, simulated
  by real MuJoCo and drawn by X_ITE, with a live referee against the answer the file carries in
  `MetadataSet name="physics:expect"` and a loss report of what the conversion did.
  - hinge to a fixed body → the child's own hinge dof (reduced coordinates); other bodies → free joints
  - bounce `e` → `solref` damping ratio ζ = −ln e / √(π² + ln² e), contact time ≥ 5 h and ≥ 0.08 s
  - `errorCorrection`/`constantForceMix` at h → k = ERP/(h·CFM), c = (1−ERP)/CFM (reported)
  - untrusted input: 2 MB limit, entity declarations refused, ≤ 300 bodies, no scripts executed
- **`index.html`**: the authoring bridge app at 0.2.0 (commit 069ddd3 of x3d-mujoco-proto-bridge), the
  `contact-arm/1` profile with guided tour, shareable briefs, Playwright WebGL tests and importer threat model.

The mappings and scenes come from x3d.physics-arena, where the same files run on eighteen engines
(see `../../rigid-engines/v2/`). Licences: `LICENSE` (Apache-2.0), `NOTICE`, `THIRD_PARTY_NOTICES.txt`;
X_ITE's are in `../v1/vendor/x_ite/`.
