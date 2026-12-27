# Loading Histories entity

This guide describes the Experimental Database Loading Histories entity, as approved by the project leader on 2026-12-27 (LH-D01 to LH-D21) and recorded in [CIVITA-ADR-EDB-0021](https://github.com/civita-network/civita-project-management/blob/main/decisions/ADR-EDB-0021-loading-histories-entity.md). The consolidated scientific specification, the decision traceability register and the acceptance register are kept in `civita-project-management`. References of the form "specification section n" in the schema, vocabularies and code cite sections of the [consolidated Loading Histories scientific specification](https://github.com/civita-network/civita-project-management/blob/main/workstreams/01-10-loading-histories/specification.md). The approval record cites decisions by range (LH-D01 to LH-D18, LH-D19a to LH-D19n, LH-D20 and LH-D21). Individual decision identifiers are cited only where an available record names them: LH-D17 (Units Library dependency, recorded in Workstream 08.09) and LH-D19n (`nominal_strain`). The original decision transcript is not available. The entity and its vocabularies remain version `1.0.0`, status `draft`, under CIVITA-ADR-0004. Publication to `main` is not a formal release.

| Status | Content |
| --- | --- |
| Approved (LH-D01 to LH-D21) | Record meaning, required and optional properties, categories, the 41 fundamental external loading quantities, the 20 additional control quantities, qualifiers, condition bases, application parameters, Boundary Interface associations and roles, control modes and transformations, termination criteria, the nine temporal parametrizations and their numerical conventions, and the 28 reference scenarios. |
| Implemented and tested | `loading_histories.schema.json`, 12 vocabularies, the schema generator, the shared temporal module, the local validator, and 323 regression tests. These use 28 synthetic reference scenarios, 32 numerical reference cases and 234 focused validation cases. Expected values come from an independent Python reference. |
| Implementation interpretation, flagged for review | The mapping of application parameters to quantities, the reference-parameter names `reference_section_modulus` and `flexural_conversion_coefficient`, signed rise and fall rates, the rule that the repeated-sequence period is never derived from constituent times, and the other items in [Implementation interpretations](#implementation-interpretations). |
| Deferred | Dataset-level validation, Submission and Search adoption, dimensional verification (Units Library, Workstream 08.09), and identification of experimental repetitions. |

## Files

| File | Content |
| --- | --- |
| [`loading_histories.schema.json`](loading_histories.schema.json) | Closed record structure (Draft 2020-12, fail-closed source). Each temporal parametrization is defined under `$defs/temporal_parametrizations/$defs/<term>`. |
| [`concrete-experimental-database-vocab/`](concrete-experimental-database-vocab/) | `loading_categories` (8), `loading_quantities` (61), `loading_history_qualifiers` (7), `condition_bases` (3), `environmental_media` (9), `chemical_species` (25), `pressure_references` (3), `boundary_interface_roles` (8), `control_modes` (3), `control_transformations` (5), `termination_criterion_types` (4), `temporal_parametrizations` (9). |
| [`build_loading_histories_schema.mjs`](build_loading_histories_schema.mjs) | Prints the generated validation schema, with enumerations taken from the vocabularies and the CIVITA-wide Units Library. |
| [`tools/loading_histories/temporal.mjs`](tools/loading_histories/temporal.mjs) | Dependency-free ES module holding the temporal formulas, parameter relations, evaluation, boundary conventions and display sampling. The CIVITA Browser imports the same file at the published commit. |
| [`tools/validation/loading_histories.mjs`](tools/validation/loading_histories.mjs) | Resource checks, schema generation, and structural and semantic validation. |
| [`tests/loading_histories.test.mjs`](tests/loading_histories.test.mjs) | Regression tests. |
| [`tests/reference/loading_histories_reference.py`](tests/reference/loading_histories_reference.py) | Independent Python implementation of the approved formulas. It generates the three fixtures in `tests/fixtures/loading_histories_*.json`, and `--check` verifies them. |

Run the tests with Ajv 8 and a checkout of `civita-schema`:

```bash
CIVITA_COMMON_SCHEMA_DIR=../civita-schema node --test tests/loading_histories.test.mjs
```

## Record structure

A Loading History describes one external loading, controlled condition or measured external environmental condition of one Test. Tests is the sole mandatory parent. Associations with Boundary Interfaces and Measurement Devices are optional functional references, not parent relationships (EDB-LIB-07 amendment).

| Property | Requirement |
| --- | --- |
| `loading_id` (`LDG0001`), `source_id` (`SRC0001`), `test_id` (`TST0001`), `loading_category` | Required. A record with only these four properties is admissible (LH-EX21). |
| `loading_quantity` | Optional. One of the 41 fundamental external loading quantities admissible in the category. |
| `value_type` | Optional: `scalar` or `vector` (three Cartesian components in the inherited Geometry coordinate system). It is checked against the quantity. |
| `unit` | Optional. An identifier from the CIVITA-wide Units Library. Reported units are preserved and never converted. |
| `condition_basis` | Optional: `prescribed`, `measured` or `reported_condition`. A measured environmental history has no control configuration. |
| `qualifiers` | Optional descriptive qualifiers, checked for compatibility. They never replace the temporal evolution. |
| `application_parameters` | Optional: environmental medium, chemical species, pressure reference, and the reference and radiation descriptors. Each parameter must be applicable to the quantity. |
| `boundary_interface_associations` | Optional `{boundary_interface_id, role}` pairs. Each role must be admissible for the quantity. |
| `control` | Optional `direct`, `derived` or `feedback_loop` configuration, with its target, transformation, reference parameters and measurement devices. |
| `temporal_evolution` | Optional ordered stages. Each stage uses one of the nine parametrizations, with optional times, a transition, a stage control (which completely replaces the inherited one) and termination criteria. |
| `notes` | Optional free text. |

Control semantics (specification sections 13 and 14): under `direct` control, or when no control is reported, the temporal values describe the loading quantity. Under `derived` or `feedback_loop` control they describe the control target, for example the CMOD target rather than the actuator displacement. Values of incomparable quantities are never joined. In particular, transition continuity and qualifier checks are skipped across a change of temporal quantity.

## Temporal parametrizations

The nine approved parametrizations are `constant`, `linear`, `constant_with_initial_ramp`, `sinusoidal`, `triangular`, `rectangular`, `trapezoidal`, `repeated_sequence` and `tabulated`. Their formulas, parameters, relations and incomplete-information conventions are stored in `temporal_parametrizations.json` and implemented once in `temporal.mjs`. The manual's Temporal Parametrization Catalog appendix presents them with illustrations.

Numerical conventions:

- Periodic waveforms use $\xi=(t-t_b)/T+\varphi/(2\pi)$, $u=\xi-\lfloor\xi\rfloor$ and $q=q_m+A\,g(u)$. A sinusoid with zero phase begins at its minimum. The rectangular wave begins at its upper level, and the trapezoidal wave begins its rise at the minimum.
- Values are right-continuous: at a shared boundary the incoming stage governs. The value at a terminal boundary is the left limit, so a fractional or completed final cycle never starts another cycle. Tabulated stages return their final observation.
- A repeated sequence is generated by translating its reference sequence. The period is never inferred from constituent times.
- Tabulated values are never interpolated, extrapolated, sorted or smoothed unless `interpolation` is `linear` or `previous`. A single row defines a point domain.
- Undocumented intervals are not filled. A stage with an event-based end is established only at its beginning unless the open-ended law is explicitly requested (`evaluateHistory(record, t, side, { openEnded: true })`).
- Redundant parameters must agree within the computational tolerance $|a-b|\le 10^{-9}\max(|a|,|b|,s)$. This tolerance is not an approved reporting precision.

## Validation outcomes

`createLoadingHistoriesValidator().validateLoadingHistory(record)` returns `{ valid, errors, warnings, unverified, derived }` and never modifies the record.

- Structural errors (`schema_*`): violations of the generated JSON Schema.
- Local scientific errors: for example `category_quantity_mismatch`, `value_type_not_admissible`, `control_transformation_target_mismatch`, `linear_relation_inconsistent`, `periodic_relation_inconsistent`, `transition_continuity_violated`, `stage_overlap` and `sequence_constituent_outside_reference`. The tests list every code.
- Warnings: `transition_across_gap` and `qualifier_monotonic_tabulated_reversal`.
- Unverified: `unit_dimension_unverified`. Dimensional compatibility of units is not verified, because the Units Library does not yet define dimensions.
- Derived values are reported, for example the period from the frequency or the ramp duration. They are never written into the record.
- Incomplete information is admissible and produces no diagnostic.

Dataset-level checks are deferred. They include identifier uniqueness, the existence of the referenced Test, Boundary Interfaces and Measurement Devices, and agreement of their `source_id` and `test_id`. Downstream suitability, such as whether a record is complete enough for Parameter Identification, is not assessed.

## Units Library dependency

Units are taken from the CIVITA-wide Units Library ([CIVITA-ADR-0017](https://github.com/civita-network/civita-project-management/blob/main/decisions/ADR-0017-civita-wide-units-library.md)). Nine SI reference units have no Units Library identifier yet: rad/s², N/m³, W/m³, mol/(m²·s), J/mol, V/m, A/m, 1/(m²·s) and 1/m². For these quantities `si_reference_unit.units_library_term` is `null`, and the dependency is registered under Workstream 08.09. No local unit identifiers have been created.

## Implementation interpretations

The following implementation choices are not explicit in the approved decision text and are flagged for review:

1. Which application parameters apply to which quantities (`loading_quantities.json`).
2. Additional control quantities have no fixed value types or reference units.
3. The SI reference unit "1" is mapped to the Units Library identifier `dimensionless`.
4. Rise rates are nonnegative and fall rates nonpositive (signed convention).
5. Reference parameters are strictly positive. The names `reference_section_modulus` and `flexural_conversion_coefficient` are implementation identifiers.
6. `load_ratio` is restricted to scalar mechanical histories.
7. A transition on the first stage is an error. A measured history with a control configuration is an error. Experimental times are nonnegative.
8. Tabulated `begin_time` and `end_time` must bound the tabulated times, but need not equal them.
9. A stage without control describes the loading quantity, and direct control is not inferred.

## Legacy workbook dispositions

The `loading_histories` sheet of `concrete_data_collection_template.xlsx` was read but not modified. Its columns map as follows:

| Legacy column | Disposition |
| --- | --- |
| `loading_id`, `source_id`, `test_id`, `notes` | Retained unchanged. |
| `device_id` | The generic association is removed. It is migrated only when its scientific function is established: as a `boundary_interface_associations` entry (`BIN`) for the interface through which the loading acts, or as `measurement_device_ids` (`DEV`) in `control` or a termination criterion for instrumentation. A legacy device is not split automatically. |
| `loading_mode` (`loading_mode_types.json`) | Superseded by `loading_category`, `qualifiers` and the temporal parametrization. Legacy terms are not mapped automatically, because `dynamic`, `impulsive` and `reversed_cyclic` have no one-to-one counterpart. The legacy vocabulary is retained for existing consumers. |
| `loading_control_variable` | Becomes `loading_quantity` under direct control, or `control.target_quantity` under derived or feedback control. Which one applies is decided per record. |
| `initial_control_variable_rate` | Becomes a stage `rate` (`linear`) or `ramp_rate` (`constant_with_initial_ramp`). |
| `control_variable_rate_units` | Superseded by `unit`. Rate units are implied by `unit` per second and are not stored. |
| `begin_time_sec`, `end_time_sec` | Become stage `begin_time` and `end_time` (s). |
| `loading_history_file_name` | The numerical contents of a referenced file are preserved inline as `tabulated` values when they are available. The file reference itself is not a schema property, because external numerical file references are excluded. Referenced files are not discarded, and cases where the file contents are unavailable remain unresolved migration cases. |

Recommendations for the workbook are reported for the project owner's review. The workbook is maintained manually.

## Limitations and exclusions

The entity contains no expression language, controller simulation, dependency graph between Loading Histories, loading protocol or apparatus entity, spatial parametrization, external numerical file, tensor history, stochastic parametrization, unit conversion, Measurement Device or Data schema, repetition identifier, or authoring application. Simultaneous Loading Histories of one Test are independent records (LH-EX15). Measured histories of repetitions are separate records identified in `notes` (LH-EX28).
