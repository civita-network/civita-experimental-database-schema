# Loading Histories: contributor guide

This guide explains how to describe a loading, a controlled condition or a measured environmental condition of an experiment as a CIVITA Loading History. The full rules are in the [entity guide](LOADING_HISTORIES_ENTITY.md) and in the scientific manual.

## 1. Start with what the publication reports

Record only what the source reports. Every record needs four properties:

```json
{ "loading_id": "LDG0001", "source_id": "SRC0001", "test_id": "TST0001", "loading_category": "mechanical" }
```

Add information as it becomes available. Missing information is acceptable and is never filled in for you, so do not invent a phase, an initial value, a time or a control mode.

## 2. Choose the category and quantity

Pick one of the eight categories: `mechanical`, `thermal`, `hygral`, `fluid_transport`, `chemical`, `electrical`, `magnetic` or `radiative`. Then pick the external quantity applied to the specimen, such as `force`, `displacement`, `temperature`, `relative_humidity`, `pressure` or `molar_concentration`. Quantities that describe the specimen's response, such as nominal stress, strain, CMOD or specimen temperature, are not loading quantities. They may appear only as control targets or termination thresholds.

Use a unit identifier from the CIVITA Units Library (for example `kN`, `mm`, `degC`, `MPa` or `mol_L`) exactly as the publication reports it. Do not convert it.

## 3. Describe the control, if reported

| Situation | `control` |
| --- | --- |
| The machine controls the loading quantity itself (load control, stroke control) | `{"mode": "direct"}` |
| A target such as nominal stress is converted to the loading quantity by a fixed formula | `{"mode": "derived", "target_quantity": "nominal_stress", "transformation": "nominal_stress_to_force", "reference_parameters": {"reference_area": {"value": 7854, "unit": "mm2"}}}` |
| A measured signal (CMOD, deflection, specimen temperature) is regulated in a closed loop | `{"mode": "feedback_loop", "target_quantity": "crack_mouth_opening_displacement", "measurement_device_ids": ["DEV0001"]}` |

Under derived and feedback control, the temporal evolution describes the target. For example, a CMOD rate of 0.0002 mm/s goes in the stage, not the actuator rate. Measured environmental histories (`condition_basis: "measured"`) have no control.

A stage, or a constituent of a repeated sequence, can carry its own `control`. It replaces the inherited control completely, so repeat every property that still applies, such as `target_unit`. Geometric reference parameters (`reference_area`, `reference_length`, `reference_section_modulus`) are strictly positive. `flexural_conversion_coefficient` may be positive or negative, but not zero; report its sign as published.

## 4. Describe the temporal evolution

Divide the history into stages, in chronological order:

| Reported as | Parametrization | Example parameters |
| --- | --- | --- |
| A held level | `constant` | `value` |
| A constant rate | `linear` | `initial_value`, `rate` (or `final_value`) |
| A ramp to a sustained level | `constant_with_initial_ramp` | `initial_value`, `constant_value`, `ramp_rate` |
| Sinusoidal cycles | `sinusoidal` | `minimum_value`, `maximum_value`, `frequency`, `phase`, `number_of_cycles` |
| Triangular, square or trapezoidal cycles | `triangular`, `rectangular`, `trapezoidal` | As for sinusoidal, plus `rise_fraction`, `duty_cycle`, or the four durations |
| A block repeated many times | `repeated_sequence` | `sequence` (the reference block), `period`, `number_of_cycles` |
| Measured or digitized points | `tabulated` | `values` `[[t, q], ...]`, optional `interpolation` |

Times are experimental times in seconds from the beginning of the test. Rates are in the record unit per second. Give either `frequency` or `period`. Supplying both is allowed only if they agree. A zero sinusoidal phase starts at the minimum.

If a stage ends on an event, such as specimen failure, a force threshold or the operator stopping the test, add `termination_criteria`. You may keep a prescribed `end_time` when the source gives one; the stage is still shown and evaluated only at its beginning unless the prescribed law is requested explicitly. The next stage then needs no `begin_time`. Use `transition: "continuous"` or `"discontinuous"` only when the source states it: a transition means the stages are adjacent, so it cannot be combined with a documented interval between them.

For a tabulated stage, the first and last rows define its domain; leave out `begin_time` and `end_time`, or give exactly those times. The last row is the final value of the stage. For a repeated sequence, give `period` or `frequency` when known. Set `reference_extent_complete: true` only when the constituents cover the complete reference cycle from its first beginning to its last end; the period is then derived from them.

A single tabulated row is a point observation. Two point stages at the same time are an error, even with equal values or different control; so are two point constituents at the same time within a reference sequence, and an executed point constituent of a repeated sequence at the same time as a point stage or as an executed point constituent of another repeated sequence. Do not place a point inside an interval stage; a point at the boundary of an interval is allowed. At a shared boundary the following stage governs, so a point immediately before a stage that begins at the same time is kept in the record but does not supply the value there; a point at the end of the last stage governs the end. In a repeated sequence the last executed constituent governs the end, even for a fractional final repetition: the constituent that would start exactly at the end is not started.

Use one representation throughout: if the history is scalar, every stage is scalar, even when `value_type` is omitted.

## 5. Check the record

```bash
CIVITA_COMMON_SCHEMA_DIR=../civita-schema node -e '
import("./tools/validation/loading_histories.mjs").then(({ createLoadingHistoriesValidator }) => {
  const { validateLoadingHistory } = createLoadingHistoriesValidator();
  console.log(JSON.stringify(validateLoadingHistory(JSON.parse(require("fs").readFileSync(process.argv[1], "utf8"))), null, 1));
});' record.json
```

Errors must be fixed. Warnings point to possible inconsistencies worth checking, such as redundant parameters that disagree beyond the computational tolerance of $10^{-9}$ (relative); the record keeps the values as reported and the affected stage is not reconstructed. Qualifiers such as `monotonic`, `periodic`, `cyclic` and `stepwise` are checked against the established history and the prescribed laws and are an error only when contradicted; when the record does not establish them, no diagnostic is given. For example, `periodic` on a single constant stage, `cyclic` on a monotonic ramp, or `stepwise` on a linear ramp is an error. Qualifiers are never added or removed for you. The `unit_dimension_unverified` notice is expected, because unit dimensions cannot be verified yet. Derived values, such as a period computed from the frequency, are reported for checking and are not added to the record.

## 6. Ask when unsure

If the publication is ambiguous, for example about whether the reported rate is a stroke rate or a CMOD rate, record what is certain and explain the ambiguity in `notes`. New categories, quantities, species or parametrizations require scientific approval. Never replace an unknown term with a generic one.
