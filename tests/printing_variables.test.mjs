import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { createRequire } from "node:module";
import { test } from "node:test";

const require = createRequire(import.meta.url);
const Ajv2020 = require("ajv/dist/2020").default;
const schema = JSON.parse(readFileSync(
  new URL("../printing_variables.schema.json", import.meta.url), "utf8",
));
const ajv = new Ajv2020({ strict: true, keywords: ["metadata", "x-civita-field-groups"] });
const validate = ajv.compile(schema);

// All identifiers, equipment labels, and values below are synthetic.
const identifiers = { printing_id: "PRI0001", source_id: "SRC0001" };
const numericalParameters = {
  printing_speed_mm_sec: 45.5,
  volumetric_flow_rate_m3_h: 0.25,
  nozzle_orientation_angle_deg: -30,
  nozzle_size_mm: 20,
  extrusion_pressure_pa: 125000,
  hose_length_m: 6.5,
  hose_diameter_mm: 45,
};
const equipment = {
  nozzle_shape: "Synthetic custom cross-section",
  pump_type: "Synthetic experimental pump type",
  pump_model: "Prototype P/1",
  arm_type: "Synthetic experimental arm type",
  arm_model: "Prototype A/2",
  deliver_method: "Synthetic custom delivery method",
};

test("the printing schema conforms to Draft 2020-12 and is draft 1.0.0", () => {
  assert.equal(schema.$schema, "https://json-schema.org/draft/2020-12/schema");
  assert.equal(ajv.validateSchema(schema), true);
  assert.equal(schema.metadata.id, "civita.experimental.printing_variables");
  assert.equal(schema.metadata.version, "1.0.0");
  assert.equal(schema.metadata.status, "draft");
});

test("the approved fields are in order and only identifiers are required", () => {
  const expected = [
    "printing_id", "source_id", "printing_speed_mm_sec", "volumetric_flow_rate_m3_h",
    "nozzle_orientation_angle_deg", "nozzle_shape", "nozzle_size_mm", "extrusion_pressure_pa",
    "hose_length_m", "hose_diameter_mm", "pump_type", "pump_model", "arm_type",
    "number_of_dofs", "arm_model", "deliver_method", "notes",
  ];
  assert.deepEqual(Object.keys(schema.properties), expected);
  assert.deepEqual(schema.required, ["printing_id", "source_id"]);
});

test("groups reference existing fields exactly once and leave deliver_method and notes standalone", () => {
  const groups = schema["x-civita-field-groups"];
  assert.deepEqual(groups, [
    { title: "Identification", fields: ["printing_id", "source_id"] },
    { title: "Processing/Printing Parameters", fields: [
      "printing_speed_mm_sec", "volumetric_flow_rate_m3_h", "nozzle_orientation_angle_deg",
      "nozzle_shape", "nozzle_size_mm",
    ] },
    { title: "Pumping Parameters", fields: [
      "extrusion_pressure_pa", "hose_length_m", "hose_diameter_mm", "pump_type", "pump_model",
    ] },
    { title: "Arm Parameters", fields: ["arm_type", "number_of_dofs", "arm_model"] },
  ]);
  const grouped = new Set();
  for (const field of groups.flatMap(({ fields }) => fields)) {
    assert.ok(Object.hasOwn(schema.properties, field), field + " is defined");
    assert.ok(!grouped.has(field), field + " is unique");
    grouped.add(field);
  }
  assert.deepEqual(
    Object.keys(schema.properties).filter((field) => !grouped.has(field)),
    ["deliver_method", "notes"],
  );
});

test("valid identifiers alone are sufficient", () => {
  assert.equal(validate(identifiers), true, JSON.stringify(validate.errors));
});

test("notes accepts strings", () => {
  for (const notes of ["Synthetic printing configuration note.", ""]) {
    assert.equal(validate({ ...identifiers, notes }), true, JSON.stringify(validate.errors));
  }
});

test("notes rejects non-string values", () => {
  for (const notes of [42, true, null, [], {}]) {
    assert.equal(validate({ ...identifiers, notes }), false, JSON.stringify(notes));
    assert.ok(validate.errors.some(({ instancePath, keyword }) => instancePath === "/notes" && keyword === "type"));
  }
});

test("a complete record accepts all worksheet fields and arbitrary equipment labels", () => {
  const record = { ...identifiers, ...numericalParameters, ...equipment, number_of_dofs: 6 };
  assert.equal(validate(record), true, JSON.stringify(validate.errors));
});

test("optional parameters can be supplied independently", () => {
  assert.equal(validate({ ...identifiers, printing_speed_mm_sec: 0 }), true);
  assert.equal(validate({ ...identifiers, deliver_method: "Synthetic delivery method" }), true);
});

for (const [field, invalidValues] of [
  ["printing_id", ["PRI001", "PRI00001", "SRC0001", "pri0001", 1]],
  ["source_id", ["SRC001", "SRC00001", "PRI0001", "src0001", 1]],
]) {
  test(`missing ${field} fails`, () => {
    const record = { ...identifiers };
    delete record[field];
    assert.equal(validate(record), false);
  });
  test(`${field} rejects invalid formats`, () => {
    for (const value of invalidValues) {
      assert.equal(validate({ ...identifiers, [field]: value }), false, JSON.stringify(value));
    }
  });
}

test("numeric fields reject strings, and equipment fields reject numbers", () => {
  for (const [field, value] of Object.entries(numericalParameters)) {
    assert.equal(validate({ ...identifiers, [field]: String(value) }), false, field);
  }
  for (const field of Object.keys(equipment)) {
    assert.equal(validate({ ...identifiers, [field]: 1 }), false, field);
  }
});

test("number_of_dofs rejects fractional and string values", () => {
  assert.equal(validate({ ...identifiers, number_of_dofs: 6.5 }), false);
  assert.equal(validate({ ...identifiers, number_of_dofs: "6" }), false);
});

test("geometry, batch, and specimen identifiers are outside the printing record", () => {
  for (const [field, value] of [
    ["geometry_id", "GEO0001"],
    ["batch_id", "BAT0001"],
    ["specimen_id", "SPC0001"],
  ]) {
    assert.equal(validate({ ...identifiers, [field]: value }), false, field);
  }
});
