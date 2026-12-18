# Parked passenger cars

Converted from the user's supplied `generic-passenger-car-pack/source/fab.fbx` and its sibling `textures/` folder using Blender 5.2.

Runtime asset: `passenger-pack.glb`. It contains ten independently cloneable root nodes:
`compact`, `coupe`, `hatchback`, `minivan`, `offroad`, `pickup`, `sedan`, `sport`, `suv`, `wagon`.

Each root has one mesh with four material groups (paint/body, optics, tinted glass, wheels). All roots share their origin and are intended to be selected individually, rather than rendering the complete scene at once. Coordinates use glTF meters, Y up, nose +Z, XZ centered, lowest wheel point Y=0. Exact dimensions are in `manifest.json`.

- Full source geometry retained: about 6,000–8,000 triangles per vehicle.
- Source display layout removed; wheel-center axes and tail-light texture colors determine consistent orientation. The coupe's baked diagonal arrangement was corrected.
- Body diffuse images reduced from 2048 to 1024 pixels and encoded as JPEG. Wheel/optics images and packed roughness/metallic images use 512 pixels.
- Source metallic maps are preserved, and roughness is converted from `1 - glossiness`.
- Source FBX references missing color variants. Existing supplied equivalents are used: CoupeBlue, HatchbackYellow, OffroadGreen, SedanYellow, SUVBlack, and WagonBlue. Missing wheel_F references use the supplied wheel_1 set.
- Opaque tinted glass avoids transparency sorting and unnecessary transmission rendering for parked traffic.
- Geometry uses `KHR_draco_mesh_compression`. Load with a configured Draco decoder; all textures are embedded, with no external image requests.

Validation: exported GLB imported again in Blender, with all ten names, four material groups per mesh, embedded images, triangle counts, centered origins, and bounds checked against the manifest. A representative overhead sedan image is at `public/image/editor/parked-sedan-top.png`.

No license/author document was present in the supplied folder. This conversion does not assert a different license or authorship.
