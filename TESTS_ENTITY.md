# Tests entity: common infrastructure

This document describes the common infrastructure of the Experimental Database Tests entity under [CIVITA-ADR-EDB-0012](https://github.com/civita-network/civita-project-management/blob/main/decisions/ADR-EDB-0012-tests-entity.md) (TST-01 to TST-16). The infrastructure is implemented and tested. The Tests entity itself is **not operational**: no test type and no conditioning type has been scientifically approved, so every Test record is currently rejected. It is not ready for scientific dataset ingestion.

| Status | Content |
| --- | --- |
| Approved (ADR-EDB-0012) | Record meaning, 14 closed properties, identifiers, repetitions, standards, aliases, age and conditioning conventions, supporting files, entity responsibilities, admissibility, validation levels, lifecycle deferral, legacy reconciliation. |
| Implemented and tested | `tests.schema.json`, `test_types.json` and `conditioning_types.json` infrastructure, the schema generator, the local validator and 43 regression tests using an isolated synthetic fixture. |
| Pending scientific approval | Canonical test identifiers, purposes, aliases and ambiguity, parametrizations, parameter constraints, standard associations and Conditioning Types terms. The eight initial tests are developed in separate discussions (TST-14). |
| Technical proposal, not a scientific decision | The definition format below, the zero-duration inference in conditioning chronology and the `missing_information` report. |

## Files

| File | Authority |
| --- | --- |
| [`tests.schema.json`](tests.schema.json) | Common record structure (draft 1.0.0). Also holds every approved test type definition under `$defs/test_types/$defs/<term>`, any shared parameter subschemas under `$defs/shared/$defs/<name>`, and the catalogue of applicable external standards in `x-civita-test-standards`. |
| [`test_types.json`](concrete-experimental-database-vocab/test_types.json) | Canonical identifier, scientific purpose (`definition`), aliases with `ambiguous` flags and the pointer to the definition. Currently empty. |
| [`conditioning_types.json`](concrete-experimental-database-vocab/conditioning_types.json) | Approved conditioning stage types (curing, environmental exposure, material preconditioning). Currently empty. |
| [`build_tests_schema.mjs`](build_tests_schema.mjs) | Prints the standard Draft 2020-12 validation schema. |
| [`tools/validation/tests.mjs`](tools/validation/tests.mjs) | Resource integrity checks, schema generation, structural and semantic validation, and the registry of test-specific semantic validators. |
| [`tests/tests.test.mjs`](tests/tests.test.mjs), [`tests/fixtures/synthetic_tests_resources.json`](tests/fixtures/synthetic_tests_resources.json) | Regression tests and the clearly identified synthetic fixture. |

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

The validator treats array order as chronology and stages as intervals of positive duration:

`start_0 < end_0 ≤ start_1 < end_1 ≤ … ≤ end_n ≤ age_days`

Every pair of known values must be compatible with this chain, including values of nonadjacent stages separated by stages without known endpoints. Only the end of a stage and the start of the next stage (or the testing age after the last stage) may coincide. Gaps and unknown values are admissible. The validator never reorders stages or fills values. Two consequences of the positive-duration interpretation go beyond the literal wording of TST-08 and await confirmation: a known start equal to `age_days`, and equal known values separated by at least one whole stage, are rejected.

### Standards

A record may name one standard. The test type definition lists its applicable designations; a designation outside that list is rejected. Each designation has one catalogue entry with a mandatory external `status` (`active`, `withdrawn`, `unknown`) and an optional `title`. Active and withdrawn standards are both applicable. Three concepts are distinct: the edition reported in the record, the lifecycle status of the external standard and the lifecycle of a CIVITA definition. The last is deferred to first release preparation (TST-15). Validation does not certify compliance. Document modifications in `notes`.

### Aliases

Aliases exist only in `test_types.json`. Each is `{ "alias": "...", "ambiguous": true|false }`. The resource check rejects missing or non-Boolean flags, duplicate aliases within an entry, aliases equal to a canonical identifier, and a shared alias that is not flagged ambiguous in every occurrence (comparison ignores case and repeated spaces). An alias may be ambiguous with only one implemented type; ambiguity is a scientific judgment, not computed from the vocabulary. A record containing an alias is rejected with code `test_type_alias`, which names the candidate canonical types. Preserve the original wording in `notes`. No alias search or submission interface is implemented.

## Admissibility and the empty vocabulary

Only approved, complete definitions are admissible (TST-12). The source schema fails closed: `test_type` and `conditioning_type` carry `"not": {}`, so a generic validator reading the source alone rejects every record. The generator replaces this with an exact `enum` when a vocabulary has entries, and keeps `"not": {}` when it is empty, because an empty `enum` is not a valid schema. Proposed or incomplete definitions are kept outside the authoritative files. The resource check refuses a vocabulary entry without a definition, a definition without a vocabulary entry, and a definition that does not explicitly state both `parameters` and `test_standard`.

A completed zero-parameter definition states `"parameters": false`; records of that type omit `parameters`. A missing `parameters` entry marks an incomplete definition and is refused.

## Validation

**Structural validation.** Run `node build_tests_schema.mjs` and validate records with its output as Draft 2020-12. It covers required properties, identifiers, types, ranges, vocabulary membership, standard conditions and applicability, type-specific parameters and unauthorized properties. Each approved type adds `if test_type = <term> then $ref <definition>`.

**Local semantic validation.** `createTestsValidator()` returns `validateTestRecord(record)`, which reports:

| Field | Content |
| --- | --- |
| `valid` | `true` when there are no blocking errors |
| `errors` | Blocking `{ code, path, message }`. Codes: `test_type_not_approved`, `test_type_alias`, `schema_<keyword>`, `conditioning_interval_not_increasing`, `conditioning_sequence_contradiction`, `conditioning_exceeds_test_age`, and test-specific codes. |
| `warnings` | Nonblocking data-quality warnings from test-specific validators. None are defined yet. |
| `missing_information` | Unreported optional values (`number_of_repeats`, `age_days`, `conditioning_history`, stage endpoints). Informational only; never blocking. |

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
     "aliases": [{ "alias": "<approved alias>", "ambiguous": false }],
     "schema": "tests.schema.json#/$defs/test_types/$defs/<canonical_identifier>"
   }
   ```

   Lowercase with underscores, no `_test` suffix. Use `"aliases": []` when none are approved.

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

5. **Regression tests** in `tests/tests.test.mjs`: valid minimal and complete records, each mandatory parameter, each bound, closed parameters, standards, semantic rules, and update the assertions that currently expect empty authoritative resources.

6. **Illustrations and documentation**: add approved illustrations where required and update this document and the README.

7. **Integration**: run `node --test tests/*.test.mjs`, commit, integrate the latest `main` and publish under the Agent Development Policy. Update the project-management records. Browser publication follows separately (see the implementation report).

Every step except illustrations touches three files: `test_types.json`, `tests.schema.json` and `tools/validation/tests.mjs`, plus the tests.

## Supporting documentation storage policy (approved, not implemented)

TST-10a approves a database-wide policy, verified at dataset ingestion, that limits individual supporting file size and aggregate supporting documentation size per submitted dataset. Limits are configurable administrative parameters, independent of the scientific schemas, and later changes do not invalidate accepted datasets. The suggested 5 MB per file and 20 MB per dataset are provisional pending infrastructure and budget assessment. Scientific data files will need a separate policy. No storage, upload or limit is implemented, and the schema contains no size constraint.

## Legacy resources

`test_types_library.json` and `curing_conditions.json` remain in place as nonauthoritative development material because existing consumers use them; they are not approved definitions and are not referenced by the new schema. `observed_mechanisms.json` is retained for Data, and `thermal_boundary_conditions.json` and `hygral_boundary_conditions.json` for Boundary Interfaces. The retirement plan and dependency inventory are in the Phase 2 implementation report in the project-management repository.

## Current limitations

- No admissible test or conditioning type; every Test record is rejected.
- Positive-duration chronology interpretation awaits confirmation.
- `temperature_degC` has no bounds, as approved.
- Units are free strings; there is no approved unit vocabulary for parameters.
- No Browser, Explore, Submission or Search adoption.
- No dataset-level validation, storage or formal release.
