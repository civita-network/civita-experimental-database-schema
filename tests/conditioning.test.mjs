// Regression tests for the Conditioning Types and Conditioning Purposes vocabularies and the extended conditioning
// stage of the Tests entity (CIVITA-ADR-EDB-0016, CT-D01 to CT-D31). Records use the synthetic identifiers TST9101,
// SRC9101 and SPC9101 and the approved unconfined_compression test type; they are not experimental data.
import assert from "node:assert/strict";
import { execFileSync } from "node:child_process";
import { readFileSync } from "node:fs";
import test from "node:test";
import {
  CONDITIONING_STAGE_PROPERTIES, TestsResourceError, buildTestsValidationSchema, checkTestsResources,
  conditioningTypeDefinition, createTestsAjv, createTestsValidator, loadAuthoritativeTestsResources,
} from "../tools/validation/tests.mjs";

const root = new URL("../", import.meta.url);
const read = (file) => JSON.parse(readFileSync(new URL(file, root), "utf8"));
const source = read("tests.schema.json");
const generated = JSON.parse(execFileSync(process.execPath, ["build_tests_schema.mjs"], { cwd: root }));
const resources = loadAuthoritativeTestsResources();
const { conditioningTypes, conditioningPurposes } = resources;
const production = createTestsValidator();
const validateGenerated = createTestsAjv().compile(generated);

const TYPES = ["air_exposure", "sealed_storage", "water_immersion", "surface_wetting", "unspecified"];
const PURPOSES = ["curing", "drying", "saturation", "moisture_equilibration", "thermal_equilibration", "moisture_preservation",
  "aging", "accelerated_aging", "material_degradation"];
const STANDARDS = ["ASTM C31/C31M", "ASTM C192/C192M", "ASTM C511", "EN 12390-2", "ISO 1920-3"];
// CT-D31 association matrix.
const APPLICABLE = {
  air_exposure: STANDARDS,
  sealed_storage: ["ASTM C31/C31M", "ASTM C192/C192M"],
  water_immersion: STANDARDS,
  surface_wetting: ["ASTM C31/C31M"],
  unspecified: [],
};
// Approved type-specific parameters (CT-D21 to CT-D24); null marks a free-text string.
const PARAMETERS = {
  air_exposure: {},
  sealed_storage: {
    sealing_method: ["sealed_container", "impermeable_wrapping", "sealed_mold", "surface_membrane", "curing_compound"],
    sealing_material: null,
  },
  water_immersion: {
    liquid_type: ["tap_water", "distilled_water", "deionized_water", "lime_saturated_water", "other_aqueous_solution"],
    liquid_composition: null,
    immersion_extent: ["complete", "partial"],
  },
  surface_wetting: { wetting_method: ["wet_covering", "spraying", "sprinkling", "ponding"] },
  unspecified: {},
};
// CT-D29 alias inventory.
const ALIASES = {
  air_exposure: ["air_curing", "laboratory_air", "air_drying", "oven_drying", "humid_air_curing"],
  sealed_storage: ["sealed_curing", "sealed_conditioning", "membrane_curing"],
  water_immersion: ["water_immersion_curing", "submerged_curing", "water_tank_curing"],
  surface_wetting: ["wet_burlap_curing", "spray_curing", "sprinkler_curing", "ponding_curing"],
  unspecified: [],
};
const AMBIGUOUS = {
  water_curing: ["water_immersion", "surface_wetting"],
  wet_curing: ["water_immersion", "surface_wetting"],
  moist_curing: ["air_exposure", "water_immersion", "surface_wetting"],
  standard_moist_curing: ["air_exposure", "water_immersion", "surface_wetting"],
};
const TYPICAL = {
  air_exposure: ["curing", "drying", "moisture_equilibration", "thermal_equilibration", "aging"],
  sealed_storage: ["curing", "moisture_preservation", "thermal_equilibration", "aging"],
  water_immersion: ["curing", "saturation", "thermal_equilibration"],
  surface_wetting: ["curing", "saturation", "moisture_preservation"],
  unspecified: [],
};

const base = { test_id: "TST9101", source_id: "SRC9101", specimen_id: "SPC9101", test_type: "unconfined_compression",
  parameters: { compression_axis: "z" } };
const withStages = (...stages) => ({ ...base, conditioning_history: stages });
const stage = (conditioning_type, extra = {}) => ({ conditioning_type, ...extra });
const entryOf = (term) => conditioningTypes.entries.find((entry) => entry.term === term);
const codes = (result) => result.errors.map(({ code }) => code);

const accepts = (record) => {
  const before = structuredClone(record);
  const result = production.validateTestRecord(record);
  assert.deepEqual(result.errors, [], JSON.stringify(record));
  assert.equal(result.valid, true);
  // TST-21 and CT-D07/CT-D20: no warning or missing-information notification.
  assert.deepEqual(result.warnings, [], JSON.stringify(record));
  assert.deepEqual(result.missing_information, []);
  assert.equal(validateGenerated(structuredClone(record)), true, JSON.stringify(validateGenerated.errors));
  // Submitted values are never modified, normalized or completed.
  assert.deepEqual(record, before);
  return result;
};
// Chronology (TST-17) is a local semantic check; every other rejection is also structural in the generated schema.
const SEMANTIC = new Set(["conditioning_interval_not_increasing", "conditioning_sequence_contradiction", "conditioning_exceeds_test_age"]);
const rejects = (record, code) => {
  const before = structuredClone(record);
  const result = production.validateTestRecord(record);
  assert.equal(result.valid, false, JSON.stringify(record));
  if (code) assert.ok(codes(result).includes(code), `${code} not in ${codes(result)} for ${JSON.stringify(record)}`);
  const semanticOnly = result.errors.every(({ code: item }) => SEMANTIC.has(item));
  assert.equal(validateGenerated(structuredClone(record)), semanticOnly, JSON.stringify(record));
  assert.deepEqual(record, before);
  return result;
};

// Synthetic-free mutation helper over the authoritative resources.
const issuesOf = (mutate) => {
  const copy = structuredClone(resources);
  mutate(copy);
  return checkTestsResources(copy);
};

// 1. Approved inventories and definitions

test("Conditioning Types contains exactly the five approved terms with draft 1.0.0 metadata", () => {
  assert.deepEqual(conditioningTypes.entries.map(({ term }) => term), TYPES);
  assert.deepEqual(conditioningTypes.metadata.version, "1.0.0");
  assert.deepEqual(conditioningTypes.metadata.status, "draft");
  assert.equal(conditioningTypes.metadata.id, "civita.experimental.conditioning_types");
  assert.deepEqual(conditioningTypes.entries.map(({ display_name }) => display_name),
    ["Air Exposure", "Sealed Storage", "Water Immersion", "Surface Wetting", "Unspecified Conditioning"]);
  assert.deepEqual(Object.keys(conditioningTypes.entries[0]), ["term", "display_name", "definition", "includes", "excludes",
    "interpretation", "temperature_interpretation", "aliases", "parameters", "typical_purposes", "applicable_standards"]);
});

test("approved Conditioning Types definitions are reproduced from CIVITA-ADR-EDB-0016", () => {
  assert.deepEqual(conditioningTypes.entries.map(({ definition }) => definition), [
    "Exposure to air under natural or controlled environmental conditions.",
    "Entire or partial enclosure or coverage by physical barriers intended to restrict moisture exchange.",
    "Complete or partial submersion in water or aqueous solution, establishing sustained direct liquid contact on submerged surfaces.",
    "Direct supply of water or aqueous solution to one or more external specimen surfaces without submersion in a reservoir.",
    "Explicitly reported pretest stage whose imposed process cannot be identified.",
  ]);
  assert.deepEqual(conditioningTypes.entries.map(({ temperature_interpretation }) => temperature_interpretation), [
    "Temperature of the surrounding air.", "Temperature of the storage environment.", "Temperature of the immersion liquid.",
    "Temperature of the surrounding conditioning environment.", "Conditioning temperature reported by the source.",
  ]);
});

test("Conditioning Purposes contains exactly the nine approved terms with term, display_name and definition only", () => {
  assert.deepEqual(conditioningPurposes.entries.map(({ term }) => term), PURPOSES);
  assert.equal(conditioningPurposes.metadata.id, "civita.experimental.conditioning_purposes");
  assert.equal(conditioningPurposes.metadata.version, "1.0.0");
  assert.equal(conditioningPurposes.metadata.status, "draft");
  for (const entry of conditioningPurposes.entries) assert.deepEqual(Object.keys(entry), ["term", "display_name", "definition"]);
  assert.deepEqual(conditioningPurposes.entries.map(({ definition }) => definition), [
    "Promotion or maintenance of conditions favorable to binder hydration and other hardening reactions.",
    "Reduction of the moisture content of the specimen.",
    "Increase of the degree of saturation toward full saturation.",
    "Establishment of moisture equilibrium with a prescribed environment.",
    "Establishment of thermal equilibrium at a prescribed temperature.",
    "Maintenance of the existing moisture content of the specimen.",
    "Allowance for time-dependent evolution of material properties.",
    "Acceleration of time-dependent physical or chemical processes affecting material properties.",
    "Induction of physical or chemical deterioration of the material.",
  ]);
});

test("alias inventory and ambiguity flags follow CT-D29", () => {
  for (const term of TYPES) {
    const aliases = entryOf(term).aliases;
    assert.deepEqual(aliases.filter(({ ambiguous }) => !ambiguous).map(({ alias }) => alias), ALIASES[term], term);
    const ambiguous = Object.entries(AMBIGUOUS).filter(([, owners]) => owners.includes(term)).map(([alias]) => alias);
    assert.deepEqual(aliases.filter(({ ambiguous: flag }) => flag).map(({ alias }) => alias).sort(), ambiguous.sort(), term);
  }
  assert.deepEqual(entryOf("unspecified").aliases, []);
});

test("type-specific parameters and admissible values follow CT-D21 to CT-D24 and are all optional", () => {
  for (const term of TYPES) {
    const parameters = entryOf(term).parameters;
    assert.deepEqual(parameters.map(({ name }) => name), Object.keys(PARAMETERS[term]), term);
    for (const parameter of parameters) {
      assert.equal(parameter.required, false, parameter.name);
      assert.equal(parameter.type, "string");
      const expected = PARAMETERS[term][parameter.name];
      if (expected === null) assert.equal(parameter.min_length, 1);
      else assert.deepEqual(parameter.values.map(({ value }) => value), expected);
    }
  }
});

test("typical purposes are recorded as approved guidance", () => {
  for (const term of TYPES) assert.deepEqual(entryOf(term).typical_purposes, TYPICAL[term], term);
});

test("conditioning standards: exactly the five CT-D31 designations, associations and verification records", () => {
  const catalogue = conditioningTypes.conditioning_standards;
  assert.deepEqual(Object.keys(catalogue), STANDARDS);
  for (const term of TYPES) assert.deepEqual(entryOf(term).applicable_standards, APPLICABLE[term], term);
  const editions = { "ASTM C31/C31M": "26b", "ASTM C192/C192M": "26b", "ASTM C511": "21", "EN 12390-2": "2019", "ISO 1920-3": "2019" };
  for (const [designation, standard] of Object.entries(catalogue)) {
    assert.equal(standard.status, "active", designation);
    assert.equal(standard.status_verified_on, "2026-12-26");
    assert.equal(standard.current_edition_at_verification, editions[designation]);
    assert.match(standard.status_evidence, /^https:\/\//);
  }
  // CT-D31: the documented edition-specific verification limitations of ASTM C31/C31M and C192/C192M are retained.
  for (const designation of ["ASTM C31/C31M", "ASTM C192/C192M"]) {
    assert.match(catalogue[designation].verification_limitations, /complete current edition was not inspected/);
  }
  for (const designation of ["ASTM C511", "EN 12390-2", "ISO 1920-3"]) {
    assert.equal(catalogue[designation].verification_limitations, undefined);
  }
  assert.match(catalogue["ASTM C511"].notes, /not a full curing procedure/);
  // Distinct from the test standard catalogue of the test types.
  for (const designation of STANDARDS) assert.equal(Object.hasOwn(source["x-civita-test-standards"], designation), false);
});

test("no additional vocabulary files or purpose aliases are introduced", () => {
  const stageProperties = source.properties.conditioning_history.items.properties;
  assert.equal(stageProperties.conditioning_type["x-civita-vocabulary"], "concrete-experimental-database-vocab/conditioning_types.json");
  assert.equal(stageProperties.conditioning_purpose.items["x-civita-vocabulary"],
    "concrete-experimental-database-vocab/conditioning_purposes.json");
  const references = JSON.stringify(source.properties.conditioning_history).match(/x-civita-vocabulary/g);
  assert.equal(references.length, 2);
  for (const entry of conditioningPurposes.entries) assert.equal(entry.aliases, undefined);
});

// 2. Stage schema

test("each stage is closed to the ten approved properties; only conditioning_type is required", () => {
  const items = source.properties.conditioning_history.items;
  assert.deepEqual(Object.keys(items.properties), [...CONDITIONING_STAGE_PROPERTIES]);
  assert.deepEqual(items.required, ["conditioning_type"]);
  assert.equal(items.additionalProperties, false);
  assert.deepEqual(items.dependentRequired, {
    conditioning_standard: ["conditioning_standard_compliance"],
    conditioning_standard_edition: ["conditioning_standard"],
    conditioning_standard_compliance: ["conditioning_standard"],
  });
  assert.equal(source.properties.conditioning_history.minItems, 1);
  for (const property of Object.values(items.properties)) assert.equal(property.default, undefined);
  // The top-level record keeps its 14 properties.
  assert.equal(Object.keys(source.properties).length, 14);
});

test("generated stage constraints are derived from the vocabulary, not authored in the source schema", () => {
  assert.equal(source.$defs.conditioning_types, undefined);
  assert.equal(source.properties.conditioning_history.items.allOf, undefined);
  assert.equal(source.properties.conditioning_history.items.properties.parameters.properties, undefined);
  assert.equal(source.properties.conditioning_history.items.properties.conditioning_standard.enum, undefined);
  for (const entry of conditioningTypes.entries) {
    assert.deepEqual(generated.$defs.conditioning_types.$defs[entry.term], conditioningTypeDefinition(entry), entry.term);
  }
  assert.deepEqual(Object.keys(generated.$defs.conditioning_types.$defs), TYPES);
  // Purposes are guidance only and produce no constraint.
  assert.equal(JSON.stringify(generated.$defs.conditioning_types).includes("purpose"), false);
});

test("authored stage constraints that compete with the vocabulary are refused", () => {
  const stageOf = (r) => r.schema.properties.conditioning_history.items;
  const cases = [
    (r) => { stageOf(r).properties.parameters.properties = { liquid_type: { type: "string" } }; },
    (r) => { stageOf(r).properties.parameters.additionalProperties = false; },
    (r) => { stageOf(r).properties.conditioning_standard.enum = ["ASTM C511"]; },
    (r) => { stageOf(r).allOf = [{ if: { properties: { conditioning_type: { const: "air_exposure" } } }, then: {} }]; },
    (r) => { r.schema.$defs.conditioning_types = { $defs: {} }; },
    (r) => { stageOf(r).properties.duration_days = { type: "number" }; },
    (r) => { delete stageOf(r).properties.conditioning_purpose; },
    (r) => { stageOf(r).additionalProperties = true; },
  ];
  assert.deepEqual(issuesOf(() => {}), []);
  cases.forEach((mutate, index) => assert.ok(issuesOf(mutate).length > 0, `case ${index}`));
});

// 3. Records: types, purposes and partial documentation

test("every approved type is accepted with a minimal stage", () => {
  for (const term of TYPES) accepts(withStages(stage(term)));
});

test("every approved purpose is accepted, alone and together", () => {
  for (const purpose of PURPOSES) accepts(withStages(stage("air_exposure", { conditioning_purpose: [purpose] })));
  accepts(withStages(stage("water_immersion", { conditioning_purpose: [...PURPOSES] })));
});

test("atypical but valid type-purpose combinations are accepted without warnings (CT-D20)", () => {
  for (const term of TYPES) for (const purpose of PURPOSES) accepts(withStages(stage(term, { conditioning_purpose: [purpose] })));
  accepts(withStages(stage("sealed_storage", { conditioning_purpose: ["drying", "saturation", "material_degradation"] })));
});

test("partially documented stages and histories are accepted silently", () => {
  for (const term of TYPES) {
    accepts(withStages(stage(term, { start_age_days: 1 })));
    accepts(withStages(stage(term, { end_age_days: 7 })));
    accepts(withStages(stage(term, { temperature_degC: 20 })));
    accepts(withStages(stage(term, { relative_humidity_percent: 50 })));
    accepts(withStages(stage(term, { conditioning_purpose: ["curing"] })));
  }
  accepts({ ...withStages(stage("sealed_storage", { end_age_days: 1 }), stage("water_immersion"), stage("air_exposure", { start_age_days: 28 })), age_days: 56 });
  accepts(withStages(stage("sealed_storage", { parameters: { sealing_method: "sealed_mold" } }), stage("unspecified")));
});

test("a fully documented multistage history is accepted and preserved", () => {
  accepts({ ...base, age_days: 90, conditioning_history: [
    stage("sealed_storage", { conditioning_purpose: ["curing", "moisture_preservation"], start_age_days: 0, end_age_days: 1,
      temperature_degC: 20, parameters: { sealing_method: "sealed_mold", sealing_material: "Steel mold with plastic lid" },
      conditioning_standard: "ASTM C192/C192M", conditioning_standard_edition: "19", conditioning_standard_compliance: "compliant" }),
    stage("water_immersion", { conditioning_purpose: ["curing"], start_age_days: 1, end_age_days: 28, temperature_degC: 23,
      relative_humidity_percent: 100, parameters: { liquid_type: "lime_saturated_water", liquid_composition: "Saturated Ca(OH)2 solution",
        immersion_extent: "complete" }, conditioning_standard: "ASTM C511", conditioning_standard_compliance: "unknown" }),
    stage("air_exposure", { conditioning_purpose: ["drying", "moisture_equilibration"], start_age_days: 28, end_age_days: 90,
      temperature_degC: 20, relative_humidity_percent: 50, conditioning_standard: "EN 12390-2",
      conditioning_standard_edition: "2009", conditioning_standard_compliance: "modified" }),
  ], notes: "Synthetic record. Original wording: moist curing in lime water." });
});

test("unknown conditioning terms are rejected", () => {
  for (const value of ["no_conditioning", "unknown", "other", "fog_room", "steam_curing", "autoclave_curing", "heat_curing",
    "controlled_environment", "field_curing", "no_curing", "Air_Exposure", "air exposure", "air-exposure", " air_exposure", ""]) {
    const result = rejects(withStages(stage(value)));
    if (value !== "") assert.equal(result.errors[0].code, "conditioning_type_not_approved", value);
  }
  for (const value of [1, null, true, ["air_exposure"]]) rejects(withStages(stage(value)));
});

test("aliases are rejected in canonical records, naming their candidate types, without normalization", () => {
  for (const [term, aliases] of Object.entries(ALIASES)) for (const alias of aliases) {
    const record = withStages(stage(alias));
    const result = rejects(record, "conditioning_type_alias");
    assert.match(result.errors[0].message, new RegExp(`alias of ${term}\\.`));
    assert.equal(record.conditioning_history[0].conditioning_type, alias);
    assert.deepEqual(Object.keys(record.conditioning_history[0]), ["conditioning_type"]);
  }
  for (const [alias, owners] of Object.entries(AMBIGUOUS)) {
    const result = rejects(withStages(stage(alias)), "conditioning_type_alias");
    assert.ok(result.errors[0].message.includes(owners.join(", ") + " (ambiguous)"), alias);
  }
  // Case or spacing variants of an alias are not resolved to it.
  for (const value of ["Water_Curing", "water curing", "water-curing"]) {
    const result = rejects(withStages(stage(value)), "conditioning_type_not_approved");
    assert.equal(codes(result).includes("conditioning_type_alias"), false);
  }
  // Aliases are not admissible as purposes or parameter values either.
  rejects(withStages(stage("water_immersion", { conditioning_purpose: ["water_curing"] })));
  rejects(withStages(stage("water_immersion", { parameters: { liquid_type: "lime_water" } })));
});

test("unknown, duplicate and malformed conditioning purposes are rejected", () => {
  for (const purpose of ["cure", "durability_assessment", "Curing", "curing ", "", 1, null]) {
    rejects(withStages(stage("air_exposure", { conditioning_purpose: [purpose] })));
  }
  rejects(withStages(stage("air_exposure", { conditioning_purpose: ["curing", "curing"] })), "schema_uniqueItems");
  rejects(withStages(stage("air_exposure", { conditioning_purpose: ["drying", "aging", "drying"] })), "schema_uniqueItems");
  rejects(withStages(stage("air_exposure", { conditioning_purpose: [] })), "schema_minItems");
  rejects(withStages(stage("air_exposure", { conditioning_purpose: "curing" })), "schema_type");
});

// 4. Parameters

test("every type-specific parameter and controlled value is accepted", () => {
  for (const [term, parameters] of Object.entries(PARAMETERS)) for (const [name, values] of Object.entries(parameters)) {
    for (const value of values ?? ["Polyethylene sheet", "x"]) accepts(withStages(stage(term, { parameters: { [name]: value } })));
  }
  accepts(withStages(stage("water_immersion", { parameters: { liquid_type: "other_aqueous_solution", liquid_composition: "3 % NaCl",
    immersion_extent: "partial" } })));
});

test("unauthorized parameter values, types and names are rejected", () => {
  for (const [term, parameters] of Object.entries(PARAMETERS)) for (const [name, values] of Object.entries(parameters)) {
    rejects(withStages(stage(term, { parameters: { [name]: 1 } })), "schema_type");
    rejects(withStages(stage(term, { parameters: { [name]: "" } })));
    if (values) {
      rejects(withStages(stage(term, { parameters: { [name]: "unlisted_value" } })), "schema_enum");
      rejects(withStages(stage(term, { parameters: { [name]: values[0].toUpperCase() } })), "schema_enum");
    }
    rejects(withStages(stage(term, { parameters: { [name]: values ? values[0] : "x", arbitrary_parameter: "x" } })), "schema_additionalProperties");
  }
  // A parameter of another type is not admissible.
  rejects(withStages(stage("sealed_storage", { parameters: { liquid_type: "tap_water" } })), "schema_additionalProperties");
  rejects(withStages(stage("surface_wetting", { parameters: { immersion_extent: "partial" } })), "schema_additionalProperties");
  // Common properties are not duplicated as parameters.
  rejects(withStages(stage("water_immersion", { parameters: { temperature_degC: 20 } })), "schema_additionalProperties");
  rejects(withStages(stage("water_immersion", { parameters: { liquid_temperature_degC: 20 } })), "schema_additionalProperties");
  rejects(withStages(stage("water_immersion", { parameters: { immersion_depth_mm: 50 } })), "schema_additionalProperties");
});

test("zero-parameter types prohibit parameters and present parameters must be nonempty", () => {
  for (const term of ["air_exposure", "unspecified"]) {
    rejects(withStages(stage(term, { parameters: { anything: "x" } })));
    rejects(withStages(stage(term, { parameters: {} })));
  }
  for (const term of ["sealed_storage", "water_immersion", "surface_wetting"]) {
    rejects(withStages(stage(term, { parameters: {} })), "schema_minProperties");
    rejects(withStages(stage(term, { parameters: "sealed" })), "schema_type");
  }
});

test("unauthorized stage properties are rejected", () => {
  for (const key of ["duration_days", "curing_condition", "conditioning_purposes", "purpose", "conditioning_standard_status",
    "liquid_type", "sealing_method", "notes", "medium", "pressure_kPa", "age_reference", "test_standard"]) {
    rejects(withStages(stage("water_immersion", { [key]: "value" })), "schema_additionalProperties");
  }
});

// 5. Temperature and relative humidity

test("temperature and relative humidity are optional and admissible for every type, including immersion", () => {
  for (const term of TYPES) {
    for (const temperature_degC of [-30, 0, 20, 23.5, 60, 105]) accepts(withStages(stage(term, { temperature_degC })));
    for (const relative_humidity_percent of [0, 50, 95, 100]) accepts(withStages(stage(term, { relative_humidity_percent })));
  }
  accepts(withStages(stage("water_immersion", { relative_humidity_percent: 40, parameters: { immersion_extent: "complete" } })));
  accepts(withStages(stage("sealed_storage", { relative_humidity_percent: 30 })));
});

test("relative humidity bounds and numerical types are enforced", () => {
  for (const term of TYPES) {
    for (const relative_humidity_percent of [-0.1, 100.1, 150, "50", null]) rejects(withStages(stage(term, { relative_humidity_percent })));
    for (const temperature_degC of ["20", null, true]) rejects(withStages(stage(term, { temperature_degC })));
  }
});

// 6. Chronology (TST-17 preserved)

test("chronological consistency is enforced across conditioning types, including incomplete information", () => {
  accepts({ ...withStages(stage("sealed_storage", { start_age_days: 0, end_age_days: 1 }), stage("water_immersion", { start_age_days: 1, end_age_days: 28 })), age_days: 28 });
  accepts(withStages(stage("sealed_storage", { end_age_days: 1 }), stage("unspecified"), stage("air_exposure", { start_age_days: 7 })));
  rejects(withStages(stage("water_immersion", { start_age_days: 7, end_age_days: 7 })), "conditioning_interval_not_increasing");
  rejects(withStages(stage("water_immersion", { start_age_days: 7, end_age_days: 1 })), "conditioning_interval_not_increasing");
  rejects(withStages(stage("sealed_storage", { start_age_days: 0, end_age_days: 10 }), stage("water_immersion", { start_age_days: 7 })),
    "conditioning_sequence_contradiction");
  rejects(withStages(stage("sealed_storage", { end_age_days: 7 }), stage("unspecified"), stage("air_exposure", { start_age_days: 7 })),
    "conditioning_sequence_contradiction");
  rejects({ ...withStages(stage("air_exposure", { start_age_days: 0, end_age_days: 30 })), age_days: 28 }, "conditioning_exceeds_test_age");
  rejects(withStages(stage("air_exposure", { end_age_days: 0 })), "conditioning_interval_not_increasing");
  for (const value of [-1, "1"]) rejects(withStages(stage("air_exposure", { start_age_days: value })));
});

// 7. Conditioning standards

test("applicable standards are accepted with every compliance value and any reported edition", () => {
  for (const [term, designations] of Object.entries(APPLICABLE)) for (const conditioning_standard of designations) {
    for (const conditioning_standard_compliance of ["compliant", "modified", "unknown"]) {
      accepts(withStages(stage(term, { conditioning_standard, conditioning_standard_compliance })));
    }
    for (const conditioning_standard_edition of ["26b", "19", "07", "2009", "1998 (reapproved 2003)"]) {
      accepts(withStages(stage(term, { conditioning_standard, conditioning_standard_edition, conditioning_standard_compliance: "unknown" })));
    }
  }
});

test("inapplicable and unknown standards are rejected", () => {
  for (const term of TYPES) for (const conditioning_standard of STANDARDS) {
    if (APPLICABLE[term].includes(conditioning_standard)) continue;
    rejects(withStages(stage(term, { conditioning_standard, conditioning_standard_compliance: "unknown" })));
  }
  for (const conditioning_standard of ["ASTM C31", "astm c31/c31m", "ASTM C171", "ASTM C309", "AASHTO R 39M/R 39", "ASTM C39/C39M", ""]) {
    rejects(withStages(stage("air_exposure", { conditioning_standard, conditioning_standard_compliance: "unknown" })));
  }
});

test("conditional edition and compliance requirements", () => {
  const term = "water_immersion";
  rejects(withStages(stage(term, { conditioning_standard: "ASTM C511" })), "schema_dependentRequired");
  rejects(withStages(stage(term, { conditioning_standard_compliance: "compliant" })), "schema_dependentRequired");
  rejects(withStages(stage(term, { conditioning_standard_edition: "21" })), "schema_dependentRequired");
  rejects(withStages(stage(term, { conditioning_standard_edition: "21", conditioning_standard_compliance: "compliant" })), "schema_dependentRequired");
  for (const conditioning_standard_compliance of ["certified", "partial", "", null]) {
    rejects(withStages(stage(term, { conditioning_standard: "ASTM C511", conditioning_standard_compliance })));
  }
  for (const conditioning_standard_edition of [21, "", null]) {
    rejects(withStages(stage(term, { conditioning_standard: "ASTM C511", conditioning_standard_edition, conditioning_standard_compliance: "unknown" })));
  }
  // No compliance or edition is inferred.
  const record = withStages(stage(term, { conditioning_standard: "ASTM C511", conditioning_standard_compliance: "unknown" }));
  accepts(record);
  assert.equal(record.conditioning_history[0].conditioning_standard_edition, undefined);
});

// 8. The reserved unspecified type

test("unspecified admits common information and purposes but no parameters or standards (CT-D11)", () => {
  accepts(withStages(stage("unspecified", { conditioning_purpose: ["curing", "aging"], start_age_days: 1, end_age_days: 28,
    temperature_degC: 21, relative_humidity_percent: 60 })));
  rejects(withStages(stage("unspecified", { parameters: { sealing_method: "sealed_mold" } })));
  for (const conditioning_standard of STANDARDS) {
    rejects(withStages(stage("unspecified", { conditioning_standard, conditioning_standard_compliance: "unknown" })));
  }
  rejects(withStages(stage("unspecified", { conditioning_standard_edition: "2019" })));
  assert.ok(issuesOf((r) => { r.conditioningTypes.entries[4].parameters = structuredClone(r.conditioningTypes.entries[1].parameters); }).length > 0);
  assert.ok(issuesOf((r) => { r.conditioningTypes.entries[4].applicable_standards = ["ASTM C31/C31M"]; }).length > 0);
  // An empty history is not a representation of "no conditioning": omit the property.
  rejects({ ...base, conditioning_history: [] }, "schema_minItems");
  accepts(base);
});

// 9. Absence of notifications for omitted optional information (TST-21, CT-D07)

test("omitting any optional stage property produces no error, warning or missing-information entry", () => {
  const full = stage("water_immersion", { conditioning_purpose: ["curing"], start_age_days: 1, end_age_days: 28, temperature_degC: 23,
    relative_humidity_percent: 95, parameters: { liquid_type: "tap_water", liquid_composition: "Municipal supply", immersion_extent: "complete" },
    conditioning_standard: "ASTM C192/C192M", conditioning_standard_edition: "19", conditioning_standard_compliance: "compliant" });
  accepts(withStages(full));
  for (const key of CONDITIONING_STAGE_PROPERTIES) {
    if (key === "conditioning_type") continue;
    const copy = structuredClone(full);
    if (key === "conditioning_standard" || key === "conditioning_standard_compliance") {
      delete copy.conditioning_standard;
      delete copy.conditioning_standard_edition;
      delete copy.conditioning_standard_compliance;
    } else delete copy[key];
    accepts(withStages(copy));
  }
  for (const name of Object.keys(PARAMETERS.water_immersion)) {
    const copy = structuredClone(full);
    delete copy.parameters[name];
    accepts(withStages(copy));
  }
});

// 10. Resource integrity

test("authoritative resources are consistent and refuse invalid vocabulary changes", () => {
  assert.deepEqual(checkTestsResources(resources), []);
  const types = (r) => r.conditioningTypes.entries;
  const cases = [
    (r) => { types(r)[0].aliases.find(({ alias }) => alias === "moist_curing").ambiguous = false; },
    (r) => { types(r)[0].aliases.push({ alias: "Air_Curing", ambiguous: false }); },
    (r) => { types(r)[0].aliases.push({ alias: "air_curing", ambiguous: false }); },
    (r) => { types(r)[0].aliases.push({ alias: "sealed_storage", ambiguous: false }); },
    (r) => { delete types(r)[1].aliases[0].ambiguous; },
    (r) => { types(r)[0].typical_purposes.push("durability_assessment"); },
    (r) => { types(r)[0].typical_purposes.push("curing"); },
    (r) => { types(r)[0].applicable_standards.push("ASTM C171"); },
    (r) => { types(r)[3].applicable_standards = []; types(r)[0].applicable_standards = []; types(r)[2].applicable_standards = []; types(r)[1].applicable_standards = []; },
    (r) => { types(r)[1].parameters.push(structuredClone(types(r)[1].parameters[0])); },
    (r) => { delete types(r)[1].parameters[0].values; },
    (r) => { types(r)[1].parameters[1].values = [{ value: "x", definition: "X." }]; },
    (r) => { types(r)[1].parameters[0].values.push({ value: "sealed_mold", definition: "Duplicate." }); },
    (r) => { types(r)[1].parameters[0].values[0].definition = ""; },
    (r) => { types(r)[1].parameters[0].type = "number"; },
    (r) => { types(r)[1].parameters[0].required = "no"; },
    (r) => { types(r)[1].parameters[0].default = "sealed_mold"; },
    (r) => { types(r)[2].parameters.push({ name: "temperature_degC", type: "string", required: false, description: "Duplicate.", min_length: 1 }); },
    (r) => { types(r)[0].parameters = false; },
    (r) => { delete types(r)[0].parameters; },
    (r) => { types(r)[0].includes = "Laboratory air."; },
    (r) => { types(r)[0].temperature_interpretation = ""; },
    (r) => { types(r)[0].display_name = ""; },
    (r) => { types(r)[0].category = "curing"; },
    (r) => { types(r)[1].term = "air_exposure"; },
    (r) => { r.conditioningTypes.conditioning_standards["ASTM C511"].status = "current"; },
    (r) => { delete r.conditioningTypes.conditioning_standards["ASTM C511"].status_evidence; },
    (r) => { r.conditioningTypes.conditioning_standards["ASTM C511"].status_evidence = "http://example.org"; },
    (r) => { r.conditioningTypes.conditioning_standards["ASTM C511"].edition = "21"; },
    (r) => { r.conditioningTypes.conditioning_standards["ASTM C171"] = structuredClone(r.conditioningTypes.conditioning_standards["ASTM C511"]); },
    (r) => { r.conditioningTypes.conditioning_standards["ASTM C511"].status_verified_on = "26 December 2026"; },
    (r) => { delete r.conditioningTypes.conventions; },
    (r) => { r.conditioningPurposes.entries.push({ term: "durability_assessment", display_name: "Durability Assessment", definition: "Not approved." , aliases: [] }); },
    (r) => { r.conditioningPurposes.entries[0].aliases = [{ alias: "hydration", ambiguous: false }]; },
    (r) => { r.conditioningPurposes.entries[0].display_name = ""; },
    (r) => { r.conditioningPurposes.entries[1].term = "curing"; },
    (r) => { r.conditioningPurposes.vocabulary_name = "purposes"; },
    (r) => { r.conditioningPurposes.metadata.synthetic = true; },
  ];
  cases.forEach((mutate, index) => assert.ok(issuesOf(mutate).length > 0, `case ${index}`));
  assert.throws(() => buildTestsValidationSchema((() => { const copy = structuredClone(resources); copy.conditioningTypes.entries[0].typical_purposes.push("x"); return copy; })()),
    TestsResourceError);
});

test("the production validator exposes exactly the admissible conditioning terms", () => {
  assert.deepEqual(production.admissibleConditioningTypes, TYPES);
  assert.deepEqual(production.admissibleConditioningPurposes, PURPOSES);
  assert.ok(Object.isFrozen(production.admissibleConditioningTypes));
});

test("legacy curing_conditions.json stays nonauthoritative and outside canonical validation", () => {
  const legacy = read("concrete-experimental-database-vocab/curing_conditions.json");
  assert.match(legacy.notice, /nonauthoritative/i);
  assert.equal(JSON.stringify(source).includes("curing_conditions"), false);
  // No automatic migration: no legacy term is admissible, including those that are now aliases.
  for (const { term } of legacy.entries) {
    const result = production.validateTestRecord(withStages(stage(term)));
    assert.equal(result.valid, false, term);
    assert.ok(["conditioning_type_alias", "conditioning_type_not_approved"].includes(result.errors[0].code), term);
  }
  // lime_saturated_water is a liquid_type value of water_immersion, not a conditioning type.
  rejects(withStages(stage("lime_saturated_water")), "conditioning_type_not_approved");
  accepts(withStages(stage("water_immersion", { parameters: { liquid_type: "lime_saturated_water" } })));
});
