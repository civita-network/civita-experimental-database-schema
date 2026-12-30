# Data entity: legacy workbook mapping

This document maps the legacy `data` sheet of the manually maintained [`concrete_data_collection_template.xlsx`](concrete_data_collection_template.xlsx) to the draft Data entity of [CIVITA-ADR-EDB-0023](https://github.com/civita-network/civita-project-management/blob/main/decisions/ADR-EDB-0023-data-entity.md) (DAT-T05). The workbook was inspected read-only and **has not been modified**. The JSON schema and vocabularies are authoritative (Agent Development Policy, Section 9). The suggested workbook changes at the end are for the project owner's review. The mapping is guidance for manual migration: no automatic conversion is provided and no legacy term is mapped automatically.

The legacy sheet has 32 columns in five groups (GENERAL, SCALAR, CURVE, TABLE, IMAGE / VIDEO). The approved model replaces the type-specific groups with one typed table (DAT-D01), so most legacy columns map to column-level properties rather than record properties.

## Column mapping

| Group | Legacy column | Data entity | Disposition |
| --- | --- | --- | --- |
| GENERAL | `data_id` | `data_id` | Direct. |
| GENERAL | `source_id` | `source_id` | Direct. |
| GENERAL | `test_id` | `test_id` | Direct. |
| GENERAL | `test_repeat_id` | `test_repeat_id`, or a column with role `test_repeat_id` | Record level when common to every observation (DAT-D03). The legacy `TRPnnnn` identifiers are free text in the new model; no repetition entity exists. |
| GENERAL | `notes` | `notes` | Direct. |
| GENERAL | `source_location` | `provenance.source_location` | Record or column provenance (DAT-D10). |
| GENERAL | `extraction_methods` | `provenance.extraction_methods` | Now an array of distinct terms; legacy terms are reviewed manually (see below). |
| GENERAL | `extraction_date_yyyy-mm-dd` | `provenance.extraction_date` | ISO date. |
| GENERAL | `data_type` | none | Superseded: scalar, curve and table are configurations of one table; the column `data_type` is a computational type (DAT-D06), not the legacy category. Images, videos and fields are deferred. |
| GENERAL | `number_of_specimens` | `number_of_specimens`, or a column with role `number_of_specimens` | DAT-D03. |
| GENERAL | `specimen_label` | `specimen_label`, or a column with role `specimen_label` | DAT-D03. |
| GENERAL | `device_id` | `columns[].measurement_device_ids` | Column level (DAT-D08); `DEVnnnn` identifiers. |
| SCALAR | `quantity_reported` | `columns[].quantity` | Physical Quantities Library identifier (Task 08.10); legacy terms reviewed manually. |
| SCALAR | `quantity_reported_type` | `columns[].provenance.quantity_origin` | Legacy `raw`, `derived`, `unknown` reviewed manually (see below). |
| SCALAR | `quantity_reported_mean` | a column with `statistic: mean` | The value becomes a cell. |
| SCALAR | `quantity_reported_standard_deviation` | a column with `statistic: standard_deviation` | The value becomes a cell. |
| SCALAR | `units` | `columns[].units` | Units Library identifier; values are not converted. |
| CURVE | `x_device_id`, `y_device_id` | `measurement_device_ids` of the x and y columns | Column level. |
| CURVE | `x_quantity_reported`, `y_quantity_reported` | `quantity` of the x and y columns | Plus a `plots` entry with `x_column` and `y_columns` (DAT-D07). |
| CURVE | `x_quantity_reported_type`, `y_quantity_reported_type` | `provenance.quantity_origin` of the x and y columns | As for `quantity_reported_type`. |
| CURVE | `file_name` | `storage: {"type": "csv", "path": ...}` | Dataset-relative path; the CSV must follow DAT-D11 and its header must equal the column names. |
| TABLE | `table_name` | `name` | Direct. |
| TABLE | `table_description` | `description` | Direct. |
| TABLE | `table_file_name` | `storage.path` | As for `file_name`. |
| IMAGE / VIDEO | `name`, `description`, `type`, `format`, `filename` | none | Images and videos are deferred (DAT-D01, DAT-D15); not representable. |

## Legacy vocabularies

The four legacy vocabularies are superseded for the Data entity and retained unchanged for existing consumers. Their terms are not admissible Data values and are not reconciled automatically. Suggested manual dispositions:

| Legacy vocabulary | Legacy term | Suggested disposition |
| --- | --- | --- |
| `data_types.json` | `scalar`, `curve`, `table` | Table configuration; no field. |
| `data_types.json` | `image`, `video`, `2D_field`, `3D_field`, `other` | Deferred; not representable. |
| `extraction_method_types.json` | `digitized`, `computed` | Same terms in `extraction_methods.json`. |
| `extraction_method_types.json` | `direct` | Review: `transcribed` (from text or a table) or `imported` (from a digital file), with `source_presentation`. |
| `extraction_method_types.json` | `AI-assisted` | No equivalent; record the method in `processing_notes` and choose the applicable approved term. |
| `extraction_method_types.json` | `unknown` | Omit (partial reporting is admissible; no fallback term). |
| `quantity_reported_types.json` | `raw` | Review: usually `measured`. |
| `quantity_reported_types.json` | `derived` | `derived`. |
| `quantity_reported_types.json` | `unknown` | Omit. |
| `quantity_reported.json` | 51 terms | Reviewed against the proposed Physical Quantities Library entries in the [reconciliation register](https://github.com/civita-network/civita-schema/blob/main/libraries/physical_quantities/reconciliation_register.json); not mapped until PQ-P01 is approved. Several legacy terms describe a quantity together with a statistic or a test context (for example `peak_load`, `compressive_strength`, `tensile_strength`) and need scientific review rather than one-to-one mapping. |

## Workbook examples

The three example rows of the sheet (`DAT0001` to `DAT0003`) contain values that the new model handles differently: curve rows use the SCALAR `quantity_reported` and `units` columns, so the units of the y quantity are not stated; `DAT0002` and `DAT0003` omit `source_id` and `test_id`; and `DAT0003` states `mm` for `time`. These rows are templates, not experimental data, and are not migrated.

## Suggested workbook changes (for owner review)

1. Replace the SCALAR, CURVE and TABLE groups with a column-definition layout: one row per column with `name`, `data_type`, `description`, `quantity`, `units`, `statistic`, `statistic_parameters`, `role`, `measurement_device_ids` and column provenance, linked to the `data_id`.
2. Add `storage_type` (`inline`, `csv`) and `storage_path`; inline values need a separate observation sheet, because Excel cannot represent the nested `rows` array directly.
3. Add `source_presentation`, `quantity_origin` and `processing_notes`, and allow several `extraction_methods`.
4. Add a plot layout with `x_column` and `y_columns`.
5. Remove or mark as deferred the IMAGE / VIDEO group and the legacy `data_type` column.
6. Update the `vocab` sheet with the seven approved Data vocabularies and the adopted physical quantities once PQ-P01 is approved.

These discrepancies are recorded in Workstream 01.
