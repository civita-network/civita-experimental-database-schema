# Tests entity: common infrastructure

This document describes the common infrastructure of the Experimental Database Tests entity under [CIVITA-ADR-EDB-0012](https://github.com/civita-network/civita-project-management/blob/main/decisions/ADR-EDB-0012-tests-entity.md) (TST-01 to TST-21) and its conditioning stages under [CIVITA-ADR-EDB-0016](https://github.com/civita-network/civita-project-management/blob/main/decisions/ADR-EDB-0016-conditioning-types-and-purposes.md) (CT-D01 to CT-D31). The infrastructure is implemented and tested. The first canonical test type, `unconfined_compression`, is scientifically approved under [CIVITA-ADR-EDB-0015](https://github.com/civita-network/civita-project-management/blob/main/decisions/ADR-EDB-0015-unconfined-compression-test-type.md) (UC-01 to UC-14) and integrated, as is `splitting_tension` under [CIVITA-ADR-EDB-0020](https://github.com/civita-network/civita-project-management/blob/main/decisions/ADR-EDB-0020-splitting-tension-test-type.md) (ST-00 to ST-16): Test records of these types can be validated locally. Every other test type is rejected. Five conditioning types and nine conditioning purposes are approved under CIVITA-ADR-EDB-0016, so conditioning histories can be validated locally. Local record validation is not operational dataset ingestion: dataset-level validation and ingestion remain pending. Additional canonical test types are developed incrementally as needed, and completeness of the Test Types vocabulary is not a prerequisite for completing the Tests entity transition.

| Status | Content |
| --- | --- |
| Approved (ADR-EDB-0012) | Record meaning, 14 closed properties, identifiers, repetitions, standards, aliases, age and conditioning conventions, supporting files, entity responsibilities, admissibility, validation levels, lifecycle deferral, legacy reconciliation. |
| Implemented and tested | `tests.schema.json`, `test_types.json` and `conditioning_types.json` infrastructure, the schema generator, the local validator and 55 regression tests using an isolated synthetic fixture. TST-17 to TST-21 are implemented and verified. |
| Approved and implemented (ADR-EDB-0015) | `unconfined_compression`: vocabulary entry, definition, 17 standards, validator registration and 88 regression tests, including the 79 approved synthetic validation cases. See [Approved test types](#approved-test-types). |
| Approved and implemented (ADR-EDB-0020) | `splitting_tension`: vocabulary entry, definition, 13 standards (11 new catalogue entries, 2 reused), validator registration and 81 regression tests, including the 71 approved synthetic validation cases; illustration in `test-figures/`. See [Approved test types](#approved-test-types). |
| Approved and implemented (ADR-EDB-0016) | Conditioning Types (`air_exposure`, `sealed_storage`, `water_immersion`, `surface_wetting`, `unspecified`) and Conditioning Purposes (nine terms), the ten-property conditioning stage, type-specific parameters and conditioning standards derived from the vocabulary, alias rejection, and the regression tests in `tests/conditioning.test.mjs`. See [Conditioning stages](#conditioning-stages). |
| Pending scientific approval | Further canonical test types, including those identified provisionally in TST-14, added incrementally as needed; each is developed in a separate discussion. Completeness of the Test Types vocabulary is not required ([ADR-EDB-0012 amendment](https://github.com/civita-network/civita-project-management/blob/main/decisions/ADR-EDB-0012-tests-entity.md), 2026-12-27). Further conditioning types, purposes, parameters or standards require new scientific approval (CT-D14, CT-D31). |
| Technical proposal, not a scientific decision | The definition format below. The positive-duration chronology (TST-17), omission of empty `parameters` (TST-18), supporting file arrays (TST-19), strict alias naming (TST-20) and silent omission of optional information (TST-21) are approved. |

## Files

| File | Authority |
| --- | --- |
| [`tests.schema.json`](tests.schema.json) | Common record structure (draft 1.0.0). Also holds every approved test type definition under `$defs/test_types/$defs/<term>`, any shared parameter subschemas under `$defs/shared/$defs/<name>`, and the catalogue of applicable external standards in `x-civita-test-standards`. |
| [`test_types.json`](concrete-experimental-database-vocab/test_types.json) | Canonical identifier, scientific purpose (`definition`), aliases with `ambiguous` flags and the pointer to the definition. Approved entries: `unconfined_compression`, `splitting_tension`. |
| [`conditioning_types.json`](concrete-experimental-database-vocab/conditioning_types.json) | Enriched Conditioning Types vocabulary: definitions, inclusion and exclusion criteria, interpretation, aliases with `ambiguous` flags, type-specific parameters and admissible values, typical purposes, applicable conditioning standards, conventions and the conditioning standards catalogue. Five approved terms. |
| [`conditioning_purposes.json`](concrete-experimental-database-vocab/conditioning_purposes.json) | Conditioning Purposes vocabulary: `term`, `display_name`, `definition`. Nine approved terms; no aliases. |
| [`build_tests_schema.mjs`](build_tests_schema.mjs) | Prints the standard Draft 2020-12 validation schema. |
| [`tools/validation/tests.mjs`](tools/validation/tests.mjs) | Resource integrity checks, schema generation, structural and semantic validation, and the registry of test-specific semantic validators. |
| [`tests/tests.test.mjs`](tests/tests.test.mjs), [`tests/fixtures/synthetic_tests_resources.json`](tests/fixtures/synthetic_tests_resources.json) | Regression tests and the clearly identified synthetic fixture. |
| [`tests/conditioning.test.mjs`](tests/conditioning.test.mjs) | Regression tests of the conditioning vocabularies and stage constraints against the authoritative resources (synthetic records TST9101, SRC9101, SPC9101). |
| [`tests/unconfined_compression.test.mjs`](tests/unconfined_compression.test.mjs), [`tests/fixtures/unconfined_compression_validation_cases.json`](tests/fixtures/unconfined_compression_validation_cases.json) | Regression tests of `unconfined_compression` and its 79 approved synthetic validation cases. |
| [`tests/splitting_tension.test.mjs`](tests/splitting_tension.test.mjs), [`tests/fixtures/splitting_tension_validation_cases.json`](tests/fixtures/splitting_tension_validation_cases.json) | Regression tests of `splitting_tension` and its 71 approved synthetic validation cases. |

Each scientific item has one location. The vocabulary names a test type and states its purpose and aliases. The schema definition states its parameters, units, constraints and applicable standards. For conditioning, the enriched `conditioning_types.json` is the single location of the type definitions, parameters and applicable standards (CT-D12); the generator derives the executable stage constraints from it, and the source schema holds only the common stage structure. The validator module holds executable semantic rules. Nothing is duplicated between them.

## Record structure

A Test is a nominal experimental configuration applied to exactly one Specimen configuration (TST-01). Independent executions with the same structured configuration share one record; intentional changes to the structured configuration require a new record. Incidental variability, measured values and observed outcomes do not.

| Property | Type | Requirement |
| --- | --- | --- |
| `test_id` | `^TST[0-9]{4}$` | Required |
| `source_id` | `^SRC[0-9]{4}$` | Required |
| `specimen_id` | `^SPC[0-9]{4}$` | Required |
| `test_type` | Approved canonical identifier | Required. Aliases are rejected. |
| `number_of_repeats` | Integer ≥ 1 | Optional. Omission means unknown or unreported. No default. |
| `age_days` | Number ≥ 0 | Optional. Age at commencement of testing. |
| `conditioning_history` | Nonempty array of stages | Optional |
| `test_standard` | Applicable designation | Optional |
| `test_standard_edition` | String | Optional; requires `test_standard` |
| `test_standard_compliance` | `compliant`, `modified`, `unknown` | Required with `test_standard`; prohibited otherwise |
| `parameters` | Nonempty object | As defined by the test type. Omitted for zero-parameter definitions. |
| `test_setup_files` | Nonempty array of distinct nonempty strings | Optional |
| `test_protocol_files` | Nonempty array of distinct nonempty strings | Optional |
| `notes` | String | Optional |

Age, temperature and humidity properties carry `x-civita-unit` annotations (`days`, `degC`, `percent`) for display; the generator removes all `x-civita-` annotations. No other property is admissible. The record does not reference material batches, geometries, layouts, boundary interfaces, measurement devices or loading histories; those relationships follow the [database hierarchy](database_hierarchy.json), including EDB-LIB-07. Individual repetition identifiers belong to Data. The legacy `test_parameters_file_name` is eliminated in favor of embedded `parameters`.

### Scientific responsibilities

| Information | Entity or resource |
| --- | --- |
| Composition and batch | Material Batches |
| Geometry and its coordinate system | Geometries. All test positions, directions and orientations inherit it; Tests have no coordinate system. |
| Reinforcement | Reinforcement Layouts |
| Nominal physical specimen | Specimens |
| Scientific purpose | Canonical test type |
| Pretest conditioning, test-specific parameters, standards, repetition count | Tests |
| Physical, thermal and hygral interactions during testing | Boundary Interfaces |
| Instrumentation | Measurement Devices |
| Prescribed mechanical and environmental actions, loading control | Loading Histories |
| Observations, observed mechanisms, repetition identifiers | Data |

### Age and conditioning

Age zero is the initial contact between cementitious binder and mixing water, for cast and printed concrete. There is no `age_reference` property, no default and no inferred age. Each conditioning stage is closed to the ten properties of [Conditioning stages](#conditioning-stages). Time-dependent histories within a stage are out of scope.

The validator treats array order as chronology and stages as intervals of positive duration (TST-17, approved):

`0 ≤ start_1 < end_1 ≤ start_2 < end_2 ≤ … ≤ start_n < end_n ≤ age_days`

The upper bound applies when `age_days` is reported. The sequence must admit at least one realization of this chain: every stage, including one with unknown endpoints, must fit a strictly positive duration. Every pair of known values must be compatible with the chain, including values of nonadjacent stages separated by stages without known endpoints, and the age origin. Only the end of a stage and the start of the next stage (or the testing age after the last stage) may coincide, and only the first stage may start at age zero. Gaps and unknown values are admissible. The validator never reorders stages, imputes values or modifies the record. Consequently a known start equal to `age_days`, equal known values separated by at least one whole stage, a first stage ending at age zero, any later stage value of zero and `age_days: 0` with a conditioning history are rejected.

### Conditioning stages

Under CIVITA-ADR-EDB-0016, which supersedes only the five-property stage definition of TST-08, `conditioning_history` remains an optional nonempty array, and each stage is closed to ten properties:

| Property | Type / constraint | Requirement |
| --- | --- | --- |
| `conditioning_type` | Canonical Conditioning Types term | Required. Aliases are rejected. |
| `conditioning_purpose` | Nonempty array of unique canonical Conditioning Purposes terms | Optional |
| `start_age_days`, `end_age_days` | Number ≥ 0, days | Optional |
| `temperature_degC` | Number, °C | Optional for every type |
| `relative_humidity_percent` | Number, 0 to 100 inclusive, percent | Optional for every type |
| `parameters` | Nonempty closed type-specific object | Optional for types with approved parameters; prohibited for `air_exposure` and `unspecified` |
| `conditioning_standard` | One designation applicable to the type | Optional; prohibited for `unspecified` |
| `conditioning_standard_edition` | Reported edition string | Optional; requires `conditioning_standard` |
| `conditioning_standard_compliance` | `compliant`, `modified`, `unknown` | Required with `conditioning_standard`; prohibited otherwise |

A conditioning type classifies the imposed physical or chemical process; a conditioning purpose states the intended evolution or preservation of the material state. They are independent: any approved purpose may be reported for any type, including `unspecified`. Typical purposes in the vocabulary are guidance only and produce no validation restriction or warning (CT-D20). No purpose, temperature, relative humidity, endpoint, parameter, liquid composition, edition or compliance is ever inferred.

| Type | Type-specific parameters (all optional) | Applicable conditioning standards |
| --- | --- | --- |
| `air_exposure` | None | ASTM C31/C31M, ASTM C192/C192M, ASTM C511, EN 12390-2, ISO 1920-3 |
| `sealed_storage` | `sealing_method` (`sealed_container`, `impermeable_wrapping`, `sealed_mold`, `surface_membrane`, `curing_compound`); `sealing_material` (text) | ASTM C31/C31M, ASTM C192/C192M |
| `water_immersion` | `liquid_type` (`tap_water`, `distilled_water`, `deionized_water`, `lime_saturated_water`, `other_aqueous_solution`); `liquid_composition` (text); `immersion_extent` (`complete`, `partial`) | ASTM C31/C31M, ASTM C192/C192M, ASTM C511, EN 12390-2, ISO 1920-3 |
| `surface_wetting` | `wetting_method` (`wet_covering`, `spraying`, `sprinkling`, `ponding`) | ASTM C31/C31M |
| `unspecified` | None | None |

The scientific definitions, inclusion and exclusion criteria, aliases, admissible value definitions, temperature interpretation and standard verification evidence are in `conditioning_types.json` and are not repeated here. Temperature is the conditioning temperature in the environment defined by each type, not the internal specimen temperature; relative humidity describes the reported atmosphere and is admissible for every type, including immersion. Exposure to water or sealing does not imply 100 percent relative humidity (CT-D23 to CT-D25).

**Derived constraints.** The generator reads `conditioning_types.json` and adds, for each approved type, `$defs/conditioning_types/$defs/<term>` with its closed `parameters` object (`false` when the type has none) and its `conditioning_standard` enumeration (`false` when none applies), dispatched by `if conditioning_type = <term>` inside the stage. These definitions exist only in the generated schema; the resource check refuses a source schema that authors them, so there is no competing definition. A free-text parameter is a nonempty string; a categorical parameter admits exactly its listed values.

**Conditioning standards.** The five designations, their external status (active, verified 2026-12-26), current edition at verification and evidence are in the `conditioning_standards` catalogue of `conditioning_types.json`, separate from the test standards of `x-civita-test-standards`. Designation, reported edition, external lifecycle status and reported compliance are distinct; historical reported editions are admissible; validation does not certify compliance. The complete current editions of ASTM C31/C31M and ASTM C192/C192M were not inspected; their associations rest on historical procedural evidence and current catalog status (CT-D31). ASTM C511 is an environmental specification, not a full curing procedure. Document deviations from a standard in the Test `notes`.

**Aliases.** Conditioning type aliases follow the Tests alias rules (TST-20, CT-D10) and are checked by the same resource check, without the `_test` restriction that applies to canonical test types. `water_curing`, `wet_curing`, `moist_curing` and `standard_moist_curing` are ambiguous. A record whose `conditioning_type` exactly equals an alias is rejected with `conditioning_type_alias`, naming the candidate types; any other unapproved value is rejected with `conditioning_type_not_approved`. Aliases never normalize the record, assign a purpose or populate a parameter. Conditioning Purposes has no aliases (CT-D28).

**`unspecified`** is reserved for an explicitly reported stage whose process cannot be identified (CT-D11). It admits common information and purposes, but no parameters or standards; the resource check refuses a vocabulary that gives it either. It is not a fallback for identifiable but unapproved processes. When nothing is reported, omit `conditioning_history`.

### Standards

A record may name one standard. The test type definition lists its applicable designations; a designation outside that list is rejected. Each designation has one catalogue entry with a mandatory external `status` (`active`, `withdrawn`, `unknown`) and an optional `title`. Active and withdrawn standards are both applicable. Three concepts are distinct: the edition reported in the record, the lifecycle status of the external standard and the lifecycle of a CIVITA definition. The last is deferred to first release preparation (TST-15). Validation does not certify compliance. Document modifications in `notes`.

### Aliases

Aliases exist only in `test_types.json`. Each is `{ "alias": "...", "ambiguous": true|false }`. The resource check rejects missing or non-Boolean flags, duplicate aliases within an entry, aliases equal to a canonical identifier, and a shared alias that is not flagged ambiguous in every occurrence.

Under TST-20 every alias follows the CIVITA canonical identifier syntax used for canonical terms, `CANONICAL_IDENTIFIER` in the validator (`^[a-z][a-z0-9]*(?:_[a-z0-9]+)*$`): lowercase letters and digits in groups separated by single underscores, starting with a letter. Uppercase letters, spaces, hyphens, other characters, leading or trailing whitespace and leading, trailing or repeated underscores are rejected. Nonconforming aliases are rejected, never normalized or repaired, so duplicate, canonical-conflict and shared-alias checks compare literal values. The test-specific restriction on canonical names (no `_test` suffix) is not extended to aliases. Other resources differ: the vocabulary README also admits `standard_designation_underscore_separated` terms (for example, uppercase designations in `cement_types.json`), and the civita-schema Reinforcement Library pattern `^[a-z][a-z0-9_]*$` admits repeated and trailing underscores. These discrepancies are outside TST-20 and are unchanged. An alias may be ambiguous with only one implemented type; ambiguity is a scientific judgment, not computed from the vocabulary. A record whose `test_type` exactly equals a registered alias is rejected with code `test_type_alias`, which names the candidate canonical types; any other unapproved value, including a case or spacing variant of an alias, is rejected with `test_type_not_approved`. Submitted values are never transformed. Natural-language normalization, fuzzy matching and alias discovery belong to future Search and Submission applications, not to scientific validation. Preserve the original wording in `notes`. No alias search or submission interface is implemented.

## Approved test types

| Canonical identifier | Approval | Aliases | Parameters | Standards | Semantic validator |
| --- | --- | --- | --- | --- | --- |
| `unconfined_compression` | [CIVITA-ADR-EDB-0015](https://github.com/civita-network/civita-project-management/blob/main/decisions/ADR-EDB-0015-unconfined-compression-test-type.md), UC-01 to UC-14, 2026-12-26 | `uniaxial_compression` (ambiguous) | `compression_axis`: mandatory, `x`, `y` or `z`, no default; closed parameters | 17 designations, including the withdrawn BS 1881-116 and BS 1881-121 | `null`: the approved local structural constraints are complete |
| `splitting_tension` | [CIVITA-ADR-EDB-0020](https://github.com/civita-network/civita-project-management/blob/main/decisions/ADR-EDB-0020-splitting-tension-test-type.md), ST-00 to ST-16, 2026-12-27 | `splitting_tensile_test`, `tensile_splitting_test`, `brazilian_test`, `split_cylinder_test` (none ambiguous) | `loading_axis` and `load_line_axis`: mandatory, `x`, `y` or `z`, no default, must differ; `loaded_width_mm`: optional number > 0, mm; closed parameters | 13 designations, including the withdrawn BS 1881-117, ISO 4108 and IS 5816; ASTM C42/C42M and AASHTO T 24M/T 24 reuse existing catalogue entries; AS 1012.10 has no recorded title | `null`: the approved local constraints are structural; the axis difference is expressed with `not`/`anyOf` in the parameters object |

The authoritative definition of each type is its vocabulary entry and `$defs/test_types/$defs/<term>` in `tests.schema.json`; the standards and their external lifecycle status are in `x-civita-test-standards`. `compression_axis` is the unoriented axis of nominal compressive loading in the coordinate system of the Geometry associated with the Specimen; the Tests entity has no coordinate system of its own. The scientific specification (scope, specimen applicability, geometry compatibility rules, treatment of incomplete legacy orientation, standards, entity responsibilities, references) is maintained in the CIVITA scientific manual in [civita-documentation](https://github.com/civita-network/civita-documentation), not duplicated here. The authoritative configuration illustration, its TikZ source and its PDF and SVG outputs are maintained in this repository under [`test-figures/`](test-figures/README.md), according to the CIVITA Test Figure Design Standard (TF-D01 to TF-D16); the manual includes a derived copy of the PDF.

For `splitting_tension`, `loading_axis` is the unoriented axis of the two opposing nominal compressive line loads and `load_line_axis` the unoriented axis along which both loaded strips extend over the full specimen dimension; the loaded plane they span passes through the specimen centroid, and the remaining axis is the derived nominal tensile axis, which is not stored. `loaded_width_mm` is the nominal (as-specified, unloaded) width of each loaded strip, reported only when both strips have the same nominal width and never inferred from a standard. The following are dataset-level checks, deferred with the other dataset-level validation: geometry-family compatibility (circular cylinders and discs: `load_line_axis` = `z`, `loading_axis` = `x` or `y`; cubes and rectangular prisms: any two distinct axes; other families: physical compatibility), `loaded_width_mm` smaller than the specimen extent along the tensile axis, specimen applicability (single material batch, dispersed fibres admissible, no discrete structural reinforcement, no intentional notch or precrack; ST-05, ST-11) and consistency with boundary interfaces, measurement devices and loading histories. Tests intended to characterize bond at a predetermined interface between separately produced materials are excluded by purpose (ST-12). The equal-width convention is a documented convention of the parameter, not an executable rule.

The geometry compatibility rules of UC-09 (cubes and rectangular prisms: `x`, `y` or `z` subject to physical compatibility; circular cylinders: `z` only, diametral loading excluded; other geometries: physical compatibility), the absence of discrete structural reinforcement and of deliberately applied confinement (UC-01, UC-03), and consistency with boundary interfaces, measurement devices and loading histories are dataset-level checks. They need the associated Specimen, Geometry and apparatus records and are deferred with the other dataset-level validation; no direct entity relationship is added to the Test record.

## Admissibility and the empty vocabulary

Only approved, complete definitions are admissible (TST-12). The source schema fails closed: `test_type`, `conditioning_type` and the `conditioning_purpose` items carry `"not": {}`, so a generic validator reading the source alone rejects every record. The generator replaces this with an exact `enum` when a vocabulary has entries, and keeps `"not": {}` when it is empty, because an empty `enum` is not a valid schema. Proposed or incomplete definitions are kept outside the authoritative files. The resource check refuses a vocabulary entry without a definition, a definition without a vocabulary entry, and a definition that does not explicitly state both `parameters` and `test_standard`.

A completed zero-parameter definition states `"parameters": false`; records of that type omit `parameters`. A missing `parameters` entry marks an incomplete definition and is refused. In records, `parameters` is omitted when no test-specific parameter is required or supplied; when present it must be a nonempty object (`minProperties: 1`), so there is one representation (TST-18, approved).

### Supporting documentation

`test_setup_files` and `test_protocol_files` are optional. When present, each must contain at least one reference and no duplicate within the array. The same reference may appear in both arrays when one document serves both purposes (TST-19, approved). Future dataset-level storage accounting counts each stored file once, regardless of the number of records or properties referencing it; it is not implemented.

## Validation

**Structural validation.** Run `node build_tests_schema.mjs` and validate records with its output as Draft 2020-12. It covers required properties, identifiers, types, ranges, vocabulary membership, standard conditions and applicability, type-specific parameters and unauthorized properties. Each approved type adds `if test_type = <term> then $ref <definition>`.

**Local semantic validation.** `createTestsValidator()` returns `validateTestRecord(record)`, which reports:

| Field | Content |
| --- | --- |
| `valid` | `true` when there are no blocking errors |
| `errors` | Blocking `{ code, path, message }`. Codes: `test_type_not_approved`, `test_type_alias`, `conditioning_type_not_approved`, `conditioning_type_alias`, `schema_<keyword>`, `conditioning_interval_not_increasing`, `conditioning_sequence_contradiction`, `conditioning_exceeds_test_age`, and test-specific codes. |
| `warnings` | Nonblocking data-quality warnings from test-specific validators. None are defined. |
| `missing_information` | Always empty. Retained for interface compatibility. Omitting optional information is not a validation deficiency and generates no error, warning or entry (TST-21). |

Mandatory and conditionally mandatory properties, standard conditions, mandatory test-specific parameters, numerical and categorical constraints and semantic consistency remain enforced. A partially reported conditioning history is still rejected when its known values contradict TST-17.

Scientific validation against the authoritative definitions is distinct from dataset completeness assessment, computational model applicability and suitability for calibration, validation or benchmarking. Those depend on the intended application and are separate future capabilities; no completeness scoring or model-dependent requirement is implemented.

Semantic checks run only on structurally valid records. Test-specific semantic validators are registered in `testTypeSemanticValidators`; every approved type must have an entry (a function or `null`), and entries for other types are refused. A validator receives a frozen copy of the record. Submitted values are never modified.

`checkTestsResources(resources)` performs the vocabulary and definition checks, including alias consistency, and the conditioning resource checks: entry structure, parameter definitions and values, typical purposes and applicable standards referring to approved terms and catalogue designations, every catalogue standard applicable to some type, the `unspecified` restriction and the absence of authored stage constraints. Resource errors throw `TestsResourceError` (`code: "resource_invalid"`) and are never reported as invalid records. Synthetic resources are refused unless `syntheticTestFixture: true` is passed with all resources injected; the authoritative files must contain no synthetic term or standard.

```sh
npm install --no-save --no-package-lock ajv@8.20.0
node --test tests/tests.test.mjs tests/conditioning.test.mjs
```

**Deferred dataset-level validation** (TST-13, not implemented): identifier uniqueness, reference existence within the same source, same-source consistency, applicability of the test type to the Specimen, geometric and physical consistency with Boundary Interfaces, consistency of reported parameters with apparatus, loading control and measurement definitions, repetition counts and identifiers against Data, supporting file existence, storage limits, and human scientific acceptance. Automated checks do not establish scientific suitability.

## Adding an approved test type

Prerequisite: a scientific approval record (ADR or approved discussion record) covering purpose, canonical name, aliases and ambiguity, applicable standards, specimen applicability, parameters with physical definitions, units and ranges, entity responsibilities, illustrations where needed, validation requirements and treatment of incomplete legacy documentation. Do not implement any item that the record leaves open.

1. **Vocabulary entry** in `test_types.json`:

   ```json
   {
     "term": "<canonical_identifier>",
     "definition": "<approved scientific purpose>",
     "aliases": [{ "alias": "<approved_alias>", "ambiguous": false }],
     "schema": "tests.schema.json#/$defs/test_types/$defs/<canonical_identifier>"
   }
   ```

   Canonical identifier and aliases use the canonical identifier syntax (lowercase letters and digits separated by single underscores, starting with a letter), for example `four_point_bending` or `direct_tension`; `Four_Point_Bending`, `four point bending` and `four-point-bending` are rejected (TST-20). These examples illustrate syntax only; they are not approved assignments. The canonical identifier omits the `_test` suffix. Record the approved ambiguity of each alias, including an alias shared with a type not yet implemented. Use `"aliases": []` when none are approved.

2. **Definition** in `tests.schema.json` under `$defs/test_types/$defs/<canonical_identifier>`:

   ```json
   {
     "type": "object",
     "description": "<short reference to the approval record>",
     "properties": {
       "parameters": {
         "type": "object",
         "additionalProperties": false,
         "required": ["<mandatory_parameter>"],
         "properties": {
           "<parameter_name_with_unit_suffix>": {
             "type": "number",
             "description": "<approved physical definition>",
             "exclusiveMinimum": 0,
             "x-civita-unit": "<canonical unit>"
           }
         }
       },
       "test_standard": { "enum": ["<designation>"] }
     },
     "required": ["parameters"]
   }
   ```

   Use `"parameters": false` for a zero-parameter definition and `"test_standard": false` when no standard is applicable. Include `"required": ["parameters"]` exactly when there are mandatory parameters. Numerical parameters need `x-civita-unit`. Express intrinsic conditional requirements inside the parameters schema with standard keywords. Put a subschema used by several types under `$defs/shared/$defs/` and reference it with `$ref`.

3. **Standards**: add each designation once to `x-civita-test-standards` with its verified `status` and optional `title`. Do not invent designations, editions or statuses.

4. **Semantic rules**: add an entry to `testTypeSemanticValidators` in `tools/validation/tests.mjs`, either `null` or a function returning `{ errors, warnings }` for approved relationships that JSON Schema cannot express.

5. **Regression tests** in `tests/tests.test.mjs`: valid minimal and complete records, each mandatory parameter, each bound, closed parameters, standards, semantic rules, and update the assertions on the authoritative resources (admissible types, semantic validator registry, dispatch clauses). Keep the approved validation cases in a clearly identified synthetic fixture, as for `unconfined_compression`.

6. **Illustrations and documentation**: prepare the canonical illustration according to the [CIVITA Test Figure Design Standard](test-figures/test_figure_design_standard.json): `test-figures/tikz/{term}.tex` using the shared `civita_test_style.tex`, the generated `test-figures/generated/{term}.pdf` and `.svg`, the checksums and the panel (d) justification in [`test-figures/README.md`](test-figures/README.md) (checked by `tests/test_figures.test.mjs`). Add the scientific specification and a derived copy of the PDF (`figs/test_types/{term}.pdf`) to the CIVITA scientific manual in civita-documentation (as for `unconfined_compression`), and update this document and the README.

7. **Integration**: run `node --test tests/*.test.mjs`, commit, integrate the latest `main` and publish under the Agent Development Policy. Update the project-management records. The Browser discovers approved definitions automatically. The Browser registers the Test Types, Conditioning Types and Conditioning Purposes vocabularies under the Tests entity; new vocabulary content is published by synchronizing the Browser and website.

Every step except illustrations touches three files: `test_types.json`, `tests.schema.json` and `tools/validation/tests.mjs`, plus the tests.

## Supporting documentation storage policy (approved, not implemented)

TST-10a approves a database-wide policy, verified at dataset ingestion, that limits individual supporting file size and aggregate supporting documentation size per submitted dataset. Limits are configurable administrative parameters, independent of the scientific schemas, and later changes do not invalidate accepted datasets. The suggested 5 MB per file and 20 MB per dataset are provisional pending infrastructure and budget assessment. Scientific data files will need a separate policy. No storage, upload or limit is implemented, and the schema contains no size constraint.

## Legacy resources

`test_types_library.json` and `curing_conditions.json` remain in place as nonauthoritative development material because existing consumers use them; they are not approved definitions and are not referenced by the new schema. The consumers of `curing_conditions.json` (the collection workbook `curing_condition_list`, Submission v9.02 and its digitize skill schema, demonstration datasets) embed copies of its terms. It is therefore retained temporarily, with a `notice` stating its nonauthoritative status and the approved CT-D29 dispositions: `air_curing`, `laboratory_air`, `sealed_curing` and `membrane_curing` are aliases; `water_curing` and `standard_moist_curing` are ambiguous aliases; `lime_saturated_water` is a `liquid_type` value of `water_immersion` when the source supports immersion; `controlled_environment`, `field_curing`, `heat_curing` and `fog_room` are excluded as nondiagnostic; `steam_curing` and `autoclave_curing` are deferred; `no_curing` and `other` are excluded; `unknown` is distinguished from an explicitly reported unidentified stage (`unspecified`) and from an unreported history (omitted). No record is migrated or reclassified automatically. `observed_mechanisms.json` is retained for Data, and `thermal_boundary_conditions.json` and `hygral_boundary_conditions.json` for Boundary Interfaces. The retirement plan and dependency inventory are in the Phase 2 implementation report in the project-management repository.

## Current limitations

- `unconfined_compression` and `splitting_tension` are the admissible test types; further types are added incrementally after separate scientific approval.
- Five conditioning types and nine purposes are admissible. Steam, autoclave, fog, cyclic and other thermal types, quantitative sealed area, immersion depth, wetting liquid composition and regime, and the deferred standards (ASTM C171, C309, C157/C157M, C512/C512M, C1856/C1856M, AASHTO R 39M/R 39 and T 23) require separate scientific approval.
- The titles of the five conditioning standards are not recorded: they were not verified from the issuers in this implementation, and the catalogue holds designation, status, edition at verification and evidence only.
- `temperature_degC` has no bounds, as approved.
- Units are free strings; there is no approved unit vocabulary for parameters.
- The draft Tests entity and its Test Types, Conditioning Types and Conditioning Purposes vocabularies are published read-only in the CIVITA Browser and Explore. No Submission or Search adoption.
- No dataset-level validation, storage or formal release.
