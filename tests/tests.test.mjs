import assert from "node:assert/strict";
import { execFileSync } from "node:child_process";
import { readFileSync, readdirSync } from "node:fs";
import test from "node:test";
import {
  CANONICAL_IDENTIFIER, CONDITIONING_STAGE_PROPERTIES, STANDARD_STATUSES, TestsResourceError, buildTestsValidationSchema, checkConditioningChronology,
  checkTestsResources, createTestsAjv, createTestsValidator, loadAuthoritativeTestsResources,
  testTypeSemanticValidators,
} from "../tools/validation/tests.mjs";

const root = new URL("../", import.meta.url);
const read = (file) => JSON.parse(readFileSync(new URL(file, root), "utf8"));
const source = read("tests.schema.json");
const fixture = read("tests/fixtures/synthetic_tests_resources.json");
const generated = JSON.parse(execFileSync(process.execPath, ["build_tests_schema.mjs"], { cwd: root }));

const COMMON = ["test_id", "source_id", "specimen_id", "test_type", "number_of_repeats", "age_days",
  "conditioning_history", "test_standard", "test_standard_edition", "test_standard_compliance",
  "parameters", "test_setup_files", "test_protocol_files", "notes"];

// Builds synthetic resources from the authoritative common schema and the isolated fixture.
function syntheticResources(mutate = () => {}) {
  const schema = structuredClone(source);
  schema["x-civita-test-standards"] = structuredClone(fixture.test_standards);
  schema.$defs.test_types.$defs = structuredClone(fixture.test_type_definitions);
  schema.$defs.shared = { $defs: structuredClone(fixture.shared_definitions) };
  const resources = {
    schema,
    testTypes: structuredClone(fixture.test_types),
    conditioningTypes: structuredClone(fixture.conditioning_types),
    conditioningPurposes: structuredClone(fixture.conditioning_purposes),
    semanticValidators: {
      synthetic_alpha: (record) => {
        const { synthetic_span_mm: span, synthetic_offset_mm: offset } = record.parameters;
        return offset !== undefined && offset >= span / 2
          ? { errors: [{ code: "synthetic_offset_too_large", path: "/parameters/synthetic_offset_mm", message: "Synthetic offset must be smaller than half the span." }] }
          : { errors: [], warnings: [] };
      },
      synthetic_beta: null,
      synthetic_gamma: (record) => ({
        warnings: (record.parameters?.synthetic_rate_mm_per_min ?? 0) > 10
          ? [{ code: "synthetic_high_rate", path: "/parameters/synthetic_rate_mm_per_min", message: "Synthetic warning." }] : [],
      }),
    },
  };
  mutate(resources);
  return resources;
}
const synthetic = (mutate) => createTestsValidator({ ...syntheticResources(mutate), syntheticTestFixture: true });
const issuesOf = (mutate) => checkTestsResources(syntheticResources(mutate), { syntheticTestFixture: true });
const { validateTestRecord: validate } = synthetic();

const base = { test_id: "TST0001", source_id: "SRC0001", specimen_id: "SPC0001", test_type: "synthetic_beta" };
const alpha = { ...base, test_type: "synthetic_alpha", parameters: { synthetic_span_mm: 300 } };
const full = {
  ...alpha, number_of_repeats: 3, age_days: 28.5,
  conditioning_history: [
    { conditioning_type: "synthetic_moist", start_age_days: 1, end_age_days: 7, temperature_degC: 20, relative_humidity_percent: 95 },
    { conditioning_type: "synthetic_drying", start_age_days: 7, end_age_days: 28, temperature_degC: 23.5, relative_humidity_percent: 50 },
  ],
  test_standard: "SYNTHETIC-ACTIVE", test_standard_edition: "2021", test_standard_compliance: "modified",
  parameters: { synthetic_span_mm: 300, synthetic_offset_mm: 50, synthetic_mode: "mode_a" },
  test_setup_files: ["setup.jpg", "frame.pdf"], test_protocol_files: ["protocol.pdf"], notes: " Original: flexural test ",
};
const history = (...stages) => ({ ...base, conditioning_history: stages.map((stage) => ({ conditioning_type: "synthetic_moist", ...stage })) });
const codes = (result) => result.errors.map(({ code }) => code);
const accepts = (record) => {
  const before = structuredClone(record);
  const result = validate(record);
  assert.deepEqual(result.errors, [], JSON.stringify(record));
  assert.equal(result.valid, true);
  assert.deepEqual(record, before);
  return result;
};
const rejects = (record, code) => {
  const before = structuredClone(record);
  const result = validate(record);
  assert.equal(result.valid, false, JSON.stringify(record));
  if (code) assert.ok(codes(result).includes(code), `${code} not in ${codes(result)}`);
  assert.deepEqual(record, before);
  return result;
};

// 15.1 Common record structure

test("closed draft schema with exactly the fourteen approved properties", () => {
  assert.deepEqual(source.metadata, {
    id: "civita.experimental.tests", title: source.title, description: source.description,
    type: "record_schema", version: "1.0.0", status: "draft",
    repository: "https://github.com/civita-network/civita-experimental-database-schema",
  });
  assert.equal(source.$schema, "https://json-schema.org/draft/2020-12/schema");
  assert.equal(source.$id, "https://civita.network/schemas/experimental/tests.schema.json");
  assert.deepEqual(Object.keys(source.properties), COMMON);
  assert.deepEqual(source.required, ["test_id", "source_id", "specimen_id", "test_type"]);
  assert.equal(source.additionalProperties, false);
  // CIVITA-ADR-EDB-0016 closes each conditioning stage to ten properties (superseding the five of TST-08).
  assert.deepEqual(Object.keys(source.properties.conditioning_history.items.properties), [...CONDITIONING_STAGE_PROPERTIES]);
  assert.deepEqual(CONDITIONING_STAGE_PROPERTIES, ["conditioning_type", "conditioning_purpose", "start_age_days", "end_age_days",
    "temperature_degC", "relative_humidity_percent", "parameters", "conditioning_standard", "conditioning_standard_edition",
    "conditioning_standard_compliance"]);
  assert.equal(source.properties.conditioning_history.items.additionalProperties, false);
  assert.deepEqual(source.properties.conditioning_history.items.required, ["conditioning_type"]);
  for (const schema of [source, generated]) for (const property of Object.values(schema.properties)) {
    assert.equal(property.default, undefined);
  }
});

test("source and generated schemas conform to the Draft 2020-12 metaschema", () => {
  const ajv = createTestsAjv();
  assert.ok(ajv.validateSchema(source), ajv.errorsText(ajv.errors));
  assert.ok(ajv.validateSchema(generated), ajv.errorsText(ajv.errors));
  assert.ok(ajv.validateSchema(synthetic().validationSchema), ajv.errorsText(ajv.errors));
  assert.equal(JSON.stringify(generated).includes("x-civita-"), false);
  assert.equal(generated.metadata, undefined);
});

test("minimal and complete records are accepted and preserved", () => {
  accepts(base);
  const result = accepts(full);
  assert.deepEqual(result.missing_information, []);
});

// TST-21: omission of optional information generates no notification and no default.
const silent = (record) => {
  const result = accepts(record);
  assert.deepEqual(result.warnings, [], JSON.stringify(record));
  assert.deepEqual(result.missing_information, [], JSON.stringify(record));
  return result;
};
const without = (record, ...keys) => {
  const copy = structuredClone(record);
  for (const key of keys) delete copy[key];
  return copy;
};

test("TST-21 records with only mandatory properties produce no notifications", () => {
  const record = structuredClone(base);
  const result = silent(record);
  assert.deepEqual(Object.keys(record), Object.keys(base));
  assert.deepEqual(Object.keys(result).sort(), ["errors", "missing_information", "valid", "warnings"]);
  // Mandatory test-specific parameters remain the only additional requirement.
  silent(alpha);
  silent({ ...base, test_type: "synthetic_gamma" });
});

test("TST-21 each omitted optional common property produces no notification", () => {
  for (const key of ["number_of_repeats", "age_days", "conditioning_history", "test_standard", "test_standard_edition",
    "test_setup_files", "test_protocol_files", "notes"]) {
    const keys = key === "test_standard" ? ["test_standard", "test_standard_edition", "test_standard_compliance"] : [key];
    silent(without(full, ...keys));
  }
  silent(without(full, "test_setup_files", "test_protocol_files"));
});

test("TST-21 omitted stage endpoints and environmental quantities produce no notification", () => {
  silent(history({ end_age_days: 7 }));
  silent(history({ start_age_days: 7 }));
  silent(history({}));
  silent(history({ start_age_days: 0, end_age_days: 7 }, {}, { start_age_days: 14 }));
  silent({ ...history({ start_age_days: 0 }, { end_age_days: 28 }), age_days: 28 });
  silent(history({ start_age_days: 0, end_age_days: 7, temperature_degC: 20 }, { relative_humidity_percent: 50 }));
});

test("TST-21 omitted optional test-specific parameters produce no notification", () => {
  silent({ ...alpha, parameters: { synthetic_span_mm: 300 } });
  silent({ ...base, test_type: "synthetic_gamma", parameters: { synthetic_depth_mm: 40 } });
});

test("TST-21 does not weaken mandatory, conditional or consistency requirements", () => {
  for (const key of ["test_id", "specimen_id"]) rejects(without(base, key), "schema_required");
  rejects({ ...alpha, test_standard: "SYNTHETIC-ACTIVE" }, "schema_dependentRequired");
  rejects(without(alpha, "parameters"), "schema_required");
  rejects({ ...alpha, parameters: { synthetic_mode: "mode_a" } }, "schema_required");
  rejects({ ...base, conditioning_history: [{ start_age_days: 0, end_age_days: 7 }] }, "schema_required");
  // A partially reported history is still checked for contradictions among the known values.
  const contradiction = rejects(history({ start_age_days: 0, end_age_days: 28 }, {}, { start_age_days: 14 }),
    "conditioning_sequence_contradiction");
  assert.deepEqual(contradiction.missing_information, []);
  const invalid = rejects(without(base, "test_id"));
  assert.deepEqual(invalid.missing_information, []);
});

for (const key of ["test_id", "source_id", "specimen_id", "test_type"]) test(`requires ${key}`, () => {
  const record = structuredClone(full);
  delete record[key];
  rejects(record);
  rejects({ ...full, [key]: null });
});

for (const [key, prefix] of [["test_id", "TST"], ["source_id", "SRC"], ["specimen_id", "SPC"]]) test(`identifier pattern ${key}`, () => {
  accepts({ ...base, [key]: `${prefix}9999` });
  for (const value of [`${prefix}001`, `${prefix}00001`, `${prefix.toLowerCase()}0001`, `XYZ0001`, ` ${prefix}0001`, `${prefix}000a`, "", 1, []]) {
    rejects({ ...base, [key]: value });
  }
});

test("rejects unauthorized and legacy properties", () => {
  for (const key of ["test_parameters_file_name", "test_setup_visualization_file_name", "test_protocol_file_name",
    "main_observed_mechanisms", "observed_mechanisms", "curing_condition", "hygral_boundary_conditions",
    "thermal_boundary_conditions", "initial_env_temperature_C", "test_date_yyyy-mm-dd", "test_objectives",
    "test_repeat_id", "geometry_id", "batch_id", "reinforcement_layout_id", "loading_id", "boundary_interface_id",
    "measurement_device_id", "age_reference", "test_type_version", "status", "extra"]) {
    rejects({ ...base, [key]: "value" }, "schema_additionalProperties");
  }
  rejects({ ...base, conditioning_history: [{ conditioning_type: "synthetic_moist", duration_days: 3 }] });
});

test("number_of_repeats is a positive integer", () => {
  for (const number_of_repeats of [1, 2, 1000]) accepts({ ...base, number_of_repeats });
  for (const number_of_repeats of [0, -1, 1.5, 2.000001, "3", null, true, Number.NaN, Number.POSITIVE_INFINITY]) {
    rejects({ ...base, number_of_repeats });
  }
});

test("age_days is a nonnegative real number", () => {
  for (const age_days of [0, 0.25, 28, 365.75]) accepts({ ...base, age_days });
  for (const age_days of [-0.001, -28, "28", null, Number.NaN, Number.POSITIVE_INFINITY]) rejects({ ...base, age_days });
});

test("supporting documentation arrays and notes", () => {
  for (const key of ["test_setup_files", "test_protocol_files"]) {
    accepts({ ...base, [key]: ["a.pdf"] });
    for (const value of [[], [""], ["a.pdf", "a.pdf"], "a.pdf", [1], null]) rejects({ ...base, [key]: value });
  }
  for (const notes of [null, 1, [], {}]) rejects({ ...base, notes });
});

test("TST-19 the same file may be referenced by both supporting documentation arrays", () => {
  accepts({ ...base, test_setup_files: ["setup_and_protocol.pdf"], test_protocol_files: ["setup_and_protocol.pdf"] });
  accepts({ ...base, test_setup_files: ["a.pdf", "shared.pdf"], test_protocol_files: ["shared.pdf", "b.pdf"] });
  rejects({ ...base, test_setup_files: ["shared.pdf", "shared.pdf"], test_protocol_files: ["shared.pdf"] }, "schema_uniqueItems");
});

test("TST-18 parameters are omitted or nonempty", () => {
  assert.equal(source.properties.parameters.minProperties, 1);
  assert.equal(generated.properties.parameters.minProperties, 1);
  for (const test_type of ["synthetic_alpha", "synthetic_beta", "synthetic_gamma"]) rejects({ ...base, test_type, parameters: {} });
  // An approved zero-parameter definition states parameters: false; an incomplete definition is refused.
  assert.equal(fixture.test_type_definitions.synthetic_beta.properties.parameters, false);
  assert.ok(issuesOf((r) => { delete r.schema.$defs.test_types.$defs.synthetic_beta.properties.parameters; }).length > 0);
});

// 15.2 Conditioning history

test("valid complete, partial and gapped histories", () => {
  accepts(full);
  accepts(history({ start_age_days: 0, end_age_days: 1 }, { start_age_days: 1, end_age_days: 28 }));
  accepts(history({ end_age_days: 7 }, { start_age_days: 14 }));
  accepts(history({ start_age_days: 2 }));
  accepts(history({ end_age_days: 3 }));
  accepts(history({}, {}, { conditioning_type: "synthetic_sealed" }));
  accepts(history({ start_age_days: 0, end_age_days: 7 }, {}, { start_age_days: 14, end_age_days: 21 }));
  accepts({ ...history({ start_age_days: 0, end_age_days: 7 }, { start_age_days: 10, end_age_days: 20 }), age_days: 28 });
});

test("adjacent stages may share a boundary age and the last stage may end at the testing age", () => {
  accepts({ ...history({ start_age_days: 0, end_age_days: 7 }, { start_age_days: 7, end_age_days: 28 }), age_days: 28 });
  accepts({ ...history({ end_age_days: 7 }, { start_age_days: 7 }), age_days: 7.5 });
});

test("valid histories when testing age is omitted", () => {
  const result = accepts(history({ start_age_days: 0, end_age_days: 100 }, { start_age_days: 150 }));
  assert.deepEqual(result.missing_information, []);
});

test("rejects reversed and zero-duration intervals", () => {
  rejects(history({ start_age_days: 7, end_age_days: 1 }), "conditioning_interval_not_increasing");
  rejects(history({ start_age_days: 7, end_age_days: 7 }), "conditioning_interval_not_increasing");
});

test("rejects overlapping known intervals", () => {
  rejects(history({ start_age_days: 0, end_age_days: 10 }, { start_age_days: 7, end_age_days: 14 }), "conditioning_sequence_contradiction");
  rejects(history({ start_age_days: 0, end_age_days: 28 }, { start_age_days: 7, end_age_days: 14 }), "conditioning_sequence_contradiction");
});

test("rejects contradictory chronological sequences, including nonadjacent stages", () => {
  rejects(history({ start_age_days: 14 }, { start_age_days: 7 }), "conditioning_sequence_contradiction");
  rejects(history({ end_age_days: 14 }, { end_age_days: 7 }), "conditioning_sequence_contradiction");
  rejects(history({ start_age_days: 7 }, { start_age_days: 7 }), "conditioning_sequence_contradiction");
  rejects(history({ end_age_days: 7 }, { end_age_days: 7 }), "conditioning_sequence_contradiction");
  const nonadjacent = rejects(history({ start_age_days: 0, end_age_days: 28 }, {}, { start_age_days: 14 }), "conditioning_sequence_contradiction");
  assert.equal(nonadjacent.errors[0].path, "/conditioning_history/2/start_age_days");
  // Two positive-duration stages lie between these values, so they cannot coincide.
  rejects(history({ end_age_days: 7 }, {}, { start_age_days: 7 }), "conditioning_sequence_contradiction");
  rejects(history({ end_age_days: 7 }, { conditioning_type: "synthetic_sealed" }, {}, { end_age_days: 7 }), "conditioning_sequence_contradiction");
});

test("rejects endpoints exceeding the known testing age", () => {
  rejects({ ...history({ start_age_days: 0, end_age_days: 30 }), age_days: 28 }, "conditioning_exceeds_test_age");
  rejects({ ...history({ start_age_days: 28 }), age_days: 28 }, "conditioning_exceeds_test_age");
  rejects({ ...history({ end_age_days: 28 }, {}), age_days: 28 }, "conditioning_exceeds_test_age");
  rejects({ ...history({}, {}, { start_age_days: 40 }), age_days: 28 }, "conditioning_exceeds_test_age");
});

test("TST-17 every stage has a positive duration after age zero", () => {
  accepts(history({ start_age_days: 0 }));
  accepts(history({ start_age_days: 0, end_age_days: 0.5 }, { start_age_days: 0.5 }));
  accepts(history({}, { start_age_days: 0.1 }));
  accepts({ age_days: 0, ...base });
  rejects(history({ end_age_days: 0 }), "conditioning_interval_not_increasing");
  rejects(history({}, { start_age_days: 0 }), "conditioning_sequence_contradiction");
  rejects(history({}, {}, { end_age_days: 0 }), "conditioning_sequence_contradiction");
  const age = rejects({ ...history({}), age_days: 0 }, "conditioning_exceeds_test_age");
  assert.match(age.errors[0].message, /1 conditioning stage of positive duration/);
  assert.equal(checkConditioningChronology({ conditioning_history: [{ start_age_days: -1 }] }).length, 1);
});

test("conditioning numerical domains and vocabulary", () => {
  for (const relative_humidity_percent of [0, 50.5, 100]) accepts(history({ relative_humidity_percent }));
  for (const relative_humidity_percent of [-0.1, 100.1, "50"]) rejects(history({ relative_humidity_percent }));
  for (const temperature_degC of [-20, 0, 85.5]) accepts(history({ temperature_degC }));
  for (const value of [-1, "1", null]) {
    rejects(history({ start_age_days: value }));
    rejects(history({ end_age_days: value }));
  }
  for (const conditioning_type of ["air_curing", "water_curing", "unknown", "other", "Synthetic_moist", "", 1]) {
    rejects(history({ conditioning_type }));
  }
  rejects({ ...base, conditioning_history: [] });
  rejects({ ...base, conditioning_history: [{}] });
});

test("never reorders or imputes conditioning stages", () => {
  const record = history({ start_age_days: 14 }, { start_age_days: 7 });
  const before = structuredClone(record);
  validate(record);
  checkConditioningChronology(record);
  assert.deepEqual(record, before);
  const partial = history({ start_age_days: 1 }, {});
  accepts(partial);
  assert.deepEqual(Object.keys(partial.conditioning_history[1]), ["conditioning_type"]);
});

// 15.3 Experimental standards

test("standard designation, edition and compliance conditions", () => {
  accepts(alpha);
  for (const test_standard_compliance of ["compliant", "modified", "unknown"]) {
    accepts({ ...alpha, test_standard: "SYNTHETIC-ACTIVE", test_standard_compliance });
    accepts({ ...alpha, test_standard: "SYNTHETIC-ACTIVE", test_standard_edition: "1999 (reapproved 2005)", test_standard_compliance });
  }
  rejects({ ...alpha, test_standard: "SYNTHETIC-ACTIVE" });
  rejects({ ...alpha, test_standard_compliance: "compliant" });
  rejects({ ...alpha, test_standard_edition: "2021" });
  rejects({ ...alpha, test_standard_edition: "2021", test_standard_compliance: "compliant" });
  for (const test_standard_compliance of ["certified", "partial", "", null]) {
    rejects({ ...alpha, test_standard: "SYNTHETIC-ACTIVE", test_standard_compliance });
  }
  for (const test_standard_edition of [2021, "", null]) {
    rejects({ ...alpha, test_standard: "SYNTHETIC-ACTIVE", test_standard_edition, test_standard_compliance: "compliant" });
  }
});

test("active, withdrawn and unknown external standards are applicable", () => {
  assert.deepEqual(STANDARD_STATUSES, ["active", "withdrawn", "unknown"]);
  const statuses = Object.values(fixture.test_standards).map(({ status }) => status);
  assert.deepEqual(statuses.sort(), [...STANDARD_STATUSES].sort());
  for (const test_standard of Object.keys(fixture.test_standards)) {
    accepts({ ...alpha, test_standard, test_standard_compliance: "compliant" });
  }
});

test("rejects standards not applicable to the selected test type", () => {
  rejects({ ...base, test_standard: "SYNTHETIC-ACTIVE", test_standard_compliance: "compliant" });
  const gamma = { ...base, test_type: "synthetic_gamma" };
  accepts({ ...gamma, test_standard: "SYNTHETIC-ACTIVE", test_standard_compliance: "unknown" });
  rejects({ ...gamma, test_standard: "SYNTHETIC-WITHDRAWN", test_standard_compliance: "unknown" });
  rejects({ ...alpha, test_standard: "ASTM C39/C39M", test_standard_compliance: "unknown" });
});

// 15.4 Test-type architecture

test("resolves canonical test types and rejects unknown, unapproved and incomplete types", () => {
  for (const test_type of ["synthetic_beta"]) accepts({ ...base, test_type });
  for (const test_type of ["synthetic_delta", "SYNTHETIC_BETA", "synthetic_beta_test", "", "other", "unknown"]) {
    rejects({ ...base, test_type }, test_type === "" ? undefined : "test_type_not_approved");
  }
  rejects({ ...base, test_type: 1 });
  // An entry whose definition is missing cannot be admitted.
  assert.throws(() => synthetic(({ schema }) => { delete schema.$defs.test_types.$defs.synthetic_beta; }), TestsResourceError);
});

test("test-specific schema dispatch enforces mandatory, typed and closed parameters", () => {
  accepts(alpha);
  accepts({ ...alpha, parameters: { synthetic_span_mm: 1, synthetic_mode: "mode_b" } });
  rejects({ ...alpha, parameters: undefined });
  const missing = structuredClone(alpha);
  delete missing.parameters;
  rejects(missing);
  rejects({ ...alpha, parameters: {} });
  rejects({ ...alpha, parameters: { synthetic_offset_mm: 1 } });
  for (const synthetic_span_mm of [0, -1, 5001, "300", null]) rejects({ ...alpha, parameters: { synthetic_span_mm } });
  rejects({ ...alpha, parameters: { synthetic_span_mm: 300, synthetic_mode: "mode_c" } });
  rejects({ ...alpha, parameters: { synthetic_span_mm: 300, arbitrary_parameter: 1 } });
  rejects({ ...alpha, parameters: { synthetic_span_mm: 300, synthetic_depth_mm: 50 } });
});

test("zero-parameter definitions prohibit parameters", () => {
  accepts(base);
  for (const parameters of [{}, { synthetic_span_mm: 300 }, { anything: 1 }]) rejects({ ...base, parameters });
});

test("optional-only definitions and shared subschemas", () => {
  const gamma = { ...base, test_type: "synthetic_gamma" };
  accepts(gamma);
  accepts({ ...gamma, parameters: { synthetic_depth_mm: 40 } });
  rejects({ ...gamma, parameters: {} });
  rejects({ ...gamma, parameters: { synthetic_depth_mm: 0 } });
  rejects({ ...gamma, parameters: { synthetic_span_mm: 300 } });
});

test("test-specific semantic validation dispatch", () => {
  rejects({ ...alpha, parameters: { synthetic_span_mm: 100, synthetic_offset_mm: 50 } }, "synthetic_offset_too_large");
  accepts({ ...alpha, parameters: { synthetic_span_mm: 100, synthetic_offset_mm: 49 } });
  const warned = accepts({ ...base, test_type: "synthetic_gamma", parameters: { synthetic_rate_mm_per_min: 20 } });
  assert.deepEqual(warned.warnings.map(({ code }) => code), ["synthetic_high_rate"]);
  let received;
  const { validateTestRecord } = synthetic((r) => { r.semanticValidators.synthetic_beta = (record) => { received = record; return { errors: [] }; }; });
  const record = structuredClone(base);
  validateTestRecord(record);
  assert.ok(Object.isFrozen(received));
  assert.notEqual(received, record);
  assert.equal(Object.isFrozen(record), false);
});

test("semantic validator registry must match the approved types exactly", () => {
  assert.throws(() => synthetic((r) => { delete r.semanticValidators.synthetic_beta; }), TestsResourceError);
  assert.throws(() => synthetic((r) => { r.semanticValidators.synthetic_delta = null; }), TestsResourceError);
  assert.throws(() => synthetic((r) => { r.semanticValidators.synthetic_beta = "none"; }), TestsResourceError);
  const broken = synthetic((r) => { r.semanticValidators.synthetic_beta = () => ({ errors: [{ code: "x" }] }); });
  assert.throws(() => broken.validateTestRecord(base), TestsResourceError);
});

test("definition completeness and closure checks", () => {
  const defs = (r) => r.schema.$defs.test_types.$defs;
  const cases = [
    (r) => { delete defs(r).synthetic_beta.properties.parameters; },
    (r) => { delete defs(r).synthetic_beta.properties.test_standard; },
    (r) => { defs(r).synthetic_alpha.properties.parameters.additionalProperties = true; },
    (r) => { delete defs(r).synthetic_alpha.properties.parameters.additionalProperties; },
    (r) => { defs(r).synthetic_alpha.properties.parameters.properties = {}; },
    (r) => { delete defs(r).synthetic_alpha.properties.parameters.properties.synthetic_span_mm["x-civita-unit"]; },
    (r) => { delete defs(r).synthetic_alpha.properties.parameters.properties.synthetic_span_mm.description; },
    (r) => { defs(r).synthetic_alpha.properties.parameters.required = ["undefined_parameter"]; },
    (r) => { delete defs(r).synthetic_alpha.required; },
    (r) => { defs(r).synthetic_beta.required = ["parameters"]; },
    (r) => { defs(r).synthetic_beta.properties.notes = { type: "string" }; },
    (r) => { defs(r).synthetic_beta.additionalProperties = true; },
    (r) => { defs(r).synthetic_beta.properties.test_standard = { enum: [] }; },
    (r) => { defs(r).synthetic_beta.properties.test_standard = { enum: ["SYNTHETIC-MISSING"] }; },
    (r) => { defs(r).synthetic_gamma.properties.parameters.properties.synthetic_depth_mm.$ref = "#/$defs/shared/$defs/absent"; },
    (r) => { defs(r).synthetic_epsilon = structuredClone(defs(r).synthetic_beta); },
    (r) => { r.schema["x-civita-test-standards"]["SYNTHETIC-ORPHAN"] = { status: "active" }; },
    (r) => { r.schema["x-civita-test-standards"]["SYNTHETIC-ACTIVE"].status = "superseded"; },
    (r) => { delete r.schema["x-civita-test-standards"]["SYNTHETIC-WITHDRAWN"].status; },
    (r) => { r.schema["x-civita-test-standards"]["SYNTHETIC-ACTIVE"].edition = "2020"; },
  ];
  assert.deepEqual(issuesOf(), []);
  cases.forEach((mutate, index) => assert.ok(issuesOf(mutate).length > 0, `case ${index}`));
});

// 15.5 Alias infrastructure

test("canonical identifiers are unique and follow naming conventions", () => {
  const terms = (r) => r.testTypes.entries;
  assert.ok(issuesOf((r) => { terms(r)[1].term = "synthetic_alpha"; terms(r)[1].schema = terms(r)[0].schema; }).length > 0);
  assert.ok(issuesOf((r) => { terms(r)[1].term = "synthetic_beta_test"; }).length > 0);
  assert.ok(issuesOf((r) => { terms(r)[1].term = "Synthetic Beta"; }).length > 0);
  assert.ok(issuesOf((r) => { terms(r)[1].schema = "tests.schema.json#/$defs/test_types/$defs/synthetic_alpha"; }).length > 0);
  assert.ok(issuesOf((r) => { terms(r)[1].definition = ""; }).length > 0);
  assert.ok(issuesOf((r) => { terms(r)[1].status = "approved"; }).length > 0);
  assert.ok(issuesOf((r) => { terms(r)[1].version = "1.0.0"; }).length > 0);
});

test("aliases require a Boolean ambiguity flag", () => {
  const aliases = (r) => r.testTypes.entries[0].aliases;
  assert.ok(issuesOf((r) => { delete aliases(r)[1].ambiguous; }).length > 0);
  assert.ok(issuesOf((r) => { aliases(r)[1].ambiguous = "false"; }).length > 0);
  assert.ok(issuesOf((r) => { aliases(r)[1].ambiguous = null; }).length > 0);
  assert.ok(issuesOf((r) => { aliases(r)[1].note = "x"; }).length > 0);
  assert.ok(issuesOf((r) => { aliases(r).push({ alias: "synthetic_gamma", ambiguous: true }); }).length > 0);
  assert.ok(issuesOf((r) => { delete r.testTypes.entries[0].aliases; }).length > 0);
});

// TST-20: aliases follow the canonical identifier syntax and are never normalized.
const aliasIssues = (alias, entry = 0) => issuesOf((r) => { r.testTypes.entries[entry].aliases.push({ alias, ambiguous: false }); });

test("TST-20 aliases conforming to the canonical identifier syntax are accepted", () => {
  for (const alias of ["synthetic_four_point", "synthetic_third_point_loading", "synthetic_direct", "synthetic3_point", "synthetic_mode_2"]) {
    assert.ok(CANONICAL_IDENTIFIER.test(alias), alias);
    assert.deepEqual(aliasIssues(alias), [], alias);
  }
  for (const { aliases } of fixture.test_types.entries) for (const { alias } of aliases) assert.ok(CANONICAL_IDENTIFIER.test(alias), alias);
});

test("TST-20 nonconforming aliases are rejected, not normalized", () => {
  for (const alias of ["Synthetic_Four_Point", "SYNTHETIC_FOUR_POINT", "synthetic four point", "synthetic-four-point",
    "synthetic_four_point ", " synthetic_four_point", "synthetic__four_point", "_synthetic_four_point", "synthetic_four_point_",
    "3_synthetic_point", "synthetic.four", "synthetic/four", "synthetic_four_pöint", "synthetic\tfour", "synthetic_four\n", "", 1, null]) {
    const issues = aliasIssues(alias);
    assert.ok(issues.some(({ path, message }) => path.endsWith("/alias") && message.includes("canonical identifier syntax")),
      `${JSON.stringify(alias)}: ${JSON.stringify(issues)}`);
  }
});

test("TST-20 alias syntax reuses the canonical identifier rule and excludes canonical-name restrictions", () => {
  const terms = (r) => r.testTypes.entries;
  for (const term of ["Synthetic_beta", "synthetic-beta", "synthetic beta"]) {
    assert.ok(issuesOf((r) => { terms(r)[1].term = term; }).length > 0, term);
  }
  // The _test suffix restriction applies to canonical identifiers only (TST-03), not to aliases.
  assert.ok(issuesOf((r) => { terms(r)[1].term = "synthetic_beta_test"; }).length > 0);
  assert.deepEqual(aliasIssues("synthetic_historical_test"), []);
});

test("TST-20 duplicate aliases and canonical identifier conflicts compare literal values", () => {
  assert.ok(issuesOf((r) => { r.testTypes.entries[0].aliases.push({ alias: "synthetic_alpha_term", ambiguous: false }); }).length > 0);
  assert.ok(issuesOf((r) => { r.testTypes.entries[2].aliases.push({ alias: "synthetic_alpha", ambiguous: true }); }).length > 0);
  // Case and spacing variants are not equated with valid identifiers; they are rejected for their syntax.
  const variant = aliasIssues("Synthetic_Alpha_Term");
  assert.equal(variant.length, 1);
  assert.match(variant[0].message, /canonical identifier syntax/);
});

test("shared aliases must be ambiguous in every occurrence", () => {
  assert.ok(issuesOf((r) => { r.testTypes.entries[1].aliases[0].ambiguous = false; }).length > 0);
  assert.ok(issuesOf((r) => { r.testTypes.entries[0].aliases[0].ambiguous = false; }).length > 0);
  assert.ok(issuesOf((r) => { r.testTypes.entries[2].aliases.push({ alias: "synthetic_alpha_term", ambiguous: true }); }).length > 0);
  assert.deepEqual(issuesOf((r) => {
    r.testTypes.entries[2].aliases.push({ alias: "synthetic_alpha_term", ambiguous: true });
    r.testTypes.entries[0].aliases[1].ambiguous = true;
  }), []);
});

test("ambiguous aliases with one implemented canonical type are supported", () => {
  const gamma = fixture.test_types.entries.find(({ term }) => term === "synthetic_gamma");
  assert.deepEqual(gamma.aliases, [{ alias: "synthetic_lonely_ambiguous_term", ambiguous: true }]);
  assert.deepEqual(issuesOf(), []);
});

test("aliases are not admissible canonical test identifiers", () => {
  for (const [alias, owners] of [["synthetic_alpha_term", "synthetic_alpha"], ["synthetic_shared_term", "synthetic_alpha, synthetic_beta"],
    ["synthetic_lonely_ambiguous_term", "synthetic_gamma"]]) {
    const result = rejects({ ...base, test_type: alias }, "test_type_alias");
    assert.ok(result.errors[0].message.includes(owners));
  }
});

test("TST-20 nonconforming record values are not resolved to aliases or canonical identifiers", () => {
  for (const test_type of ["Synthetic_Alpha_Term", "synthetic alpha term", "synthetic-alpha-term", "synthetic_alpha_term ",
    "SYNTHETIC_BETA", "Synthetic_beta", " synthetic_beta", "synthetic-beta"]) {
    const record = { ...base, test_type };
    const result = rejects(record, "test_type_not_approved");
    assert.equal(codes(result).includes("test_type_alias"), false, test_type);
    assert.equal(record.test_type, test_type);
  }
});

// 15.6 Integration and regression

// Approved canonical test types, in vocabulary order: CIVITA-ADR-EDB-0015, CIVITA-ADR-EDB-0019.
const APPROVED_TEST_TYPES = ["unconfined_compression", "splitting_tension"];

test("authoritative resources are consistent, admit only approved types and contain no synthetic definitions", () => {
  const resources = loadAuthoritativeTestsResources();
  assert.deepEqual(checkTestsResources(resources), []);
  // CIVITA-ADR-EDB-0015 and CIVITA-ADR-EDB-0019: unconfined_compression and splitting_tension are the approved test types.
  // CIVITA-ADR-EDB-0016: exactly five conditioning types and nine conditioning purposes are approved.
  assert.deepEqual(resources.testTypes.entries.map(({ term }) => term), APPROVED_TEST_TYPES);
  assert.deepEqual(resources.conditioningTypes.entries.map(({ term }) => term),
    ["air_exposure", "sealed_storage", "water_immersion", "surface_wetting", "unspecified"]);
  assert.deepEqual(resources.conditioningPurposes.entries.map(({ term }) => term), ["curing", "drying", "saturation",
    "moisture_equilibration", "thermal_equilibration", "moisture_preservation", "aging", "accelerated_aging", "material_degradation"]);
  assert.deepEqual(Object.keys(source.$defs.test_types.$defs), APPROVED_TEST_TYPES);
  assert.deepEqual(Object.keys(testTypeSemanticValidators), APPROVED_TEST_TYPES);
  assert.ok(Object.isFrozen(testTypeSemanticValidators));
  // The source fails closed; the generated schema admits exactly the approved conditioning terms.
  const stage = (schema) => schema.properties.conditioning_history.items.properties;
  assert.deepEqual(stage(source).conditioning_type.not, {});
  assert.deepEqual(stage(source).conditioning_purpose.items.not, {});
  assert.deepEqual(stage(generated).conditioning_type.enum, resources.conditioningTypes.entries.map(({ term }) => term));
  assert.deepEqual(stage(generated).conditioning_purpose.items.enum, resources.conditioningPurposes.entries.map(({ term }) => term));
  assert.equal(stage(generated).conditioning_type.not, undefined);
  assert.deepEqual(source.properties.test_type.not, {});
  assert.equal(source.properties.test_type.enum, undefined);
  assert.deepEqual(generated.properties.test_type.enum, APPROVED_TEST_TYPES);
  assert.equal(generated.properties.test_type.not, undefined);
  const production = createTestsValidator();
  assert.deepEqual(production.admissibleTestTypes, APPROVED_TEST_TYPES);
  for (const test_type of ["synthetic_alpha", "synthetic_beta", "modulus_of_rupture", "bond",
    "splitting_tensile", "gap", "biaxial_compression", "direct_tensile", "notched_three_point_bending", "four_point_bending"]) {
    const result = production.validateTestRecord({ ...base, test_type });
    assert.equal(result.valid, false);
    assert.equal(result.errors[0].code, "test_type_not_approved");
  }
  for (const file of ["tests.schema.json", "concrete-experimental-database-vocab/test_types.json",
    "concrete-experimental-database-vocab/conditioning_types.json", "concrete-experimental-database-vocab/conditioning_purposes.json",
    "build_tests_schema.mjs"]) {
    assert.equal(/synthetic/i.test(readFileSync(new URL(file, root), "utf8")), false, file);
  }
});

test("synthetic resources are refused outside isolated fixtures and vice versa", () => {
  const resources = syntheticResources();
  assert.throws(() => createTestsValidator(resources), TestsResourceError);
  assert.throws(() => buildTestsValidationSchema(resources), TestsResourceError);
  assert.throws(() => createTestsValidator({ syntheticTestFixture: true }), TypeError);
  assert.throws(() => createTestsValidator({ ...loadAuthoritativeTestsResources(), semanticValidators: {}, syntheticTestFixture: true }), TestsResourceError);
  assert.equal(fixture.metadata.synthetic, true);
});

test("the generated schema contains no empty enum and one dispatch clause per approved type", () => {
  assert.equal(JSON.stringify(generated).includes("\"enum\":[]"), false);
  const ajv = createTestsAjv();
  const validateGenerated = ajv.compile(generated);
  assert.equal(validateGenerated({ ...base, test_type: "anything" }), false);
  // One dispatch clause per approved test type.
  assert.deepEqual(generated.allOf, APPROVED_TEST_TYPES.map((term) => ({
    if: { required: ["test_type"], properties: { test_type: { const: term } } },
    then: { $ref: `#/$defs/test_types/$defs/${term}` },
  })));
  // One stage dispatch clause per approved conditioning type, derived from conditioning_types.json.
  assert.deepEqual(generated.properties.conditioning_history.items.allOf.map(({ then }) => then.$ref),
    ["air_exposure", "sealed_storage", "water_immersion", "surface_wetting", "unspecified"].map((term) => `#/$defs/conditioning_types/$defs/${term}`));
  // An empty vocabulary still fails closed without an empty enum.
  const empty = buildTestsValidationSchema(syntheticResources((r) => { r.conditioningTypes.entries = []; r.conditioningTypes.conditioning_standards = {}; r.conditioningPurposes.entries = []; }),
    { syntheticTestFixture: true });
  assert.deepEqual(empty.properties.conditioning_history.items.properties.conditioning_type.not, {});
  assert.deepEqual(empty.properties.conditioning_history.items.properties.conditioning_purpose.items.not, {});
  assert.equal(empty.properties.conditioning_history.items.allOf, undefined);
  assert.equal(JSON.stringify(empty).includes("\"enum\":[]"), false);
});

test("hierarchy, vocabulary folder and legacy resources are preserved", () => {
  const h = read("database_hierarchy.json").database_hierarchy;
  assert.deepEqual(h.tests.parents, ["source", "specimens"]);
  assert.deepEqual(h.tests.relationship, { source: "many_to_one", specimens: "many_to_one" });
  assert.deepEqual(h.tests.children, ["boundary_interfaces", "measurement_devices", "loading_histories", "data"]);
  assert.equal(h.tests.format, "TST0001");
  assert.deepEqual(h.loading_histories.parent, "tests");
  for (const parent of h.tests.parents) {
    const key = parent === "source" ? "source_id" : h[parent].identifier;
    assert.ok(source.required.includes(key));
  }
  const vocab = readdirSync(new URL("concrete-experimental-database-vocab/", root));
  for (const legacy of ["test_types_library.json", "curing_conditions.json", "observed_mechanisms.json",
    "thermal_boundary_conditions.json", "hygral_boundary_conditions.json"]) assert.ok(vocab.includes(legacy), legacy);
  const legacyTerms = read("concrete-experimental-database-vocab/test_types_library.json").entries.map(({ term }) => term);
  assert.equal(legacyTerms.length, 60);
});
