# CIVITA Experimental Database Schemas

This repository defines the experimental database hierarchy, record schemas, and [controlled vocabularies](concrete-experimental-database-vocab/README.md).

Units are not defined here. The CIVITA-wide Units Library is a global resource maintained in [civita-schema](https://github.com/civita-network/civita-schema/blob/main/libraries/units/README.md) (CIVITA-ADR-0017); the Experimental Database consumes it. `concrete-experimental-database-vocab/units_types.json` is only a nonauthoritative, automatically verified [compatibility copy](concrete-experimental-database-vocab/README.md#units-library-compatibility-copy).

## Tests and experimental apparatus architecture

The current draft [database hierarchy](database_hierarchy.json) follows [CIVITA-ADR-EDB-0011](https://github.com/civita-network/civita-project-management/blob/main/decisions/ADR-EDB-0011-experimental-test-and-apparatus-architecture.md). It replaces the former `devices_and_supports` entity with `boundary_interfaces` (`boundary_interface_id`, BIN0001) and `measurement_devices` (`measurement_device_id`, DEV0001), each associated with a test and its literature source. Boundary Interfaces describe physical interfaces through which interactions between the specimen and its external environment are established, controlled or restricted during testing, under the revised definition of [CIVITA-ADR-EDB-0014](https://github.com/civita-network/civita-project-management/blob/main/decisions/ADR-EDB-0014-boundary-interfaces-entity.md) (BI-01); Measurement Devices describe instrumentation used to measure quantities. A multifunctional apparatus may have separate records for its functions.

Tests, Boundary Interfaces and Measurement Devices will use component-specific controlled vocabularies and entity schemas with common and type-specific parameters, not independent parametrization libraries. The vocabularies are `test_types.json` (implemented; approved types `unconfined_compression` and `splitting_tension`), `boundary_interface_types.json` (implemented; approved type `platen`) and `measurement_device_types.json` (implemented; 18 approved types, CIVITA-ADR-EDB-0022). The legacy registries `test_types_library.json` and `devices_and_supports_library.json` are superseded, nonauthoritative material retained only for existing consumers (TST-16; BI-F14).

Loading Histories have Tests as their sole mandatory parent and optional functional references to Boundary Interfaces (`boundary_interface_associations`) and Measurement Devices (`measurement_device_ids`) (CIVITA-ADR-EDB-0021). Measurement Device references are resolved within the same Test and literature source by the [Measurement Devices reference validator](MEASUREMENT_DEVICES_ENTITY.md#validation-md-07). Data retain a mandatory test association and a conceptual optional Measurement Device association, deferred to the Data entity. The hierarchy alone does not enforce dataset integrity. The manually maintained workbook, scientific manual and downstream application representations still require subsequent reconciliation.

## Literature sources

The [literature sources schema](literature_sources.schema.json) uses the [Literature Source Types vocabulary](concrete-experimental-database-vocab/source_types.json). Experimental records identify their source using `source_id` in the `SRC0001` format. The [database hierarchy](database_hierarchy.json) requires exactly one literature source per submission and the same `source_id` on every associated record. Record `authors` as a single string in publication order.

### Validate literature source records

The `x-civita-vocabulary` annotation on `source_type` names the vocabulary file relative to the schema file. Run [the schema generator](build_literature_sources_schema.mjs) with Node.js before dataset validation. It reads the `term` values from that file and emits a Draft 2020-12 validation schema with an `enum` for `source_type`. Use the generated schema to validate every record in the dataset's `literature_sources` collection. An unknown `source_type` fails validation.

To validate one record with Node.js and PowerShell 7.5 or later, run these commands from the repository root:

```powershell
$schema = node ./build_literature_sources_schema.mjs | Out-String
if ($LASTEXITCODE -ne 0) { throw 'Could not build the literature sources schema' }
if (-not (Test-Json -LiteralPath ./literature_source.json -Schema $schema)) {
    throw 'Invalid literature source record'
}
```

## Keywords

The [keywords schema](keywords.schema.json) defines free-text keyword records for the Experimental Database. Each keyword record carries the `source_id` of its literature source.

At final submission, validate the `keywords` array against the schema. Its `minItems: 3` sets a minimum for the whole array. A dataset with multiple literature sources also needs a count for every source listed in `literature_sources`, including sources with zero keyword records. Count only records whose `source_id` matches the source. Reject the final submission if any source has fewer than three keywords. Defer both minimums when saving work in progress.

This PowerShell 7.5 example assumes `$dataset` contains the final submission and its source references have already been checked.

```powershell
$keywordJson = ConvertTo-Json -InputObject @($dataset.keywords) -Depth 5
if (-not (Test-Json -Json $keywordJson -SchemaFile ./keywords.schema.json)) {
    throw 'Invalid keyword collection'
}
foreach ($source in $dataset.literature_sources) {
    $count = @($dataset.keywords | Where-Object { $_.source_id -ceq $source.source_id }).Count
    if ($count -lt 3) {
        throw "Fewer than three keywords for $($source.source_id)"
    }
}
```

## Reinforcement components

Use the [reinforcement components schema](reinforcement_components.schema.json) for reusable reinforcement components (CIVITA-ADR-EDB-0007 and CIVITA-ADR-EDB-0008). Each record is one instance of a versioned parametrization of the common [Reinforcement Library](https://github.com/civita-network/civita-schema/blob/main/libraries/reinforcements/reinforcement_library.json). The present scope is internal, non-prestressed reinforcement:

| Parametrization | Identifier | Description |
| --- | --- | --- |
| `longitudinal_bar_layer` | `GLOB-REINF0001` | Straight or bent longitudinal bars, including unbonded segments. |
| `stirrup_set` | `GLOB-REINF0002` | Closed rectangular and open U stirrups. |
| `crosstie_set` | `GLOB-REINF0003` | Crossties with hooked ends. |

The Reinforcement Library is the scientific authority for these geometries, their independent parameters, units, admissibility conditions, defaults, section resolution and derived quantities. The local schema neither lists the parametrizations nor repeats their definitions. Future approved parametrizations with executable global validation use the same record structure. The schema-level `x-civita-reinforcement-library` annotation identifies the library.

### Record structure

| Property | Requirement |
| --- | --- |
| `reinforcement_component_id` | Required. `REF0001` format. Layouts select components by this identifier. |
| `source_id` | Required. `SRC0001` format. |
| `geometry_id` | Required. `GEO0001` format. The geometry's local reference coordinate system defines the component's placement. |
| `reinforcement_material_id` | Required. `RMT0001` format. The [reinforcement material](#reinforcement-materials) of which the component is made. |
| `reinforcement_type_id` | Required. `GLOB-REINF0001` format. The parametrization in the Reinforcement Library. |
| `reinforcement_type_version` | Required. `MAJOR.MINOR.PATCH`, as for geometries. The exact parametrization version. |
| `parameters` | Required. The submitted independent parameters, as a JSON object. |
| `notes` | Optional free text. |

No other property is admitted. In particular, the record has no name, local category, mechanical function, layout identifier, top-level section properties, resolved or derived values, library revision or validation context. The schema only requires each parameter value to be a number, string, Boolean, array or object. The resolved library definition governs parameter names, exact types including integers, nested structures, required and conditional parameters, controlled values, canonical units, bounds and defaults.

### Section input

Exactly one of `bar_designation`, `bar_nominal_diameter` (mm) and `bar_nominal_area` (mm²) defines the nominal cross section in every parametrization.

- A designation must be a key of the common [bar designation vocabulary](https://github.com/civita-network/civita-schema/blob/main/libraries/reinforcements/bar_designations.json). It resolves both nominal dimensions independently from the vocabulary. An explicit diameter or area alongside a designation is rejected, even when it matches.
- Without a designation, submit one positive, finite nominal dimension. The other follows from the circular section. Both dimensions together are rejected, even when consistent.

The submitted `parameters` are stored unchanged. Retrieved and calculated dimensions are returned in `resolved_parameters`, never inserted into the record. The derived `reinforcement_nominal_volume` uses the nominal area, while `reinforcement_geometric_volume` uses the circular section of the nominal diameter. For standardized bars they may differ. This repository does not duplicate the vocabulary.

### Validation

The [record validator](tools/validation/reinforcement_components.mjs) follows the geometry validator.

1. `validateReinforcementComponentStructure(record)` checks the record with Ajv in strict Draft 2020-12 mode. It also rejects records and `parameters` that are not plain JSON objects, inherited properties, nonfinite JavaScript numbers and non-JSON nested values. It returns `{ valid, errors }`.
2. `createReinforcementComponentValidator({ commonSchemaDir })` loads the authoritative library, vocabulary and `scripts/reinforcement_library_validation.mjs` from one civita-schema checkout. It validates the library through the global `validateReinforcementLibrary`, which also checks the library schema, metadata and figure assets. It then confirms that the library implements the exclusive section input of ADR-EDB-0008. The asynchronous call returns `{ validateReinforcementComponentRecord, commonSchemaDir, reinforcementLibraryVersion }`.
3. `validateReinforcementComponentRecord(record)` runs the structural check and then passes the exact `reinforcement_type_id`, `reinforcement_type_version` and a private copy of `parameters` to the global `validateReinforcementInstance`. Section resolution, bar geometry, bends and hooks, intrinsic spacing, nominal longitudinal bar compatibility, self-interference, unbonded segments, developed lengths, volumes and idealization indicators all remain global.

`validateReinforcementComponentRecord` returns the following.

| Field | Content |
| --- | --- |
| `valid` | `true` only when the record is structurally and intrinsically valid. |
| `errors` | Blocking errors `{ code, path, message }`. Paths are relative to the record, for example `/parameters/bar_spacing`. Global codes and messages are preserved. An unresolved type or version refers to `/reinforcement_type_id`. A nonfinite derived quantity refers to `/parameters` and names the quantity in `derived_parameter`. |
| `warnings` | Nonblocking warnings. The current parametrizations produce none. |
| `resolved_parameters` | Valid records only. Submitted parameters with defaults and both nominal dimensions. |
| `derived_parameters` | Valid records only. The derived quantities of the parametrization. |
| `idealized_derived_parameters` | Valid records only. Names of derived quantities calculated with idealized geometry, such as the mitered bends of a bent layer without `bend_radius`. |

The exported `reinforcementComponentSchema` is the parsed schema. The validator modifies neither the record nor any nested value. Its outputs are independent copies.

Validation is independent of the parametrization lifecycle status. Draft parametrizations are accepted, and there is no `new_submission`, `historical_dataset` or `draft_preview` context. A valid record does not establish formal publication eligibility.

### Dependencies

The validator needs Ajv 8 in this repository and a civita-schema checkout with its own dependencies installed using `npm ci`. Name the checkout with `CIVITA_COMMON_SCHEMA_DIR` or `commonSchemaDir`. The validator never retrieves the annotation URL over the network.

`createReinforcementComponentValidator()` throws a `ReinforcementDependencyError` whose `code` is one of these values:

- `dependency_missing`: the location is unset, the checkout, library or vocabulary is absent, or the checkout's dependencies are not installed.
- `dependency_outdated`: the checkout predates the Reinforcement Library, lacks the required exports, or predates the exclusive section input of ADR-EDB-0008.
- `dependency_incompatible`: the module cannot be loaded, or a resource cannot be read or fails the authoritative validation.

`validateReinforcementComponentRecord` also throws `dependency_incompatible` in three cases: the authoritative implementation fails, for example on a malformed vocabulary entry; it returns an unexpected result; or the library defines a parametrization for which the validation code has no semantic validator. A dependency error is never reported as an invalid record. Node.js caches the loaded validation module, so keep the checkout unchanged while a process uses it.

```powershell
npm install --no-save --no-package-lock ajv@8.20.0
$env:CIVITA_COMMON_SCHEMA_DIR = "<path to civita-schema>"   # run npm ci there first
node --test tests/reinforcement_components.test.mjs
```

The tests build records from the seven synthetic reference fixtures in civita-schema `tests/fixtures/` and compare their outputs with the authoritative expectations. Without `CIVITA_COMMON_SCHEMA_DIR`, only the structural and configuration tests run, and the semantic and dependency suites are reported as skipped.

### Validation boundaries and reproducibility

Component validation is intrinsic. It needs neither the referenced geometry nor the referenced material.

- **Dataset validation** checks identifier uniqueness, the existence of the referenced source, geometry and reinforcement material, the validity of those records, and same-source consistency. It is not implemented here.
- **Resolved layout validation** checks geometric compatibility with the host and among components. **Specimen validation** adds checks that require specimen-specific information. Both stages are deferred.

A valid component is therefore not a valid assembly. During development any current civita-schema checkout may be used. A formally published dataset records the immutable global library revision once at dataset or submission level. That storage is not yet implemented.

The schema is a draft specification at version `1.0.0` under the CIVITA pre-release policy. Formal release requires separate approval.

### Legacy data

The legacy workbook has no normative authority for this entity, and no automated migration or backward compatibility is provided. Adapt the few existing datasets manually: choose the matching parametrization and version, enter the independent parameters from the original source, and use the vocabulary designation or a single nominal dimension. Recover missing information from the source rather than estimating it.

## Reinforcement layouts

The [Draft 2020-12 schema](reinforcement_layouts.schema.json) defines a reusable assembly for one host geometry (version `1.0.0`, draft). Under the [database hierarchy](database_hierarchy.json), four properties are required. Identifiers are strings with the indicated prefix and exactly four ASCII digits.

| Property | Meaning |
| --- | --- |
| `reinforcement_layout_id` | Layout within its source (RFL) |
| `source_id` | Literature source (SRC) |
| `geometry_id` | Host geometry and its coordinate system (GEO) |
| `reinforcement_component_ids` | Nonempty array of distinct component identifiers (REF), with no explicit upper bound |
| `notes` | Optional string |

Components may occur in multiple layouts. Preserve submitted values and array order. Order has no scientific significance. An unreinforced specimen will omit its layout reference. Additional fields, including calculated quantities, are prohibited.

Local JSON Schema validation requires no external records, parametrization definitions or semantic validator. It establishes neither referential integrity nor physical admissibility. Component validation retains intrinsic checks. The following stages are deferred under ADR-EDB-0009, RL-05.

1. Dataset validation checks identifier uniqueness and resolves every reference exactly once within the same source. Components and referencing specimens must match the layout’s exact geometry identifier, even for geometrically equivalent hosts.
2. Resolved layout validation progressively adds simple checks for host containment, voids, cover, actual engaged bar positions, diameters and axial coverage, and interference among components.
3. Ingestion automatically reconstructs and displays the assembly with its host for mandatory human inspection and acceptance. Require correction and re-review after failure. Acceptance cannot override mandatory checks. Keep review information outside the scientific record.
4. Specimen validation reuses layout checks and adds physical checks requiring specimen information such as materials or fabrication.

For a future manual workbook update, keep the first three identifiers, add the missing `reinforcement_component_ids`, normalize `Notes` to `notes` and remove `longitudinal_reinforcement`, `transverse_reinforcement`, `external_reinforcement` and `reinforcement_file_name`. Adapt legacy data manually.

Run `node --test tests/reinforcement_layouts.test.mjs` with Ajv 8 installed as above. For the complete suite, configure `CIVITA_COMMON_SCHEMA_DIR` as above and run `node --test tests/*.test.mjs`.

## Reinforcement materials

Use the [reinforcement materials schema](reinforcement_materials.schema.json) and the [approved material vocabulary](concrete-experimental-database-vocab/reinforcement_material_types.json). Report at least one engineering strength. Black, galvanized, and stainless steel require yield strength. The optional modulus is the initial elastic modulus. Rupture strain is engineering strain at fracture.

### Excel-to-JSON migration

The `reinforcement_materials` worksheet is the legacy field reference.

| Excel column | JSON property and migration |
| --- | --- |
| `reinforcement_material_id`, `source_id` | Copy the identifiers in the `RMT0001` and `SRC0001` formats. |
| `reinforcement_material_type` | Use the exact approved term supported by the source. Flag `other` and unrecognized classifications for review. |
| `elastic_modulus_mpa`, `yield_strength_mpa`, `rupture_strength_mpa`, `rupture_strain` | Carry over the reported values when the source supports the definitions above. |
| `stress_strain_curve_file` | Replace the filename with the embedded `stress_strain_curve` object. Extract the original ordered strain and stress values, establish whether the source reports engineering or true stress and strain, and confirm that the curve represents the source-reported average tensile response. |
| `notes` | Preserve existing notes. Use this field to describe partial curves, source-reported averaging procedures, and relevant measurement details. |
| No legacy column | Populate `ultimate_strength_mpa` only when the source reports the maximum engineering tensile stress. |

Use `curve_type: "engineering"` for engineering stress and strain, or `curve_type: "true"` for true (Cauchy) stress and logarithmic strain. Partial curves are acceptable. Keep the reported points in order and preserve reported scalar properties independently, even when they differ from curve values. Flag historical records for review when they lack mandatory information or when a legacy curve's convention or status as a source-reported average cannot be confirmed. Leave unreported scalar properties absent. If a source reports no curve, omit the curve object.

### Validation

The [record validator](tools/validation/reinforcement_materials.mjs) uses Ajv in strict Draft 2020-12 mode. It resolves the existing `x-civita-vocabulary` annotation to validate exact membership and checks equal curve array lengths and strictly increasing strain. Strict numeric checks reject nonfinite JavaScript values. The exported `validateReinforcementMaterial(record)` returns `valid`, blocking `errors`, and nonblocking `warnings`. Missing initial elastic modulus produces a warning. The validator leaves every reported value untouched.

With Node.js 24, run the tests using a locally installed Ajv 8. No package manifest is required.

```sh
npm install --no-save --no-package-lock ajv@8.20.0
node --test tests/reinforcement_materials.test.mjs
```

## Geometries

Use the [geometries schema](geometries.schema.json) for geometry records. Each record references a generic geometry type and version in the common [Geometry Library](https://github.com/civita-network/civita-schema/blob/main/libraries/geometry/geometry_library.json) and embeds the complete generic `parameters` object. The optional `standard_geometry` property holds a term of the common [Geometry Standards vocabulary](https://github.com/civita-network/civita-schema/blob/main/libraries/geometry/geometry_standards.json), such as `aashto_pci_type_iv` (CIVITA-ADR-EDB-0013). The values defined by that standard stay in the same `parameters` object as the contributor's values, such as `length`. The [geometry instance guidance](concrete-experimental-database-vocab/README.md#geometry-instances) describes the validation rules and legacy migration.

The schema is a draft specification. Under the CIVITA pre-release policy, it keeps version `1.0.0` until its first formal release.

### Excel-to-JSON mapping

The `geometries` worksheet is the human-readable collection form. Its columns map to the record as follows.

| Excel column | JSON property and conversion |
| --- | --- |
| `geometry_id`, `source_id` | Copy the identifiers in the `GEO0001` and `SRC0001` formats. |
| `specimen_geometry_type` | Replace with `geometry_type_id` and `geometry_type_version` of the matching generic geometry. Where the term names a designation of an external standard that the Geometry Standards vocabulary contains, also set `standard_geometry` to its term; otherwise use generic mode. See [legacy migration](concrete-experimental-database-vocab/README.md#migrate-legacy-records). |
| `specimen_geometry_file_name` | Not carried into the record. Read the referenced CSV parameter file and embed its values in `parameters`. In generic mode the file lists every independent parameter. In standard mode it lists only the term's contributor parameters, such as `length`. The collection tool adds the standard-defined values from the vocabulary with `composeStandardGeometry`. |
| `notes` | Copy to `notes`. |

The worksheet is maintained manually. Proposed column changes are reported for review and are not applied here. For the Geometry Standards vocabulary, the following owner changes are proposed:

- Restrict the `standard_geometry` column to the nine vocabulary terms. Its validation currently uses `specimen_geometry_type_list`.
- Remove the legacy `aashto_girder_type_*` and `aashto_bulb_tee_BT*` designations from `specimen_geometry_type_list`. They are now vocabulary terms that resolve to `i_section_prism`.
- Add `i_section_prism` to the generic geometry list.
- Allow a blank `standard_geometry` for generic mode. In standard mode, require `length` in the parameter file.

### Validation

The [geometry record validator](tools/validation/geometries.mjs) first loads and validates the Geometry Library and the Geometry Standards vocabulary through civita-schema's `validateGeometryResources` interface. The same shared structural and semantic checks apply to objects passed directly to the validator. Records are then checked with Draft 2020-12 and the shared `validateGeometryRecordSemantics` validator in `scripts/geometry_standards_validation.mjs`.

It has two runtime dependencies:

- Ajv 8;
- a local civita-schema checkout named by `CIVITA_COMMON_SCHEMA_DIR` (or the `commonSchemaDir` option) that contains `geometry_library.json`, `geometry_standards.json`, their schemas, and the scripts `geometry_library_validation.mjs` and `geometry_standards_validation.mjs`. Run `npm ci` in that checkout to make its pinned validation dependencies available.

During development any local checkout may be used. For a formally published dataset, use the immutable Git revision or released version that the dataset identifies.

`createGeometryValidator()` throws a `GeometryDependencyError` whose `code` is one of these values:

- `dependency_missing`: the location is unset, or the checkout or the Geometry Library is absent.
- `dependency_outdated`: the checkout predates the Geometry Standards vocabulary (for example, it still contains the retired Standardized Geometry Library) or lacks the required exports.
- `dependency_incompatible`: a resource cannot be read or fails the common structural or semantic checks, including a vocabulary value that differs from its formula.

`validateGeometryRecord(record)` validates a generic or standard record without a validation context. It reports `valid`, blocking `errors`, and the standard-defined and contributor parameter names. `composeStandardGeometry(term, { length })` returns the complete record fields for standard-mode acquisition. It is valid only if those fields pass `validateGeometryRecord`, so a nonpositive, nonnumerical, null, or nonfinite contributor value is rejected at acquisition. The validator leaves every value untouched.

```powershell
npm install --no-save --no-package-lock ajv@8.20.0
$env:CIVITA_COMMON_SCHEMA_DIR = "<path to civita-schema>"
node --test tests/geometries.test.mjs
```

Without `CIVITA_COMMON_SCHEMA_DIR`, only the structural and dependency-error tests run, and the semantic suite is reported as skipped.

## Printing variables

Use the [printing variables schema](printing_variables.schema.json) to record a reusable printing configuration. The required `printing_id` (`PRI0001`) is unique within the literature source identified by `source_id` (`SRC0001`). Under the [database hierarchy](database_hierarchy.json), multiple specimens may reference the same configuration through the optional `specimens.printing_id` field. Specimens manufactured without additive manufacturing omit this reference. The `specimens` worksheet already has `printing_id`. The [Specimens schema](specimens.schema.json) requires this reference for printed specimens and prohibits it for cast specimens.

The `printing_variables` worksheet columns map directly to JSON using the same names and units. Omit unreported processing and equipment parameters. All equipment classifications, model names, and `deliver_method` are free text in the draft. The 3D Concrete Printing Development Group will develop controlled vocabularies, equipment libraries, printed geometry types, and any additional parameters. Filament geometry, deposition paths, and printing histories are deferred.

With Node.js 24 and Ajv 8 installed as above, run the printing variables tests.

```sh
node --test tests/printing_variables.test.mjs
```

## License and Copyright

Original record schemas and technical interfaces are licensed under [MIT](LICENSE). Eligible public metadata and controlled vocabularies use [CC0 1.0](LICENSE-CC0). The [local license scope](LICENSING.md) identifies the terms for mixed libraries and exceptions, including the collection workbook. Copyright in original software contributions remains with the respective contributors or other applicable rights holders.

See the [CIVITA licensing policy](https://github.com/civita-network/civita/blob/main/LICENSING.md), [authors and attribution](https://github.com/civita-network/civita/blob/main/AUTHORS.md), and [contribution guidelines](https://github.com/civita-network/civita/blob/main/CONTRIBUTING.md).

## Specimens

[Draft 1.0.0](specimens.schema.json) describes one physical configuration for one or more nominally identical specimens. Assign a new record for scientific differences. Tests and Data distinguish repeats and hold independent observations. Compute derived values from resolved records externally.

Required string identifiers take four ASCII digits after their prefixes. Supply `specimen_id` (SPC), `source_id` (SRC), one `batch_id` (BAT) and `geometry_id` (GEO). Set `manufacturing_method` to `cast` (omit `printing_id`) or `printed` (require PRI plus four digits). Include `reinforcement_layout_id` (RFL plus four digits) only for reinforced specimens. Optional strings are `notes` for supplementary information and `structural_form_type` for intended structural function independent of loading and geometry.

Run `node build_specimens_schema.mjs` and compile stdout as Draft 2020-12 for local validation. This resolves the annotation into an exact enum from the [Experimental Database vocabulary](concrete-experimental-database-vocab/structural_form_types.json). Generic validators reading the source alone ignore that annotation. Run `node --test tests/specimens.test.mjs` with Ajv 8.

Dataset validation must separately establish identifier uniqueness within source, resolve every reference within that source and require identical geometry IDs even for equivalent shapes. Preserve intrinsic component checks. Future resolved layouts check containment, voids, cover, actual engaged longitudinal bars and interference. Future specimen checks require additional material or fabrication information. Ingestion will require automatic reconstruction with the host and human visual acceptance outside the record. Acceptance cannot override mandatory failures.

Adapt limited legacy datasets manually. The retired `specimens_schema.json` flags for longitudinal, transverse and external reinforcement and printed status are invalid. Use the layout and manufacturing fields. Submission and Search adoption remains deferred. Search registry generation reads historical definitions from Git.

For manual workbook reconciliation, add mandatory manufacturing_method with the two values and printing rules above. Replace structural_form_list with the linked nine terms, adding foundation, joint, shell and tie, removing other and excluding frame. Confirm the example's method from its source. Tests already includes number_of_repeats and Data includes test_repeat_id, number_of_specimens and specimen_label. Keep these downstream.

## Tests

[Draft 1.0.0](tests.schema.json) implements the common Tests infrastructure of [CIVITA-ADR-EDB-0012](https://github.com/civita-network/civita-project-management/blob/main/decisions/ADR-EDB-0012-tests-entity.md). A record is a nominal experimental configuration for one specimen configuration, with 14 closed properties: `test_id` (TST), `source_id` (SRC), `specimen_id` (SPC), `test_type`, optional `number_of_repeats`, `age_days`, `conditioning_history`, one `test_standard` with optional `test_standard_edition` and conditional `test_standard_compliance`, type-dependent `parameters`, `test_setup_files`, `test_protocol_files` and `notes`.

[Test Types](concrete-experimental-database-vocab/test_types.json) contains its first scientifically approved canonical test type, `unconfined_compression` ([CIVITA-ADR-EDB-0015](https://github.com/civita-network/civita-project-management/blob/main/decisions/ADR-EDB-0015-unconfined-compression-test-type.md), UC-01 to UC-14): local Test records of that type with the mandatory `compression_axis` parameter (`x`, `y` or `z` of the inherited Geometry coordinate system, no default) and an optional standard among the 17 approved designations can be validated. The second approved type, `splitting_tension` ([CIVITA-ADR-EDB-0020](https://github.com/civita-network/civita-project-management/blob/main/decisions/ADR-EDB-0020-splitting-tension-test-type.md), ST-00 to ST-16), has the mandatory, distinct `loading_axis` and `load_line_axis` (`x`, `y` or `z`) and the optional `loaded_width_mm` (> 0, mm), with an optional standard among 13 designations. Every other test type is rejected. [Conditioning Types](concrete-experimental-database-vocab/conditioning_types.json) (`air_exposure`, `sealed_storage`, `water_immersion`, `surface_wetting`, `unspecified`) and [Conditioning Purposes](concrete-experimental-database-vocab/conditioning_purposes.json) (nine terms) are scientifically approved under [CIVITA-ADR-EDB-0016](https://github.com/civita-network/civita-project-management/blob/main/decisions/ADR-EDB-0016-conditioning-types-and-purposes.md) (CT-D01 to CT-D31). Each conditioning stage is closed to ten properties: the required `conditioning_type`, optional `conditioning_purpose`, `start_age_days`, `end_age_days`, `temperature_degC`, `relative_humidity_percent` and type-specific `parameters`, and one optional applicable `conditioning_standard` with optional `conditioning_standard_edition` and conditional `conditioning_standard_compliance`. The type-specific parameters and applicable standards are defined in the enriched Conditioning Types vocabulary, from which the generator derives the stage constraints. The source schema fails closed. Local record validation is not dataset ingestion: dataset-level geometry, specimen, reinforcement and apparatus compatibility checks and ingestion are pending, and further canonical test types are added incrementally after separate scientific approval. Run `node build_tests_schema.mjs` for the Draft 2020-12 validation schema and use [`tools/validation/tests.mjs`](tools/validation/tests.mjs) for conditioning chronology and test-specific semantic checks. Run `node --test tests/tests.test.mjs tests/unconfined_compression.test.mjs tests/splitting_tension.test.mjs tests/conditioning.test.mjs` with Ajv 8; the common tests use an isolated synthetic fixture, the unconfined compression and splitting tension tests replay the 79 and 71 approved synthetic validation cases, and the conditioning tests cover the approved conditioning vocabularies and stage constraints. See [the Tests entity guide](TESTS_ENTITY.md) for the architecture, validation, the procedure for adding an approved test type, the storage policy and the limitations. The legacy `test_types_library.json` and `curing_conditions.json` remain nonauthoritative development material for existing consumers; `curing_conditions.json` carries a nonauthoritative notice with the approved legacy dispositions, and its terms are not migrated automatically. Aliases follow the canonical identifier syntax and are rejected rather than normalized (TST-20); omitted optional information produces no notification (TST-21). The draft entity and its Test Types, Conditioning Types and Conditioning Purposes vocabularies are published read-only in the CIVITA Browser; the scientific specifications of the approved test types and the conditioning history structure are in the CIVITA scientific manual ([civita-documentation](https://github.com/civita-network/civita-documentation)). Canonical test illustrations, their TikZ sources and the authoritative [CIVITA Test Figure Design Standard](test-figures/README.md) (draft 1.0.0, TF-D01 to TF-D16) are maintained in [`test-figures/`](test-figures/); `tests/test_figures.test.mjs` checks their files and checksums. Submission and Search adoption is deferred.

## Loading Histories

[Draft 1.0.0](loading_histories.schema.json) implements the Loading Histories entity approved under [CIVITA-ADR-EDB-0021](https://github.com/civita-network/civita-project-management/blob/main/decisions/ADR-EDB-0021-loading-histories-entity.md) (LH-D01 to LH-D21). A record describes one external loading, controlled condition or measured external environmental condition of one Test. Only `loading_id` (LDG), `source_id` (SRC), `test_id` (TST) and `loading_category` are required. The optional properties are `loading_quantity`, `value_type`, `unit` (CIVITA-wide Units Library identifiers), `condition_basis`, `qualifiers`, `application_parameters`, `boundary_interface_associations`, `control`, `temporal_evolution` and `notes`. Twelve component-specific vocabularies define the 8 categories, the 41 fundamental external loading quantities, the 20 additional control quantities, and the qualifiers, condition bases, environmental media, chemical species, pressure references, Boundary Interface roles, control modes, control transformations, termination criteria and the nine temporal parametrizations. The dependency-free module [`tools/loading_histories/temporal.mjs`](tools/loading_histories/temporal.mjs) implements the temporal formulas, parameter relations and boundary conventions once. The CIVITA Browser uses the same module. [`tools/validation/loading_histories.mjs`](tools/validation/loading_histories.mjs) separates structural errors, local scientific errors, warnings, unverified unit dimensions and derived values. Run `node build_loading_histories_schema.mjs` for the Draft 2020-12 validation schema. Run `node --test tests/loading_histories.test.mjs tests/loading_histories_lh_t08_7.test.mjs tests/loading_histories_lh_t08_10.test.mjs` with Ajv 8 and `CIVITA_COMMON_SCHEMA_DIR`. The tests replay the 28 synthetic reference scenarios LH-EX01 to LH-EX28, 32 numerical reference cases, 234 focused validation cases, 280 corrective regression cases the 76 mandatory configurations of the corrective decisions LH-R12 to LH-R16 and the 64 mandatory configurations of LH-R17 to LH-R19, all generated by the independent Python reference [`tests/reference/loading_histories_reference.py`](tests/reference/loading_histories_reference.py). Ten SI reference units are missing from the Units Library: rad/s², N/m³, W/m³, mol/(m²·s), J/mol, V/m, A/m, 1/(m²·s), 1/m² and m⁻¹ (Workstream 08.09 dependency). Dimensional compatibility is not verified. Measurement Device references are resolved within the same Test and literature source by the [Measurement Devices reference validator](MEASUREMENT_DEVICES_ENTITY.md#validation-md-07) (CIVITA-ADR-EDB-0022). Other dataset-level validation, Submission and Search adoption, and identification of experimental repetitions are deferred. The legacy `loading_mode_types.json` remains nonauthoritative material for existing consumers. See the [entity guide](LOADING_HISTORIES_ENTITY.md), which includes the legacy workbook dispositions, and the [contributor guide](LOADING_HISTORIES_CONTRIBUTOR_GUIDE.md).

## Measurement Devices

[Draft 1.0.0](measurement_devices.schema.json) implements the Measurement Devices entity of [CIVITA-ADR-EDB-0022](https://github.com/civita-network/civita-project-management/blob/main/decisions/ADR-EDB-0022-measurement-devices-entity.md) (MD-01 to MD-08): an instrumentation component or system used to measure one or more physical quantities associated with the specimen, experimental apparatus, or external environment. The record has four required properties (`measurement_device_id`, `source_id`, `test_id`, `measurement_device_type`) and four optional ones (`measurement_points`, `measurement_direction`, `parameters`, `notes`). [Measurement Device Types](concrete-experimental-database-vocab/measurement_device_types.json) holds the 18 approved canonical types, five of which have one approved optional parameter. See the [entity guide](MEASUREMENT_DEVICES_ENTITY.md) for the record, parameters, spatial conventions, validation and extension procedure.

## Data

[Draft 1.0.0](data.schema.json) implements the Data entity of [CIVITA-ADR-EDB-0023](https://github.com/civita-network/civita-project-management/blob/main/decisions/ADR-EDB-0023-data-entity.md) (DAT-D01 to DAT-D15; Phase I implementation, not independently verified or formally accepted). A record holds exactly one typed two-dimensional table of observations of one Test; scalar values, curves and conventional tables are configurations of the same representation. The required properties are `data_id` (DAT), `source_id`, `test_id`, `columns` and `storage` (inline rows or an external CSV file); the optional ones are `name`, `description`, `test_repeat_id`, `specimen_label`, `number_of_specimens`, `provenance`, `plots` and `notes`. Columns carry a computational type, optional CIVITA-wide physical quantity and unit identifiers, a statistical descriptor, an experimental role, Measurement Device references and per-property provenance. Seven component-specific vocabularies are listed in the [vocabulary README](concrete-experimental-database-vocab/README.md). Run `node build_data_schema.mjs` and `CIVITA_COMMON_SCHEMA_DIR=../civita-schema node --test tests/data.test.mjs` with Ajv 8; the tests replay the synthetic regression configurations DAT-R01 to DAT-R16 in [`examples/data/`](examples/data/). The dependency-free [`tools/data/core.mjs`](tools/data/core.mjs) implements CSV parsing, lossless conversion and local checks once and is shared with the CIVITA Browser. Quantity validation depends on approval of the proposed Physical Quantities Library entries (Task 08.10); until then the authoritative library is empty and the examples use a synthetic fixture. Dataset-level validation, images, videos and fields are deferred. See the [entity guide](DATA_ENTITY.md) and the [legacy workbook mapping](DATA_LEGACY_EXCEL_MAPPING.md).

## Boundary Interfaces

[Draft 1.0.0](boundary_interfaces.schema.json) implements the common Boundary Interfaces infrastructure of [CIVITA-ADR-EDB-0014](https://github.com/civita-network/civita-project-management/blob/main/decisions/ADR-EDB-0014-boundary-interfaces-entity.md). A Boundary Interface represents a physical interface through which interactions between an experimental specimen and its external environment are established, controlled, or restricted during testing. It may involve a distinct physical component, a surrounding medium, or a treated or exposed specimen surface. Its interface function does not provide measurements. A record describes one physical interface with seven closed properties: `boundary_interface_id` (BIN), `source_id` (SRC), the single parent `test_id` (TST), `boundary_interface_type`, type-dependent `parameters`, optional `supporting_files` and `notes`. Positions and orientations inherit the coordinate system of the Geometry resolved through the Test; all geometrical and physical parameters are type-specific.

[Boundary Interface Types](concrete-experimental-database-vocab/boundary_interface_types.json) contains its first scientifically approved canonical type, `platen` (PL-D01 to PL-D15, accepted under BI-T02 and integrated under BI-T07, CIVITA-ADR-EDB-0018): a plate-like mechanical component with a nominally planar bearing surface, with the mandatory signed `normal_direction` and optional geometrical, material, contact and seating parameters. Every other type is rejected; the source schema fails closed. Roller, bearing pad and moisture sealing remain researcher contribution priorities, not admissible types. Companion documentation and illustrations are referenced from the repository root and restricted to `concrete-experimental-database-vocab/boundary_interface_types/` and `boundary-interface-figures/generated/`, with integrity verification (BI-F13). Run `node build_boundary_interfaces_schema.mjs` for the Draft 2020-12 validation schema and use [`tools/validation/boundary_interfaces.mjs`](tools/validation/boundary_interfaces.mjs) for type-specific intrinsic semantic checks. Run `node --test tests/boundary_interfaces.test.mjs tests/platen.test.mjs` with Ajv 8; the common tests use an isolated synthetic fixture and the platen tests replay the 76 accepted synthetic candidate validation cases. Aliases follow the Tests conventions (strict canonical identifier syntax, mandatory ambiguity flags, literal comparison, rejection rather than normalization); omitted optional information produces no notification. See [the Boundary Interfaces entity guide](BOUNDARY_INTERFACES_ENTITY.md) for the architecture, vocabulary entry format, validation, the procedure for integrating an approved type, the legacy resources and the limitations. Individual types are developed under the [development guidelines](BOUNDARY_INTERFACE_DEVELOPMENT_GUIDELINES.md) and reviewed with the [independent audit checklist](BOUNDARY_INTERFACE_AUDIT_CHECKLIST.md). `devices_and_supports_library.json`, `thermal_boundary_conditions.json` and `hygral_boundary_conditions.json` are superseded and nonauthoritative under BI-F14 (CIVITA-ADR-EDB-0018): each carries a notice, is retained unchanged for existing consumers until their dependencies are eliminated, and none of its terms is admissible or mapped automatically. The Boundary Interface Types vocabulary is published read-only in the CIVITA Browser and its catalog in the CIVITA scientific manual. Dataset-level validation, Submission and Search adoption are deferred. The draft [CIVITA Boundary Interface Figure Design Standard](boundary-interface-figures/README.md) (1.0.0, CIVITA-ADR-EDB-0019, BIF-D01 to BIF-D16), its shared TikZ style and the integrity record of canonical boundary interface illustrations are maintained in [`boundary-interface-figures/`](boundary-interface-figures/); `tests/boundary_interface_figures.test.mjs` and `node tools/validation/boundary_interface_figures.mjs` check their files, checksums, adoption status and candidate isolation. The platen illustration is the first adopted canonical illustration.
