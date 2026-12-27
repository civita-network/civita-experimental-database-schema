// Regression tests for the approved unconfined_compression test type (CIVITA-ADR-EDB-0015, UC-01 to UC-14).
// The 79 approved candidate validation cases are replayed from tests/fixtures/unconfined_compression_validation_cases.json,
// whose records are synthetic (TST9001, SRC9001, SPC9001) and are not experimental data.
import assert from "node:assert/strict";
import { execFileSync } from "node:child_process";
import { readFileSync } from "node:fs";
import test from "node:test";
import {
  createTestsAjv, createTestsValidator, loadAuthoritativeTestsResources, testTypeSemanticValidators,
} from "../tools/validation/tests.mjs";

const root = new URL("../", import.meta.url);
const read = (file) => JSON.parse(readFileSync(new URL(file, root), "utf8"));
const source = read("tests.schema.json");
const cases = read("tests/fixtures/unconfined_compression_validation_cases.json");
const generated = JSON.parse(execFileSync(process.execPath, ["build_tests_schema.mjs"], { cwd: root }));
const { testTypes, conditioningTypes } = loadAuthoritativeTestsResources();
const production = createTestsValidator();
const ajv = createTestsAjv();
const definition = source.$defs.test_types.$defs.unconfined_compression;
const validateFragment = ajv.compile(definition);
const validateGenerated = ajv.compile(generated);

const TERM = "unconfined_compression";
const STANDARDS = {
  "ASTM C39/C39M": "active", "ASTM C469/C469M": "active", "ASTM C42/C42M": "active", "ASTM C873/C873M": "active",
  "ASTM C1604/C1604M": "active", "ASTM C109/C109M": "active", "ASTM C349": "active", "EN 12390-3": "active",
  "EN 12390-13": "active", "EN 12504-1": "active", "EN 196-1": "active", "EN 1015-11": "active",
  "AASHTO T 22M/T 22": "active", "AASHTO T 24M/T 24": "active", "BS 1881-116": "withdrawn", "BS 1881-121": "withdrawn",
  "ASTM C512/C512M": "active",
};
const base = { test_id: "TST9001", source_id: "SRC9001", specimen_id: "SPC9001", test_type: TERM };
const record = (axis = "z", extra = {}) => ({ ...base, parameters: { compression_axis: axis }, ...extra });

// The candidate's pointer helper renders the record root as "/"; RFC 6901 and Ajv use "".
const expectedSignature = (item) => item.expected_errors.map(({ keyword, path }) => `${keyword} ${path === "/" ? "" : path}`).sort();
// A failed type dispatch adds Ajv's wrapper error { keyword: "if", instancePath: "" } next to the rule-specific errors.
const ajvSignature = (errors) => (errors ?? []).filter(({ keyword, instancePath }) => !(keyword === "if" && instancePath === ""))
  .map(({ keyword, instancePath }) => `${keyword} ${instancePath}`).sort();
const productionSignature = (errors) => errors.filter(({ code, path }) => !(code === "schema_if" && path === ""))
  .map(({ code, path }) => `${code} ${path}`).sort();

test("fixture holds the 79 approved synthetic cases", () => {
  assert.equal(cases.metadata.synthetic, true);
  assert.equal(cases.metadata.decision, "CIVITA-ADR-EDB-0015");
  assert.equal(cases.fragment_cases.length, 30);
  assert.equal(cases.complete_record_examples.length, 49);
  const ids = [...cases.fragment_cases, ...cases.complete_record_examples].map(({ id }) => id);
  assert.equal(new Set(ids).size, 79);
  for (const item of cases.complete_record_examples) {
    for (const [key, prefix] of [["test_id", "TST9"], ["source_id", "SRC9"], ["specimen_id", "SPC9"]]) {
      if (typeof item.record[key] === "string" && /^[A-Z]{3}[0-9]{4}$/.test(item.record[key])) {
        assert.ok(item.record[key].startsWith(prefix), `${item.id} ${key} must be a synthetic identifier`);
      }
    }
  }
});

for (const item of cases.fragment_cases) test(`candidate fragment case ${item.id}: ${item.reason}`, () => {
  const input = structuredClone(item.input);
  const valid = validateFragment(input);
  assert.equal(valid, item.expected_valid);
  assert.deepEqual(ajvSignature(validateFragment.errors), expectedSignature(item));
  assert.deepEqual(input, item.input, "submitted values are preserved");
});

// CIVITA-ADR-EDB-0016 populated the Conditioning Types vocabulary after the candidate was approved. R44 rejects the
// unapproved conditioning_type "unknown"; its verdict is unchanged, but its candidate signature (the fail-closed "not"
// of the empty vocabulary) is superseded by vocabulary membership ("enum"). The fixture stays verbatim; only this
// documented case uses the superseding signature, and the test below pins both signatures.
const SUPERSEDED_SIGNATURES = {
  R44: { original: ["not /conditioning_history/0/conditioning_type"], current: ["enum /conditioning_history/0/conditioning_type"],
    production: ["conditioning_type_not_approved /conditioning_history/0/conditioning_type"] },
};
const signatureOf = (item) => SUPERSEDED_SIGNATURES[item.id]?.current ?? expectedSignature(item);

test("only R44 has a signature superseded by CIVITA-ADR-EDB-0016, and its verdict is unchanged", () => {
  assert.deepEqual(Object.keys(SUPERSEDED_SIGNATURES), ["R44"]);
  const r44 = cases.complete_record_examples.find(({ id }) => id === "R44");
  assert.equal(r44.reason, "empty conditioning vocabulary");
  assert.equal(r44.expected_valid, false);
  assert.deepEqual(expectedSignature(r44), SUPERSEDED_SIGNATURES.R44.original);
  assert.equal(r44.record.conditioning_history[0].conditioning_type, "unknown");
  assert.equal(conditioningTypes.entries.some(({ term }) => term === "unknown"), false);
});

for (const item of cases.complete_record_examples) test(`candidate record case ${item.id}: ${item.reason}`, () => {
  const input = structuredClone(item.record);
  // Exact rule-specific signature under the official generated Draft 2020-12 schema.
  assert.equal(validateGenerated(input), item.expected_valid);
  assert.deepEqual(ajvSignature(validateGenerated.errors), signatureOf(item));
  // The official local validator: same verdict and the same rule-specific errors, reported as schema_<keyword>.
  // Its exact-match test_type check replaces the structural error at /test_type with test_type_alias or
  // test_type_not_approved.
  const result = production.validateTestRecord(input);
  assert.equal(result.valid, item.expected_valid);
  assert.deepEqual(result.warnings, []);
  assert.deepEqual(result.missing_information, []);
  const expected = SUPERSEDED_SIGNATURES[item.id]?.production ?? expectedSignature(item).map((entry) => {
    const [keyword, path = ""] = entry.split(" ");
    if (path !== "/test_type") return `schema_${keyword} ${path}`;
    return `${testTypes.entries.some(({ aliases }) => aliases.some(({ alias }) => alias === input.test_type))
      ? "test_type_alias" : "test_type_not_approved"} /test_type`;
  }).sort();
  assert.deepEqual(productionSignature(result.errors), expected);
  assert.deepEqual(input, item.record, "submitted values are preserved");
});

test("approved Test Types entry: canonical identifier, definition, alias and definition pointer", () => {
  // CIVITA-ADR-EDB-0020 added splitting_tension; the unconfined_compression entry is unchanged.
  assert.deepEqual(testTypes.entries.filter(({ term }) => term === TERM), [{
    term: TERM,
    definition: "Characterization of the mechanical behavior of concrete and other cementitious materials subjected to " +
      "nominally uniaxial compressive loading without deliberately applied external lateral confinement, including elastic " +
      "and nonlinear response, strength, failure, post-peak behavior, sustained-load creep, and cyclic or fatigue response. " +
      "Intentionally eccentric compression is excluded.",
    aliases: [{ alias: "uniaxial_compression", ambiguous: true }],
    schema: "tests.schema.json#/$defs/test_types/$defs/unconfined_compression",
  }]);
  assert.deepEqual(production.admissibleTestTypes, [TERM, "splitting_tension"]);
  assert.deepEqual(generated.properties.test_type.enum, [TERM, "splitting_tension"]);
});

test("mandatory compression_axis: x, y or z, no default, closed parameters", () => {
  assert.deepEqual(definition.required, ["parameters"]);
  assert.deepEqual(Object.keys(definition.properties), ["parameters", "test_standard"]);
  const parameters = definition.properties.parameters;
  assert.equal(parameters.type, "object");
  assert.equal(parameters.additionalProperties, false);
  assert.deepEqual(parameters.required, ["compression_axis"]);
  assert.deepEqual(Object.keys(parameters.properties), ["compression_axis"]);
  const axis = parameters.properties.compression_axis;
  assert.deepEqual(axis.enum, ["x", "y", "z"]);
  assert.equal(axis.type, "string");
  assert.equal(axis.default, undefined);
  assert.equal(axis["x-civita-unit"], undefined);
  assert.match(axis.description, /inherited from the associated Geometry/);
  assert.match(definition.description, /CIVITA-ADR-EDB-0015/);
  for (const value of ["x", "y", "z"]) assert.equal(production.validateTestRecord(record(value)).valid, true);
  for (const parameters of [undefined, {}, { compression_axis: "X" }, { compression_axis: "radial" }, { compression_axis: "-z" },
    { compression_axis: ["z"] }, { compression_axis: "z", loading_rate_mpa_per_s: 0.25 }, { compression_axis: null }]) {
    const candidate = { ...base, ...(parameters === undefined ? {} : { parameters }) };
    assert.equal(production.validateTestRecord(candidate).valid, false, JSON.stringify(parameters));
  }
  // No independent Tests coordinate system and no other test-specific property.
  for (const key of ["coordinate_system", "loading_direction", "eccentricity_mm", "confinement_pressure_mpa"]) {
    assert.equal(production.validateTestRecord({ ...record(), [key]: 1 }).valid, false, key);
  }
});

test("17 approved standards with their external lifecycle status", () => {
  const catalogue = source["x-civita-test-standards"];
  // The catalogue is shared by all approved types (CIVITA-ADR-EDB-0020 added the splitting_tension entries);
  // the 17 unconfined_compression entries are the first 17, unchanged.
  assert.deepEqual(Object.keys(catalogue).slice(0, 17), Object.keys(STANDARDS));
  for (const [designation, status] of Object.entries(STANDARDS)) {
    assert.equal(catalogue[designation].status, status, designation);
    assert.ok(catalogue[designation].title.length > 0, designation);
  }
  assert.deepEqual(definition.properties.test_standard.enum, Object.keys(STANDARDS));
  for (const designation of Object.keys(STANDARDS)) for (const compliance of ["compliant", "modified", "unknown"]) {
    const accepted = record("z", { test_standard: designation, test_standard_compliance: compliance, test_standard_edition: "reported" });
    assert.deepEqual(production.validateTestRecord(accepted).errors, [], designation);
  }
  for (const designation of ["RILEM TC 148-SSC", "EN 12390-3:2019", "ASTM C39", "astm c39/c39m", "ISO 1920-4"]) {
    const result = production.validateTestRecord(record("z", { test_standard: designation, test_standard_compliance: "compliant" }));
    assert.deepEqual(result.errors.map(({ code, path }) => `${code} ${path}`).filter((e) => e !== "schema_if "),
      ["schema_enum /test_standard"], designation);
  }
  // Compliance is mandatory if and only if a standard is named; an edition requires a standard.
  assert.equal(production.validateTestRecord(record("z", { test_standard: "ASTM C39/C39M" })).valid, false);
  assert.equal(production.validateTestRecord(record("z", { test_standard_compliance: "compliant" })).valid, false);
  assert.equal(production.validateTestRecord(record("z", { test_standard_edition: "2021" })).valid, false);
  assert.equal(production.validateTestRecord(record("z", { test_standard: "ASTM C39/C39M", test_standard_compliance: "certified" })).valid, false);
});

test("canonical identifier only: the ambiguous alias and its variants are rejected, never transformed", () => {
  const alias = { ...record(), test_type: "uniaxial_compression" };
  const result = production.validateTestRecord(alias);
  assert.equal(result.valid, false);
  assert.equal(result.errors[0].code, "test_type_alias");
  assert.match(result.errors[0].message, /unconfined_compression/);
  assert.equal(alias.test_type, "uniaxial_compression");
  for (const test_type of ["Unconfined_Compression", "unconfined compression", "unconfined-compression", "unconfined_compression_test",
    " unconfined_compression", "Uniaxial_Compression", "uniaxial compression", "compression", "uniaxial_compression_test"]) {
    const variant = production.validateTestRecord({ ...record(), test_type });
    assert.equal(variant.valid, false, test_type);
    assert.equal(variant.errors[0].code, "test_type_not_approved", test_type);
  }
});

test("every unapproved canonical test type remains inadmissible", () => {
  const legacy = read("concrete-experimental-database-vocab/test_types_library.json").entries.map(({ term }) => term);
  const provisional = ["bond", "splitting_tensile", "gap", "biaxial_compression", "direct_tensile", "modulus_of_rupture",
    "notched_three_point_bending", "four_point_bending", "confined_compression", "eccentric_compression"];
  for (const test_type of new Set([...provisional, ...legacy])) {
    if (test_type === TERM) continue;
    const result = production.validateTestRecord({ ...base, test_type });
    assert.equal(result.valid, false, test_type);
    assert.ok(["test_type_not_approved", "test_type_alias"].includes(result.errors[0].code), test_type);
  }
});

test("conditioning histories use the approved Conditioning Types (CIVITA-ADR-EDB-0016); aliases and unknown terms are rejected", () => {
  assert.deepEqual(conditioningTypes.entries.map(({ term }) => term),
    ["air_exposure", "sealed_storage", "water_immersion", "surface_wetting", "unspecified"]);
  // The source keeps failing closed; the generated schema admits exactly the approved terms.
  assert.deepEqual(source.properties.conditioning_history.items.properties.conditioning_type.not, {});
  assert.deepEqual(generated.properties.conditioning_history.items.properties.conditioning_type.enum,
    conditioningTypes.entries.map(({ term }) => term));
  for (const conditioning_type of ["moist_curing", "water_curing", "air_curing", "sealed", "unknown", "other"]) {
    const result = production.validateTestRecord(record("z", { conditioning_history: [{ conditioning_type }] }));
    assert.equal(result.valid, false, conditioning_type);
  }
  // The approved unconfined_compression requirements are unchanged by the conditioning history.
  const conditioned = record("z", { age_days: 28, conditioning_history: [{ conditioning_type: "water_immersion", start_age_days: 1, end_age_days: 28 }] });
  assert.deepEqual(production.validateTestRecord(conditioned).errors, []);
  const { parameters, ...withoutAxis } = conditioned;
  assert.equal(production.validateTestRecord(withoutAxis).valid, false);
});

test("registered without an additional intrinsic semantic validator", () => {
  assert.deepEqual(Object.keys(testTypeSemanticValidators), [TERM, "splitting_tension"]);
  assert.equal(testTypeSemanticValidators[TERM], null);
  // No direct entity relationships: the common record keeps only its approved parent references.
  for (const key of ["geometry_id", "batch_id", "reinforcement_layout_id", "boundary_interface_id", "measurement_device_id", "loading_id"]) {
    assert.equal(production.validateTestRecord({ ...record(), [key]: "GEO0001" }).valid, false, key);
  }
});

test("a complete record is accepted and preserved exactly", () => {
  const complete = record("y", {
    number_of_repeats: 3, age_days: 28, test_standard: "EN 12390-3", test_standard_edition: "2019",
    test_standard_compliance: "compliant", test_setup_files: ["setup.jpg"], test_protocol_files: ["protocol.pdf"],
    notes: "Original terminology: uniaxial compression test",
  });
  const before = structuredClone(complete);
  const result = production.validateTestRecord(complete);
  assert.deepEqual(result, { valid: true, errors: [], warnings: [], missing_information: [] });
  assert.deepEqual(complete, before);
});
