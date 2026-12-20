---
name: fdm-orientation-and-anisotropy
description: Orient load-bearing FDM parts to align continuous XY extrusion paths with primary tensile stress.
---

# fdm-orientation-and-anisotropy

FDM parts are strongly anisotropic: tensile and bending strength along the
continuous XY extrusion plane is typically 2x to 3x higher than interlayer
adhesion along the vertical Z axis.

## Rule

Orient functional parts by load path and bed contact area before slicing:

- **Align bending and snap-fit stresses in the XY plane**: orient cantilever
  hooks, clips, and L-brackets on their side so continuous perimeter loops wrap
  around the bend rather than stacking horizontally across it.
- **Maximize flat Z=0 bed contact**: ensure the bottom face lies strictly
  coplanar on `Z = 0` with enough contact area (`height / minBaseWidth <= 4`
  without a brim) to resist nozzle drag torque.
- **Apply a 0.4 mm to 0.8 mm bottom-edge chamfer** on precision mating bases to
  cancel first-layer elephant's foot expansion.
- **Split multi-axis parts** into two flat-printing halves joined with M3 bolts
  or alignment pins rather than forcing heavy support structures on angled
  critical faces.

## Check

Warn when `aspectRatio = heightMm / minBaseWidthMm > 4.0` without
`brimEnabled: true`, or when `primaryLoadAxis === "Z"` on a structural bracket
or snap-fit tab.

## Failure signature

Clean flat snap fractures parallel to layer lines under modest hand load, tall
slender parts knocked loose by travel moves near 70 percent completion, or
mushroomed first-layer edges preventing parts from seating into slots.
