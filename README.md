# CIVITA Experimental Database Schemas

This repository defines the experimental database hierarchy, record schemas, and [controlled vocabularies](concrete-experimental-database-vocab/README.md).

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

## Reinforcement components and layouts

Each reinforcement component references its geometry and material. The geometry supplies the placement frame. A layout stores its own `geometry_id` and lists reusable components in `reinforcement_component_ids`. Each identifier must resolve once within the source and occur at most once per layout. Every selected component must share the layout’s geometry ID. A specimen that references a layout must share that same ID.

The legacy worksheet stores layout membership on component rows. For migration, group those references by layout and resolve each component’s geometry from the associated layout. Flag missing or conflicting associations for review. See the [database hierarchy](database_hierarchy.json).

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

Use the [geometries schema](geometries.schema.json) for geometry records. Each record references a generic geometry type and version in the common [Generic Geometry Library](https://github.com/civita-network/civita-schema/blob/main/libraries/geometry/geometry_library.json) and embeds the complete generic `parameters` object. The optional `standard_geometry` property identifies an entry of the common [Standardized Geometry Library](https://github.com/civita-network/civita-schema/blob/main/libraries/geometry/standard_geometry_library.json). The values fixed by that standard stay in the same `parameters` object as the contributor's values. The [geometry instance guidance](concrete-experimental-database-vocab/README.md#geometry-instances) describes the validation rules and legacy migration.

The schema is a draft specification. Under the CIVITA pre-release policy, it keeps version `1.0.0` until its first formal release.

### Excel-to-JSON mapping

The `geometries` worksheet is the human-readable collection form. Its columns map to the record as follows.

| Excel column | JSON property and conversion |
| --- | --- |
| `geometry_id`, `source_id` | Copy the identifiers in the `GEO0001` and `SRC0001` formats. |
| `specimen_geometry_type` | Replace with `geometry_type_id` and `geometry_type_version` of the matching generic geometry. Where the term names a designation of an external standard, also set `standard_geometry` to its released Standardized Geometry Library identifier. Terms without a released entry are kept for review. |
| `specimen_geometry_file_name` | Not carried into the record. Read the referenced CSV parameter file and embed its values in `parameters`. For a standardized geometry, the file lists only the parameters that the standard does not fix. The collection tool adds the fixed values from the Standardized Geometry Library. |
| `notes` | Copy to `notes`. |

The worksheet is maintained manually. Proposed column changes are reported for review and are not applied here.

### Validation

The [geometry record validator](tools/validation/geometries.mjs) first loads and validates both libraries through civita-schema's `validateGeometryLibraries` interface. The same shared structural and semantic checks apply to library objects passed directly to the validator. Records that use those libraries are checked with Draft 2020-12 and the shared `validateGeometryRecordSemantics` validator.

It has two runtime dependencies:

- Ajv 8;
- a local civita-schema checkout named by `CIVITA_COMMON_SCHEMA_DIR` (or the `commonSchemaDir` option) that contains the two libraries, their schemas, and `scripts/geometry_library_validation.mjs`. Run `npm ci` in that checkout to make its pinned validation dependencies available.

During development any local checkout may be used. For a formally published dataset, use the immutable Git revision or released version that the dataset identifies.

`createGeometryValidator()` throws a `GeometryDependencyError` whose `code` is one of these values:

- `dependency_missing`: the location is unset, or the checkout or a library file is absent.
- `dependency_outdated`: the checkout predates the Standardized Geometry Library or lacks the required exports, including the `draft_preview` context.
- `dependency_incompatible`: a library cannot be read or fails the common structural or semantic checks. This includes missing source citations or numeric dimensional provenance and production libraries that use synthetic identifiers.

Pass `syntheticTestFixture: true` only with an injected synthetic test library. Immutability of released library definitions is enforced by the civita-schema validation command against its Git release baseline.

`validateGeometryRecord(record, { context })` requires `context` to be one of three values:

- `"new_submission"`: only released entries are accepted.
- `"historical_dataset"`: released entries, and deprecated entries with a warning.
- `"draft_preview"`: draft, released, and deprecated entries, the last with a warning. Use it only to review draft library entries. It is never a formal submission or publication. It reports `valid`, blocking `errors`, nonblocking `warnings`, and the standard-defined and contributor-defined parameter names. The validator leaves every value untouched.

```powershell
npm install --no-save --no-package-lock ajv@8.20.0
$env:CIVITA_COMMON_SCHEMA_DIR = "<path to civita-schema>"
node --test tests/geometries.test.mjs
```

Without `CIVITA_COMMON_SCHEMA_DIR`, only the structural and dependency-error tests run, and the semantic suite is reported as skipped.

## Printing variables

Use the [printing variables schema](printing_variables.schema.json) to record a reusable printing configuration. The required `printing_id` (`PRI0001`) is unique within the literature source identified by `source_id` (`SRC0001`). Under the [database hierarchy](database_hierarchy.json), multiple specimens may reference the same configuration through the optional `specimens.printing_id` field. Specimens manufactured without additive manufacturing omit this reference. The `specimens` worksheet already has `printing_id`. The current [specimen schema](specimens_schema.json) has `printed_specimen` and still needs the optional reference in a separate update.

The `printing_variables` worksheet columns map directly to JSON using the same names and units. Omit unreported processing and equipment parameters. All equipment classifications, model names, and `deliver_method` are free text in the draft. The 3D Concrete Printing Development Group will develop controlled vocabularies, equipment libraries, printed geometry types, and any additional parameters. Filament geometry, deposition paths, and printing histories are deferred.

With Node.js 24 and Ajv 8 installed as above, run the printing variables tests.

```sh
node --test tests/printing_variables.test.mjs
```

## License and Copyright

Original record schemas and technical interfaces are licensed under [MIT](LICENSE). Eligible public metadata and controlled vocabularies use [CC0 1.0](LICENSE-CC0). The [local license scope](LICENSING.md) identifies the terms for mixed libraries and exceptions, including the collection workbook. Copyright in original software contributions remains with the respective contributors or other applicable rights holders.

See the [CIVITA licensing policy](https://github.com/civita-network/civita/blob/main/LICENSING.md), [authors and attribution](https://github.com/civita-network/civita/blob/main/AUTHORS.md), and [contribution guidelines](https://github.com/civita-network/civita/blob/main/CONTRIBUTING.md).
