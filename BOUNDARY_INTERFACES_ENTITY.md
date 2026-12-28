# Boundary Interfaces entity: common infrastructure and approved types

This document describes the common infrastructure of the Experimental Database Boundary Interfaces entity under [CIVITA-ADR-EDB-0014](https://github.com/civita-network/civita-project-management/blob/main/decisions/ADR-EDB-0014-boundary-interfaces-entity.md) (BI-01 to BI-17, including BI-11a and BI-11b). The common infrastructure is implemented and tested. The first canonical boundary interface type, `platen`, is integrated under BI-T07 (CIVITA-ADR-EDB-0018), so local Boundary Interface records of type `platen` can be validated; every other type is rejected. Local record validation is not dataset ingestion: dataset-level checks, Submission and Search adoption remain pending.

| Status | Content |
| --- | --- |
| Approved (ADR-EDB-0014, Phase 1) | Scientific definition, classification by physical interface configuration, one record per physical interface, minimal closed common record, specimen geometry coordinate system, fully type-specific geometry, multiple phenomena per interface, progressive quantitative characterization, partial records, independent representation from Test parameters, component-specific vocabulary and documentation, optional interface-specific documentation, Tests alias architecture, thermal and hygral reconciliation, structural and intrinsic semantic validation, dataset-level deferral, pilot order, component-level draft lifecycle. |
| Implemented and tested (Phase 2) | `boundary_interfaces.schema.json`, `boundary_interface_types.json`, the schema generator, the local validator with its semantic validator registry, and a focused regression suite using an isolated synthetic fixture. |
| Approved and integrated (BI-T07) | `platen`: scientific decisions PL-D01 to PL-D15 including PL-D12a, accepted under BI-T02; definition, vocabulary entry, companion documentation and adopted reference illustration (see [Adopted boundary interface types](#adopted-boundary-interface-types)). |
| Pending scientific approval | Every other canonical boundary interface type. Roller, bearing pad and moisture sealing remain provisional researcher contribution priorities (BI-16, CIVITA-ADR-EDB-0018), not admissible types. |
| Technical implementation choice, not a scientific decision | The vocabulary entry format and the validator interface described below. The companion reference convention is the approved BI-F13 (Option B). |

## Applicable decisions

| Decision | Content |
| --- | --- |
| [ADR-EDB-0014](https://github.com/civita-network/civita-project-management/blob/main/decisions/ADR-EDB-0014-boundary-interfaces-entity.md) | Boundary Interfaces entity, BI-01 to BI-17 |
| [ADR-EDB-0011](https://github.com/civita-network/civita-project-management/blob/main/decisions/ADR-EDB-0011-experimental-test-and-apparatus-architecture.md) | Separation of Boundary Interfaces and Measurement Devices, component-specific vocabularies, EDB-LIB-07 as amended by CIVITA-ADR-EDB-0021 (2026-12-27). Its Boundary Interface definition is superseded by BI-01. |
| [ADR-EDB-0012](https://github.com/civita-network/civita-project-management/blob/main/decisions/ADR-EDB-0012-tests-entity.md) | Parent Tests entity; alias architecture (TST-05/05a, TST-20), empty parameters (TST-18), supporting files (TST-19), optional information (TST-21) and independent vocabulary publication reused as technical precedent |
| [ADR-EDB-0010](https://github.com/civita-network/civita-project-management/blob/main/decisions/ADR-EDB-0010-specimens-entity.md) | Nominal specimens, geometry references and dataset-level compatibility |
| [ADR-0004](https://github.com/civita-network/civita-project-management/blob/main/decisions/ADR-0004-pre-release-versioning-and-formal-component-releases.md) | Pre-release version `1.0.0`, status `draft`; publication to `main` is not a formal release |
| [ADR-0006](https://github.com/civita-network/civita-project-management/blob/main/decisions/ADR-0006-scientific-terminology-and-resource-classification.md) | Component-specific resources; potential computational reuse does not establish global applicability |
| [ADR-0016](https://github.com/civita-network/civita-project-management/blob/main/decisions/ADR-0016-unified-scientific-contributions.md) | Separation of administrative submission, scientific review and authoritative integration; no new contribution category is introduced here |

## Scientific definition (BI-01)

> A Boundary Interface represents a physical interface through which interactions between an experimental specimen and its external environment are established, controlled, or restricted during testing. It may involve a distinct physical component, a surrounding medium, or a treated or exposed specimen surface. Its interface function does not provide measurements.

The definition is the description of the schema and of `boundary_interfaces` in the [database hierarchy](database_hierarchy.json). Records describe reported physical experimental configurations, including mechanical, thermal, hygral, hydraulic, electrical, chemical and other interactions; they do not describe computational boundary idealizations or unreported interactions.

| Information | Entity or resource |
| --- | --- |
| Physical interactions between the specimen and its environment during testing | Boundary Interfaces |
| Instrumentation | Measurement Devices |
| Prescribed mechanical and environmental actions and histories | Loading Histories |
| Experimental observations and derived quantities | Data |
| Nominal experimental configuration, scientific purpose, pretest conditioning | Tests |
| Specimen geometry and its coordinate system | Geometries, through the Test and Specimen |

Relationships with Loading Histories and Measurement Devices follow EDB-LIB-07 as amended on 2026-12-27 by CIVITA-ADR-EDB-0021 (recorded in CIVITA-ADR-EDB-0011):

| Relationship | Rule |
| --- | --- |
| Mandatory entity parent | Each Boundary Interface record has exactly one parent, the Test named by `test_id` (`database_hierarchy.json`, `parent: tests`). Loading Histories and Measurement Devices also have the Test as their sole mandatory parent. None of the three is a parent or child of another. |
| Loading History references to Boundary Interfaces | Optional. A Loading History may list functional associations in `boundary_interface_associations`; each item names a `boundary_interface_id` (`BIN0001` format), at most once, with an optional `role` from `boundary_interface_roles.json`. These associations are references, not parent relationships, and a missing association does not establish the absence of a physical interface. |
| Measurement Device associations | Optional. Among these three entities, only Loading Histories hold them: `measurement_device_ids` (`DEV0001` format) in a Loading History control configuration or termination criterion. No direct association between Boundary Interfaces and Measurement Devices is defined (EDB-LIB-07); the Measurement Devices entity has not yet been transitioned. |
| Boundary Interface record content | A Boundary Interface record contains no Loading History or Measurement Device reference. No reciprocal association is required or defined. |
| Dataset-level integrity and compatibility | Not checked by local validation (BI-10, BI-15). Dataset validation must establish identifier uniqueness and resolve `test_id`, and resolve each `boundary_interface_id` and `measurement_device_ids` reference of a Loading History within the same source and Test. Dataset-level compatibility assessment (BI-15) is not implemented. |

## Files

| File | Authority |
| --- | --- |
| [`boundary_interfaces.schema.json`](boundary_interfaces.schema.json) | Common record structure (draft 1.0.0). Also holds every approved type definition under `$defs/boundary_interface_types/$defs/<term>` and any shared technical subschemas under `$defs/shared/$defs/<name>`. |
| [`boundary_interface_types.json`](concrete-experimental-database-vocab/boundary_interface_types.json) | Canonical identifier, scientific definition, scope, limitations, aliases with `ambiguous` flags, the pointer to the type definition and optional companion documentation and illustrations. Contains `platen`. |
| [`build_boundary_interfaces_schema.mjs`](build_boundary_interfaces_schema.mjs) | Prints the standard Draft 2020-12 validation schema. |
| [`tools/validation/boundary_interfaces.mjs`](tools/validation/boundary_interfaces.mjs) | Resource integrity checks, schema generation, structural and semantic validation, and the registry of type-specific intrinsic semantic validators. |
| [`tests/boundary_interfaces.test.mjs`](tests/boundary_interfaces.test.mjs), [`tests/fixtures/synthetic_boundary_interfaces_resources.json`](tests/fixtures/synthetic_boundary_interfaces_resources.json) | Regression tests and the clearly identified synthetic fixture. |
| [`tests/platen.test.mjs`](tests/platen.test.mjs), [`tests/fixtures/platen_validation_cases.json`](tests/fixtures/platen_validation_cases.json), [`tests/fixtures/platen_accepted_candidate_fragment.json`](tests/fixtures/platen_accepted_candidate_fragment.json) | Replay of the 76 accepted synthetic platen candidate cases and semantic equivalence with the accepted candidate fragment (byte-identical copies of the package files). |
| [`concrete-experimental-database-vocab/boundary_interface_types/`](concrete-experimental-database-vocab/boundary_interface_types/) | Authorized directory of companion documentation, one subdirectory per canonical identifier (BI-F13). |
| [`boundary-interface-figures/`](boundary-interface-figures/README.md) | Figure Design Standard, integrity register and canonical reference illustrations (CIVITA-ADR-EDB-0019). |
| [`BOUNDARY_INTERFACE_DEVELOPMENT_GUIDELINES.md`](BOUNDARY_INTERFACE_DEVELOPMENT_GUIDELINES.md), [`BOUNDARY_INTERFACE_AUDIT_CHECKLIST.md`](BOUNDARY_INTERFACE_AUDIT_CHECKLIST.md) | Scientific development guidelines and independent audit checklist for individual candidate types (BI-F11, CIVITA-ADR-EDB-0018). They define no scientific content. |

Each scientific item has one location (BI-11a). The vocabulary names a type and states its definition, scope, limitations and aliases, and references its companion documentation. The schema definition states its parameters, units and constraints. The validator module holds executable semantic rules. Nothing is duplicated between them. There is no independent Boundary Interface parametrization library.

## Common record structure (BI-04, BI-11b)

| Property | Type | Requirement |
| --- | --- | --- |
| `boundary_interface_id` | `^BIN[0-9]{4}$` | Required |
| `source_id` | `^SRC[0-9]{4}$` | Required |
| `test_id` | `^TST[0-9]{4}$` | Required. Exactly one parent Test. |
| `boundary_interface_type` | Approved canonical identifier | Required. Aliases are rejected. |
| `parameters` | Nonempty object | As defined by the type. Omitted when no parameter is required or supplied. |
| `supporting_files` | Nonempty array of distinct nonempty strings | Optional |
| `notes` | String | Optional |

No other property is admissible. One record represents one physical interface configuration; physically distinct interfaces, including nominally identical apparatus components, have separate records, while a distributed interface may cover several specimen surfaces in one record (BI-03). A record may characterize several physical phenomena of the same interface through its type-specific parameters (BI-07).

The record deliberately has no `specimen_id`, `geometry_id`, coordinate system, general position or orientation, universal geometrical descriptor, physical phenomenon classification, Measurement Device or Loading History reference, or type version or status. The Test resolves the Specimen and Geometry. Positions and orientations use the coordinate system of that Geometry (BI-05); a type may define local geometric conventions only where their relationship to it is unambiguous. All geometrical and physical parameters, and their mandatory or optional status, are type-specific (BI-06, BI-08).

### Supporting documentation (BI-11b)

`supporting_files` references interface-specific photographs, drawings and technical documents; overall setup documentation remains with the Test (`test_setup_files`). When present the array is nonempty with distinct nonempty references, as in TST-19. A file may be referenced by several records. Supporting files complement, never replace, mandatory structured information. File existence, the TST-10a storage limits and rights are ingestion-level checks and are not part of local validation.

## Vocabulary organization (BI-11a, BI-12)

An approved entry in `boundary_interface_types.json` has this form:

```json
{
  "term": "<canonical_identifier>",
  "definition": "<approved scientific definition>",
  "scope": "<approved scope>",
  "limitations": "<approved limitations>",
  "aliases": [{ "alias": "<approved_alias>", "ambiguous": false }],
  "schema": "boundary_interfaces.schema.json#/$defs/boundary_interface_types/$defs/<canonical_identifier>",
  "documentation": ["<companion documentation path>"],
  "illustrations": [{ "file": "<companion figure path>", "caption": "<caption>" }]
}
```

`term`, `definition`, `scope`, `limitations`, `aliases` and `schema` are required; `documentation` and `illustrations` are optional. No other key is admissible: individual types have no version or lifecycle status (BI-17), and parameters are never stated in the vocabulary. `documentation` is a nonempty array of distinct paths; `illustrations` is a nonempty array of `{ file, caption }` with distinct files. A definition without documentation companions or illustrations remains valid (BI-F02).

### Companion file references (BI-F13)

The project leader approved BI-F13, Option B (2026-12-28, recorded in CIVITA-ADR-EDB-0018): **repository-root-relative companion file references restricted to authorized directories, with integrity verification and no parent-directory traversal.** The convention applies to Boundary Interface Type companion resources only; other vocabularies keep their own conventions.

| Resource | Reference and resolution |
| --- | --- |
| Scientific documentation | `documentation` entry `concrete-experimental-database-vocab/boundary_interface_types/<term>/<name>.md`, a Markdown file directly in the subdirectory named by the entry's own canonical identifier |
| SVG illustration | `illustrations[].file` exactly `boundary-interface-figures/generated/<term>.svg` |
| PDF illustration and TikZ source | Not referenced by the vocabulary: the `boundary-interface-figures/integrity.json` record of `<term>` names `generated/<term>.pdf` and `tikz/<term>.tex` with their SHA-256 checksums |
| Caption | `illustrations[].caption`, the exact accepted caption. It may use the restricted inline markup of the accepted captions: code spans for schema identifiers, `**bold**` vector symbols and `<sub>` subscripts |
| Manual PDF | Derived copy synchronized by civita-documentation from the adopted PDF, with source revision and checksum |
| Browser SVG | The authoritative SVG of this repository, at a recorded source revision |

All paths are resolved against the root of civita-experimental-database-schema. `checkBoundaryInterfacesResources` refuses URLs, absolute paths (including drive letters), backslashes, `..`, empty or `.` segments, characters other than ASCII letters, digits, `.`, `-` and `_` in a segment, paths outside the authorized directory of the reference kind, documentation outside the subdirectory of the entry's own canonical identifier or not in Markdown, illustrations that are not `<term>.svg` of the entry's own identifier, and missing files. Authoritative resolution (`authoritativeCompanionFiles`, `readContainedRepositoryFile`) joins the path to the real repository root, refuses any symbolic link along the path, requires the real path to remain inside the real authorized directory and requires a regular file. An illustration reference additionally requires an `integrity.json` record with status `adopted`, recorded paths consistent with the convention, SHA-256 checksums of the SVG, PDF and TikZ source matching the files, and SVG and PDF content of the right format; candidate illustrations (`candidate_pending_adoption`) cannot be referenced. Consumers in other repositories (civita-documentation generators, CIVITA Browser) apply the same convention and resolve resources only within these directories at a recorded revision; no consumer constructs a path or URL from an unchecked vocabulary value.

### Aliases

Aliases follow the Tests alias architecture (TST-05/05a, TST-20):

- Every alias is `{ "alias": "...", "ambiguous": true|false }`; the Boolean flag is mandatory.
- Aliases use the CIVITA canonical identifier syntax `^[a-z][a-z0-9]*(?:_[a-z0-9]+)*$`, the same `CANONICAL_IDENTIFIER` rule exported by `tools/validation/tests.mjs`. Uppercase letters, spaces, hyphens, other characters, surrounding whitespace and leading, trailing or repeated underscores are rejected, never normalized.
- Duplicate aliases within a definition and aliases equal to any canonical identifier are rejected. An alias shared by several types must be flagged ambiguous in every occurrence. An alias may be ambiguous with only one implemented type.
- Comparisons are literal. A record whose `boundary_interface_type` exactly equals a registered alias is rejected with `boundary_interface_type_alias`, naming the candidate canonical types; any other unapproved value, including a case or spacing variant, is rejected with `boundary_interface_type_not_approved`.
- The Tests-specific `_test` suffix restriction on canonical names is not applied to Boundary Interfaces.

Natural-language query normalization and alias discovery belong to future Search and Submission applications. Terms used as illustrations in the Phase 1 discussion are not approved aliases.

## Admissibility

Only approved, complete definitions are admissible (BI-14, BI-17). The source schema fails closed: `boundary_interface_type` carries `"not": {}`, so a generic validator reading the source alone rejects every record. The generator replaces this with the exact `enum` of the vocabulary (currently `["platen"]`) and one dispatch clause per type; it would keep `"not": {}` for an empty vocabulary, because an empty `enum` is not a valid schema.

A completed zero-parameter definition states `"parameters": false`; records of that type omit `parameters`. A definition without a `parameters` entry is incomplete and is refused. In records `parameters` is omitted when no type-specific parameter is required or supplied; when present it must be a nonempty object (`minProperties: 1`), as in TST-18. The resource check also refuses a vocabulary entry without a definition, a definition without a vocabulary entry, a schema pointer that does not name the entry's own definition, unresolved shared subschemas, open parameter objects, parameters without a physical description, numerical parameters without `x-civita-unit`, and a `required` list inconsistent with the mandatory parameters.

## Validation

**Structural validation.** Run `node build_boundary_interfaces_schema.mjs` and validate records with its output as Draft 2020-12. It covers required properties, identifiers, types, approved vocabulary membership, type-specific parameters including ranges, categorical values and conditional requirements, and unauthorized properties. Each approved type adds `if boundary_interface_type = <term> then $ref <definition>`. The generator removes all `x-civita-` annotations and the `metadata` block.

**Local intrinsic semantic validation.** `createBoundaryInterfacesValidator()` returns `validateBoundaryInterfaceRecord(record)`, which reports:

| Field | Content |
| --- | --- |
| `valid` | `true` when there are no blocking errors |
| `errors` | Blocking `{ code, path, message }`. Codes: `boundary_interface_type_not_approved`, `boundary_interface_type_alias`, `schema_<keyword>` and type-specific codes. |
| `warnings` | Nonblocking data-quality warnings from type-specific validators. None are defined yet. |
| `missing_information` | Always empty; kept for interface consistency with the Tests validator. Omitting optional information is not a validation deficiency and generates no error, warning or entry (BI-09, BI-14). |

Semantic checks run only on structurally valid records. Type-specific validators are registered in `boundaryInterfaceTypeSemanticValidators`; every approved type must have an entry (a function or `null`), and entries for other types are refused. A validator receives a frozen copy of the record and returns `{ errors, warnings }`. Do not duplicate constraints that JSON Schema enforces. Submitted values are never modified, normalized or imputed, and results are deterministic.

`checkBoundaryInterfacesResources(resources)` performs the vocabulary, alias, companion file and definition checks. Resource errors throw `BoundaryInterfacesResourceError` (`code: "resource_invalid"`) and are never reported as invalid records. Synthetic resources are refused unless `syntheticTestFixture: true` is passed with all resources injected; the authoritative files must contain no synthetic term.

```sh
npm install --no-save --no-package-lock ajv@8.20.0
node build_boundary_interfaces_schema.mjs
node --test tests/boundary_interfaces.test.mjs tests/platen.test.mjs tests/boundary_interface_figures.test.mjs
node tools/validation/boundary_interface_figures.mjs
```

**Deferred dataset-level validation** (BI-15, not implemented): identifier uniqueness, parent Test resolution and same-source consistency, specimen geometry compatibility, physical compatibility among interfaces (geometrical overlap alone is not a failure), consistency with independently reported Test parameters with appropriate tolerances (BI-10), supporting file existence and storage limits, graphical reconstruction of the specimen and its interfaces, and human scientific acceptance. Human acceptance cannot override mandatory automated constraints. Missing optional information that prevents full reconstruction does not invalidate an otherwise admissible record.

## Synthetic testing approach

The regression suite builds synthetic resources from the authoritative common schema and the isolated fixture, whose metadata declares `synthetic: true` and whose terms all start with `synthetic_`. The three synthetic types exercise mandatory, optional, conditional, categorical and bounded parameters (`synthetic_alpha`), an approved zero-parameter definition (`synthetic_beta`) and an optional-only definition with a shared subschema (`synthetic_gamma`), with ambiguous, unambiguous and shared aliases, companion files following BI-F13 (held in memory with an in-memory figure integrity record) and semantic errors and warnings. The synthetic types do not represent any pilot, are never placed in authoritative resources and are never exposed in the Browser. Tests also confirm that the authoritative vocabulary contains exactly `platen`, that the source schema fails closed, that the generated schema dispatches only `platen` and that the other pilot names are inadmissible. BI-F13 negative tests cover traversal, absolute paths, URLs, separators, unauthorized directories, symbolic-link escapes in a temporary repository, missing resources, mismatched identifiers, wrong formats, checksum mismatches and candidate status.

## Integrating an approved boundary interface type

Prerequisite: a scientific approval record covering the canonical name, definition, scope and limitations, aliases and ambiguity, geometrical and physical parametrization with parameter definitions, units and constraints, local geometric conventions relative to the specimen Geometry, validation requirements, documentation and illustrations, and treatment of incomplete legacy documentation. Do not implement any item that the record leaves open.

1. **Vocabulary entry** in `boundary_interface_types.json` in the format above. Use `"aliases": []` when none are approved.
2. **Definition** in `boundary_interfaces.schema.json` under `$defs/boundary_interface_types/$defs/<term>`:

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
       }
     },
     "required": ["parameters"]
   }
   ```

   Use `"parameters": false` for an approved zero-parameter definition. Include `"required": ["parameters"]` exactly when there are mandatory parameters. Numerical parameters need `x-civita-unit`. Express conditional requirements inside the parameters schema with standard keywords (`if`/`then`/`else`, `dependentRequired`, `oneOf`). Put a technical subschema used by several types under `$defs/shared/$defs/` and reference it with `$ref` only where its scientific applicability is established.
3. **Semantic rules**: add an entry to `boundaryInterfaceTypeSemanticValidators` in `tools/validation/boundary_interfaces.mjs`, either `null` or a function for approved intrinsic relationships that JSON Schema cannot express.
4. **Companion files** (BI-F13): add approved documentation as `concrete-experimental-database-vocab/boundary_interface_types/<term>/<name>.md`; build the approved illustration in `boundary-interface-figures/` under CIVITA-ADR-EDB-0019, promote its `integrity.json` status to `adopted` in the same revision as the vocabulary entry, and reference `boundary-interface-figures/generated/<term>.svg` with the accepted caption. Illustrations are optional (BI-F02).
5. **Regression tests**: a `tests/<term>.test.mjs` replaying the accepted validation cases (valid minimal and complete records, each mandatory parameter, each bound and condition, closed parameters, semantic rules), and update the assertions on the authoritative vocabulary in `tests/boundary_interfaces.test.mjs` and `tests/boundary_interface_figures.test.mjs`.
6. **Documentation**: update this document and the README. In civita-documentation, write the authored catalog entry `boundary-interface-types/<term>.tex` and regenerate the manual at the new source revision. The dedicated Boundary Interface Types Catalog appendix was activated with the platen under BI-T07; the manual generators publish only illustrations whose status is `adopted` in `boundary-interface-figures/integrity.json`.
7. **Integration**: run `node --test tests/*.test.mjs`, commit, integrate the latest `main` and publish under the Agent Development Policy. Update the project-management records. The Browser reads the vocabulary, definitions and adopted SVG illustrations from this repository at runtime.
8. **Original package archival** (BI-F16): preserve the original, scientifically accepted contribution package unchanged in [`contribution-archive/boundary-interface-types/<term>/`](contribution-archive/README.md) under its original filename, after verifying its SHA-256 checksum, subject to the licensing, confidentiality and contributor authorization requirements for public archival. Complete the archival record of that directory. Archival confers no canonical admissibility; the archive is excluded from validation and from the Browser.

## Legacy resources

Under BI-F14 (CIVITA-ADR-EDB-0018, 2026-12-28) the approved and implemented entity schemas and controlled vocabularies are the authoritative foundation for future development. The three legacy resources below are superseded and nonauthoritative; each carries a `notice` stating this. Their entries, parameters and identifiers are preserved unchanged for existing consumers, without conferring canonical admissibility. No systematic classification, reconciliation, mapping or migration of legacy entries is required, and none is automatic: no legacy term is a Boundary Interface type or alias, and `tests/boundary_interfaces.test.mjs` verifies that every legacy term is rejected. New Boundary Interface and Measurement Device types are developed independently under their approved architectures and development procedures. Physical removal is deferred until consumer dependencies are eliminated.

| Resource | Status | Consumers |
| --- | --- | --- |
| `devices_and_supports_library.json` (59 terms, four common parameters, one preliminary parametrization, `pad_support`) | Superseded and nonauthoritative (BI-F14). Replaced by the Boundary Interfaces entity and the Measurement Devices entity (CIVITA-ADR-EDB-0011, BI-17). | Collection workbook (`device_type_list`, `devices_and_supports` worksheet), Submission v9.02 and its digitize skill schema, demonstration datasets, Scientific Manual Appendix C (legacy compatibility list). The Browser does not register it. |
| `thermal_boundary_conditions.json`, `hygral_boundary_conditions.json` (three terms each, including `unknown`) | Superseded and nonauthoritative (BI-F14). They describe broad exposure states rather than physical interface configurations; thermal and hygral interfaces are developed as individually approved types, and unknown conditions are omitted, not modeled (BI-13). | Collection workbook (`thermal_boundary_condition_list`, `hygral_boundary_condition_list`), Submission v9.02 and its digitize skill schema, demonstration datasets, Scientific Manual Appendix C. The Browser does not register them. |
| `concrete_data_collection_template.xlsx` | Manually maintained by the project owner; not modified. | Still uses the combined apparatus worksheet and legacy environmental fields. Under BI-F14, future workbook revisions are based directly on the approved entity schemas and vocabularies; detailed workbook recommendations are not a Boundary Interfaces closure requirement. |

## Adopted boundary interface types

### `platen` (BI-T07)

| Item | Record |
| --- | --- |
| Scientific approval | PL-D01 to PL-D14 including PL-D12a, and final package acceptance PL-D15 (2026-12-27), after independent verification under BI-T02.4; canonical integration authorized under BI-T07 (2026-12-28) |
| Source package | `cusatis_2026_12_27_1_platen.zip`, SHA-256 `b132152ce2d97263585b9e586044cb57ba3b8a9dba726e8ab95e279bdcc12388` (internal `SHA256SUMS.txt` verified under BI-T02.4). Archival record under BI-F16: [`contribution-archive/boundary-interface-types/platen/`](contribution-archive/boundary-interface-types/platen/README.md); the package itself is not yet deposited (recovery pending) |
| Vocabulary entry | Definition, scope, limitations and empty alias list of `candidate/platen.vocabulary.entry.json`, unchanged; companion references rewritten to the BI-F13 convention; caption replaced by the accepted revised caption (schema revision `b454eba`, accepted under PL-D15) |
| Definition | `candidate/platen.schema.fragment.json` under `$defs/boundary_interface_types/$defs/platen`, with two documented adaptations: the description references the approval record, and the unit annotations `1` and `kg/m³` are written as the equivalent CIVITA-wide Units Library identifiers `dimensionless` and `kg_m3` (CIVITA-ADR-0017), approved under BI-F15. The four substitutions are `poisson_ratio`, `friction_coefficient` and `intermediate_layers[].poisson_ratio` (`1` → `dimensionless`) and `density` (`kg/m³` → `kg_m3`), listed with their JSON Pointers in the [archival record](contribution-archive/boundary-interface-types/platen/README.md#bi-f15-unit-normalization). No property, requirement, constraint, enumeration or condition changed; `tests/platen.test.mjs` verifies the equivalence |
| Semantic registry | `platen: null` (PL-D10: no additional intrinsic semantic validator) |
| Companion documentation | [`platen.md`](concrete-experimental-database-vocab/boundary_interface_types/platen/platen.md) from the package overlay, with editorial adaptations only: the reference illustration link and caption location (now the authoritative SVG and the vocabulary entry; the PNG preview and `caption.txt` are not used), the location of the authoritative definition with the Units Library identifiers, and the approval and integration statement |
| Illustration | `boundary-interface-figures/` `tikz/platen.tex`, `generated/platen.pdf`, `generated/platen.svg`, byte-identical to the accepted assets, promoted from `candidate_pending_adoption` to `adopted` |
| Validation cases | 76 accepted synthetic cases (21 valid, 55 invalid) replayed unchanged against the production validator |

## Current limitations

- Only `platen` is admissible. Local record validation is not operational scientific data ingestion readiness.
- `x-civita-unit` values are not validated against the CIVITA-wide Units Library by the generator; the platen uses Units Library identifiers, verified by its tests. Dimensional verification is a Task 08.09 matter.
- No dataset-level validation, graphical reconstruction, storage, Submission or Search adoption, Authoring or Auditing Skill, or formal release.
- The Boundary Interface Types Catalog of the Scientific Manual is activated with the platen under BI-T07 (dedicated appendix under CIVITA-ADR-DOC-0001); Appendix C points to it.
- The CIVITA Browser presents the Boundary Interface Types vocabulary, with the platen and its adopted SVG, under BI-T07.
- BI-T07 is formally closed (2026-12-28). BI-T08, revised by BI-F14 to legacy resource supersession, is formally closed (2026-12-28). The BI-T09 independent audit (2026-12-28) found the entity ready for formal acceptance subject to minor corrections BI-A01 to BI-A03; their corrective implementation, with BI-F15 to BI-F18 and the O2 correction, is completed and pending targeted independent verification. BI-T09 and the entity remain open until the project leader's formal acceptance.
- The original platen contribution package is not yet deposited in the contribution archive (BI-F16; recovery pending).

## License

This document is CIVITA scientific and technical documentation, licensed under [Creative Commons Attribution 4.0 International (CC BY 4.0)](https://creativecommons.org/licenses/by/4.0/) (BI-F17, CIVITA-ADR-EDB-0018). Attribute CIVITA, the Experimental Database Schema repository and the applicable contributors. Reuse or adaptation does not imply CIVITA scientific approval or endorsement of derivative material. The license does not change any scientific definition, validation requirement or canonical resource status. Schemas, controlled vocabularies, software, illustrations and data keep their separately approved licenses ([LICENSING.md](LICENSING.md)).
