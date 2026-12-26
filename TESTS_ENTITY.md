# Tests entity: common infrastructure

This document describes the common infrastructure of the Experimental Database Tests entity under [CIVITA-ADR-EDB-0012](https://github.com/civita-network/civita-project-management/blob/main/decisions/ADR-EDB-0012-tests-entity.md) (TST-01 to TST-21). The infrastructure is implemented and tested. The first canonical test type, `unconfined_compression`, is scientifically approved under [CIVITA-ADR-EDB-0015](https://github.com/civita-network/civita-project-management/blob/main/decisions/ADR-EDB-0015-unconfined-compression-test-type.md) (UC-01 to UC-14) and integrated: Test records of that type can be validated locally. Every other test type is rejected, and no conditioning type is approved, so a record with a `conditioning_history` is rejected. Local record validation is not operational dataset ingestion: dataset-level validation, the remaining initial test definitions and ingestion are pending, and the Tests entity transition is not complete.

| Status | Content |
| --- | --- |
| Approved (ADR-EDB-0012) | Record meaning, 14 closed properties, identifiers, repetitions, standards, aliases, age and conditioning conventions, supporting files, entity responsibilities, admissibility, validation levels, lifecycle deferral, legacy reconciliation. |
| Implemented and tested | `tests.schema.json`, `test_types.json` and `conditioning_types.json` infrastructure, the schema generator, the local validator and 55 regression tests using an isolated synthetic fixture. TST-17 to TST-21 are implemented and verified. |
| Approved and implemented (ADR-EDB-0015) | `unconfined_compression`: vocabulary entry, definition, 17 standards, validator registration and 88 regression tests, including the 79 approved synthetic validation cases. See [Approved test types](#approved-test-types). |
| Pending scientific approval | The seven remaining initial test definitions (TST-14) and Conditioning Types terms. Each test is developed in a separate discussion. |
| Technical proposal, not a scientific decision | The definition format below. The positive-duration chronology (TST-17), omission of empty `parameters` (TST-18), supporting file arrays (TST-19), strict alias naming (TST-20) and silent omission of optional information (TST-21) are approved. |

## Files

| File | Authority |
| --- | --- |
| [`tests.schema.json`](tests.schema.json) | Common record structure (draft 1.0.0). Also holds every approved test type definition under `$defs/test_types/$defs/<term>`, any shared parameter subschemas under `$defs/shared/$defs/<name>`, and the catalogue of applicable external standards in `x-civita-test-standards`. |
| [`test_types.json`](concrete-experimental-database-vocab/test_types.json) | Canonical identifier, scientific purpose (`definition`), aliases with `ambiguous` flags and the pointer to the definition. One approved entry, `unconfined_compression`. |
| [`conditioning_types.json`](concrete-experimental-database-vocab/conditioning_types.json) | Approved conditioning stage types (curing, environmental exposure, material preconditioning). Currently empty. |
| [`build_tests_schema.mjs`](build_tests_schema.mjs) | Prints the standard Draft 2020-12 validation schema. |
| [`tools/validation/tests.mjs`](tools/validation/tests.mjs) | Resource integrity checks, schema generation, structural and semantic validation, and the registry of test-specific semantic validators. |
| [`tests/tests.test.mjs`](tests/tests.test.mjs), [`tests/fixtures/synthetic_tests_resources.json`](tests/fixtures/synthetic_tests_resources.json) | Regression tests and the clearly identified synthetic fixture. |
| [`tests/unconfined_compression.test.mjs`](tests/unconfined_compression.test.mjs), [`tests/fixtures/unconfined_compression_validation_cases.json`](tests/fixtures/unconfined_compression_validation_cases.json) | Regression tests of `unconfined_compression` and its 79 approved synthetic validation cases. |

Each scientific item has one location. The vocabulary names a test type and states its purpose and aliases. The schema definition states its parameters, units, constraints and applicable standards. The validator module holds executable semantic rules. Nothing is duplicated between them.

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

Age zero is the initial contact between cementitious binder and mixing water, for cast and printed concrete. There is no `age_reference` property, no default and no inferred age. Each conditioning stage has a required `conditioning_type` and optional `start_age_days`, `end_age_days`, nominal `temperature_degC` and `relative_humidity_percent` (0 to 100). Time-dependent histories within a stage are out of scope.

The validator treats array order as chronology and stages as intervals of positive duration (TST-17, approved):

`0 ≤ start_1 < end_1 ≤ start_2 < end_2 ≤ … ≤ start_n < end_n ≤ age_days`

The upper bound applies when `age_days` is reported. The sequence must admit at least one realization of this chain: every stage, including one with unknown endpoints, must fit a strictly positive duration. Every pair of known values must be compatible with the chain, including values of nonadjacent stages separated by stages without known endpoints, and the age origin. Only the end of a stage and the start of the next stage (or the testing age after the last stage) may coincide, and only the first stage may start at age zero. Gaps and unknown values are admissible. The validator never reorders stages, imputes values or modifies the record. Consequently a known start equal to `age_days`, equal known values separated by at least one whole stage, a first stage ending at age zero, any later stage value of zero and `age_days: 0` with a conditioning history are rejected.

### Standards

A record may name one standard. The test type definition lists its applicable designations; a designation outside that list is rejected. Each designation has one catalogue entry with a mandatory external `status` (`active`, `withdrawn`, `unknown`) and an optional `title`. Active and withdrawn standards are both applicable. Three concepts are distinct: the edition reported in the record, the lifecycle status of the external standard and the lifecycle of a CIVITA definition. The last is deferred to first release preparation (TST-15). Validation does not certify compliance. Document modifications in `notes`.

### Aliases

Aliases exist only in `test_types.json`. Each is `{ "alias": "...", "ambiguous": true|false }`. The resource check rejects missing or non-Boolean flags, duplicate aliases within an entry, aliases equal to a canonical identifier, and a shared alias that is not flagged ambiguous in every occurrence.

Under TST-20 every alias follows the CIVITA canonical identifier syntax used for canonical terms, `CANONICAL_IDENTIFIER` in the validator (`^[a-z][a-z0-9]*(?:_[a-z0-9]+)*$`): lowercase letters and digits in groups separated by single underscores, starting with a letter. Uppercase letters, spaces, hyphens, other characters, leading or trailing whitespace and leading, trailing or repeated underscores are rejected. Nonconforming aliases are rejected, never normalized or repaired, so duplicate, canonical-conflict and shared-alias checks compare literal values. The test-specific restriction on canonical names (no `_test` suffix) is not extended to aliases. Other resources differ: the vocabulary README also admits `standard_designation_underscore_separated` terms (for example, uppercase designations in `cement_types.json`), and the civita-schema Reinforcement Library pattern `^[a-z][a-z0-9_]*$` admits repeated and trailing underscores. These discrepancies are outside TST-20 and are unchanged. An alias may be ambiguous with only one implemented type; ambiguity is a scientific judgment, not computed from the vocabulary. A record whose `test_type` exactly equals a registered alias is rejected with code `test_type_alias`, which names the candidate canonical types; any other unapproved value, including a case or spacing variant of an alias, is rejected with `test_type_not_approved`. Submitted values are never transformed. Natural-language normalization, fuzzy matching and alias discovery belong to future Search and Submission applications, not to scientific validation. Preserve the original wording in `notes`. No alias search or submission interface is implemented.

## Approved test types

| Canonical identifier | Approval | Aliases | Parameters | Standards | Semantic validator |
| --- | --- | --- | --- | --- | --- |
| `unconfined_compression` | [CIVITA-ADR-EDB-0015](https://github.com/civita-network/civita-project-management/blob/main/decisions/ADR-EDB-0015-unconfined-compression-test-type.md), UC-01 to UC-14, 2026-12-26 | `uniaxial_compression` (ambiguous) | `compression_axis`: mandatory, `x`, `y` or `z`, no default; closed parameters | 17 designations, including the withdrawn BS 1881-116 and BS 1881-121 | `null`: the approved local structural constraints are complete |

The authoritative definition is the vocabulary entry and `$defs/test_types/$defs/unconfined_compression` in `tests.schema.json`; the standards and their external lifecycle status are in `x-civita-test-standards`. `compression_axis` is the unoriented axis of nominal compressive loading in the coordinate system of the Geometry associated with the Specimen; the Tests entity has no coordinate system of its own. The scientific specification (scope, specimen applicability, geometry compatibility rules, treatment of incomplete legacy orientation, standards, entity responsibilities, references) and the approved four-panel configuration illustration with its TikZ source are maintained in the CIVITA scientific manual in [civita-documentation](https://github.com/civita-network/civita-documentation), not duplicated here.

The geometry compatibility rules of UC-09 (cubes and rectangular prisms: `x`, `y` or `z` subject to physical compatibility; circular cylinders: `z` only, diametral loading excluded; other geometries: physical compatibility), the absence of discrete structural reinforcement and of deliberately applied confinement (UC-01, UC-03), and consistency with boundary interfaces, measurement devices and loading histories are dataset-level checks. They need the associated Specimen, Geometry and apparatus records and are deferred with the other dataset-level validation; no direct entity relationship is added to the Test record.

## Admissibility and the empty vocabulary

Only approved, complete definitions are admissible (TST-12). The source schema fails closed: `test_type` and `conditioning_type` carry `"not": {}`, so a generic validator reading the source alone rejects every record. The generator replaces this with an exact `enum` when a vocabulary has entries, and keeps `"not": {}` when it is empty, because an empty `enum` is not a valid schema. Proposed or incomplete definitions are kept outside the authoritative files. The resource check refuses a vocabulary entry without a definition, a definition without a vocabulary entry, and a definition that does not explicitly state both `parameters` and `test_standard`.

A completed zero-parameter definition states `"parameters": false`; records of that type omit `parameters`. A missing `parameters` entry marks an incomplete definition and is refused. In records, `parameters` is omitted when no test-specific parameter is required or supplied; when present it must be a nonempty object (`minProperties: 1`), so there is one representation (TST-18, approved).

### Supporting documentation

`test_setup_files` and `test_protocol_files` are optional. When present, each must contain at least one reference and no duplicate within the array. The same reference may appear in both arrays when one document serves both purposes (TST-19, approved). Future dataset-level storage accounting counts each stored file once, regardless of the number of records or properties referencing it; it is not implemented.

## Validation

**Structural validation.** Run `node build_tests_schema.mjs` and validate records with its output as Draft 2020-12. It covers required properties, identifiers, types, ranges, vocabulary membership, standard conditions and applicability, type-specific parameters and unauthorized properties. Each approved type adds `if test_type = <term> then $ref <definition>`.

**Local semantic validation.** `createTestsValidator()` returns `validateTestRecord(record)`, which reports:

| Field | Content |
| --- | --- |
| `valid` | `true` when there are no blocking errors |
| `errors` | Blocking `{ code, path, message }`. Codes: `test_type_not_approved`, `test_type_alias`, `schema_<keyword>`, `conditioning_interval_not_increasing`, `conditioning_sequence_contradiction`, `conditioning_exceeds_test_age`, and test-specific codes. |
| `warnings` | Nonblocking data-quality warnings from test-specific validators. None are defined. |
| `missing_information` | Always empty. Retained for interface compatibility. Omitting optional information is not a validation deficiency and generates no error, warning or entry (TST-21). |

Mandatory and conditionally mandatory properties, standard conditions, mandatory test-specific parameters, numerical and categorical constraints and semantic consistency remain enforced. A partially reported conditioning history is still rejected when its known values contradict TST-17.

Scientific validation against the authoritative definitions is distinct from dataset completeness assessment, computational model applicability and suitability for calibration, validation or benchmarking. Those depend on the intended application and are separate future capabilities; no completeness scoring or model-dependent requirement is implemented.

Semantic checks run only on structurally valid records. Test-specific semantic validators are registered in `testTypeSemanticValidators`; every approved type must have an entry (a function or `null`), and entries for other types are refused. A validator receives a frozen copy of the record. Submitted values are never modified.

`checkTestsResources(resources)` performs the vocabulary and definition checks, including alias consistency. Resource errors throw `TestsResourceError` (`code: "resource_invalid"`) and are never reported as invalid records. Synthetic resources are refused unless `syntheticTestFixture: true` is passed with all resources injected; the authoritative files must contain no synthetic term or standard.

```sh
npm install --no-save --no-package-lock ajv@8.20.0
node --test tests/tests.test.mjs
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

6. **Illustrations and documentation**: add the scientific specification and any approved illustration, with its TikZ source and dependencies, to the CIVITA scientific manual in civita-documentation (as for `unconfined_compression`), and update this document and the README.

7. **Integration**: run `node --test tests/*.test.mjs`, commit, integrate the latest `main` and publish under the Agent Development Policy. Update the project-management records. The Browser discovers approved definitions automatically. Public Browser presentation of the Test Types and Conditioning Types vocabularies is a separate milestone, independent of the Tests entity and of each other, that requires scientific approval and publication authorization.

Every step except illustrations touches three files: `test_types.json`, `tests.schema.json` and `tools/validation/tests.mjs`, plus the tests.

## Supporting documentation storage policy (approved, not implemented)

TST-10a approves a database-wide policy, verified at dataset ingestion, that limits individual supporting file size and aggregate supporting documentation size per submitted dataset. Limits are configurable administrative parameters, independent of the scientific schemas, and later changes do not invalidate accepted datasets. The suggested 5 MB per file and 20 MB per dataset are provisional pending infrastructure and budget assessment. Scientific data files will need a separate policy. No storage, upload or limit is implemented, and the schema contains no size constraint.

## Legacy resources

`test_types_library.json` and `curing_conditions.json` remain in place as nonauthoritative development material because existing consumers use them; they are not approved definitions and are not referenced by the new schema. `observed_mechanisms.json` is retained for Data, and `thermal_boundary_conditions.json` and `hygral_boundary_conditions.json` for Boundary Interfaces. The retirement plan and dependency inventory are in the Phase 2 implementation report in the project-management repository.

## Current limitations

- `unconfined_compression` is the only admissible test type; the seven other initial definitions are pending. No conditioning type is admissible, so a record with a `conditioning_history` is rejected.
- `temperature_degC` has no bounds, as approved.
- Units are free strings; there is no approved unit vocabulary for parameters.
- The draft Tests entity and its Test Types vocabulary are published read-only in the CIVITA Browser and Explore. The Conditioning Types vocabulary is not publicly presented until approved and authorized. No Submission or Search adoption.
- No dataset-level validation, storage or formal release.
