import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { createRequire } from "node:module";
import { test } from "node:test";
import { validateReinforcementMaterial } from "../tools/validation/reinforcement_materials.mjs";

const require = createRequire(import.meta.url);
const Ajv2020 = require("ajv/dist/2020").default;
const schema = JSON.parse(readFileSync(
  new URL("../reinforcement_materials.schema.json", import.meta.url), "utf8",
));
const ajv = new Ajv2020({
  strict: true,
  strictRequired: false,
  keywords: ["metadata", "x-civita-vocabulary"],
});
const validateStructure = ajv.compile(schema);

// Identifiers, mechanical properties, and curve values are synthetic.
const identity = { reinforcement_material_id: "RMT0001", source_id: "SRC0001" };
const steel = {
  ...identity,
  reinforcement_material_type: "black_steel",
  yield_strength_mpa: 420,
};
const frp = {
  ...identity,
  reinforcement_material_type: "glass_fiber_reinforced_polymer",
  ultimate_strength_mpa: 650,
};
const engineering = {
  curve_type: "engineering",
  strain: [0, 0.001, 0.002, 0.003],
  stress_mpa: [0, 200, 400, 350],
};

test("the record schema conforms to Draft 2020-12", () => {
  assert.equal(schema.$schema, "https://json-schema.org/draft/2020-12/schema");
  assert.equal(ajv.validateSchema(schema), true);
});

for (const [name, record] of [
  ["accepts black steel with only yield strength and no curve", steel],
  ["accepts galvanized steel with only yield strength", { ...steel, reinforcement_material_type: "galvanized_steel" }],
  ["accepts stainless steel with only yield strength", { ...steel, reinforcement_material_type: "stainless_steel" }],
  ["accepts glass FRP with ultimate strength", frp],
  ["accepts carbon FRP with rupture strength", {
    ...identity, reinforcement_material_type: "carbon_fiber_reinforced_polymer", rupture_strength_mpa: 650,
  }],
  ["accepts basalt FRP with ultimate strength", { ...frp, reinforcement_material_type: "basalt_fiber_reinforced_polymer" }],
  ["accepts engineering stress and strain with nonnegative postpeak softening", { ...steel, stress_strain_curve: engineering }],
  ["accepts a true stress and logarithmic strain curve", {
    ...frp, stress_strain_curve: { ...engineering, curve_type: "true" },
  }],
  ["accepts a partial curve starting above zero", {
    ...frp, stress_strain_curve: { curve_type: "engineering", strain: [0.003, 0.004], stress_mpa: [150, 175] },
  }],
]) {
  test(name, () => {
    assert.equal(validateStructure(record), true);
    const result = validateReinforcementMaterial(record);
    assert.equal(result.valid, true);
    assert.deepEqual(result.errors, []);
  });
}

for (const type of ["black_steel", "galvanized_steel", "stainless_steel"]) {
  test(`rejects ${type} with ultimate and rupture strengths but no yield strength`, () => {
    const record = { ...frp, reinforcement_material_type: type, rupture_strength_mpa: 600 };
    assert.equal(validateStructure(record), false);
    assert.equal(validateReinforcementMaterial(record).valid, false);
  });
}

for (const [name, record] of [
  ["a material without any scalar strength", {
    ...identity, reinforcement_material_type: frp.reinforcement_material_type, stress_strain_curve: engineering,
  }],
  ["an invalid reinforcement material ID", { ...steel, reinforcement_material_id: "RMT1" }],
  ["an invalid source ID", { ...steel, source_id: "SRC1" }],
  ["an unknown record property", { ...steel, stress_strain_curve_file: "legacy.csv" }],
  ["zero yield strength", { ...steel, yield_strength_mpa: 0 }],
  ["negative ultimate strength", { ...frp, ultimate_strength_mpa: -1 }],
  ["zero rupture strength", { ...frp, rupture_strength_mpa: 0 }],
  ["zero initial modulus", { ...steel, elastic_modulus_mpa: 0 }],
  ["negative engineering strain at fracture", { ...frp, rupture_strain: -0.01 }],
  ["infinite scalar strength", { ...frp, ultimate_strength_mpa: Infinity }],
  ["a curve array instead of one curve object", { ...steel, stress_strain_curve: [engineering] }],
]) {
  test(`rejects ${name}`, () => {
    assert.equal(validateStructure(record), false);
    assert.equal(validateReinforcementMaterial(record).valid, false);
  });
}

for (const [name, curve] of [
  ["negative strain", { ...engineering, strain: [-0.001, 0.001, 0.002, 0.003] }],
  ["negative stress", { ...engineering, stress_mpa: [0, 200, 400, -1] }],
  ["fewer than two points", { ...engineering, strain: [0], stress_mpa: [0] }],
  ["an invalid curve type", { ...engineering, curve_type: "logarithmic" }],
  ["a Boolean curve type", { ...engineering, curve_type: true }],
  ["a missing curve type", { strain: [0, 0.001], stress_mpa: [0, 200] }],
  ["an unsupported curve property", { ...engineering, curve_coverage: "partial" }],
  ["a NaN strain value", { ...engineering, strain: [0, NaN, 0.002, 0.003] }],
  ["an infinite stress value", { ...engineering, stress_mpa: [0, Infinity, 400, 350] }],
]) {
  test(`rejects a curve with ${name}`, () => {
    const record = { ...steel, stress_strain_curve: curve };
    assert.equal(validateStructure(record), false);
    assert.equal(validateReinforcementMaterial(record).valid, false);
  });
}

for (const type of ["other", "not_a_reinforcement_material", "Black_Steel"]) {
  test(`rejects vocabulary term ${type}`, () => {
    const record = { ...steel, reinforcement_material_type: type };
    assert.equal(validateStructure(record), true);
    const result = validateReinforcementMaterial(record);
    assert.equal(result.valid, false);
    assert.equal(result.errors[0].path, "/reinforcement_material_type");
  });
}

for (const [name, curve, errorPath] of [
  ["unequal array lengths", { ...engineering, stress_mpa: [0, 200] }, "/stress_strain_curve"],
  ["duplicate strain coordinates", { ...engineering, strain: [0, 0.001, 0.001, 0.003] }, "/stress_strain_curve/strain/2"],
  ["decreasing strain", { ...engineering, strain: [0, 0.002, 0.001, 0.003] }, "/stress_strain_curve/strain/2"],
]) {
  test(`supplemental validation rejects ${name}`, () => {
    const record = { ...steel, stress_strain_curve: curve };
    assert.equal(validateStructure(record), true);
    const result = validateReinforcementMaterial(record);
    assert.equal(result.valid, false);
    assert.equal(result.errors[0].path, errorPath);
  });
}

test("preserves independent scalars and curve values and treats missing modulus as a warning", () => {
  const record = structuredClone({
    ...frp,
    rupture_strain: 0.08,
    stress_strain_curve: engineering,
  });
  const before = structuredClone(record);
  const result = validateReinforcementMaterial(record);
  assert.equal(result.valid, true);
  assert.deepEqual(result.errors, []);
  assert.deepEqual(result.warnings.map(({ path }) => path), ["/elastic_modulus_mpa"]);
  assert.deepEqual(record, before);
});

test("accepts a positive initial modulus and zero engineering strain at fracture", () => {
  const record = { ...steel, elastic_modulus_mpa: 200000, rupture_strain: 0 };
  assert.equal(validateStructure(record), true);
  assert.deepEqual(validateReinforcementMaterial(record), {
    valid: true,
    errors: [],
    warnings: [],
  });
});
