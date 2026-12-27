# Loading Histories entity

This guide describes the Experimental Database Loading Histories entity, as approved by the project leader on 2026-12-27 (LH-D01 to LH-D21) and recorded in [CIVITA-ADR-EDB-0021](https://github.com/civita-network/civita-project-management/blob/main/decisions/ADR-EDB-0021-loading-histories-entity.md). The consolidated scientific specification, the decision traceability register and the acceptance register are kept in `civita-project-management`. References of the form "specification section n" in the schema, vocabularies and code cite sections of the [consolidated Loading Histories scientific specification](https://github.com/civita-network/civita-project-management/blob/main/workstreams/01-10-loading-histories/specification.md). The approval record cites decisions by range (LH-D01 to LH-D18, LH-D19a to LH-D19n, LH-D20 and LH-D21). Individual decision identifiers are cited only where an available record names them: LH-D17 (Units Library dependency, recorded in Workstream 08.09) and LH-D19n (`nominal_strain`). The original decision transcript is not available. The corrective implementation LH-T08.1 applies the corrective decisions LH-R01 to LH-R08, including LH-R07a, approved by the project leader on 2026-12-27 after the independent audit (findings LH-F01 to LH-F15). They are recorded in the [corrective decision register](https://github.com/civita-network/civita-project-management/blob/main/workstreams/01-10-loading-histories/corrective-decision-register.md) and as an amendment to CIVITA-ADR-EDB-0021. The entity and its vocabularies remain version `1.0.0`, status `draft`, under CIVITA-ADR-0004. Publication to `main` is not a formal release.

| Status | Content |
| --- | --- |
| Approved (LH-D01 to LH-D21) | Record meaning, required and optional properties, categories, the 41 fundamental external loading quantities, the 20 additional control quantities, qualifiers, condition bases, application parameters, Boundary Interface associations and roles, control modes and transformations, termination criteria, the nine temporal parametrizations and their numerical conventions, and the 28 reference scenarios. |
| Corrective decisions (LH-R01 to LH-R08, LH-R07a) | Value types and SI reference units of the additional control quantities, signed flexural conversion coefficient, computational tolerance and warning classification of redundant discrepancies, repeated-sequence period derivation with `reference_extent_complete`, tabulated domains and terminal conventions, adjacency and continuity, conservative event-dependent evaluation, qualifier semantics, effective control metadata and representation consistency. |
| Implemented and tested | `loading_histories.schema.json`, 12 vocabularies, the schema generator, the shared temporal module, the local validator, and 528 Loading Histories tests. These use 28 synthetic reference scenarios, 32 numerical reference cases, 234 focused validation cases and 190 corrective regression cases: lists A to I of LH-T08.1, list J (LH-T08.3 mandatory cases for findings LH-F16 to LH-F22) and list K (LH-T08.3 cross-feature verification matrix). Expected values come from an independent Python reference. |
| Awaiting independent verification | The reaudit LH-T08.2 identified findings LH-F16 to LH-F23. The targeted corrective implementation LH-T08.3 is developer-verified and awaits independent verification (LH-T08.5) and project-leader acceptance. |
| Implementation interpretation, flagged for review | The mapping of application parameters to quantities, the reference-parameter names `reference_section_modulus` and `flexural_conversion_coefficient`, signed rise and fall rates, and the other items in [Implementation interpretations](#implementation-interpretations). |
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
| [`tests/reference/loading_histories_reference.py`](tests/reference/loading_histories_reference.py) | Independent Python implementation of the approved formulas. It generates the four fixtures in `tests/fixtures/loading_histories_*.json` (reference scenarios, numerical references, validation cases and corrective regression cases), and `--check` verifies them. |

Run the tests with Ajv 8 and a checkout of `civita-schema`. The repository has no `package.json`, so install Ajv without saving it (do not run `npm ci` here):

```bash
npm install --no-save --no-package-lock ajv@8.20.0
```

```bash
CIVITA_COMMON_SCHEMA_DIR=../civita-schema node --test tests/loading_histories.test.mjs
```

```bash
python3 tests/reference/loading_histories_reference.py --check
```

The full suite (`node --test tests/*.test.mjs`) also needs the dependencies of the `civita-schema` checkout (`npm ci` in that checkout).

## Record structure

A Loading History describes one external loading, controlled condition or measured external environmental condition of one Test. Tests is the sole mandatory parent. Associations with Boundary Interfaces and Measurement Devices are optional functional references, not parent relationships (EDB-LIB-07 amendment).

| Property | Requirement |
| --- | --- |
| `loading_id` (`LDG0001`), `source_id` (`SRC0001`), `test_id` (`TST0001`), `loading_category` | Required. A record with only these four properties is admissible (LH-EX21). |
| `loading_quantity` | Optional. One of the 41 fundamental external loading quantities admissible in the category. |
| `value_type` | Optional: `scalar` or `vector` (three Cartesian components in the inherited Geometry coordinate system). It is checked against the quantity. When it is omitted, the external quantity still has one representation throughout the history (LH-R08): scalar and vector values are never mixed or converted. |
| `unit` | Optional. An identifier from the CIVITA-wide Units Library. Reported units are preserved and never converted. |
| `condition_basis` | Optional: `prescribed`, `measured` or `reported_condition`. A measured environmental history has no control configuration. |
| `qualifiers` | Optional descriptive qualifiers, checked for compatibility. They never replace the temporal evolution. |
| `application_parameters` | Optional: environmental medium, chemical species, pressure reference, and the reference and radiation descriptors. Each parameter must be applicable to the quantity. |
| `boundary_interface_associations` | Optional `{boundary_interface_id, role}` pairs. Each role must be admissible for the quantity. |
| `control` | Optional `direct`, `derived` or `feedback_loop` configuration, with its target, transformation, reference parameters and measurement devices. |
| `temporal_evolution` | Optional ordered stages. Each stage uses one of the nine parametrizations, with optional times, a transition, a stage control (which completely replaces the inherited one) and termination criteria. |
| `notes` | Optional free text. |

Control semantics (specification sections 13 and 14; LH-R08): under `direct` control, or when no control is reported, the temporal values describe the loading quantity; absence of control does not imply direct control. Under `derived` or `feedback_loop` control they describe the control target, for example the CMOD target rather than the actuator displacement. Control is inherited from the history, then the stage (or repeated sequence), then the repeated-sequence constituent, and a supplied control object completely replaces the inherited one. Every evaluated value carries the quantity, unit and representation of its own effective control (`locateHistory` and `evaluateHistory` return `quantity`, `unit` and `valueType`). Equal numbers or equal units do not make two quantities comparable. Comparability with the external quantity is established only through an approved transformation of a derived control; the external quantity is never inferred from a feedback target. Values of incomparable quantities are never joined, and their continuity and qualifier evolution are not verifiable.

Derived-control compatibility (LH-F05): a derived `(target_quantity, loading_quantity)` combination for which no approved transformation exists is an error even when `transformation` is omitted (`control_derived_combination_not_approved`, for example `force` with `nominal_strain`). A vector external quantity cannot use an approved scalar transformation (`control_transformation_representation_incompatible`), whereas a vector external quantity with a scalar feedback target is admissible.

Applicability without a quantity (LH-F12): when `loading_quantity` is omitted, an application parameter or Boundary Interface role that no quantity of the category accepts is an error; for example `positive_terminal` in the `thermal` category.

## Temporal parametrizations

The nine approved parametrizations are `constant`, `linear`, `constant_with_initial_ramp`, `sinusoidal`, `triangular`, `rectangular`, `trapezoidal`, `repeated_sequence` and `tabulated`. Their formulas, parameters, relations and incomplete-information conventions are stored in `temporal_parametrizations.json` and implemented once in `temporal.mjs`. The manual's Temporal Parametrization Catalog appendix presents them with illustrations.

Numerical conventions (LH-R03 to LH-R07a):

- Periodic waveforms use $\xi=(t-t_b)/T+\varphi/(2\pi)$, $u=\xi-\lfloor\xi\rfloor$ and $q=q_m+A\,g(u)$. A sinusoid with zero phase begins at its minimum. The rectangular wave begins at its upper level, and the trapezoidal wave begins its rise at the minimum.
- Values are right-continuous. The *outgoing left limit* $q(t^-)$ of a stage is distinguished from its *individual terminal value*, the value it supplies at its own end: the left limit for analytical parametrizations, so a fractional or completed final cycle never starts another cycle, and the explicitly supplied final observation for a tabulated stage, which may differ from its left limit (with `previous` interpolation, $q(t_n)=q_n$).
- *Incoming ownership*: at a shared boundary the incoming stage governs. When the incoming value is unknown the value is undefined; the outgoing value is never used as a fallback. The governing stage is identified independently of whether its value is established (`locateHistory`). `locateHistory` reports `ownership: "established"` with `stageIndex` for an established governing stage; it never selects a stage silently where stage domains contradict one another or where a domain is unresolved (LH-F17, LH-F19).
- Tabulated stages: the first and last coordinates bound the domain. Explicit `begin_time` and `end_time` must coincide with them; a discrepancy is a quantified warning and the stage is not evaluated (no silent selection). A single row defines a point domain.
- Repeated sequences: the period comes from `period`, from `frequency`, from the intrinsic duration and the number of repetitions, or, only when `reference_extent_complete` is `true`, from the last constituent end minus the first constituent begin. The stage begin is checked against the first constituent begin; event times never establish a period. At an *internal repetition boundary* the incoming repetition governs. At the *final repeated-sequence boundary* the terminal convention of the final executed constituent applies, including fractional final repetitions: for tabulated rows `[0,0]`, `[2,8]` with `previous` interpolation, period 2 s and two cycles, $q(2)=0$ and $q(4)=8$. Large repetition counts are evaluated directly, without expansion. Every reported or derived duration relation, $D=NT$ included, is checked; a discrepancy is a quantified warning, reconstruction is limited, and no repetition beyond the reported count is evaluated (LH-F18). A single-point constituent at the final reference boundary of a complete final repetition is the final executed constituent and governs the terminal time.
- Adjacency and continuity (LH-R06): only `continuous` and `discontinuous` transitions exist; an explicit transition establishes adjacency and may establish one missing shared boundary unless an event intervenes. A transition across a definite gap is an error; an undocumented gap without a transition is admissible. Continuity compares the outgoing left limit with the incoming value; a discrepancy is a quantified warning. Nominal overlap is admissible only when the earlier stage may have terminated on an event. Adjacency of repeated-sequence constituents follows the same rule (LH-F20). Chronology is assessed with established and derived boundaries alike (LH-F17): a beginning derived from the end, the period and the number of cycles is checked against the preceding stage. When redundant information gives several candidate boundaries, the domain is unresolved (LH-F19): only the part common to every candidate is established, a possible overlap is not reported as a definitive `stage_overlap`, the candidates are reported under `limitations`, and no value is evaluated outside the established part.
- Conservative evaluation (LH-R07a): a stage with termination criteria, or with an unknown duration, is evaluated at its beginning only. `evaluateHistory(record, t, side, { openEnded: true })` evaluates the prescribed law within its intrinsic domain, or within the mathematical domain of the parametrization when the end is unknown. Such a value describes the individual prescribed law, not the assembled history: `locateHistory` then returns `conditional: true`, `ownership: "conditional"` and `conditionalStageIndex`, and no `stageIndex` (LH-F21). A stage with an unknown beginning is not evaluated in absolute time. Undocumented intervals are not filled.
- Computational tolerance (LH-R03): $\tau=10^{-9}$. Comparable quantities agree when $|a-b|\le\tau\max(|a|,|b|)$; a residual $R$ when $|R|\le\tau S$, with $S$ the largest participating magnitude. A redundant discrepancy beyond the tolerance is a warning that quantifies the residual, the scale and the relative discrepancy. The values are never recalculated, replaced or averaged, and no undocumented precedence is chosen; the affected stage is not reconstructed and the limitation is reported. The tolerance is not an approved reporting precision.
- Numerical phase (LH-F22): periodic positions are reduced to a local cycle coordinate before comparison with waveform breakpoints, so the breakpoint tolerance does not widen with the cycle index; at $t=10^{12}+0.25$ s with $T=1$ s the quarter-cycle value is returned. The supplied double-precision time is taken as exact; phase already lost in its representation (spacing about $2.2\times10^{-16}|t|$) cannot be recovered.

## Validation outcomes

`createLoadingHistoriesValidator().validateLoadingHistory(record)` returns `{ valid, errors, warnings, unverified, limitations, derived }` and never modifies the record. The `limitations` field (added by LH-T08.1) lists numerical reconstruction limitations (`numerical_reconstruction_ambiguous`); for an unresolved temporal domain, `details.unresolved_domain` gives the candidate boundaries and the established part (LH-T08.3). The same factory provides `classifyLoadingHistoryQualifiers(record)`, the internal qualifier classification `consistent`, `contradicted` or `undetermined`.

- Structural errors (`schema_*`): violations of the generated JSON Schema, including a nonpositive geometric reference parameter or a zero `flexural_conversion_coefficient` (LH-R02).
- Local scientific errors: definite structural, domain, dimensional and scientific contradictions, for example `category_quantity_mismatch`, `value_type_not_admissible`, `control_derived_combination_not_approved`, `value_representation_inconsistent`, `stage_overlap`, `transition_across_gap`, `tabulated_times_not_increasing`, `sequence_constituent_outside_reference`, `load_ratio_undefined`, `qualifier_monotonic_violated`, `qualifier_nonmonotonic_violated` and `qualifier_periodic_violated`. The tests list every code.
- Warnings (LH-R03): redundant numerical discrepancies with the discrepancy quantified (`linear_relation_inconsistent`, `ramp_relation_inconsistent`, `periodic_relation_inconsistent`, `periodic_duration_inconsistent`, `tabulated_endpoint_inconsistent`, `sequence_duration_inconsistent`, `sequence_relation_inconsistent`, `sequence_reference_extent_inconsistent`, `sequence_reference_begin_inconsistent` and the zero-rate codes) and continuity discrepancies (`transition_continuity_discrepancy`). A load ratio discrepancy is a warning (LH-II06).
- Qualifiers (LH-R08) describe the complete prescribed external-quantity history. `monotonic` allows plateaus, requires a change and allows no reversal; `nonmonotonic` requires a reversal. Evidence comes from analytical turning points (phase and partial cycles included), discontinuities and stage values; established values 1, 3, 2 across undocumented intervals demonstrate a reversal, whereas 1, 2, 3 leave monotonicity undetermined. Only the executed history is evidence (LH-F16): unexecuted portions of a fractional repetition are excluded, and a terminal observation is excluded where an incoming stage or repetition governs that time. `periodic` is contradicted when the assembled history is definitively constant, for example with zero amplitude in every stage (specification section 15.4); otherwise regular repetition is not verified and the classification is undetermined. Only a contradiction is an error. Under feedback control the external evolution may be unverifiable.
- Unverified: `unit_dimension_unverified`. Dimensional compatibility of units is not verified, because the Units Library does not yet define dimensions.
- Derived values are reported, for example the period from the frequency, the ramp duration, or a boundary established by adjacency. They are never written into the record.
- Incomplete information is admissible and produces no diagnostic.

Dataset-level checks are deferred. They include identifier uniqueness, the existence of the referenced Test, Boundary Interfaces and Measurement Devices, and agreement of their `source_id` and `test_id`. Downstream suitability, such as whether a record is complete enough for Parameter Identification, is not assessed.

## Units Library dependency

Units are taken from the CIVITA-wide Units Library ([CIVITA-ADR-0017](https://github.com/civita-network/civita-project-management/blob/main/decisions/ADR-0017-civita-wide-units-library.md)). Every one of the 61 quantities has value types and an SI reference unit (LH-R01). Ten SI reference units have no Units Library identifier yet: rad/s², N/m³, W/m³, mol/(m²·s), J/mol, V/m, A/m, 1/(m²·s), 1/m² and m⁻¹ (curvature). Missing units do not imply SI units, and missing value types do not imply scalar values. For these quantities `si_reference_unit.units_library_term` is `null`, and the dependency is registered under Workstream 08.09. No local unit identifiers have been created.

## Implementation interpretations

The following implementation choices are not explicit in the approved decision text and are flagged for review. Superseded items are kept for traceability.

1. Which application parameters apply to which quantities (`loading_quantities.json`), with the LH-F12 correction for an omitted quantity (LH-II01).
2. ~~Additional control quantities have no fixed value types or reference units~~ (LH-II02, superseded by LH-R01).
3. The SI reference unit "1" is mapped to the Units Library identifier `dimensionless`.
4. Rise rates are nonnegative and fall rates nonpositive (signed convention).
5. ~~All reference parameters are strictly positive~~ (LH-II05, superseded by LH-R02: geometric reference parameters are strictly positive and `flexural_conversion_coefficient` is nonzero and signed). The names `reference_section_modulus` and `flexural_conversion_coefficient` are implementation identifiers.
6. `load_ratio` is restricted to scalar mechanical histories; a load ratio discrepancy is a warning (LH-II06, reconciled with LH-R03).
7. A transition on the first stage is an error. A measured history with a control configuration is an error. Experimental times are nonnegative.
8. ~~Tabulated `begin_time` and `end_time` must bound the tabulated times, but need not equal them~~ (LH-II11, superseded by LH-R05).
9. A stage without control describes the loading quantity, and direct control is not inferred.
10. LH-T08.1 interpretations: continuity discrepancies and zero-rate discrepancies are warnings; an established tabulated reversal under `monotonic` is an error; comparability through a transformation is numerical only when every unit is the SI reference unit of its quantity (no conversion engine), and otherwise direction only; unknown-extent periodic, repeated-sequence and tabulated stages contribute no qualifier evidence beyond their established values; the repeated-sequence begin is derived from the first constituent only when `reference_extent_complete` is `true`.
11. LH-T08.3 interpretations: `periodic` is classified as contradicted only for a definitively constant assembled history and is otherwise undetermined; `cyclic` and `stepwise` are not verified. The unresolved-domain rule applies to tabulated endpoint discrepancies, the duration relation $D=NT$ of periodic stages and repeated sequences, and repeated-sequence beginning discrepancies; other redundant relations keep their reported times. Duplicate tabulated times and a fractional final repetition ending exactly at a constituent beginning keep their previous treatment pending project-leader clarification.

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
