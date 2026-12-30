// Regression tests of the Data entity (CIVITA-ADR-EDB-0023, DAT-T04). Every record, CSV file and physical quantity
// below is synthetic test data, not experimental information. The representative configurations DAT-R01 to DAT-R16
// are the records of examples/data; quantity checks use the synthetic library
// tests/fixtures/data_synthetic_physical_quantities.json, because no entry of the authoritative Physical Quantities
// Library is adopted at this revision (decision PQ-P01 pending).
import assert from "node:assert/strict";
import { createHash } from "node:crypto";
import { mkdirSync, mkdtempSync, readFileSync, symlinkSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import test from "node:test";
import {
  APPROVED_VOCABULARIES, COLUMN_PROPERTIES, LosslessNumber, PROVENANCE_PROPERTIES, STATISTICS, checkDataResources,
  createDataValidator, csvToInline, effectiveProvenance, inlineToCsv, loadAuthoritativeDataResources, parseCsvFields,
  parseDataCsv, parseLosslessJson, plainJson, resolvePackageFile, statisticDimension, storageReferenceIssue,
  stringifyLosslessJson, writeDataCsv,
} from "../tools/validation/data.mjs";

const root = new URL("../", import.meta.url);
const read = (path) => readFileSync(new URL(path, root), "utf8");
const readJson = (path) => JSON.parse(read(path));
const packageRoot = new URL("examples/data/", root).pathname;
const commonSchemaDir = process.env.CIVITA_COMMON_SCHEMA_DIR;
const synthetic = readJson("tests/fixtures/data_synthetic_physical_quantities.json");
const resources = loadAuthoritativeDataResources({ physicalQuantities: synthetic });
const { validateDataRecord, validationSchema } = createDataValidator(resources);
const index = readJson("examples/data/index.json");
const example = (n) => readJson(`examples/data/DAT${String(n).padStart(4, "0")}.json`);
const clone = (value) => structuredClone(value);
const statusOf = (result, check, path) => result.checks.filter((c) => c.check === check && (path === undefined || c.path === path)).map((c) => c.status);

function valid(record, options = { packageRoot }) {
  const result = validateDataRecord(record, options);
  assert.deepEqual(result.errors, [], JSON.stringify(result.errors));
  assert.equal(result.valid, true);
  assert.ok(!("warnings" in result), "missing optional information never produces warnings");
  return result;
}
function invalid(record, code, options = { packageRoot }) {
  const result = validateDataRecord(record, options);
  assert.equal(result.valid, false, `expected rejection: ${JSON.stringify(record).slice(0, 300)}`);
  if (code) assert.ok(result.errors.some((error) => error.code === code), `expected ${code}: ${JSON.stringify(result.errors)}`);
  return result;
}
const scalar = (columns, rows, extra = {}) => ({ data_id: "DAT0100", source_id: "SRC0001", test_id: "TST0001", columns, storage: { type: "inline", rows }, ...extra });
const csvRecord = (columns, path, extra = {}) => ({ data_id: "DAT0101", source_id: "SRC0001", test_id: "TST0001", columns, storage: { type: "csv", path }, ...extra });
function tempPackage(files) {
  const dir = mkdtempSync(join(tmpdir(), "civita-data-"));
  for (const [path, content] of Object.entries(files)) {
    mkdirSync(join(dir, ...path.split("/").slice(0, -1)), { recursive: true });
    writeFileSync(join(dir, ...path.split("/")), content);
  }
  return dir;
}

// ------------------------------------------------------------------------------------------------- resources

test("resources: approved vocabularies, DAT-D12 properties and fail-closed source schema", () => {
  assert.deepEqual(checkDataResources(resources), []);
  assert.deepEqual(Object.keys(APPROVED_VOCABULARIES).length, 7);
  assert.deepEqual(resources.vocabularies["data_column_types.json"].entries.map(({ term }) => term), ["number", "integer", "string", "boolean", "expression"]);
  assert.deepEqual(resources.vocabularies["statistical_descriptors.json"].entries.map(({ term }) => term), STATISTICS);
  assert.equal(resources.vocabularies["statistical_descriptors.json"].entries.find(({ term }) => term === "coefficient_of_variation").definition, "Standard deviation divided by mean.");
  assert.equal(resources.vocabularies["statistical_descriptors.json"].entries.find(({ term }) => term === "mean").definition, "Arithmetic mean of the contributing observations.");
  assert.deepEqual(resources.vocabularies["data_column_roles.json"].entries.map(({ term, data_type }) => [term, data_type]),
    [["test_repeat_id", "string"], ["specimen_label", "string"], ["number_of_specimens", "integer"]]);
  assert.deepEqual(resources.vocabularies["extraction_methods.json"].entries.map(({ term }) => term), ["transcribed", "digitized", "imported", "computed"]);
  assert.deepEqual(resources.vocabularies["quantity_origins.json"].entries.map(({ term }) => term), ["measured", "derived", "specified"]);
  assert.deepEqual(resources.vocabularies["source_presentation_types.json"].entries.map(({ term }) => term), ["text", "table", "plot", "digital_file", "equation"]);
  assert.deepEqual(resources.vocabularies["data_storage_types.json"].entries.map(({ term }) => term), ["inline", "csv"]);
  assert.deepEqual(Object.keys(resources.schema.$defs.column.properties), COLUMN_PROPERTIES);
  assert.deepEqual(Object.keys(resources.schema.$defs.provenance.properties), PROVENANCE_PROPERTIES);
  assert.deepEqual(resources.schema.properties.columns.items, { $ref: "#/$defs/column" });
  assert.deepEqual(resources.schema.$defs.column.properties.data_type.not, {});
  assert.deepEqual(validationSchema.$defs.column.properties.data_type.enum, ["number", "integer", "string", "boolean", "expression"]);
  assert.equal(resources.schema.metadata.version, "1.0.0");
  assert.equal(resources.schema.metadata.status, "draft");
  const tampered = clone(resources);
  tampered.vocabularies["statistical_descriptors.json"].entries.push({ term: "other", definition: "x" });
  assert.ok(checkDataResources(tampered).length > 0, "vocabularies cannot be extended without approval");
});

test("hierarchy: Tests is the sole parent; Measurement Devices are column references, not a parent", () => {
  const h = readJson("database_hierarchy.json").database_hierarchy;
  assert.equal(h.data.parent, "tests");
  assert.equal(h.data.parents, undefined);
  assert.equal(h.data.relationship, "many_to_one");
  assert.equal(h.data.format, "DAT0001");
  assert.match(h.data.description, /CIVITA-ADR-EDB-0023/);
  assert.equal(h.measurement_devices.children, undefined);
  assert.ok(h.tests.children.includes("data"));
  assert.ok(h.literature_sources.children.includes("data"));
});

test("legacy Excel Data vocabularies are preserved unchanged and nonauthoritative", () => {
  const checksums = {
    "concrete-experimental-database-vocab/data_types.json": "73ac5911",
    "concrete-experimental-database-vocab/quantity_reported.json": "5498fe19",
    "concrete-experimental-database-vocab/quantity_reported_types.json": "031698bf",
    "concrete-experimental-database-vocab/extraction_method_types.json": "9dad11f2",
  };
  for (const [path, prefix] of Object.entries(checksums)) {
    assert.equal(createHash("sha256").update(readFileSync(new URL(path, root))).digest("hex").slice(0, 8), prefix, path);
  }
  assert.ok(!Object.values(resources.schema.$defs.column.properties).some((p) => /data_types\.json$/.test(p["x-civita-vocabulary"] ?? "")));
});

test("authoritative Physical Quantities Library: no adopted entry, so quantity identifiers are rejected, never assumed", () => {
  const noLibrary = createDataValidator(loadAuthoritativeDataResources({ commonSchemaDir: null }));
  const record = example(1);
  const unavailable = noLibrary.validateDataRecord(record);
  assert.deepEqual(statusOf(unavailable, "quantity_library"), ["not_evaluated"], "without the library the check is not evaluated");
  assert.equal(unavailable.valid, true);
  if (!commonSchemaDir) return;
  const authoritativeResources = loadAuthoritativeDataResources({ commonSchemaDir });
  if (authoritativeResources.physicalQuantitiesSource !== "authoritative") return; // civita-schema revision before Task 08.10
  const authoritative = createDataValidator(authoritativeResources);
  assert.equal(authoritative.context.quantities.size, 0, "PQ-P01 not yet adopted");
  const result = authoritative.validateDataRecord(record);
  assert.deepEqual(statusOf(result, "quantity_library"), ["failed"]);
  assert.equal(result.valid, false);
  assert.ok(authoritative.validateDataRecord(scalar([{ name: "remark", data_type: "string" }], [["nonphysical"]])).valid,
    "nonphysical columns need no library entry");
});

// --------------------------------------------------------------------------- representative configurations

test("DAT-R01 to DAT-R16: every representative synthetic record is valid", () => {
  assert.equal(index.records.length, 16);
  index.records.forEach(({ configuration, file }, i) => {
    assert.equal(configuration, `DAT-R${String(i + 1).padStart(2, "0")}`);
    const record = readJson(`examples/data/${file}`);
    const before = clone(record);
    const result = valid(record);
    assert.deepEqual(record, before, `${configuration}: validation never modifies the record`);
    for (const { check } of result.notEvaluated) {
      assert.ok(["unit_dimension", "dataset_test_reference", "dataset_device_references"].includes(check), `${configuration}: ${check}`);
    }
  });
});

test("DAT-R01, R02: a scalar and multiple quantities within one observation", () => {
  assert.equal(example(1).storage.rows.length, 1);
  assert.equal(example(1).columns.length, 1);
  const r2 = valid(example(2));
  assert.deepEqual(statusOf(r2, "quantity_library").filter((s) => s === "passed").length, 3);
  assert.deepEqual(statusOf(r2, "quantity_library", "/columns/3"), ["not_applicable"], "a textual observation needs no quantity");
});

test("DAT-R03 to DAT-R05: specimens, statistical summaries and mixed individual and aggregate observations", () => {
  assert.deepEqual(statusOf(valid(example(3)), "role_type", "/columns/0/data_type"), ["passed"]);
  const r4 = valid(example(4));
  assert.deepEqual(statusOf(r4, "association_level", "/number_of_specimens"), ["passed"]);
  assert.deepEqual(statusOf(r4, "aggregate_origin").filter((s) => s === "passed").length, 3);
  const r5 = valid(example(5));
  assert.deepEqual(statusOf(r5, "aggregate_repetition"), ["passed"]);
  assert.deepEqual(statusOf(r5, "specimen_count_values"), ["passed"]);
  const repeated = clone(example(5));
  repeated.storage.rows[3][0] = "R4";
  invalid(repeated, "aggregate_repetition");
  const common = clone(example(4));
  common.test_repeat_id = "R1";
  invalid(common, "aggregate_common_repetition");
  const partial = clone(example(5));
  partial.storage.rows = partial.storage.rows.slice(0, 2);
  valid(partial, { packageRoot }); // partial reporting of repetitions is permitted
  const unidentified = clone(example(3));
  unidentified.storage.rows[0][0] = null;
  valid(unidentified); // a missing identifier implies no aggregation
});

test("DAT-R06, R07: inline and external CSV stress-strain curves are equivalent", () => {
  const r6 = example(6);
  const r7 = example(7);
  assert.deepEqual(r7.columns, r6.columns, "column definitions are identical regardless of storage");
  const r7result = valid(r7);
  for (const check of ["csv_file", "csv_encoding", "csv_syntax", "value_type"]) assert.deepEqual(statusOf(r7result, check), ["passed"], check);
  const parsed = parseDataCsv(read("examples/data/files/DAT0007_stress_strain.csv"), r7.columns);
  assert.deepEqual(plainJson(parsed.rows), r6.storage.rows);
  const unavailable = valid(r7, {});
  assert.deepEqual(statusOf(unavailable, "csv_file"), ["not_evaluated"], "file checks are not evaluated without the package");
});

test("DAT-R08: cyclic response keeps observation order; x needs to be neither monotonic nor unique", () => {
  const record = example(8);
  valid(record);
  const x = record.storage.rows.map((row) => row[1]);
  assert.ok(x.some((value, i) => i > 0 && value < x[i - 1]), "nonmonotonic");
  assert.ok(new Set(x).size < x.length, "repeated x values");
  const csv = parseDataCsv(writeDataCsv(record.columns, record.storage.rows), record.columns);
  assert.deepEqual(plainJson(csv.rows), record.storage.rows, "order preserved through storage conversion");
});

test("DAT-R09, R13: multichannel histories and Measurement Device associations", () => {
  const r9 = valid(example(9));
  assert.deepEqual(statusOf(r9, "plot_dimensions", "/plots/0/y_columns"), ["passed"]);
  assert.deepEqual(statusOf(r9, "plot_units", "/plots/0/y_columns"), ["passed"]);
  const r13 = valid(example(13));
  assert.deepEqual(example(13).columns[1].measurement_device_ids, ["DEV0005", "DEV0006"]);
  assert.deepEqual(statusOf(r13, "dataset_device_references"), ["not_evaluated"]);
  const duplicate = clone(example(13));
  duplicate.columns[1].measurement_device_ids = ["DEV0005", "DEV0005"];
  invalid(duplicate, "structural");
  const malformed = clone(example(13));
  malformed.columns[1].measurement_device_ids = ["MD0005"];
  invalid(malformed, "structural");
  const none = clone(example(13));
  delete none.columns[0].measurement_device_ids;
  valid(none); // a missing association does not imply that a quantity was not measured
});

test("DAT-R10: numerical, textual, logical and expression columns; expressions are never evaluated", () => {
  const record = example(10);
  valid(record);
  const hostile = scalar([{ name: "relation", data_type: "expression" }], [["globalThis.__civitaEvaluated = true"], ["1/0"], ["process.exit(1)"]]);
  valid(hostile);
  assert.equal(globalThis.__civitaEvaluated, undefined);
  const source = read("tools/data/core.mjs") + read("tools/validation/data.mjs");
  assert.doesNotMatch(source, /\beval\s*\(|new Function\s*\(|\bFunction\s*\(/);
  invalid(scalar([{ name: "relation", data_type: "expression" }], [[2]]), "value_type");
});

test("DAT-R11: missing values remain distinct from empty strings, zero and false", () => {
  const record = example(11);
  valid(record);
  const { rows } = parseDataCsv(read("examples/data/files/DAT0011_missing_values.csv"), record.columns);
  assert.equal(rows[0][1], "", "quoted empty field: empty string");
  assert.equal(rows[1][1], null, "unquoted empty field: missing");
  assert.equal(rows[1][3], null, "missing Boolean is not false");
  assert.equal(rows[2][2], null, "missing number is not zero");
  assert.equal(rows[2][1], "split, with spalling");
  const inline = scalar(record.columns, plainJson(rows));
  valid(inline);
  assert.equal(writeDataCsv(record.columns, rows), read("examples/data/files/DAT0011_missing_values.csv").replace("\"\",301.5", "\"\",301.5"));
  invalid(scalar([{ name: "n", data_type: "number" }], [[""]]), "value_type");
  invalid(scalar([{ name: "b", data_type: "boolean" }], [[0]]), "value_type");
});

test("DAT-R12: common provenance with per-property column overrides", () => {
  const record = example(12);
  valid(record);
  const time = effectiveProvenance(record, record.columns[0]);
  assert.deepEqual(time.source_presentation, { value: "digital_file", level: "column" });
  assert.deepEqual(time.quantity_origin, { value: "measured", level: "record" });
  assert.deepEqual(time.source_location, { value: "Figure 3", level: "record" });
  const stress = effectiveProvenance(record, record.columns[2]);
  assert.deepEqual(stress.extraction_methods, { value: ["digitized", "computed"], level: "column" });
  assert.deepEqual(stress.source_presentation, { value: "plot", level: "record" }, "only the overridden properties are replaced");
  assert.deepEqual(stress.extraction_date, { value: "2026-12-29", level: "record" });
  assert.equal(effectiveProvenance(record, record.columns[1]).processing_notes, undefined, "missing provenance is never inferred");
  assert.deepEqual(effectiveProvenance({}, { name: "x" }), {});
});

test("DAT-R14: multiple plots of one table, with different column roles", () => {
  const result = valid(example(14));
  assert.equal(example(14).plots.length, 3);
  assert.deepEqual(statusOf(result, "plot_references"), ["passed", "passed", "passed"]);
  assert.deepEqual(statusOf(result, "plot_dimensions", "/plots/2/y_columns"), ["passed"]);
});

test("DAT-R15: statistical transformations in dimensional compatibility", () => {
  const stress = synthetic.entries.find(({ term }) => term === "stress").dimension;
  assert.deepEqual(statisticDimension(stress, "standard_deviation"), stress);
  assert.equal(statisticDimension(stress, "variance").mass, 2);
  assert.ok(Object.values(statisticDimension(stress, "coefficient_of_variation")).every((v) => v === 0));
  const record = example(15);
  assert.deepEqual(statusOf(valid(record), "plot_dimensions"), ["passed"]);
  for (const [other, code] of [["stress_variance", "plot_dimensions"], ["stress_coefficient_of_variation", "plot_dimensions"]]) {
    const variant = clone(record);
    variant.plots[0].y_columns = ["stress_mean", other];
    invalid(variant, code);
  }
  const strain = clone(record);
  strain.plots[0].y_columns = ["stress_mean", "axial_strain"];
  invalid(strain, "plot_dimensions");
  const units = clone(example(9));
  units.columns[3].units = "in";
  invalid(units, "plot_units");
  const noUnits = clone(example(9));
  delete noUnits.columns[3].units;
  assert.deepEqual(statusOf(valid(noUnits), "plot_units", "/plots/0/y_columns"), ["not_evaluated"]);
  const nonphysical = clone(example(8));
  nonphysical.plots = [{ x_column: "time", y_columns: ["force", "cycle"] }];
  assert.deepEqual(statusOf(valid(nonphysical), "plot_dimensions"), ["not_evaluated"]);
});

test("DAT-R16: lossless inline JSON and CSV conversion preserves content, order and reported precision", () => {
  const text = read("examples/data/DAT0016.json");
  const record = parseLosslessJson(text);
  valid(plainJson(record));
  const { record: csvRecordValue, csv } = inlineToCsv(text, "files/DAT0016.csv");
  assert.match(csv, /^label,value,count,flag,relation\nplain,1\.50,10,true,a \+ b\n"comma, inside",2\.000,-3,false,"f\(x, y\)"\n/);
  assert.match(csv, /"quote ""inside""",1\.0e-3,0,,""\n/);
  assert.match(csv, /"line\nbreak",-0,9007199254740993,true,\n/);
  assert.match(csv, /"",6\.02E23,,false,x\^2\n,,1E3,,sigma = E \* epsilon\n$/);
  const dir = tempPackage({ "files/DAT0016.csv": csv });
  valid(plainJson(csvRecordValue), { packageRoot: dir });
  const back = csvToInline(stringifyLosslessJson(csvRecordValue), csv);
  const original = record.storage.rows;
  assert.deepEqual(back.storage.rows.map((row) => row.map(String)), original.map((row) => row.map(String)), "lexemes and order preserved");
  assert.ok(back.storage.rows[1][1] instanceof LosslessNumber && back.storage.rows[1][1].text === "2.000");
  assert.equal(writeDataCsv(back.columns, back.storage.rows), csv, "CSV → inline → CSV is byte-identical");
  const rewritten = stringifyLosslessJson({ ...back, storage: { type: "inline", rows: back.storage.rows } });
  assert.match(rewritten, /\["plain", 1\.50, 10, true, "a \+ b"\]/);
  assert.match(rewritten, /\["line\\nbreak", -0, 9007199254740993, true, null\]/);
});

// ------------------------------------------------------------------------------------------ structural rules

test("structural: mandatory properties, identifiers, cardinalities and undeclared properties", () => {
  const base = example(1);
  for (const key of ["data_id", "source_id", "test_id", "columns", "storage"]) {
    const missing = clone(base);
    delete missing[key];
    invalid(missing, "structural");
  }
  invalid({ ...clone(base), extra: 1 }, "structural");
  invalid({ ...clone(base), data_id: "DAT1" }, "structural");
  invalid({ ...clone(base), test_id: "TEST0001" }, "structural");
  invalid({ ...clone(base), columns: [] }, "structural");
  invalid({ ...clone(base), storage: { type: "inline", rows: [] } }, "structural");
  invalid({ ...clone(base), number_of_specimens: 0 }, "structural");
  invalid({ ...clone(base), number_of_specimens: 2.5 }, "structural");
  invalid({ ...clone(base), plots: [] }, "structural");
  const column = clone(base);
  column.columns[0].unit = "MPa";
  invalid(column, "structural");
  const name = clone(base);
  name.columns[0].name = "Compressive Strength";
  invalid(name, "structural");
  for (const [field, value] of [["data_type", "float"], ["statistic", "mode"], ["role", "specimen_id"]]) {
    const bad = clone(base);
    bad.columns[0][field] = value;
    invalid(bad, "structural");
  }
});

test("structural: quantile parameters and statistic parameters", () => {
  const quantile = (parameters) => scalar([{ name: "q", data_type: "number", statistic: "quantile", ...(parameters && { statistic_parameters: parameters }) }], [[1]]);
  valid(quantile({ probability: 0 }));
  valid(quantile({ probability: 1 }));
  valid(quantile({ probability: 0.05 }));
  invalid(quantile(), "structural");
  invalid(quantile({ probability: 1.2 }), "structural");
  invalid(quantile({ probability: -0.1 }), "structural");
  invalid(quantile({ probability: 0.5, level: 2 }), "structural");
  invalid(scalar([{ name: "m", data_type: "number", statistic: "mean", statistic_parameters: { probability: 0.5 } }], [[1]]), "structural");
  invalid(scalar([{ name: "m", data_type: "number", statistic_parameters: { probability: 0.5 } }], [[1]]), "structural");
});

test("structural: provenance vocabularies and storage mechanisms", () => {
  const withProvenance = (provenance) => ({ ...example(1), provenance });
  invalid(withProvenance({ extraction_methods: "digitized" }), "structural");
  invalid(withProvenance({ extraction_methods: ["digitized", "digitized"] }), "structural");
  invalid(withProvenance({ extraction_methods: [] }), "structural");
  invalid(withProvenance({ source_presentation: "figure" }), "structural");
  invalid(withProvenance({ quantity_origin: "raw" }), "structural");
  invalid(withProvenance({ quantity_origin: "unknown" }), "structural");
  invalid(withProvenance({ extraction_date: "30/12/2026" }), "structural");
  invalid(withProvenance({}), "structural");
  invalid(withProvenance({ source_location: "Fig. 1", reviewer: "x" }), "structural");
  valid(withProvenance({ extraction_methods: ["digitized"] }));
  invalid({ ...example(1), storage: { type: "inline", rows: [[1]], path: "files/a.csv" } }, "structural");
  invalid({ ...example(1), storage: { type: "hdf5", path: "files/a.h5" } }, "structural");
  invalid({ ...example(1), storage: { type: "csv" } }, "structural");
  invalid({ ...example(7), storage: { type: "csv", path: "../outside.csv" } }, "structural");
});

// ---------------------------------------------------------------------------------------- local scientific

test("local: column identifiers, observation shape and computational types", () => {
  invalid(scalar([{ name: "a", data_type: "number" }, { name: "a", data_type: "number" }], [[1, 2]]), "column_names_unique");
  invalid(scalar([{ name: "a", data_type: "number" }, { name: "b", data_type: "number" }], [[1]]), "observation_shape");
  invalid(scalar([{ name: "a", data_type: "number" }], [[1, 2]]), "observation_shape");
  invalid(scalar([{ name: "a", data_type: "number" }], [["1.5"]]), "value_type");
  invalid(scalar([{ name: "a", data_type: "integer" }], [[1.5]]), "value_type");
  valid(scalar([{ name: "a", data_type: "integer" }], [[3]]));
  invalid(scalar([{ name: "a", data_type: "boolean" }], [["true"]]), "value_type");
  invalid(scalar([{ name: "a", data_type: "string" }], [[1]]), "value_type");
  valid(scalar([{ name: "a", data_type: "string" }, { name: "b", data_type: "number" }, { name: "c", data_type: "boolean" }], [[null, null, null]]));
  for (const value of [Number.NaN, Number.POSITIVE_INFINITY, Number.NEGATIVE_INFINITY]) {
    const result = createDataValidator(resources).validateDataRecord(scalar([{ name: "a", data_type: "number" }], [[value]]));
    assert.equal(result.valid, false, String(value));
  }
});

test("local: roles, association levels and specimen counts", () => {
  invalid(scalar([{ name: "n", data_type: "number", role: "number_of_specimens" }], [[3]]), "role_type");
  invalid(scalar([{ name: "r", data_type: "integer", role: "test_repeat_id" }], [[1]]), "role_type");
  invalid(scalar([{ name: "s", data_type: "boolean", role: "specimen_label" }], [[true]]), "role_type");
  invalid(scalar([{ name: "a", data_type: "string", role: "specimen_label" }, { name: "b", data_type: "string", role: "specimen_label" }], [["x", "y"]]), "role_unique");
  invalid(scalar([{ name: "r", data_type: "string", role: "test_repeat_id" }], [["R1"]], { test_repeat_id: "R1" }), "association_level");
  invalid(scalar([{ name: "s", data_type: "string", role: "specimen_label" }], [["C-1"]], { specimen_label: "C-1" }), "association_level");
  invalid(scalar([{ name: "n", data_type: "integer", role: "number_of_specimens" }], [[3]], { number_of_specimens: 3 }), "association_level");
  invalid(scalar([{ name: "n", data_type: "integer", role: "number_of_specimens" }], [[0]]), "specimen_count_values");
  invalid(scalar([{ name: "n", data_type: "integer", role: "number_of_specimens" }], [[-2]]), "specimen_count_values");
});

test("local: statistics, physical quantities, units and aggregate provenance", () => {
  invalid(scalar([{ name: "m", data_type: "string", statistic: "mean" }], [["high"]]), "statistic_type");
  valid(scalar([{ name: "m", data_type: "string", statistic: "individual" }], [["cone"]]));
  invalid(scalar([{ name: "f", data_type: "number", units: "kN" }], [[1]]), "units_require_quantity");
  invalid(scalar([{ name: "f", data_type: "number", quantity: "force", units: "kilonewton" }], [[1]]), "units_library");
  invalid(scalar([{ name: "f", data_type: "number", quantity: "load", units: "kN" }], [[1]]), "quantity_library");
  valid(scalar([{ name: "f", data_type: "number", quantity: "force" }], [[1]])); // units when known and applicable
  const measured = scalar([{ name: "m", data_type: "number", quantity: "strength", units: "MPa", statistic: "mean" }], [[40]], { provenance: { quantity_origin: "measured" } });
  invalid(measured, "aggregate_origin");
  const override = clone(measured);
  override.columns[0].provenance = { quantity_origin: "derived" };
  valid(override);
  const columnMeasured = scalar([{ name: "m", data_type: "number", statistic: "median", provenance: { quantity_origin: "measured" } }], [[40]]);
  invalid(columnMeasured, "aggregate_origin");
  invalid(scalar([{ name: "a", data_type: "number" }], [[1]], { provenance: { extraction_date: "2026-02-30" } }), "extraction_date");
  invalid(scalar([{ name: "a", data_type: "number", provenance: { extraction_date: "2026-13-01" } }], [[1]]), "extraction_date");
  valid(scalar([{ name: "a", data_type: "number" }], [[1]], { provenance: { extraction_date: "2024-02-29" } }));
});

test("local: graphical references", () => {
  const record = clone(example(14));
  record.plots = [{ x_column: "time", y_columns: ["missing"] }];
  invalid(record, "plot_references");
  const textual = clone(example(10));
  textual.plots = [{ x_column: "crack_width", y_columns: ["observation"] }];
  invalid(textual, "plot_numerical");
  const mixed = clone(example(14));
  mixed.plots = [{ x_column: "time", y_columns: ["force", "deflection"] }];
  invalid(mixed, "plot_dimensions");
  const unknown = clone(example(14));
  unknown.columns[1].quantity = "not_a_quantity";
  unknown.plots = [{ x_column: "time", y_columns: ["force", "deflection"] }];
  invalid(unknown, "quantity_library");
  const noLibrary = createDataValidator(loadAuthoritativeDataResources({ commonSchemaDir: null }));
  assert.deepEqual(statusOf(noLibrary.validateDataRecord(example(14)), "plot_dimensions", "/plots/2/y_columns"), ["not_evaluated"],
    "missing dimensional information is never assumed");
});

// ----------------------------------------------------------------------------------------------- CSV parsing

test("CSV: quoting, missing values, empty strings and record terminators", () => {
  assert.deepEqual(parseCsvFields("a,b\n1,\"x,y\"\n"), [{ line: 1, fields: [{ text: "a", quoted: false }, { text: "b", quoted: false }] },
    { line: 2, fields: [{ text: "1", quoted: false }, { text: "x,y", quoted: true }] }]);
  assert.equal(parseCsvFields("a\n\"he said \"\"hi\"\"\"\n")[1].fields[0].text, "he said \"hi\"");
  assert.equal(parseCsvFields("a\n\"two\nlines\"\n")[1].fields[0].text, "two\nlines");
  assert.equal(parseCsvFields("a,b\r\n1,2\r\n").length, 2, "CRLF accepted");
  assert.equal(parseCsvFields("a,b\n1,2").length, 2, "final terminator optional");
  assert.equal(parseCsvFields("\ufeffa\n1\n")[0].fields[0].text, "a", "byte order mark ignored");
  const single = [{ name: "a", data_type: "number" }];
  assert.deepEqual(parseDataCsv("a\n1\n\n2\n", single).rows.map((row) => row.map((v) => (v === null ? null : v.value))), [[1], [null], [2]],
    "an empty line of a single-column table is a missing value");
  const types = [{ name: "s", data_type: "string" }, { name: "n", data_type: "number" }, { name: "i", data_type: "integer" }, { name: "b", data_type: "boolean" }, { name: "e", data_type: "expression" }];
  const parsed = parseDataCsv("s,n,i,b,e\n\"\",\"1.5\",\"2\",\"true\",\"\"\n,,,,\n", types);
  assert.deepEqual(plainJson(parsed.rows), [["", 1.5, 2, true, ""], [null, null, null, null, null]]);
});

test("CSV: malformed files and inadmissible values are rejected", () => {
  const columns = [{ name: "a", data_type: "number" }, { name: "b", data_type: "string" }];
  const code = (text, cols = columns) => (parseDataCsv(text, cols).issues ?? []).map(({ code: c }) => c);
  assert.deepEqual(code(""), ["csv_header"]);
  assert.deepEqual(code("a,b\n"), ["csv_observations"]);
  assert.deepEqual(code("b,a\n1,x\n"), ["csv_header"]);
  assert.deepEqual(code("a\n1\n"), ["csv_header"]);
  assert.deepEqual(code("a,b,c\n1,x,2\n"), ["csv_header"]);
  assert.deepEqual(code("a,b\n1\n"), ["csv_field_count"]);
  assert.deepEqual(code("a,b\n1,x,y\n"), ["csv_field_count"]);
  assert.deepEqual(code("a,b\n1,\"open\n"), ["csv_malformed"]);
  assert.deepEqual(code("a,b\n1,x\"y\n"), ["csv_malformed"]);
  assert.deepEqual(code("a,b\n1,\"x\"y\n"), ["csv_malformed"]);
  assert.deepEqual(code("a,b\r1,x\r"), ["csv_malformed"]);
  for (const number of ["1,5", "1 000", "1.000,5", "+1", ".5", "5.", "NaN", "Infinity", "0x10", "1e", "01", "−1"]) {
    assert.deepEqual(code(`a,b\n"${number}",x\n`), ["csv_value"], number);
  }
  assert.deepEqual(code("a,b\n\"\",x\n"), ["csv_value"], "a quoted empty field is an empty string, not a number");
  assert.deepEqual(code("a\nTRUE\n", [{ name: "a", data_type: "boolean" }]), ["csv_value"]);
  assert.deepEqual(code("a\nyes\n", [{ name: "a", data_type: "boolean" }]), ["csv_value"]);
  valid(scalar([{ name: "a", data_type: "number" }], [[1.2345678901234567e-300]]));
  const nonfinite = parseDataCsv("a\n1e400\n", [{ name: "a", data_type: "number" }]);
  const dir = tempPackage({ "f.csv": "a\n1e400\n" });
  invalid(csvRecord([{ name: "a", data_type: "number" }], "f.csv"), "value_type", { packageRoot: dir });
  assert.ok(nonfinite.rows, "1e400 is lexically numerical; its nonfinite value is rejected by type validation");
});

// ----------------------------------------------------------------------------------- external file resolution

test("files: dataset-relative references are restricted to the dataset package", () => {
  for (const path of ["../x.csv", "a/../../x.csv", "/etc/passwd.csv", "C:/x.csv", "c:x.csv", "http://example.org/a.csv", "file:///a.csv", "//host/a.csv",
    "a\\b.csv", "./a.csv", "a//b.csv", ".hidden.csv", "a/.git/b.csv", "a.txt", "a.CSV", "a b.csv", "a%2e%2e.csv", "", "é.csv"]) {
    assert.ok(storageReferenceIssue(path), path);
  }
  for (const path of ["a.csv", "files/DAT0007_stress_strain.csv", "x/y/z-1_2.csv"]) assert.equal(storageReferenceIssue(path), undefined, path);
  const outside = tempPackage({ "secret.csv": "a\n1\n" });
  const dir = tempPackage({ "files/ok.csv": "a\n1\n" });
  symlinkSync(join(outside, "secret.csv"), join(dir, "files", "link.csv"));
  symlinkSync(outside, join(dir, "linked"));
  mkdirSync(join(dir, "folder.csv"));
  assert.equal(resolvePackageFile(dir, "files/ok.csv").status, "resolved");
  assert.equal(resolvePackageFile(dir, "files/link.csv").status, "invalid", "a symbolic link leaving the package is rejected");
  assert.equal(resolvePackageFile(dir, "linked/secret.csv").status, "invalid");
  assert.equal(resolvePackageFile(dir, "folder.csv").status, "invalid");
  assert.equal(resolvePackageFile(dir, "../secret.csv").status, "invalid");
  assert.equal(resolvePackageFile(dir, "files/absent.csv").status, "missing");
  const column = [{ name: "a", data_type: "number" }];
  valid(csvRecord(column, "files/ok.csv"), { packageRoot: dir });
  invalid(csvRecord(column, "files/link.csv"), "csv_file", { packageRoot: dir });
  invalid(csvRecord(column, "files/absent.csv"), "csv_file", { packageRoot: dir });
  assert.deepEqual(statusOf(valid(csvRecord(column, "files/absent.csv"), {}), "csv_file"), ["not_evaluated"]);
});

test("files: UTF-8 encoding, header and observations of external CSV files", () => {
  const columns = [{ name: "label", data_type: "string" }, { name: "value", data_type: "number" }];
  const dir = tempPackage({
    "ok.csv": "label,value\nα,1.5\n",
    "bom.csv": "\ufefflabel,value\nx,1\n",
    "header.csv": "label;value\nx;1\n",
    "empty.csv": "",
    "rows.csv": "label,value\n",
  });
  writeFileSync(join(dir, "latin1.csv"), Buffer.from([0x6c, 0x61, 0x62, 0x65, 0x6c, 0x2c, 0x76, 0x61, 0x6c, 0x75, 0x65, 0x0a, 0xe9, 0x2c, 0x31, 0x0a]));
  valid(csvRecord(columns, "ok.csv"), { packageRoot: dir });
  valid(csvRecord(columns, "bom.csv"), { packageRoot: dir });
  invalid(csvRecord(columns, "latin1.csv"), "csv_encoding", { packageRoot: dir });
  invalid(csvRecord(columns, "header.csv"), "csv_header", { packageRoot: dir });
  invalid(csvRecord(columns, "empty.csv"), "csv_header", { packageRoot: dir });
  invalid(csvRecord(columns, "rows.csv"), "csv_observations", { packageRoot: dir });
  const aggregate = tempPackage({ "a.csv": "repeat,mean\nR1,4.2\n" });
  invalid(csvRecord([{ name: "repeat", data_type: "string", role: "test_repeat_id" }, { name: "mean", data_type: "number", statistic: "mean" }], "a.csv"),
    "aggregate_repetition", { packageRoot: aggregate });
});

test("numerical precision: lexemes survive lossless parsing and serialization", () => {
  for (const lexeme of ["0.30000000000000004", "1.50", "-0", "6.02E23", "1.0e-3", "123456789012345678901234567890", "1E3"]) {
    const value = parseLosslessJson(`[${lexeme}]`)[0];
    assert.ok(value instanceof LosslessNumber);
    assert.equal(value.text, lexeme);
    assert.equal(stringifyLosslessJson([value]), `[${lexeme}]`);
  }
  assert.throws(() => parseLosslessJson("[1.]"));
  assert.throws(() => parseLosslessJson("{\"a\":1,\"a\":2}"), /duplicate key/);
  assert.throws(() => parseLosslessJson("[NaN]"));
});
