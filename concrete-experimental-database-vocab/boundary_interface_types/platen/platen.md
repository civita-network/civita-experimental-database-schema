# Platen

## Scientific definition and canonical terminology

A platen is a plate-like mechanical component with a nominally planar bearing surface through which mechanical interactions between a specimen and its external environment are established.

Canonical identifier: `platen`. No aliases are approved.

## Scope and applicability

The platen type encompasses loading and reaction platens independently of experimental function, including stationary and moving platens; circular and rectangular platens of uniform thickness; platens of differing materials and mechanical properties; full-area and partial-area specimen loading; direct, lubricated and bonded contact; capping materials and intermediate layers; and different physical mounting and seating arrangements. No assumption of material rigidity, uniform contact stress distribution, perfectly frictionless contact or idealized kinematic restraint is introduced.

The record describes the reported physical experimental configuration, not a computational contact law or boundary condition. Each independently identifiable platen has a separate record. An intermediate layer forming part of the platen contact configuration is characterized within the platen record; this does not supersede BI-03 for independently identifiable boundary interfaces.

## Geometrical conventions

All spatial quantities are expressed in the coordinate system of the Geometry of the Specimen associated with the parent Test. The position vector **c** = (c_x, c_y, c_z) specifies the geometric center C of the specimen-facing bearing surface, even when an intermediate layer is present. The unit normal **n** points from that surface toward the platen body, along one of the six signed specimen coordinate-axis directions.

The supported configurations are a circular plate of diameter D and uniform thickness h, and a rectangular plate of length L, width W and uniform thickness h. Square platens are rectangular. Rectangular plate dimensions follow the convention independently of normal sign:

| Normal axis | Length direction | Width direction |
|---|---|---|
| x | y | z |
| y | z | x |
| z | x | y |

No independent in-plane rotation parameter is defined.

## Reference illustration

![Approved platen reference illustration](../../../boundary-interface-figures/generated/platen.svg)

The accepted caption is stored with the illustration reference in the vocabulary entry of `platen` in [`boundary_interface_types.json`](../../boundary_interface_types.json). The figure has three panels: position and orientation, geometrical parametrization and contact configurations. It is explanatory and does not prescribe any configuration beyond the scientific definition. Its editable TikZ source, vector PDF and SVG are maintained in [`boundary-interface-figures/`](../../../boundary-interface-figures/README.md) and recorded in its integrity register. Hidden edges use short dashed strokes.

## Parametrization

The authoritative parameter definitions are in [`boundary_interfaces.schema.json`](../../../boundary_interfaces.schema.json) at `#/$defs/boundary_interface_types/$defs/platen`. Only `normal_direction` is mandatory; the common record's `parameters` object is therefore mandatory. Units are recorded in the schema as CIVITA-wide Units Library identifiers: `mm`, `MPa`, `dimensionless` (shown as 1 below) and `kg_m3` (kg/m³).

### Geometrical parameters

| Parameter | Definition | Unit | Status |
|---|---|---|---|
| shape | circular or rectangular | | Optional |
| diameter | Circular platen diameter | mm | Optional, circular only |
| length | First in-plane dimension of rectangular platen | mm | Optional, rectangular only |
| width | Second in-plane dimension of rectangular platen | mm | Optional, rectangular only |
| thickness | Uniform thickness along platen normal | mm | Optional |
| center | Three specimen-frame coordinates, x, y, z, of C | mm | Optional |
| normal_direction | +x, -x, +y, -y, +z, -z | | Required |

A shape-specific dimension requires the corresponding shape, but the reported dimensions need not be complete.

### Material and mechanical parameters

| Parameter | Definition | Unit | Status |
|---|---|---|---|
| material | Reported material designation including grade when available | | Optional |
| elastic_modulus | Young's modulus | MPa | Optional |
| poisson_ratio | Conventional isotropic Poisson's ratio | 1 | Optional |
| density | Mass density | kg/m³ | Optional |

No properties are inferred from material designation.

### Contact parameters

| Parameter | Definition | Unit | Status |
|---|---|---|---|
| contact_condition | Descriptive string of reported physical contact configuration | | Optional |
| lubricant | Reported lubricant identification | | Optional |
| bonding_material | Reported bonding material identification | | Optional |
| friction_coefficient | Reported experimentally characterized coefficient of friction | 1 | Optional |
| intermediate_layers | Ordered array of layer descriptions | | Optional |

Layers are ordered from specimen surface toward the platen body. Each layer is a closed object with optional properties, at least one of which must be supplied:

| Property | Definition | Unit |
|---|---|---|
| material | Layer material identification | |
| thickness | Layer thickness | mm |
| elastic_modulus | Layer material Young's modulus | MPa |
| poisson_ratio | Conventional isotropic Poisson's ratio | 1 |

### Mounting and seating

The optional `seating_type` identifies physical arrangement:

- `fixed`: mounting without an intentional articulating mechanism.
- `spherical`: spherical seat permitting angular adjustment.
- `hinged`: hinge mechanism permitting rotation about an axis.

These descriptions do not impose computational kinematic constraints. A fixed seating arrangement does not imply the platen is stationary.

## Derived geometrical quantities

Nominal bearing-surface area A_p = πD²/4 for a circular platen and A_p = LW for a rectangular platen. Volume V_p = A_p h. These quantities are derived when sufficient inputs are supplied and are not input parameters.

Nominal bearing-surface area is distinct from the actual specimen-platen contact area, which depends on specimen geometry, relative spatial configuration and contact conditions.

## Validation requirements

Structural and intrinsic validation uses JSON Schema Draft 2020-12. No additional intrinsic semantic validator is required.

- Mandatory parameters object containing normal_direction; the signed axis must be one of the six approved identifiers.
- All supplied dimensions, elastic moduli and densities are strictly positive.
- Poisson's ratios satisfy -1 < ν ≤ 0.5.
- Friction coefficients are nonnegative.
- Supplied center is exactly three finite numerical coordinates.
- Shape-specific dimensions require the matching shape; circular and rectangular dimensions are mutually exclusive.
- Intermediate layer array is nonempty when supplied; each layer object has at least one approved property.
- Supplied optional parameter strings are nonempty and contain non-whitespace characters.
- Additional type-specific parameters and layer properties are not admissible.

The common entity schema also applies. Optional omission generates no validation warning. The source dataset must not be altered or supplemented to satisfy validation.

## Dataset-level compatibility

Future dataset-level checks include platen position and compatibility with the specimen, physical compatibility among distinct interfaces, consistency with Test parameters, and compatibility of intermediate layers with the overall configuration. Detailed algorithms, numerical tolerances and graphical reconstruction are deferred. Identity, parent resolution, same-source references and file existence also remain dataset-level checks under BI-15.

## Limitations and exclusions

The current parametrization does not explicitly represent nonplanar surfaces, shapes other than circular or rectangular, nonuniform thickness, normals not aligned with specimen axes, arbitrary in-plane rotation of rectangular platens, detailed nonlinear constitutive properties, testing-machine stiffness and compliance, computational contact laws, loading histories or measurement configurations.

Partially documented experimental configurations are admissible when the mandatory requirements and all supplied constraints are satisfied. No defaults or inferred properties compensate for missing information.

## Scientific references and experimental standards

No platen-specific bibliography or experimental standard catalogue has been established for this pilot. Verified references may be added subsequently when scientifically justified.

Scientific approval basis: PL-D01 through PL-D14, including PL-D12a, and final package acceptance PL-D15, 2026-12-27; see the candidate package decision register and the CIVITA project-management records (CIVITA-ADR-EDB-0018, BI-T02). Canonically integrated under BI-T07 (BI-F13 companion references). Publication is not a formal release (CIVITA-ADR-0004).
