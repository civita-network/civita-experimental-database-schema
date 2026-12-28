# Boundary Interfaces entity: common infrastructure

This document describes the common infrastructure of the Experimental Database Boundary Interfaces entity under [CIVITA-ADR-EDB-0014](https://github.com/civita-network/civita-project-management/blob/main/decisions/ADR-EDB-0014-boundary-interfaces-entity.md) (BI-01 to BI-17, including BI-11a and BI-11b). The common infrastructure is implemented and tested. The Boundary Interfaces entity itself is **not operational**: no boundary interface type has been scientifically approved, so every Boundary Interface record is currently rejected. It is not ready for scientific dataset ingestion.

| Status | Content |
| --- | --- |
| Approved (ADR-EDB-0014, Phase 1) | Scientific definition, classification by physical interface configuration, one record per physical interface, minimal closed common record, specimen geometry coordinate system, fully type-specific geometry, multiple phenomena per interface, progressive quantitative characterization, partial records, independent representation from Test parameters, component-specific vocabulary and documentation, optional interface-specific documentation, Tests alias architecture, thermal and hygral reconciliation, structural and intrinsic semantic validation, dataset-level deferral, pilot order, component-level draft lifecycle. |
| Implemented and tested (Phase 2) | `boundary_interfaces.schema.json`, the empty `boundary_interface_types.json`, the schema generator, the local validator with its semantic validator registry, and a focused regression suite using an isolated synthetic fixture. |
| Pending scientific approval | Every canonical boundary interface type: canonical identifier, definition, scope, limitations, aliases and ambiguity, geometrical and physical parametrization, units, constraints, intrinsic semantic rules and reference illustrations. The four approved development pilots (platen, roller, bearing pad, moisture sealing) are candidates only (BI-16); none is admissible. |
| Technical implementation choice, not a scientific decision | The vocabulary entry format, the companion file convention and the validator interface described below. |

## Applicable decisions

| Decision | Content |
| --- | --- |
| [ADR-EDB-0014](https://github.com/civita-network/civita-project-management/blob/main/decisions/ADR-EDB-0014-boundary-interfaces-entity.md) | Boundary Interfaces entity, BI-01 to BI-17 |
| [ADR-EDB-0011](https://github.com/civita-network/civita-project-management/blob/main/decisions/ADR-EDB-0011-experimental-test-and-apparatus-architecture.md) | Separation of Boundary Interfaces and Measurement Devices, component-specific vocabularies, EDB-LIB-07. Its Boundary Interface definition is superseded by BI-01. |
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

There are no direct relationships between Boundary Interfaces, Loading Histories and Measurement Devices (EDB-LIB-07).

## Files

| File | Authority |
| --- | --- |
| [`boundary_interfaces.schema.json`](boundary_interfaces.schema.json) | Common record structure (draft 1.0.0). Also holds every approved type definition under `$defs/boundary_interface_types/$defs/<term>` and any shared technical subschemas under `$defs/shared/$defs/<name>`. |
| [`boundary_interface_types.json`](concrete-experimental-database-vocab/boundary_interface_types.json) | Canonical identifier, scientific definition, scope, limitations, aliases with `ambiguous` flags, the pointer to the type definition and optional companion documentation and illustrations. Currently empty. |
| [`build_boundary_interfaces_schema.mjs`](build_boundary_interfaces_schema.mjs) | Prints the standard Draft 2020-12 validation schema. |
| [`tools/validation/boundary_interfaces.mjs`](tools/validation/boundary_interfaces.mjs) | Resource integrity checks, schema generation, structural and semantic validation, and the registry of type-specific intrinsic semantic validators. |
| [`tests/boundary_interfaces.test.mjs`](tests/boundary_interfaces.test.mjs), [`tests/fixtures/synthetic_boundary_interfaces_resources.json`](tests/fixtures/synthetic_boundary_interfaces_resources.json) | Regression tests and the clearly identified synthetic fixture. |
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

`term`, `definition`, `scope`, `limitations`, `aliases` and `schema` are required; `documentation` and `illustrations` are optional. No other key is admissible: individual types have no version or lifecycle status (BI-17), and parameters are never stated in the vocabulary. Companion paths are relative to `concrete-experimental-database-vocab/`, use slash-separated segments of letters, digits, `.`, `-` and `_`, and must resolve to an existing file; absolute paths, URLs, backslashes and `..` are rejected. `documentation` is a nonempty array of distinct paths; `illustrations` is a nonempty array of `{ file, caption }` with distinct files. The location and format of companion files for individual types are decided with each approved definition.

### Aliases

Aliases follow the Tests alias architecture (TST-05/05a, TST-20):

- Every alias is `{ "alias": "...", "ambiguous": true|false }`; the Boolean flag is mandatory.
- Aliases use the CIVITA canonical identifier syntax `^[a-z][a-z0-9]*(?:_[a-z0-9]+)*$`, the same `CANONICAL_IDENTIFIER` rule exported by `tools/validation/tests.mjs`. Uppercase letters, spaces, hyphens, other characters, surrounding whitespace and leading, trailing or repeated underscores are rejected, never normalized.
- Duplicate aliases within a definition and aliases equal to any canonical identifier are rejected. An alias shared by several types must be flagged ambiguous in every occurrence. An alias may be ambiguous with only one implemented type.
- Comparisons are literal. A record whose `boundary_interface_type` exactly equals a registered alias is rejected with `boundary_interface_type_alias`, naming the candidate canonical types; any other unapproved value, including a case or spacing variant, is rejected with `boundary_interface_type_not_approved`.
- The Tests-specific `_test` suffix restriction on canonical names is not applied to Boundary Interfaces.

Natural-language query normalization and alias discovery belong to future Search and Submission applications. Terms used as illustrations in the Phase 1 discussion are not approved aliases.

## Admissibility and the empty vocabulary

Only approved, complete definitions are admissible (BI-14, BI-17). The source schema fails closed: `boundary_interface_type` carries `"not": {}`, so a generic validator reading the source alone rejects every record. The generator replaces this with an exact `enum` once the vocabulary has entries and keeps `"not": {}` while it is empty, because an empty `enum` is not a valid schema.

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
node --test tests/boundary_interfaces.test.mjs
```

**Deferred dataset-level validation** (BI-15, not implemented): identifier uniqueness, parent Test resolution and same-source consistency, specimen geometry compatibility, physical compatibility among interfaces (geometrical overlap alone is not a failure), consistency with independently reported Test parameters with appropriate tolerances (BI-10), supporting file existence and storage limits, graphical reconstruction of the specimen and its interfaces, and human scientific acceptance. Human acceptance cannot override mandatory automated constraints. Missing optional information that prevents full reconstruction does not invalidate an otherwise admissible record.

## Synthetic testing approach

The regression suite builds synthetic resources from the authoritative common schema and the isolated fixture, whose metadata declares `synthetic: true` and whose terms all start with `synthetic_`. The three synthetic types exercise mandatory, optional, conditional, categorical and bounded parameters (`synthetic_alpha`), an approved zero-parameter definition (`synthetic_beta`) and an optional-only definition with a shared subschema (`synthetic_gamma`), with ambiguous, unambiguous and shared aliases, companion files and semantic errors and warnings. The synthetic types do not represent the four pilots, are never placed in authoritative resources and are never exposed in the Browser. Tests also confirm that the authoritative vocabulary is empty, that the generated and source schemas fail closed and that the pilot candidate names are inadmissible.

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
4. **Companion files**: add approved documentation and illustrations under `concrete-experimental-database-vocab/` and reference them from the entry.
5. **Regression tests** in `tests/boundary_interfaces.test.mjs`: valid minimal and complete records, each mandatory parameter, each bound and condition, closed parameters, semantic rules, and update the assertions that currently expect an empty authoritative vocabulary.
6. **Documentation**: update this document and the README. In civita-documentation, write the authored catalog entry `boundary-interface-types/<term>.tex` and regenerate the manual. The first approved type also activates the dedicated Boundary Interface Types Catalog appendix (BI-T07 under ADR-EDB-0018 BI-F12); the manual generators stop with an error when an approved type exists while the catalog is inactive, and publish only illustrations whose status is `adopted` in `boundary-interface-figures/integrity.json` (see Limitations).
7. **Integration**: run `node --test tests/*.test.mjs`, commit, integrate the latest `main` and publish under the Agent Development Policy. Update the project-management records. The Browser discovers approved definitions from the schema automatically. Public Browser presentation of the Boundary Interface Types vocabulary is a separate milestone that requires approved definitions and publication authorization (BI-17).

## Legacy resources

| Resource | Status | Consumers and future migration |
| --- | --- | --- |
| `devices_and_supports_library.json` (59 terms, one preliminary parametrization, `pad_support`) | Retained as nonauthoritative legacy material until both Boundary Interfaces and Measurement Devices are developed (BI-17). Mixes interfaces, instruments, analytical equipment and the fallback terms `unknown` and `other`. | Scientific Manual Appendix B lists it as legacy; the Browser tests assert it is not registered. Terms do not become approved types. Split its concepts between Boundary Interface and Measurement Device definitions, then archive. |
| `thermal_boundary_conditions.json`, `hygral_boundary_conditions.json` (three terms each, including `unknown`) | Retained for review under BI-13. Describe broad exposure states rather than physical interface configurations. | Scientific Manual Appendix B lists them as retained for review. Consolidate concepts such as sealing, insulation and exposure into individually approved types; unknown conditions are omitted, not modeled. Archive as nonauthoritative and remove from active validation and presentation once dependencies are resolved. |
| `concrete_data_collection_template.xlsx` | Manually maintained by the project owner; not modified. | Still uses the combined apparatus worksheet and legacy environmental fields. Proposed changes are reported to the project leader in the project-management records. |

## Current limitations

- No admissible boundary interface type; every Boundary Interface record is rejected. Common infrastructure readiness is not operational scientific data ingestion readiness.
- Units are free strings; there is no approved unit vocabulary for parameters.
- No dataset-level validation, graphical reconstruction, storage, Submission or Search adoption, Authoring or Auditing Skill, or formal release.
- The Scientific Manual infrastructure for the Boundary Interface Types Catalog is implemented but inactive (BI-T06, ADR-EDB-0018 BI-F12): its generators document every vocabulary entry key and every type definition, but no dedicated appendix is published until the first type is approved and the catalog is activated under BI-T07. The empty vocabulary remains documented in Appendix C.
- Public CIVITA Browser presentation is limited to the read-only draft common entity, authorized for scientific inspection. The Boundary Interface Types vocabulary is not publicly presented until approved definitions exist and publication is authorized.
