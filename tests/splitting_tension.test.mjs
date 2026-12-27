// Regression tests for the approved splitting_tension test type (CIVITA-ADR-EDB-0020, ST-00 to ST-16).
// The 71 approved candidate validation cases are replayed from tests/fixtures/splitting_tension_validation_cases.json,
// whose records are synthetic (TST9201, TST9202, SRC9201, SPC9201, SPC9202) and are not experimental data.
// The expected vocabulary entry, parameter definition and standards below are the approved candidate content of
// cusatis_2026_12_27_2_splitting_tension.zip (SHA-256 154fb18a…); only the definition description is replaced by
// the approval reference at integration.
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
const cases = read("tests/fixtures/splitting_tension_validation_cases.json");
const generated = JSON.parse(execFileSync(process.execPath, ["build_tests_schema.mjs"], { cwd: root }));
const { testTypes } = loadAuthoritativeTestsResources();
const production = createTestsValidator();
const ajv = createTestsAjv();
const definition = source.$defs.test_types.$defs.splitting_tension;
const validateFragment = ajv.compile(definition);
const validateGenerated = ajv.compile(generated);

const TERM = "splitting_tension";
const APPROVAL = "Approved scientific definition: CIVITA-ADR-EDB-0020 (ST-00 to ST-16), 2026-12-27.";
const APPROVED_ENTRY = {
  "term": "splitting_tension",
  "definition": "Characterization of the tensile behavior of concrete and other cementitious materials by indirect tension, in which two opposing compressive loads applied along narrow, parallel strips on opposite sides of a specimen are intended to induce tensile stress normal to the nominal splitting plane containing the strips and splitting along that plane, including elastic response, splitting tensile strength, cracking and post-cracking response, and cyclic, fatigue or high-rate response. Specimens with an intentionally introduced notch or crack, wedge loading, punch loading, and tests intended to characterize bond at a predetermined interface between separately produced materials are excluded.",
  "aliases": [
    {
      "alias": "splitting_tensile_test",
      "ambiguous": false
    },
    {
      "alias": "tensile_splitting_test",
      "ambiguous": false
    },
    {
      "alias": "brazilian_test",
      "ambiguous": false
    },
    {
      "alias": "split_cylinder_test",
      "ambiguous": false
    }
  ],
  "schema": "tests.schema.json#/$defs/test_types/$defs/splitting_tension"
};
const APPROVED_FRAGMENT = {
  "type": "object",
  "description": "Candidate scientific definition, not CIVITA-approved: splitting_tension, contributor-confirmed decisions ST-01 to ST-16 of 2026-12-27, including audit resolution ST-11 to ST-16 (scientific_decisions.md).",
  "properties": {
    "parameters": {
      "type": "object",
      "additionalProperties": false,
      "$comment": "loading_axis and load_line_axis must differ (ST-06, 6a); the remaining axis is the derived nominal tensile axis and is not a parameter.",
      "properties": {
        "loading_axis": {
          "type": "string",
          "description": "Unoriented axis of the two opposing nominal compressive line loads, in the coordinate system of the associated Geometry; no default.",
          "enum": [
            "x",
            "y",
            "z"
          ]
        },
        "load_line_axis": {
          "type": "string",
          "description": "Unoriented axis along which both loaded strips extend over the full specimen dimension, in the coordinate system of the associated Geometry; differs from loading_axis; no default. The loaded plane, spanned by loading_axis and load_line_axis, passes through the specimen centroid.",
          "enum": [
            "x",
            "y",
            "z"
          ]
        },
        "loaded_width_mm": {
          "type": "number",
          "description": "Nominal (as-specified, unloaded) width of each of the two loaded strips, measured along the axis perpendicular to loading_axis and load_line_axis: width of the bearing or packing strip, of the flat face of a loading piece, or of a machined flat; not the contact footprint developing under load. Report only when both strips have the same nominal width; omit when the widths differ or no nominal width is defined. Omission means unknown or not applicable; never inferred from a standard.",
          "exclusiveMinimum": 0,
          "x-civita-unit": "mm"
        }
      },
      "required": [
        "loading_axis",
        "load_line_axis"
      ],
      "not": {
        "anyOf": [
          {
            "type": "object",
            "properties": {
              "loading_axis": {
                "const": "x"
              },
              "load_line_axis": {
                "const": "x"
              }
            },
            "required": [
              "loading_axis",
              "load_line_axis"
            ]
          },
          {
            "type": "object",
            "properties": {
              "loading_axis": {
                "const": "y"
              },
              "load_line_axis": {
                "const": "y"
              }
            },
            "required": [
              "loading_axis",
              "load_line_axis"
            ]
          },
          {
            "type": "object",
            "properties": {
              "loading_axis": {
                "const": "z"
              },
              "load_line_axis": {
                "const": "z"
              }
            },
            "required": [
              "loading_axis",
              "load_line_axis"
            ]
          }
        ]
      }
    },
    "test_standard": {
      "enum": [
        "ASTM C496/C496M",
        "ASTM C42/C42M",
        "AASHTO T 198",
        "AASHTO T 24M/T 24",
        "EN 12390-6",
        "BS 1881-117",
        "ISO 1920-4",
        "ISO 4108",
        "JIS A 1113",
        "AS 1012.10",
        "IS 5816",
        "IS 516 (Part 1/Sec 1)",
        "ABNT NBR 7222"
      ]
    }
  },
  "required": [
    "parameters"
  ]
};
const NEW_STANDARDS = {
  "ASTM C496/C496M": {
    "status": "active",
    "title": "Standard Test Method for Splitting Tensile Strength of Cylindrical Concrete Specimens"
  },
  "AASHTO T 198": {
    "status": "active",
    "title": "Standard Method of Test for Splitting Tensile Strength of Cylindrical Concrete Specimens"
  },
  "EN 12390-6": {
    "status": "active",
    "title": "Testing hardened concrete - Part 6: Tensile splitting strength of test specimens"
  },
  "BS 1881-117": {
    "status": "withdrawn",
    "title": "Testing concrete - Method for determination of tensile splitting strength"
  },
  "ISO 1920-4": {
    "status": "active",
    "title": "Testing of concrete - Part 4: Strength of hardened concrete"
  },
  "ISO 4108": {
    "status": "withdrawn",
    "title": "Concrete - Determination of tensile splitting strength of test specimens"
  },
  "JIS A 1113": {
    "status": "active",
    "title": "Method of test for splitting tensile strength of concrete"
  },
  "AS 1012.10": {
    "status": "active"
  },
  "IS 5816": {
    "status": "withdrawn",
    "title": "Splitting tensile strength of concrete - Method of test"
  },
  "IS 516 (Part 1/Sec 1)": {
    "status": "active",
    "title": "Hardened concrete - Methods of test: Part 1 Testing of strength of hardened concrete, Section 1 Compressive, flexural and split tensile strength"
  },
  "ABNT NBR 7222": {
    "status": "active",
    "title": "Concreto e argamassa - Determinação da resistência à tração por compressão diametral de corpos de prova cilíndricos"
  }
};
// Existing catalogue entries reused by ST-04 (approved with unconfined_compression, CIVITA-ADR-EDB-0015).
const REUSED_STANDARDS = ["ASTM C42/C42M", "AASHTO T 24M/T 24"];
const AXES = ["x", "y", "z"];

const base = { test_id: "TST9201", source_id: "SRC9201", specimen_id: "SPC9201", test_type: TERM };
const record = (parameters = { loading_axis: "x", load_line_axis: "z" }, extra = {}) => ({ ...base, parameters, ...extra });
const codes = (result) => result.errors.filter(({ code, path }) => !(code === "schema_if" && path === ""))
  .map(({ code, path }) => `${code} ${path}`).sort();

// Fragment cases carry Ajv keywords; record cases carry official validator codes. Both use RFC 6901 pointers.
const expectedSignature = (item) => item.expected_errors.map(({ keyword, path }) => `${keyword} ${path}`).sort();
// A failed type dispatch adds the wrapper error { keyword: "if", instancePath: "" } next to the rule-specific errors.
const ajvSignature = (errors) => (errors ?? []).filter(({ keyword, instancePath }) => !(keyword === "if" && instancePath === ""))
  .map(({ keyword, instancePath }) => `${keyword} ${instancePath}`).sort();
// Under the generated schema, test_type codes are vocabulary membership errors and schema_<keyword> is <keyword>.
const generatedSignature = (item) => item.expected_errors.map(({ keyword, path }) => {
  if (keyword === "test_type_alias" || keyword === "test_type_not_approved") return `enum ${path}`;
  return `${keyword.replace(/^schema_/, "")} ${path}`;
}).sort();

test("fixture holds the 71 approved synthetic cases", () => {
  assert.equal(cases.metadata.synthetic, true);
  assert.equal(cases.metadata.candidate_metadata.synthetic, true);
  assert.equal(cases.metadata.decision, "CIVITA-ADR-EDB-0020");
  assert.equal(cases.metadata.candidate_file_sha256, "262285b293527aecde500a51e2837297d6601a0563d23f661913a5868f1deae4");
  assert.equal(cases.fragment_cases.length, 30);
  assert.equal(cases.complete_record_examples.length, 41);
  assert.deepEqual(cases.counts, { fragment_cases: 30, complete_record_examples: 41, passed: 71 });
  const ids = [...cases.fragment_cases, ...cases.complete_record_examples].map(({ id }) => id);
  assert.equal(new Set(ids).size, 71);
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
  assert.equal(validateFragment(input), item.expected_valid);
  assert.deepEqual(ajvSignature(validateFragment.errors), expectedSignature(item));
  assert.deepEqual(input, item.input, "submitted values are preserved");
});

for (const item of cases.complete_record_examples) test(`candidate record case ${item.id}: ${item.reason}`, () => {
  const input = structuredClone(item.record);
  // Exact rule-specific signature under the official generated Draft 2020-12 schema.
  assert.equal(validateGenerated(input), item.expected_valid);
  assert.deepEqual(ajvSignature(validateGenerated.errors), generatedSignature(item));
  // The official local validator: same verdict and exactly the expected codes and locations.
  const result = production.validateTestRecord(input);
  assert.equal(result.valid, item.expected_valid);
  assert.deepEqual(result.warnings, []);
  assert.deepEqual(result.missing_information, []);
  assert.deepEqual(codes(result), expectedSignature(item));
  assert.deepEqual(input, item.record, "submitted values are preserved");
});

test("approved Test Types entry: canonical identifier, definition, aliases and definition pointer", () => {
  assert.deepEqual(testTypes.entries.filter(({ term }) => term === TERM), [APPROVED_ENTRY]);
  assert.match(TERM, /^[a-z][a-z0-9]*(?:_[a-z0-9]+)*$/);
  assert.equal(TERM.endsWith("_test"), false);
  // Globally unique identifier; no alias equals a canonical identifier or another entry's alias.
  const canonical = testTypes.entries.map(({ term }) => term);
  assert.equal(canonical.filter((term) => term === TERM).length, 1);
  const otherAliases = testTypes.entries.filter(({ term }) => term !== TERM).flatMap(({ aliases }) => aliases.map(({ alias }) => alias));
  for (const { alias } of APPROVED_ENTRY.aliases) {
    assert.equal(canonical.includes(alias), false, alias);
    assert.equal(otherAliases.includes(alias), false, alias);
  }
  assert.deepEqual(production.admissibleTestTypes, ["unconfined_compression", TERM]);
});

test("parameter definition equals the approved fragment; only the description references the approval", () => {
  assert.deepEqual({ ...definition, description: undefined }, { ...APPROVED_FRAGMENT, description: undefined });
  assert.equal(definition.description, APPROVAL);
  assert.deepEqual(definition.required, ["parameters"]);
  assert.deepEqual(Object.keys(definition.properties), ["parameters", "test_standard"]);
  const parameters = definition.properties.parameters;
  assert.equal(parameters.additionalProperties, false);
  assert.deepEqual(parameters.required, ["loading_axis", "load_line_axis"]);
  // Exactly three parameters; the derived nominal tensile axis is not a stored parameter.
  assert.deepEqual(Object.keys(parameters.properties), ["loading_axis", "load_line_axis", "loaded_width_mm"]);
  for (const axis of ["loading_axis", "load_line_axis"]) {
    assert.deepEqual(parameters.properties[axis].enum, AXES);
    assert.equal(parameters.properties[axis].default, undefined);
    assert.equal(parameters.properties[axis]["x-civita-unit"], undefined);
  }
  const width = parameters.properties.loaded_width_mm;
  assert.equal(width.type, "number");
  assert.equal(width.exclusiveMinimum, 0);
  assert.equal(width["x-civita-unit"], "mm");
  // The generator removes x-civita- annotations from the validation schema only.
  assert.equal(generated.$defs.test_types.$defs[TERM].properties.parameters.properties.loaded_width_mm["x-civita-unit"], undefined);
});

test("both axes are mandatory and must differ: all six distinct combinations are valid, all three equal pairs are not", () => {
  for (const loading_axis of AXES) for (const load_line_axis of AXES) {
    const result = production.validateTestRecord(record({ loading_axis, load_line_axis }));
    if (loading_axis === load_line_axis) {
      assert.deepEqual(codes(result), ["schema_not /parameters"], `${loading_axis}/${load_line_axis}`);
    } else {
      assert.deepEqual(result, { valid: true, errors: [], warnings: [], missing_information: [] }, `${loading_axis}/${load_line_axis}`);
    }
  }
  // Omitted parameters object, each omitted axis, empty object.
  assert.deepEqual(codes(production.validateTestRecord(base)), ["schema_required "]);
  assert.deepEqual(codes(production.validateTestRecord(record({ load_line_axis: "z" }))), ["schema_required /parameters"]);
  assert.deepEqual(codes(production.validateTestRecord(record({ loading_axis: "x" }))), ["schema_required /parameters"]);
  assert.deepEqual(codes(production.validateTestRecord(record({}))),
    ["schema_minProperties /parameters", "schema_required /parameters", "schema_required /parameters"]);
  // Invalid axis identifiers are rejected and never normalized.
  for (const value of ["X", "-z", "radial", "xy", "", null, 0, ["x"]]) {
    const parameters = { loading_axis: value, load_line_axis: "z" };
    const result = production.validateTestRecord(record(parameters));
    assert.equal(result.valid, false, JSON.stringify(value));
    assert.ok(codes(result).every((entry) => entry.endsWith("/parameters/loading_axis")), JSON.stringify(value));
    assert.deepEqual(parameters, { loading_axis: value, load_line_axis: "z" });
  }
});

test("optional loaded_width_mm: omitted or strictly positive number, mm", () => {
  assert.equal(production.validateTestRecord(record()).valid, true);
  for (const width of [0.5, 25, 1000]) {
    assert.equal(production.validateTestRecord(record({ loading_axis: "y", load_line_axis: "z", loaded_width_mm: width })).valid, true, width);
  }
  for (const width of [0, -0, -1, -25]) {
    assert.deepEqual(codes(production.validateTestRecord(record({ loading_axis: "y", load_line_axis: "z", loaded_width_mm: width }))),
      ["schema_exclusiveMinimum /parameters/loaded_width_mm"], String(width));
  }
  for (const width of ["25", "25 mm", null, true, [25], { value: 25 }]) {
    assert.deepEqual(codes(production.validateTestRecord(record({ loading_axis: "y", load_line_axis: "z", loaded_width_mm: width }))),
      ["schema_type /parameters/loaded_width_mm"], JSON.stringify(width));
  }
});

test("unauthorized parameters, including the derived tensile axis, are rejected", () => {
  for (const key of ["tensile_axis", "splitting_plane", "loaded_width", "contact_width_mm", "strip_material",
    "loading_rate_mpa_per_s", "compression_axis", "coordinate_system"]) {
    const result = production.validateTestRecord(record({ loading_axis: "x", load_line_axis: "z", [key]: "x" }));
    assert.deepEqual(codes(result), ["schema_additionalProperties /parameters"], key);
  }
  // No new common Tests property and no direct entity relationship.
  for (const key of ["tensile_axis", "loaded_width_mm", "geometry_id", "batch_id", "boundary_interface_id", "measurement_device_id"]) {
    assert.deepEqual(codes(production.validateTestRecord({ ...record(), [key]: "x" })), ["schema_additionalProperties "], key);
  }
});

test("13 applicable standards: 11 new catalogue entries and 2 reused entries", () => {
  const catalogue = source["x-civita-test-standards"];
  const enumeration = definition.properties.test_standard.enum;
  assert.deepEqual(enumeration, APPROVED_FRAGMENT.properties.test_standard.enum);
  assert.equal(enumeration.length, 13);
  assert.equal(new Set(enumeration).size, 13);
  for (const [designation, metadata] of Object.entries(NEW_STANDARDS)) assert.deepEqual(catalogue[designation], metadata, designation);
  // The new entries follow the 17 unconfined_compression entries; every catalogue entry is applicable to some type.
  assert.deepEqual(Object.keys(catalogue).slice(17), Object.keys(NEW_STANDARDS));
  assert.deepEqual(new Set(enumeration), new Set([...Object.keys(NEW_STANDARDS), ...REUSED_STANDARDS]));
  for (const designation of REUSED_STANDARDS) {
    assert.equal(catalogue[designation].status, "active", designation);
    assert.ok(source.$defs.test_types.$defs.unconfined_compression.properties.test_standard.enum.includes(designation));
  }
  const applicable = new Set(Object.values(source.$defs.test_types.$defs).flatMap((d) => d.properties.test_standard.enum ?? []));
  assert.deepEqual(new Set(Object.keys(catalogue)), applicable);
  // AS 1012.10 has no verified title in the approved candidate; none is invented.
  assert.equal(catalogue["AS 1012.10"].title, undefined);
  for (const designation of enumeration) for (const compliance of ["compliant", "modified", "unknown"]) {
    const accepted = record(undefined, { test_standard: designation, test_standard_edition: "reported", test_standard_compliance: compliance });
    assert.deepEqual(production.validateTestRecord(accepted).errors, [], designation);
    const noEdition = record(undefined, { test_standard: designation, test_standard_compliance: compliance });
    assert.deepEqual(production.validateTestRecord(noEdition).errors, [], designation);
  }
  // Standards of the other approved type, rock and unverified standards, edition-qualified and case variants.
  for (const designation of ["ASTM C39/C39M", "EN 12390-3", "BS 1881-116", "ASTM D3967", "CSA A23.2-13C", "GB/T 50081",
    "ASTM C1006/C1006M", "EN 12390-6:2023", "ASTM C496", "astm c496/c496m"]) {
    const result = production.validateTestRecord(record(undefined, { test_standard: designation, test_standard_compliance: "compliant" }));
    assert.deepEqual(codes(result), ["schema_enum /test_standard"], designation);
  }
  // One standard per record (an array fails the common type and the type-specific enumeration); edition and
  // compliance dependencies.
  assert.deepEqual(codes(production.validateTestRecord(record(undefined, { test_standard: ["EN 12390-6"], test_standard_compliance: "compliant" }))),
    ["schema_enum /test_standard", "schema_type /test_standard"]);
  assert.deepEqual(codes(production.validateTestRecord(record(undefined, { test_standard: "EN 12390-6" }))), ["schema_dependentRequired "]);
  assert.deepEqual(codes(production.validateTestRecord(record(undefined, { test_standard_compliance: "compliant" }))), ["schema_dependentRequired "]);
  assert.deepEqual(codes(production.validateTestRecord(record(undefined, { test_standard_edition: "2023" }))), ["schema_dependentRequired "]);
  assert.deepEqual(codes(production.validateTestRecord(record(undefined, { test_standard: "EN 12390-6", test_standard_compliance: "certified" }))),
    ["schema_enum /test_standard_compliance"]);
});

test("canonical identifier only: aliases and variants are rejected, never transformed", () => {
  for (const { alias } of APPROVED_ENTRY.aliases) {
    const input = record(undefined, { test_type: alias });
    const result = production.validateTestRecord(input);
    assert.equal(result.valid, false, alias);
    assert.deepEqual(codes(result), ["test_type_alias /test_type"], alias);
    assert.match(result.errors.find(({ code }) => code === "test_type_alias").message, /splitting_tension/);
    assert.equal(input.test_type, alias);
  }
  for (const test_type of ["splitting_tensile", "Splitting_Tension", "splitting tension", "splitting-tension", "splitting_tension_test",
    " splitting_tension", "split_tension_test", "splitting_tension_test", "indirect_tensile_test", "indirect_tension",
    "diametral_compression_test", "brazilian_disc_test", "Brazilian_Test"]) {
    const result = production.validateTestRecord(record(undefined, { test_type }));
    assert.equal(result.valid, false, test_type);
    assert.equal(result.errors[0].code, "test_type_not_approved", test_type);
  }
});

test("registered with a null semantic validator; the approved constraints are structural", () => {
  assert.ok(Object.hasOwn(testTypeSemanticValidators, TERM));
  assert.equal(testTypeSemanticValidators[TERM], null);
  // The axis-difference rule is enforced in the definition itself (not/anyOf), for the generated schema and for any
  // Draft 2020-12 validator reading the fragment, not only by the CIVITA local validator.
  assert.equal(validateFragment({ parameters: { loading_axis: "z", load_line_axis: "z" } }), false);
  assert.equal(validateGenerated(record({ loading_axis: "z", load_line_axis: "z" })), false);
});

test("common Tests constraints are preserved and unconfined_compression is unaffected", () => {
  const complete = record({ loading_axis: "z", load_line_axis: "x", loaded_width_mm: 15 }, {
    number_of_repeats: 3, age_days: 28, conditioning_history: [{ conditioning_type: "water_immersion", start_age_days: 1, end_age_days: 28 }],
    test_standard: "EN 12390-6", test_standard_edition: "2023", test_standard_compliance: "compliant",
    test_setup_files: ["setup.jpg"], test_protocol_files: ["protocol.pdf"], notes: "Original terminology: Brazilian test",
  });
  const before = structuredClone(complete);
  assert.deepEqual(production.validateTestRecord(complete), { valid: true, errors: [], warnings: [], missing_information: [] });
  assert.deepEqual(complete, before);
  assert.deepEqual(codes(production.validateTestRecord({ ...complete, number_of_repeats: 0 })), ["schema_minimum /number_of_repeats"]);
  assert.deepEqual(codes(production.validateTestRecord({ ...complete, test_id: "TST1" })), ["schema_pattern /test_id"]);
  assert.equal(production.validateTestRecord({ ...complete, age_days: 20 }).valid, false);
  // unconfined_compression keeps its own parameters and standards; the splitting_tension definition does not leak.
  const uc = { test_id: "TST9201", source_id: "SRC9201", specimen_id: "SPC9201", test_type: "unconfined_compression" };
  assert.equal(production.validateTestRecord({ ...uc, parameters: { compression_axis: "z" } }).valid, true);
  assert.equal(production.validateTestRecord({ ...uc, parameters: { loading_axis: "x", load_line_axis: "z" } }).valid, false);
  assert.deepEqual(codes(production.validateTestRecord({ ...uc, parameters: { compression_axis: "z" },
    test_standard: "EN 12390-6", test_standard_compliance: "compliant" })), ["schema_enum /test_standard"]);
  assert.deepEqual(codes(production.validateTestRecord(record({ compression_axis: "z" }))),
    ["schema_additionalProperties /parameters", "schema_required /parameters", "schema_required /parameters"]);
});
