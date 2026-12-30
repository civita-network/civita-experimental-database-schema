# Controlled Vocabularies and Parametrization Registries

This folder contains the JSON files used by the Concrete Grand Challenge Experimental Database to define controlled terms, structured parametrizations, and reusable machine-readable metadata for database fields.

The JSON files in this folder are the authoritative source for permitted terms used across the Excel data collection template, JSON validation schemas, LaTeX documentation, example submissions, and contributor-facing webform. Some files only define controlled vocabulary terms, whereas others also include parametrization schemas for selected terms.

**Architecture update (ADR-EDB-0011, 2026-12-16).** The legacy `test_types_library.json` and `devices_and_supports_library.json` files are retained as superseded legacy compatibility material (TST-16; BI-F14). The approved Tests, Boundary Interfaces and Measurement Devices architecture uses component-specific controlled vocabularies and entity schemas with type-dependent parameters and constraints. The registry examples and combined-entity references below describe the legacy approach for these two files; they are not normative definitions for the new entities. Review their contents and active consumers during the individual entity transitions before retiring or relocating the files.

**Tests update (ADR-EDB-0012, 2026-12-17).** [`test_types.json`](test_types.json) and [`conditioning_types.json`](conditioning_types.json) are the authoritative Tests vocabularies. `test_types.json` contains the approved `unconfined_compression` ([CIVITA-ADR-EDB-0015](https://github.com/civita-network/civita-project-management/blob/main/decisions/ADR-EDB-0015-unconfined-compression-test-type.md)) and `splitting_tension` ([CIVITA-ADR-EDB-0020](https://github.com/civita-network/civita-project-management/blob/main/decisions/ADR-EDB-0020-splitting-tension-test-type.md)); further test definitions are added as each is scientifically approved. `conditioning_types.json` and [`conditioning_purposes.json`](conditioning_purposes.json) hold the five Conditioning Types and nine Conditioning Purposes approved under [CIVITA-ADR-EDB-0016](https://github.com/civita-network/civita-project-management/blob/main/decisions/ADR-EDB-0016-conditioning-types-and-purposes.md). Conditioning Types is an enriched, self-contained vocabulary: each entry has `term`, `display_name`, `definition`, `includes`, `excludes`, `interpretation`, `temperature_interpretation`, `aliases` (Tests alias conventions), `parameters` (type-specific parameters with their admissible values, defined independently within each type; `[]` when none), `typical_purposes` (nonrestrictive guidance) and `applicable_standards`, and the file holds `conventions` and the `conditioning_standards` catalogue with the external status and verification evidence of each designation. The conditioning stage constraints of `tests.schema.json` are generated from it. Conditioning Purposes entries contain `term`, `display_name` and `definition` only; no aliases are defined. Test type entries contain `term`, `definition` (scientific purpose), `aliases` (each with a mandatory Boolean `ambiguous`; aliases use the lowercase underscore canonical identifier syntax and nonconforming aliases are rejected, not normalized, under TST-20) and `schema`, which points to the definition in `tests.schema.json`; parameters and standards are defined there, not here. `test_types_library.json` and `curing_conditions.json` are superseded development material retained for existing consumers until their retirement under TST-16; they are not admissible Tests vocabularies. `curing_conditions.json` carries a nonauthoritative notice with the approved legacy dispositions (CT-D29); its terms are not migrated automatically. See the [Tests entity guide](../TESTS_ENTITY.md).

**Boundary Interfaces update (ADR-EDB-0014, 2026-12-26).** [`boundary_interface_types.json`](boundary_interface_types.json) is the authoritative Boundary Interfaces vocabulary. It contains the first scientifically approved type, `platen` (BI-T07). Entries contain `term`, `definition`, `scope`, `limitations`, `aliases` (Tests alias conventions under BI-12), `schema`, which points to the definition in `boundary_interfaces.schema.json`, and optional `documentation` and `illustrations` companion references; parameters are defined in the schema, not here. Under BI-F13 companion references are repository-root-relative: documentation in [`boundary_interface_types/<term>/`](boundary_interface_types/) of this folder and illustrations in `boundary-interface-figures/generated/<term>.svg`, an adopted illustration of the figure integrity register. `devices_and_supports_library.json`, `thermal_boundary_conditions.json` and `hygral_boundary_conditions.json` are superseded and nonauthoritative under BI-F14 (CIVITA-ADR-EDB-0018, 2026-12-28), following the `curing_conditions.json` approach: each carries a `notice`, its entries, parameters and identifiers are preserved unchanged for existing consumers until their dependencies are eliminated, and its terms are not admissible Boundary Interface or Measurement Device types and are not reconciled, mapped or migrated automatically. See the [Boundary Interfaces entity guide](../BOUNDARY_INTERFACES_ENTITY.md).

**Loading Histories update (ADR-EDB-0021, 2026-12-27).** Twelve component-specific vocabularies define the Loading Histories entity (draft 1.0.0): [`loading_categories.json`](loading_categories.json) (8), [`loading_quantities.json`](loading_quantities.json) (41 fundamental external loading quantities with admissible categories, value types, SI reference unit and its Units Library identifier or `null`, applicable application parameters and Boundary Interface roles, plus 20 additional control quantities admissible only as control targets and thresholds), [`loading_history_qualifiers.json`](loading_history_qualifiers.json) (7), [`condition_bases.json`](condition_bases.json) (3), [`environmental_media.json`](environmental_media.json) (9), [`chemical_species.json`](chemical_species.json) (24 species with formulas and `other`), [`pressure_references.json`](pressure_references.json) (3), [`boundary_interface_roles.json`](boundary_interface_roles.json) (8, with admissible quantities), [`control_modes.json`](control_modes.json) (3), [`control_transformations.json`](control_transformations.json) (5, with formulas and reference parameters), [`termination_criterion_types.json`](termination_criterion_types.json) (4) and [`temporal_parametrizations.json`](temporal_parametrizations.json) (9, with formulas, parameters, relations, incomplete-information conventions and the pointer to the schema definition). They are not CIVITA-wide libraries. New terms require scientific approval. The legacy [`loading_mode_types.json`](loading_mode_types.json) is superseded development material retained for existing consumers, and its terms are not mapped automatically. See the [Loading Histories entity guide](../LOADING_HISTORIES_ENTITY.md).

**Measurement Devices update (ADR-EDB-0022, 2026-12-28).** [`measurement_device_types.json`](measurement_device_types.json) is the authoritative Measurement Devices vocabulary (draft 1.0.0): 18 canonical types classified by scientific measurement function, without aliases, hierarchy or fallback types. Entries contain `term`, `definition` and `schema`, the pointer to the type definition in `measurement_devices.schema.json`, which defines the five approved optional parameters. The legacy `devices_and_supports_library.json` is unchanged and nonauthoritative (BI-F14). See [`MEASUREMENT_DEVICES_ENTITY.md`](../MEASUREMENT_DEVICES_ENTITY.md).

**Data update (ADR-EDB-0023, 2026-12-30; Phase I, not formally accepted).** Seven component-specific vocabularies define the Data entity (draft 1.0.0): [`data_column_types.json`](data_column_types.json) (5 computational types), [`statistical_descriptors.json`](statistical_descriptors.json) (10 descriptors with the effective dimension of each and the `probability` parameter of `quantile`), [`data_column_roles.json`](data_column_roles.json) (3 roles with their fixed types), [`source_presentation_types.json`](source_presentation_types.json) (5), [`extraction_methods.json`](extraction_methods.json) (4), [`quantity_origins.json`](quantity_origins.json) (3) and [`data_storage_types.json`](data_storage_types.json) (2). Physical quantities and units are CIVITA-wide libraries in `civita-schema`. The legacy workbook vocabularies `data_types.json`, `quantity_reported.json`, `quantity_reported_types.json` and `extraction_method_types.json` are superseded for the Data entity: they are retained unchanged for existing consumers, and their terms are not admissible Data values and are not mapped automatically. See [`DATA_ENTITY.md`](../DATA_ENTITY.md) and [`DATA_LEGACY_EXCEL_MAPPING.md`](../DATA_LEGACY_EXCEL_MAPPING.md).

The [Literature Source Types vocabulary](source_types.json) defines the admissible `source_type` values for Experimental Database literature sources.

## Geometry instances

The [common geometry library](https://github.com/civita-network/civita-schema/blob/main/libraries/geometry/geometry_library.json) is the authoritative registry for geometry types, parameter units and constraints, and local coordinate systems. The [experimental geometries schema](../geometries.schema.json) describes individual instances. Each instance embeds its independent `parameters` in the literature source's dataset. Parameter values are numerical dimensions or, where the resolved common geometry definition declares them, categorical (string) values such as the dogbone `transition_type`.

A record may also identify a standard geometry, such as a designated section of a published standard or catalog, through the optional `standard_geometry` property. Its value is a term of the common [Geometry Standards vocabulary](https://github.com/civita-network/civita-schema/blob/main/libraries/geometry/geometry_standards.json), such as `aashto_pci_type_iv` or `aashto_pci_bt_54`. Each term identifies one designation in one source edition, references exactly one generic geometry type and version, and determines every parameter except its contributor parameters. For the AASHTO and AASHTO-PCI beams, the only contributor parameter is `length`. The record still contains the complete generic `parameters` object, including the standard-defined values and the contributor's values. Standard-defined values cannot be overridden. Omit `standard_geometry` for a geometry that differs from every term, and provide the complete generic parameters. See the [Geometry Standards documentation](https://github.com/civita-network/civita-schema/blob/main/libraries/geometry/README.md#geometry-standards-vocabulary).

Every dataset is a single JSON file. CSV uploads, the Excel template, web-form entry, and AI-assisted extraction are alternative acquisition methods that must produce the same canonical geometry record. CSV filenames and other acquisition-specific fields are not part of the record.

### Validate a geometry instance

1. Validate the record against the experimental schema, which checks field names, types, identifier formats, and version syntax. Unknown record properties are rejected. Structurally, each parameter value must be a number or a string; the schema does not check geometry-specific names, values, or constraints.
2. Resolve the exact `geometry_type_id` and `geometry_type_version` in the Generic Geometry Library. Reject unresolved identifiers and versions. Preserve published definitions and their coordinate conventions for existing records.
3. If `standard_geometry` is present, require an exact match to a term of the Geometry Standards vocabulary. Require the term's `geometry_type_id` and `geometry_type_version` to equal those of the record. Require every standard-defined parameter of the term to appear in `parameters` with exactly the vocabulary value, even where the generic definition declares a default. Reject modified, rounded, or string-encoded values, and any parameter that is neither standard-defined nor a contributor parameter of the term.
4. Require each parameter marked as required by the resolved definition, including the contributor parameters of a standard geometry. Reject unknown parameters unless the definition explicitly allows them, and reject derived parameters. Check each value against its declared type. Require finite numbers in the definition's canonical units for numerical parameters and apply their declared numerical bounds. Require categorical values to match the parameter's `enum`. When an optional parameter is omitted, use its declared `default` as the effective value.
5. Preserve signed offsets and permit zero where an inclusive minimum allows it. Apply geometry-specific compatibility rules to the complete parameter set when the resolved definition formalizes them.

Validation never modifies a submitted value. The [geometry record validator](../tools/validation/geometries.mjs) performs step 1 and delegates steps 2 through 5 to `validateGeometryRecordSemantics`, the single authoritative implementation in civita-schema. The schema's `x-civita-geometry-library` and `x-civita-geometry-standards` annotations identify the two common resources. During development, validation may use the current local civita-schema checkout. A formally published dataset must identify both through immutable Git revisions or formally released versions.

### Migrate legacy records

- Replace `specimen_geometry_type` with the matching global type identifier and version after checking the old record's shape and coordinate conventions. Legacy categories such as `beam`, `notched_beam`, `panel`, `wall`, and `plate` have no same-name entry in the common library. Review each mapping before conversion.
- Replace the `geometry_file_name` reference, or the submission application's `specimen_geometry_file_name` field, with embedded parameter values. For legacy CSV, read the names, units, and values rows together. For legacy JSON, extract the values and units from the parameter objects. Confirm parameter meaning, units, and reference coordinates before converting. Keep any record with missing or ambiguous values for review.
- Map `Notes` to `notes` where applicable.
- The legacy terms `aashto_girder_type_I` to `aashto_girder_type_VI` and `aashto_bulb_tee_BT54`, `aashto_bulb_tee_BT63`, and `aashto_bulb_tee_BT72` correspond to the vocabulary terms `aashto_pci_type_i` to `aashto_pci_type_vi` and `aashto_pci_bt_54`, `aashto_pci_bt_63`, and `aashto_pci_bt_72`. All resolve to `i_section_prism`. First confirm that the source of the legacy record uses the dimensions of the term. Then set `standard_geometry` and compose the parameters from the term and the record's length. Otherwise record the section in generic mode. The `pci_double_tee_*` terms have no vocabulary term and no compatible generic geometry. Keep these records for review, and do not map them to another generic type or to a placeholder.

### Library reconciliation

The common library is the authoritative definition for all experimental geometry instances. It defines eight geometry types (`prism`, `cube`, `cylinder`, `notched_prism`, `dogbone`, `ell_shape`, `notched_cylinder`, and `i_section_prism`). Their independent parameters are numerical dimensions in mm with strictly positive bounds, except the signed `notch_offset`, plus one optional categorical parameter, the dogbone `transition_type` (default `curved_transition`). The notch-tip radii of the notched prism and notched cylinder and the dogbone transition dimensions are derived parameters calculated by the library, not submitted values. Geometric compatibility constraints are defined per geometry type. Confirm the parameter meanings and coordinate conventions of each legacy record against the resolved common definition before migrating it.

For `ell_shape`, the origin O is the exterior corner of the L-shaped profile on the reference face y = 0, at x = 0, z = 0, as marked in the [reference figure](https://github.com/civita-network/civita-schema/blob/main/libraries/geometry/figures/generated/ell_shape.svg). The profile lies in the local x-z plane, and the reentrant corner is at x = `ell_length_2`, z = `ell_depth_1 - ell_depth_2`. O is not the reentrant corner. Review source records that explicitly used the reentrant corner as their reference point before migrating any geometry or associated coordinates.

## Reinforcement components

The common [Reinforcement Library](https://github.com/civita-network/civita-schema/blob/main/libraries/reinforcements/reinforcement_library.json) governs reinforcement component parametrizations. These are currently `longitudinal_bar_layer`, `stirrup_set` and `crosstie_set`. The library defines their parameters, units, constraints and derived quantities. The common [bar designation vocabulary](https://github.com/civita-network/civita-schema/blob/main/libraries/reinforcements/bar_designations.json) governs standardized bar designations and their nominal diameters and areas. Both are global resources in civita-schema. This folder holds no reinforcement component vocabulary, parametrization registry or bar designation table, and none may be added as a local copy.

The [experimental reinforcement components schema](../reinforcement_components.schema.json) describes individual component instances. See the [reinforcement components documentation](../README.md#reinforcement-components) for section input, validation and legacy data.

[Reinforcement material types](reinforcement_material_types.json) remain a local vocabulary of the Reinforcement Materials entity. The assessment of December 15, 2026 found no superseded standalone reinforcement component vocabulary file in this folder or in `OLD/`, so no file was archived.

## Units Library compatibility copy

The units vocabulary is no longer an Experimental Database resource. It is the **CIVITA-wide Units Library**, a global controlled vocabulary whose single authoritative implementation is [`libraries/units/units_types.json`](https://github.com/civita-network/civita-schema/blob/main/libraries/units/units_types.json) in civita-schema ([CIVITA-ADR-0017](https://github.com/civita-network/civita-project-management/blob/main/decisions/ADR-0017-civita-wide-units-library.md), Workstream 08, Task 08.09). The Experimental Database is a consumer of the library, not its owner. The initial library is this folder's former vocabulary, transferred byte for byte without scientific change.

[`units_types.json`](units_types.json) in this folder is a **nonauthoritative compatibility copy**, kept byte-identical to the authoritative file because existing consumers still read this path, notably the Appendix C vocabulary catalog generator of civita-documentation. JSON cannot carry a notice without changing its bytes, so the notice, the pinned authoritative commit and the checksum are recorded in [`tools/units/units_library_compatibility.json`](../tools/units/units_library_compatibility.json).

- Do not edit the copy. Propose changes to the library in civita-schema under Task 08.09.
- Regenerate it only with `node tools/units/sync_units_library.mjs` (civita-schema checkout from `--schema-dir`, `CIVITA_COMMON_SCHEMA_DIR` or `../civita-schema`). The script copies the committed authoritative file and updates the pin.
- `node tools/units/sync_units_library.mjs --check`, `tests/units_library_compatibility.test.mjs` and the [Units Library compatibility workflow](../.github/workflows/units-library-compatibility.yml) fail when the copy has been edited by hand or differs from civita-schema `main`.
- **Retirement.** Remove the copy, its pin record and the script once no consumer reads this path, in particular once the civita-documentation catalog generator documents the Units Library from civita-schema. Record the retirement under Task 08.09. Existing datasets are unaffected because unit identifiers are unchanged.

New tools and schemas should reference the authoritative civita-schema file, pinned to an immutable commit for published work, rather than this copy.

## Purpose

Controlled vocabularies provide standardized terms for database fields that would otherwise be difficult to interpret consistently across contributors, laboratories, publications, and experimental traditions.

For example, contributors may describe the same material, test, device, support, loading condition, or measurement quantity using different terminology. The JSON files in this folder define common accepted terms so that equivalent concepts are represented consistently throughout the database.

The files are intended to support:

```text
consistent data entry
automated validation
controlled webform dropdown menus
structured parametrization of selected records
search and filtering
data harmonization
long-term database interoperability
```

## Folder organization

All controlled vocabulary and parametrization JSON files are stored in:

```text
vocab/
```

## Contents

This folder may include files such as:

```text
material_classes.json
cement_types.json
aggregate_types.json
fly_ash_classes.json
superplasticizer_types.json
water_reducer_types.json
air_entrainment_types.json
hydration_accelerator_types.json
rheology_modifier_types.json
fiber_types.json
test_types.json
observed_mechanisms.json
devices_and_supports_library.json
loading_mode_types.json
curing_conditions.json
data_types.json
quantity_reported_types.json
extraction_method_types.json
```

Additional vocabulary or registry files may be added as the database evolves.

## Vocabulary files and registry files

The JSON files in this folder may have two levels of complexity.

A simple vocabulary file answers the question:

```text
What terms are allowed?
```

A parametrization registry answers both questions:

```text
What terms are allowed?
How should selected terms be described in structured form?
```

For example, a simple vocabulary file may define `cement_type` or `material_class` terms. A registry file such as `devices_and_supports_library.json` may define all admissible `device_type` terms and, for selected entries, include a structured parameter schema.

In the devices/supports registry, all device and support types should be listed. Terms without a current parametrization should remain valid controlled vocabulary entries and may use:

```json
{
  "parameter_schema_status": "not_yet_defined",
  "parameters": []
}
```

Terms with an available parametrization should use:

```json
{
  "parameter_schema_status": "defined",
  "parameters": [
    {
      "name": "example_parameter",
      "type": "number",
      "units": "mm",
      "required": true,
      "description": "Description of the parameter."
    }
  ]
}
```

## Relationship to the Excel template

The Excel data collection template uses the JSON files in this folder and the shared source types vocabulary to define allowed values for selected fields. These fields may appear as dropdown menus, validation lists, or documented allowable entries.

When a vocabulary or registry file is updated, the corresponding spreadsheet fields should be reviewed and updated if needed.

Examples of spreadsheet fields governed by controlled vocabularies or registries include:

```text
source_type
material_class
cement_type
aggregate_type
fly_ash_class
superplasticizer_type
water_reducer_type
air_entrainment_type
hydration_accelerator_type
rheology_modifier_type
fiber_type
test_type
observed_mechanisms
device_type
loading_mode
curing_condition
data_type
quantity_reported
extraction_method
hygral_boundary_condition
thermal_boundary_condition
```

## Relationship to JSON validation schemas

The JSON validation schemas stored in:

```text
validation_schemas/
```

should enforce the controlled terms defined in this folder whenever a field is restricted to a prescribed set of values.

For `source_type`, follow the [literature source validation instructions](../README.md#validate-literature-source-records).

For registry files that include parametrization schemas, validation should proceed in two stages:

1. Check that the submitted term is present in the registry.
2. If the selected term has `parameter_schema_status` equal to `defined`, validate the submitted parameters against the corresponding parameter schema.

Whenever a term or parameter definition is added, removed, renamed, deprecated, or modified, the corresponding validation schema should be reviewed and updated.

## Relationship to the webform

The contributor-facing webform stored in:

```text
webform/
```

should use the JSON files in this folder to populate dropdown menus, radio-button options, multi-select fields, conditional parameter sections, and validation rules.

For example:

```text
material_class              → material class dropdown
cement_type                 → cement type dropdown
aggregate_type              → aggregate type dropdown
test_type                   → test type dropdown
device_type                 → device/support type dropdown
loading_mode                → loading mode dropdown
curing_condition            → curing condition dropdown
data_type                   → data type dropdown
extraction_method           → extraction method dropdown
```

The webform should not define independent lists of terms that duplicate the JSON files in this folder. These files should be treated as the authoritative source for controlled terms and available parametrizations.

For registry files with defined parameters, the webform may use the selected term to display conditional input fields. For example, if `device_type = pad_support`, the webform may display the parameters required by the `pad_support` schema.

## Recommended JSON structure

Each vocabulary or registry file should include, when applicable:

```text
vocabulary_name or library_name
version
description
field_name
naming_convention
entries
```

Each term or entry should include, when applicable:

```text
term
display_name
definition
category
aliases
notes
parameter_schema_status
parameters
example
```

A typical simple vocabulary entry may have the following structure:

```json
{
  "term": "example_term",
  "display_name": "Example Term",
  "definition": "Definition of the controlled vocabulary term.",
  "aliases": [],
  "category": "example_category"
}
```

A typical registry entry with a parametrization may have the following structure:

```json
{
  "term": "example_parametrized_term",
  "display_name": "Example Parametrized Term",
  "definition": "Definition of the controlled vocabulary term.",
  "category": "example_category",
  "parameter_schema_status": "defined",
  "parameters": [
    {
      "name": "example_parameter",
      "type": "number",
      "units": "mm",
      "required": true,
      "description": "Description of the parameter."
    }
  ]
}
```

The exact structure may vary depending on the vocabulary or registry, but all entries should include at least a machine-readable term and a clear definition.

## Naming conventions

JSON file names should use:

```text
lowercase_underscore_separated.json
```

Examples:

```text
material_classes.json
cement_types.json
test_types.json
devices_and_supports_library.json
loading_mode_types.json
```

Machine-readable terms should generally use one of the following conventions, as specified in each file:

```text
lowercase_underscore_separated
standard_designation_underscore_separated
category | mechanism_name
```

Display names may use conventional capitalization and formatting for presentation in documentation and webforms.

## Use of `other` and `unknown`

Many vocabularies include the terms:

```text
other
unknown
```

These terms have distinct meanings.

Use:

```text
other
```

when the relevant concept is known but does not fall within the predefined vocabulary terms.

Use:

```text
unknown
```

when the relevant information is not reported, not identifiable, or cannot be determined from the available source.

When `other` is used, contributors should provide an explanatory note whenever possible.

### Reinforcement material classifications

[Reinforcement material types](reinforcement_material_types.json) follow CV-01. Identify each material explicitly using an approved term. Validation rejects unrecognized terms, including `other`. Contributors requesting a new category must supply a scientific definition and justification. Each new category requires approval before use. Record approved additions in a new vocabulary version and link the approval in the change history.

For black, galvanized, and stainless steel, report yield strength as engineering stress under the convention used by the source. For discontinuous yielding, use the reported conventional yield strength, such as upper or lower yield strength. If the source uses proof strength, carry over the stress at its specified extension. For example, $R_{p0.2}$ is the proof strength at 0.2% plastic extension. The applicable convention and offset depend on the test or product standard used by the source. Record those details in `notes` when available. [ISO 6892-1:2019, §§ 3.10.2–3.10.4](https://www.iso.org/standard/78322.html)

## Editing guidelines

When editing JSON files in this folder:

1. Preserve valid JSON syntax.
2. Use stable, machine-readable terms.
3. Provide a definition for every term.
4. Avoid renaming existing terms unless necessary.
5. Prefer adding new terms over changing the meaning of existing terms.
6. Use `deprecated` metadata if a term should be phased out.
7. Keep naming conventions consistent within each file.
8. Avoid duplicate or near-duplicate terms.
9. Add parametrization schemas only when the required parameters are sufficiently well defined.
10. Use `parameter_schema_status` to distinguish entries with defined parameters from entries whose parametrization will be added later.
11. Update corresponding documentation when terms or parameters change.
12. Update validation schemas, examples, spreadsheet fields, and webform components when terms or parameters change.

## Adding a new term

Before adding a new term, contributors should verify that the concept is not already represented by an existing term or alias.

A new term should be added only when it is technically meaningful, broadly useful, and sufficiently distinct from existing terms.

A pull request adding a new term should include:

```text
the proposed machine-readable term
a display name
a concise definition
a category, if applicable
aliases, if applicable
a justification for the addition
affected database fields
affected schemas, documentation, examples, spreadsheet fields, and webform components
```

## Adding a parametrization schema

Before adding a parametrization schema for an existing term, contributors should verify that the proposed parameters are general enough to support data from multiple sources and specific enough to support validation and reuse.

A pull request adding a parametrization schema should include:

```text
the term being parametrized
the proposed parameter names
the parameter types
the parameter units, when applicable
which parameters are required and optional
clear descriptions of all parameters
an example record
any affected validation schemas, examples, spreadsheet fields, and webform components
```

Parametrization schemas should use stable names and explicit units. Parameter names should avoid ambiguity and should be consistent with the relevant specimen, geometry, test, or device coordinate system.

## Deprecating a term

Terms should not be removed abruptly if they may already appear in existing data submissions.

Instead, deprecated terms should be clearly marked, and replacement terms should be identified.

A deprecated entry may include:

```json
{
  "term": "old_term",
  "display_name": "Old Term",
  "definition": "Deprecated term retained for backward compatibility.",
  "deprecated": true,
  "replacement": "new_term"
}
```

## Validation

All JSON files in this folder should be validated before merging changes.

At minimum, contributors should check that:

```text
the file is valid JSON
all entries include definitions
terms are unique within each vocabulary or registry
naming conventions are followed
required fields are present
parameter schemas are internally consistent
parameter units are explicit when applicable
parameter names are unique within each parametrized entry
deprecated terms include replacement guidance when applicable
```

Additional automated validation scripts may be provided in:

```text
tools/validation/
```

## Contribution workflow

Proposed changes to JSON files in this folder should be submitted through GitHub Issues and Pull Requests.

A vocabulary or registry-related pull request should indicate whether corresponding updates are required in:

```text
templates/
documentation/
validation_schemas/
webform/
examples/
tools/validation/
```

Before merging, reviewers should verify that the proposed change is technically justified, internally consistent, and compatible with the broader database structure.

## Current status

The controlled vocabularies and parametrization registries are under active development. Terms, definitions, categories, naming conventions, and parameter schemas may change before the first public release of the database specification.

Contributors should use the latest JSON files in this folder unless a specific release version is required.
