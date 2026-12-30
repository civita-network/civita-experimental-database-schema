# Measurement Devices entity

This guide describes the Experimental Database Measurement Devices entity, approved by the project leader on 2026-12-28 (MD-01 to MD-08) and recorded in [CIVITA-ADR-EDB-0022](https://github.com/civita-network/civita-project-management/blob/main/decisions/ADR-EDB-0022-measurement-devices-entity.md). The [consolidated scientific specification](https://github.com/civita-network/civita-project-management/blob/main/workstreams/01-11-measurement-devices/specification.md) is kept in `civita-project-management`. The schema and vocabulary are draft `1.0.0` under CIVITA-ADR-0004; publication to `main` is not a formal release. The entity was independently verified under MD-T04.1 (by a separate session of the same AI system, not human verification) and formally accepted by the project leader on 2026-12-30 under MD-T04, together with the scientific decision MD-09 on the measurement direction tolerance. Formal acceptance is not a formal component release.

## Definition and scope (MD-01)

A Measurement Device is an instrumentation component or system used to measure one or more physical quantities associated with the specimen, experimental apparatus, or external environment. The entity is deliberately minimal: it records what instrumentation was reported, not hardware, electronics, acquisition or signal processing. There is no Measurement Device Library, authoring skill or illustration catalog.

## Resources

| Resource | File |
| --- | --- |
| Entity schema (source, fails closed) | [`measurement_devices.schema.json`](measurement_devices.schema.json) |
| Controlled vocabulary | [`concrete-experimental-database-vocab/measurement_device_types.json`](concrete-experimental-database-vocab/measurement_device_types.json) |
| Validation schema generator | [`build_measurement_devices_schema.mjs`](build_measurement_devices_schema.mjs) |
| Record and reference validator | [`tools/validation/measurement_devices.mjs`](tools/validation/measurement_devices.mjs) |
| Regression tests | [`tests/measurement_devices.test.mjs`](tests/measurement_devices.test.mjs) |

## Record (MD-03)

| Property | Requirement | Content |
| --- | --- | --- |
| `measurement_device_id` | Required | `DEV0001` format, unique within the literature source. |
| `source_id` | Required | `SRC0001` format; the literature source of the parent Test. |
| `test_id` | Required | `TST0001` format; the single parent Test. |
| `measurement_device_type` | Required | One of the 18 canonical types below. |
| `measurement_points` | Optional | Ordered, nonempty array of `[x, y, z]` points in mm. |
| `measurement_direction` | Optional | Dimensionless unit vector `[x, y, z]`. |
| `parameters` | Optional | Approved type-specific parameters only. |
| `notes` | Optional | Sensing technology, original terminology and other information; not machine-readable parametrization. |

No other property is admitted: there is no manufacturer, model, serial number, calibration, accuracy, resolution, sampling frequency, instrument count, inventory, inter-device relationship, or Geometry, Specimen or Boundary Interface reference. A record represents one instrument, one integrated measurement system, or several reported instruments of the same type when individual information is unavailable. Use separate records when individual instruments must be referenced by Loading Histories or Data. The same physical instrument used in different Tests has a separate record in each Test. A Test may have no Measurement Device record: instrumentation is not required for submission and is never inferred from reported quantities.

## Measurement Device Types (MD-02, MD-08)

The vocabulary is flat and classified by scientific measurement function. Each entry has exactly `term`, `definition` and `schema` (the pointer to its type definition). There are no aliases and no `unspecified`, `unknown` or `other` type: create a record only when an approved type can be identified. Document the sensing technology in `notes`. The groups below are documentation categories only. The order of the canonical types, in the vocabulary file, the specification and this table, has no scientific or validation significance (MD-T04, O-03); the resource integrity check compares the file with the approved list in its existing order only to detect unreviewed vocabulary changes.

| Group | Types |
| --- | --- |
| Mechanical | `load_cell`, `displacement_transducer`, `extensometer`, `strain_gauge`, `pressure_transducer`, `rotation_sensor`, `accelerometer`, `torque_transducer` |
| Environmental | `temperature_sensor`, `humidity_sensor`, `moisture_sensor`, `balance` |
| Optical and distributed | `digital_image_correlation`, `camera`, `acoustic_emission` |
| Thermal | `heat_flux_sensor`, `adiabatic_calorimeter`, `isothermal_calorimeter` |

Classification conventions: LVDTs, laser displacement sensors, string potentiometers, dial gauges, clip gauges and length comparators are `displacement_transducer`; thermocouples, thermistors and resistance temperature detectors are `temperature_sensor`; conventional and high-speed cameras are `camera`; fiber optic sensors take the type of their measurement function; relative humidity (`humidity_sensor`) is distinct from material moisture content (`moisture_sensor`). Data acquisition hardware is excluded. CMOD and CTOD gauges are not separate types.

## Type-specific parameters (MD-04)

| Type | Parameter | Dimension | Canonical unit | Definition |
| --- | --- | --- | --- | --- |
| `load_cell` | `force_capacity` | Force | `N` | Rated maximum magnitude of force that the device is designed to measure. |
| `displacement_transducer` | `measurement_range` | Length | `mm` | Total span of the rated displacement measurement interval. |
| `extensometer` | `gauge_length` | Length | `mm` | Reference length over which relative displacement or strain is measured. |
| `strain_gauge` | `gauge_length` | Length | `mm` | Reference length over which relative displacement or strain is measured. |
| `pressure_transducer` | `pressure_capacity` | Pressure | `MPa` | Rated maximum magnitude of pressure that the device is designed to measure. |

All parameters are optional, strictly positive numbers in the canonical unit stated by `x-civita-unit`, an identifier of the [CIVITA-wide Units Library](https://github.com/civita-network/civita-schema/blob/main/libraries/units/units_types.json) (CIVITA-ADR-0017). Each parameter also states its physical dimension with `x-civita-dimension`. The other thirteen types define `parameters: false`. Undefined parameters, parameters of another type and unit-bearing values (for example `{ "value": 100, "unit": "kN" }` or `"100 kN"`) are rejected. Convert reported values to the canonical unit and record the original statement in `notes` where useful.

Canonical units, the physical dimension declaration, the coordinate representation and the identifier uniqueness scope are implementation conventions IC-01, IC-02, IC-03 and IC-05 of the specification (section 10), formally approved at MD-T04 with IC-06 (2026-12-30). The unit-vector tolerance of IC-04 is superseded by the scientific decision MD-09.

## Spatial characterization (MD-05)

`measurement_points` and `measurement_direction` are expressed in the coordinate system of the Geometry of the Specimen tested by the parent Test. There is no instrumentation coordinate system. Points locate the measurement, not the hardware, and may lie inside, on or outside the specimen. Their order is preserved. The direction is the positive measurement direction, a dimensionless unit vector with three finite components. Under MD-09 (2026-12-30, superseding IC-04) it is admissible when its Euclidean norm `n` satisfies `|n − 1| ≤ 10⁻³`, so a 45° direction reported as `[0.707, 0.707, 0]` (`n` ≈ 0.99985) is accepted and `[0.7, 0.7, 0]` (`n` ≈ 0.98995) is rejected. The tolerance accommodates numerical rounding of reported components; it is not an angular measurement uncertainty. Validation never normalizes, rounds or otherwise modifies the submitted components. A future computational measurement operator may normalize the direction explicitly for its own use without modifying the authoritative experimental record. The comparison adds a binary floating-point allowance of a few units in the last place, so that decimal components exactly on the boundary, such as `[0.999, 0, 0]`, are admitted as MD-09 states; this allowance has no physical meaning. Surfaces, volumes, distributed paths and device-specific cardinalities are deferred.

Example records (synthetic):

```json
{ "measurement_device_id": "DEV0001", "source_id": "SRC0001", "test_id": "TST0001", "measurement_device_type": "load_cell" }
```

```json
{
  "measurement_device_id": "DEV0002",
  "source_id": "SRC0001",
  "test_id": "TST0001",
  "measurement_device_type": "extensometer",
  "measurement_points": [[0, -50, 50], [0, -50, 150]],
  "measurement_direction": [0, 0, 1],
  "parameters": { "gauge_length": 100 },
  "notes": "Clip-on extensometer; two LVDTs averaged by the source."
}
```

## Relationships (MD-06)

Tests is the sole mandatory parent. Loading Histories reference Measurement Devices through `measurement_device_ids` in their control configuration and termination criteria (CIVITA-ADR-EDB-0021); each reference must resolve to a device of the same Test and literature source. Measurement Devices hold no reciprocal reference. Data may later reference devices optionally; the property is deferred to the Data entity. The `data.parents: [tests, measurement_devices]` entry of `database_hierarchy.json`, with one optional device per Data record, is provisional: MD-06 allows one or more devices and leaves the property name and cardinality to the Data entity (MD-T04, O-04). A multifunctional apparatus has separate Boundary Interface and Measurement Device records.

## Validation (MD-07)

Install Ajv in this repository, then generate the validation schema:

```sh
npm install --no-save --no-package-lock ajv@8.20.0
CIVITA_COMMON_SCHEMA_DIR=../civita-schema node build_measurement_devices_schema.mjs > measurement_devices.validation.schema.json
```

`CIVITA_COMMON_SCHEMA_DIR` names a civita-schema checkout, from which the authoritative Units Library is read; without it the nonauthoritative, CI-verified compatibility copy of this repository is used and `unitsLibrarySource` reports `compatibility_copy`.

`tools/validation/measurement_devices.mjs` exports:

- `checkMeasurementDevicesResources(resources)`: resource integrity. The vocabulary must hold exactly the 18 approved types in approved order with entries `term`, `definition`, `schema`; no fallback type; each type definition constrains `parameters` only; exactly the five approved parameters, optional, `number` with `exclusiveMinimum: 0`, the approved dimension and its canonical unit, and units present in the Units Library; the source type field fails closed.
- `createMeasurementDevicesValidator(options)` returns `validateMeasurementDeviceRecord(record)`, which returns `{ valid, errors, warnings }` with `{ code, path, message }` diagnostics. It checks the generated schema (mandatory properties, identifier formats, admissible types, parameter admissibility and bounds, three coordinates per point, nonempty point arrays, three-component directions, undefined properties), finite numbers for in-memory input, and the unit direction (MD-09 tolerance `UNIT_VECTOR_TOLERANCE` = 10⁻³). Codes include `measurement_device_type_not_approved`, `measurement_device_type_fallback_prohibited`, `measurement_direction_not_unit`, `nonfinite_number` and `schema_<keyword>`.
- `validateMeasurementDeviceReferences({ tests, measurement_devices, loading_histories })`: dataset-level checks of identifier uniqueness within the literature source (`measurement_device_id_duplicate`), Test resolution (`test_unresolved`, `test_source_mismatch`) and Loading History references (`measurement_device_unresolved`, `measurement_device_cross_test_reference`, `measurement_device_cross_source_reference`). It expects individually valid records; record ingestion remains unavailable.

Records are never modified. Accepted limitations of the initial implementation (MD-T04, O-05): a single direction cannot describe circumferential gauges or other distributed measurement domains (surfaces, volumes, paths). Not validated: whether points lie on a particular surface, whether a direction suits a device, whether capacity or accuracy suffices, and whether a test type requires particular instrumentation.

Run the tests:

```sh
CIVITA_COMMON_SCHEMA_DIR=../civita-schema node --test tests/measurement_devices.test.mjs
```

## Future extensions

A new type or parameter requires scientific approval. Add the vocabulary entry and its `$defs/measurement_device_types/$defs/<term>` definition, add the type and any parameter to `APPROVED_MEASUREMENT_DEVICE_TYPES` and `APPROVED_PARAMETERS` in the validator (and a canonical unit for a new dimension to `CANONICAL_UNITS`), extend the tests, and synchronize the Scientific Manual and the Browser presentation. Keep existing parameters optional so that existing records remain valid. The common record does not change.

## Legacy

`devices_and_supports_library.json` is superseded and nonauthoritative (BI-F14). It is unchanged, still available to existing consumers, and neither migrated nor mapped to the new vocabulary. No aliases are generated from it.
