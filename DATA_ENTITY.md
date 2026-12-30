# Data entity

This guide describes the Experimental Database Data entity, approved by the project leader on 2026-12-30 (DAT-D01 to DAT-D15) and recorded in [CIVITA-ADR-EDB-0023](https://github.com/civita-network/civita-project-management/blob/main/decisions/ADR-EDB-0023-data-entity.md). The [consolidated specification and traceability matrix](https://github.com/civita-network/civita-project-management/blob/main/workstreams/01-12-data/specification.md) is kept in `civita-project-management`. The schema and vocabularies are draft `1.0.0` under CIVITA-ADR-0004; publication to `main` is not a formal release.

**Status.** Phase I implementation (DAT-T01 to DAT-T07). The entity has **not** been independently verified (Phase II) or formally accepted (Phase III). The general physical quantity definitions on which quantity validation depends (PQ-P01, PQ-P02, Task 08.10) await scientific approval, so the authoritative Physical Quantities Library is empty and every stated quantity is currently rejected by the authoritative validator. Regression tests and Browser examples use the clearly labeled synthetic fixture [`tests/fixtures/data_synthetic_physical_quantities.json`](tests/fixtures/data_synthetic_physical_quantities.json).

## Definition and scope (DAT-D01, DAT-D02, DAT-D15)

A Data record contains exactly one scientifically coherent, typed two-dimensional table of experimental observations belonging to exactly one Test. Rows are observations; columns are variables. Scalar values, experimental curves, multichannel histories and conventional tables are configurations of the same representation. Row order is preserved. Images, videos, fields and multidimensional arrays are deferred. Expressions are stored as text and never evaluated. Values are never converted, inferred, computed or modified.

## Resources

| Resource | File |
| --- | --- |
| Entity schema (source, fails closed) | [`data.schema.json`](data.schema.json) |
| Validation schema generator | [`build_data_schema.mjs`](build_data_schema.mjs) |
| Shared, dependency-free core (CSV, lossless JSON, local checks; used by the Browser) | [`tools/data/core.mjs`](tools/data/core.mjs) |
| Record and CSV validator | [`tools/validation/data.mjs`](tools/validation/data.mjs) |
| Synthetic regression records DAT-R01 to DAT-R16 | [`examples/data/`](examples/data/) |
| Regression tests | [`tests/data.test.mjs`](tests/data.test.mjs) |
| Legacy workbook mapping | [`DATA_LEGACY_EXCEL_MAPPING.md`](DATA_LEGACY_EXCEL_MAPPING.md) |

Component-specific vocabularies in [`concrete-experimental-database-vocab/`](concrete-experimental-database-vocab/):

| Vocabulary | Field | Terms |
| --- | --- | --- |
| [`data_column_types.json`](concrete-experimental-database-vocab/data_column_types.json) | `data_type` | number, integer, string, boolean, expression (DAT-D06) |
| [`statistical_descriptors.json`](concrete-experimental-database-vocab/statistical_descriptors.json) | `statistic` | individual, mean, standard_deviation, variance, median, minimum, maximum, coefficient_of_variation, standard_error, quantile (DAT-D04) |
| [`data_column_roles.json`](concrete-experimental-database-vocab/data_column_roles.json) | `role` | test_repeat_id, specimen_label, number_of_specimens (DAT-D03, DAT-D12) |
| [`source_presentation_types.json`](concrete-experimental-database-vocab/source_presentation_types.json) | `source_presentation` | text, table, plot, digital_file, equation (DAT-D09) |
| [`extraction_methods.json`](concrete-experimental-database-vocab/extraction_methods.json) | `extraction_methods` | transcribed, digitized, imported, computed (DAT-D09) |
| [`quantity_origins.json`](concrete-experimental-database-vocab/quantity_origins.json) | `quantity_origin` | measured, derived, specified (DAT-D09) |
| [`data_storage_types.json`](concrete-experimental-database-vocab/data_storage_types.json) | `storage.type` | inline, csv (DAT-D11) |

Quantities and units are CIVITA-wide resources in `civita-schema`: the [Physical Quantities Library](https://github.com/civita-network/civita-schema/tree/main/libraries/physical_quantities) (Task 08.10) and the [Units Library](https://github.com/civita-network/civita-schema/tree/main/libraries/units) (Task 08.09). They are not duplicated here.

## Record (DAT-D12)

| Property | Requirement | Content |
| --- | --- | --- |
| `data_id` | Required | `DAT0001` format, unique within the literature source. |
| `source_id` | Required | `SRC0001` format; the source of the parent Test. |
| `test_id` | Required | `TST0001` format; the single parent Test. |
| `columns` | Required | Ordered, nonempty array of column definitions. |
| `storage` | Required | `{"type": "inline", "rows": [...]}` or `{"type": "csv", "path": "..."}`. |
| `name`, `description` | Optional | Text. |
| `test_repeat_id`, `specimen_label`, `number_of_specimens` | Optional | Common association of every observation (DAT-D03). |
| `provenance` | Optional | Record-level provenance inherited by every column. |
| `plots` | Optional | Graphical representations of the table (DAT-D07). |
| `notes` | Optional | Record-level notes (DAT-D10). |

Column properties: `name` (required; lowercase underscore identifier, the exact CSV header field), `data_type` (required), `description`, `quantity`, `units`, `statistic`, `statistic_parameters` (`{"probability": p}`, `0 ≤ p ≤ 1`, required for `quantile` and inadmissible otherwise), `role`, `measurement_device_ids` (nonempty, no duplicates; DAT-D08) and `provenance`.

Provenance properties (DAT-D09, DAT-D10): `source_presentation`, `extraction_methods` (array of distinct terms), `quantity_origin`, `source_location`, `extraction_date` (ISO `YYYY-MM-DD`, a valid calendar date) and `processing_notes`. Column provenance inherits each property individually from the record and overrides it individually.

Plots: `x_column`, nonempty distinct `y_columns` and optional `description`. Referenced columns must exist, be `number` or `integer`, and the y columns must have compatible dimensions and identical units.

## Experimental associations (DAT-D03)

`test_repeat_id`, `specimen_label` and `number_of_specimens` are each given either at record level or through one column with the corresponding role, never both, and each role occurs at most once. Role columns have fixed types: `test_repeat_id` and `specimen_label` are `string`, `number_of_specimens` is `integer` with values of at least one. Partial reporting is admissible. Aggregate observations (any statistic other than `individual`) do not belong to one repetition: their `test_repeat_id` cell must be missing and a record-level `test_repeat_id` is inadmissible together with aggregate columns. There is no repetition entity.

## Statistics and dimensions (DAT-D04, DAT-D05)

Statistics are never inferred. An aggregate statistic requires a `number` or `integer` column and its effective `quantity_origin`, when stated, must not be `measured` (aggregation is derived). The effective dimension of a statistical value is `D` for individual, mean, median, minimum, maximum, standard_deviation, standard_error and quantile, `D²` for variance and dimension one for coefficient_of_variation, where `D` is the dimension of the quantity. Dimensions are ISQ exponent vectors and are compared only when authoritative dimensional information exists; otherwise the check is `not_evaluated`.

## Storage (DAT-D11)

Inline storage holds `rows`, each an array with one cell per column; `null` is a missing value, distinct from `0`, `false` and `""`. External storage references a CSV file by a dataset-relative path with `.csv` extension; absolute paths, `..`, backslashes and symbolic links escaping the package are rejected. CSV files are UTF-8 (a byte-order mark is ignored), have one header row whose fields equal the column names in order, use commas, CRLF or LF line terminators and RFC 4180 quoting. An unquoted empty field is a missing value and a quoted empty field (`""`) is an empty string. Booleans are lowercase `true`/`false`; numbers follow the JSON number grammar with a period decimal separator and no thousands separators. Conversion between inline JSON and CSV is lossless: numeric lexemes are preserved exactly by `parseLosslessJson`, `stringifyLosslessJson`, `inlineToCsv` and `csvToInline` (DAT-R16).

## Validation (DAT-D13)

```bash
node build_data_schema.mjs
```

```bash
CIVITA_COMMON_SCHEMA_DIR=../civita-schema node --test tests/data.test.mjs
```

`createDataValidator(loadAuthoritativeDataResources())` returns `validateDataRecord(record, { packageRoot })`, which reports each check as `passed`, `failed`, `not_applicable` or `not_evaluated`, never modifies the record and issues no warning for missing optional information.

| Level | Checks |
| --- | --- |
| Structural | `structural` (generated Draft 2020-12 schema; on failure local checks are `not_evaluated`) |
| Local consistency | `column_names_unique`, `statistic_parameters`, `statistic_type`, `role_unique`, `role_type`, `association_level`, `aggregate_common_repetition`, `units_require_quantity`, `quantity_library`, `units_library`, `unit_dimension`, `extraction_date`, `aggregate_origin`, `plot_references`, `plot_numerical`, `plot_dimensions`, `plot_units`, `storage_reference`, `observations_present`, `observation_shape`, `value_type`, `specimen_count_values`, `aggregate_repetition` |
| External file | `csv_file`, `csv_encoding`, `csv_syntax`, then the observation checks above on the parsed rows |
| Dataset (deferred) | `dataset_test_reference`, `dataset_device_references`: always `not_evaluated` |

`quantity_library` fails for an identifier absent from the library and is `not_evaluated` when the library is unavailable. `unit_dimension` is always `not_evaluated` because the Units Library carries no dimensional information.

The workflow [`.github/workflows/data.yml`](.github/workflows/data.yml) builds the schema and runs the tests with and without `civita-schema`.

## Dataset-level validation (documented, deferred)

Ingestion will additionally establish: `data_id` uniqueness within the source; that `test_id` resolves to a Test of the same source; that every `measurement_device_ids` entry resolves to a Measurement Device of the same Test and source; and that the referenced CSV files belong to the dataset package. These checks are not implemented in Phase I.

## Legacy resources

The legacy workbook vocabularies `data_types.json`, `quantity_reported.json`, `quantity_reported_types.json` and `extraction_method_types.json` are superseded for the Data entity. They are retained unchanged for existing consumers; their terms are not admissible Data values and are not mapped automatically. See [`DATA_LEGACY_EXCEL_MAPPING.md`](DATA_LEGACY_EXCEL_MAPPING.md). The workbook itself is not modified.

## Limitations and dependencies

- Approval of PQ-P01 (initial quantity definitions and dimensions) and PQ-P02 (categories) under Task 08.10 is a blocking dependency for authoritative quantity validation.
- The Units Library has no unit dimensions (Task 08.09), so unit–quantity compatibility is not evaluated. It has no identifiers for squared units required by `variance` columns (for example MPa²).
- Dataset-level validation, Submission and Search adoption, images, videos, fields and multidimensional arrays are deferred.
