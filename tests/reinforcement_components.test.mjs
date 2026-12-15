// Tests for experimental reinforcement component records
// (reinforcement_components.schema.json, CIVITA-ADR-EDB-0007 and CIVITA-ADR-EDB-0008).
//
// Structural and configuration tests always run. Semantic and dependency
// tests use the authoritative reinforcement validation implementation in
// civita-schema and run when CIVITA_COMMON_SCHEMA_DIR names that checkout,
// with its dependencies installed (npm ci):
//
//   $env:CIVITA_COMMON_SCHEMA_DIR = "<path to civita-schema>"
//   node --test tests/reinforcement_components.test.mjs
//
// Local identifiers are synthetic. Reinforcement parameters are taken from
// the seven synthetic reference fixtures of civita-schema (tests/fixtures/)
// or derived from them; standardized bar properties always come from the
// authoritative bar designation vocabulary of the same checkout.

import assert from "node:assert/strict";
import { cpSync, mkdtempSync, renameSync, readFileSync, rmSync, symlinkSync, writeFileSync } from "node:fs";
import { createRequire } from "node:module";
import { tmpdir } from "node:os";
import path from "node:path";
import { after, before, describe, test } from "node:test";
import {
  reinforcementComponentSchema as schema,
  validateReinforcementComponentStructure as structure,
  createReinforcementComponentValidator,
  ReinforcementDependencyError,
  SCHEMA_KEYWORDS,
} from "../tools/validation/reinforcement_components.mjs";

const require = createRequire(import.meta.url);
const Ajv2020 = require("ajv/dist/2020").default;
const COMMON = process.env.CIVITA_COMMON_SCHEMA_DIR && path.resolve(process.env.CIVITA_COMMON_SCHEMA_DIR);
const skipSemantic = COMMON ? false : "CIVITA_COMMON_SCHEMA_DIR is not set; semantic reinforcement tests need the civita-schema checkout";
const LIBRARY_URL = "https://raw.githubusercontent.com/civita-network/civita-schema/main/libraries/reinforcements/reinforcement_library.json";
const SECTION_KEYS = ["bar_designation", "bar_nominal_diameter", "bar_nominal_area"];
const IDEALIZED = ["developed_bar_length", "reinforcement_nominal_volume", "reinforcement_geometric_volume"];

const identifiers = Object.freeze({
  reinforcement_component_id: "REF0001",
  source_id: "SRC0001",
  geometry_id: "GEO0001",
  reinforcement_material_id: "RMT0001",
});
// A structurally complete record; its parameters are not a valid reinforcement.
const minimal = Object.freeze({
  ...identifiers,
  reinforcement_type_id: "GLOB-REINF0001",
  reinforcement_type_version: "1.0.0",
  parameters: Object.freeze({ bar_count: 1 }),
});

const clone = (value) => structuredClone(value);
const change = (record, changes) => ({ ...clone(record), ...clone(changes) });
const params = (record, changes) => change(record, { parameters: { ...record.parameters, ...changes } });
const omit = (record, ...names) => {
  const copy = clone(record);
  for (const name of names) delete copy.parameters[name];
  return copy;
};
const withoutSection = (record) => omit(record, ...SECTION_KEYS);
function deepFreeze(value) {
  if (value && typeof value === "object") Object.values(value).forEach(deepFreeze);
  return Object.freeze(value);
}
function structurallyValid(record) {
  const result = structure(record);
  assert.equal(result.valid, true, JSON.stringify(result.errors));
}
function structurallyInvalid(record, at) {
  const result = structure(record);
  assert.equal(result.valid, false);
  assert.ok(result.errors.every((error) => error.code === "schema"));
  if (at !== undefined) assert.ok(result.errors.some((error) => error.path === at), JSON.stringify(result.errors));
}
const near = (actual, expected, label) =>
  assert.ok(Math.abs(actual - expected) <= 1e-11 * Math.max(1, Math.abs(expected)), `${label}: ${actual} vs ${expected}`);

describe("reinforcement_components.schema.json structure", () => {
  test("compiles in strict Draft 2020-12 mode", () => {
    const ajv = new Ajv2020({ strict: true, allowUnionTypes: true, strictNumbers: true, keywords: SCHEMA_KEYWORDS });
    assert.equal(schema.$schema, "https://json-schema.org/draft/2020-12/schema");
    assert.equal(ajv.validateSchema(schema), true, JSON.stringify(ajv.errors));
    assert.doesNotThrow(() => ajv.compile(schema));
  });

  test("declares the approved metadata, draft status and pre-release version 1.0.0", () => {
    assert.equal(schema.$id, "https://civita.network/schemas/experimental/reinforcement_components.schema.json");
    assert.equal(schema.title, "CIVITA Experimental Reinforcement Components Schema");
    assert.deepEqual(
      { id: schema.metadata.id, title: schema.metadata.title, type: schema.metadata.type, version: schema.metadata.version, status: schema.metadata.status },
      { id: "civita.experimental.reinforcement_components", title: "CIVITA Experimental Reinforcement Components Schema", type: "record_schema", version: "1.0.0", status: "draft" });
    assert.equal(schema.metadata.repository, "https://github.com/civita-network/civita-experimental-database-schema");
    assert.equal(schema.metadata.description, schema.description);
  });

  test("references the global Reinforcement Library without enumerating its parametrizations", () => {
    assert.equal(schema["x-civita-reinforcement-library"], LIBRARY_URL);
    const text = JSON.stringify(schema.properties);
    assert.equal(schema.properties.reinforcement_type_id.enum, undefined);
    assert.equal(schema.properties.reinforcement_type_id.const, undefined);
    for (const name of ["longitudinal_bar_layer", "stirrup_set", "crosstie_set", "bar_count", "profile"]) {
      assert.equal(text.includes(`"${name}"`), false, name);
    }
    assert.equal(schema.allOf ?? schema.oneOf ?? schema.anyOf ?? schema.if ?? schema.$defs, undefined);
  });

  test("requires exactly the seven approved properties, with notes as the only optional property", () => {
    assert.deepEqual(schema.required, ["reinforcement_component_id", "source_id", "geometry_id", "reinforcement_material_id",
      "reinforcement_type_id", "reinforcement_type_version", "parameters"]);
    assert.deepEqual(Object.keys(schema.properties).sort(), [...schema.required, "notes"].sort());
    assert.equal(schema.additionalProperties, false);
    assert.equal(schema.properties.notes.type, "string");
  });

  test("uses the identifier formats of the database hierarchy", () => {
    const hierarchy = JSON.parse(readFileSync(new URL("../database_hierarchy.json", import.meta.url), "utf8"));
    const formats = {
      reinforcement_component_id: hierarchy.database_hierarchy.reinforcement_components,
      geometry_id: hierarchy.database_hierarchy.geometries,
      reinforcement_material_id: hierarchy.database_hierarchy.reinforcement_materials,
    };
    for (const [field, entity] of Object.entries(formats)) {
      assert.equal(entity.identifier, field);
      assert.match(entity.format, new RegExp(schema.properties[field].pattern), field);
    }
    assert.deepEqual(hierarchy.database_hierarchy.reinforcement_components.parents, ["source", "geometries", "reinforcement_materials"]);
  });

  test("defines parameters as an object of number, string, Boolean, array or object values", () => {
    assert.deepEqual(schema.properties.parameters.type, "object");
    assert.deepEqual(schema.properties.parameters.additionalProperties, { type: ["number", "string", "boolean", "array", "object"] });
    assert.equal(schema.properties.parameters.properties, undefined);
    assert.equal(schema.properties.parameters.required, undefined);
  });

  test("accepts a structurally complete record, with and without notes", () => {
    structurallyValid(minimal);
    structurallyValid(change(minimal, { notes: "Synthetic note." }));
    structurallyValid(change(minimal, { parameters: {} }));
    structurallyInvalid(change(minimal, { notes: 1 }), "/notes");
  });

  test("rejects every missing required property", () => {
    for (const name of schema.required) {
      const record = clone(minimal);
      delete record[name];
      structurallyInvalid(record, "/");
    }
  });

  const formats = {
    reinforcement_component_id: ["REF0001", "REF9999", ["REF001", "REF00001", "ref0001", "RFL0001", "REF000A", " REF0001", "REF0001 "]],
    source_id: ["SRC0001", "SRC0420", ["SRC1", "src0001", "SRC-0001", "SRC00001"]],
    geometry_id: ["GEO0001", "GEO0123", ["GEO001", "geo0001", "GLOB-GEO0001", "GEO00001"]],
    reinforcement_material_id: ["RMT0001", "RMT0002", ["RMT01", "rmt0001", "RMT-0001", "MAT0001"]],
    reinforcement_type_id: ["GLOB-REINF0001", "GLOB-REINF0099", ["GLOB-REINF001", "glob-reinf0001", "REINF0001", "GLOB-REINF00001", "GLOB-GEO0001"]],
  };
  for (const [field, [first, second, invalid]] of Object.entries(formats)) {
    test(`validates the ${field} format`, () => {
      structurallyValid(change(minimal, { [field]: first }));
      structurallyValid(change(minimal, { [field]: second }));
      for (const value of [...invalid, 1, null]) structurallyInvalid(change(minimal, { [field]: value }), `/${field}`);
    });
  }

  test("validates reinforcement_type_version with the Geometries MAJOR.MINOR.PATCH syntax", () => {
    assert.equal(schema.properties.reinforcement_type_version.pattern,
      JSON.parse(readFileSync(new URL("../geometries.schema.json", import.meta.url), "utf8")).properties.geometry_type_version.pattern);
    for (const version of ["1.0.0", "0.1.0", "10.20.30"]) structurallyValid(change(minimal, { reinforcement_type_version: version }));
    for (const version of ["1.0", "1", "01.0.0", "1.00.0", "v1.0.0", "1.0.0-draft", "1.0.0 ", 1]) {
      structurallyInvalid(change(minimal, { reinforcement_type_version: version }), "/reinforcement_type_version");
    }
  });

  test("rejects unknown top-level properties, including layouts, classifications and computational outputs", () => {
    for (const name of ["reinforcement_layout_id", "reinforcement_component_ids", "name", "component_name", "reinforcement_category",
      "mechanical_function", "resolved_parameters", "derived_parameters", "idealized_derived_parameters", "bar_nominal_diameter",
      "bar_nominal_area", "library_revision", "git_revision", "context", "validation_context", "standard_geometry"]) {
      structurallyInvalid(change(minimal, { [name]: "x" }), "/");
    }
  });

  test("rejects a parameters value that is not an object", () => {
    for (const value of [[], [1], "bar_count", 1, true, null]) structurallyInvalid(change(minimal, { parameters: value }), "/parameters");
  });

  test("accepts every JSON parameter value type, including nested objects and arrays", () => {
    structurallyValid(change(minimal, {
      parameters: {
        count: 3, length: 12.5, negative: -4, zero: 0, label: "x", flag: false, empty: [],
        list: [{ start_distance: 0, unbonded_length: 1, nested: [null, true, "a", [2]] }],
        end: { hook_angle: 90, hook_turn: "clockwise", nested: { deeper: [1, 2] } },
      },
    }));
  });

  test("rejects null and non-JSON top-level parameter values", () => {
    for (const value of [null, undefined, () => 1, Symbol("s"), 1n]) {
      const result = structure({ ...minimal, parameters: { bad: value } });
      assert.equal(result.valid, false, String(value));
    }
  });

  test("rejects nonfinite JavaScript numbers at any depth", () => {
    for (const value of [Number.NaN, Number.POSITIVE_INFINITY, Number.NEGATIVE_INFINITY]) {
      structurallyInvalid({ ...minimal, parameters: { bar_length: value } }, "/parameters/bar_length");
      structurallyInvalid({ ...minimal, parameters: { unbonded_segments: [{ start_distance: value }] } }, "/parameters/unbonded_segments/0/start_distance");
      structurallyInvalid({ ...minimal, parameters: { end_1: { hook_tail_length: value } } }, "/parameters/end_1/hook_tail_length");
      structurallyInvalid({ ...minimal, parameters: { list: [[1, value]] } }, "/parameters/list/0/1");
    }
  });

  test("rejects non-JSON nested values", () => {
    for (const value of [undefined, () => 1, new Date(0), new Map(), 1n]) {
      structurallyInvalid({ ...minimal, parameters: { end_1: { value } } }, "/parameters/end_1/value");
      structurallyInvalid({ ...minimal, parameters: { segments: [value] } }, "/parameters/segments/0");
    }
  });

  test("rejects non-plain, non-cloneable and inherited records and parameters", () => {
    for (const parameters of [new Map([["bar_count", 1]]), new Date(0), new WeakMap(), Promise.resolve(), new Proxy({ bar_count: 1 }, {})]) {
      structurallyInvalid({ ...minimal, parameters }, "/parameters");
    }
    structurallyInvalid(Object.create(minimal), "/");
    structurallyInvalid(Object.assign(Object.create({ notes: "inherited" }), clone(minimal)), "/");
  });

  test("rejects records that are not objects", () => {
    for (const record of [null, [], [minimal], "REF0001", 1, true, undefined]) structurallyInvalid(record, "/");
  });

  test("does not modify the record and does not judge reinforcement semantics", () => {
    const record = deepFreeze(change(minimal, { parameters: { colour: "blue", end: { a: [1] } } }));
    const snapshot = clone(record);
    structurallyValid(record);
    assert.deepEqual(record, snapshot);
  });
});

describe("dependency configuration without a checkout", () => {
  test("a missing configuration is a dependency error", async () => {
    const saved = process.env.CIVITA_COMMON_SCHEMA_DIR;
    delete process.env.CIVITA_COMMON_SCHEMA_DIR;
    try {
      await assert.rejects(createReinforcementComponentValidator(),
        (error) => error instanceof ReinforcementDependencyError && error.code === "dependency_missing");
      await assert.rejects(createReinforcementComponentValidator({ commonSchemaDir: "" }), { code: "dependency_missing" });
    } finally {
      if (saved !== undefined) process.env.CIVITA_COMMON_SCHEMA_DIR = saved;
    }
  });

  test("a nonexistent checkout is a dependency error", async () => {
    const missing = path.join(tmpdir(), "civita-schema-does-not-exist-" + process.pid);
    await assert.rejects(createReinforcementComponentValidator({ commonSchemaDir: missing }),
      (error) => error instanceof ReinforcementDependencyError && error.code === "dependency_missing" && error.message.includes(missing));
  });

  test("a directory without the validation module is a dependency error", async () => {
    const empty = mkdtempSync(path.join(tmpdir(), "civita-empty-"));
    try {
      await assert.rejects(createReinforcementComponentValidator({ commonSchemaDir: empty }), { code: "dependency_missing", name: "ReinforcementDependencyError" });
    } finally {
      rmSync(empty, { recursive: true, force: true });
    }
  });
});

describe("semantic reinforcement component validation", { skip: skipSemantic }, () => {
  let validate;
  let vocabulary;
  let library;
  const fixtures = {};
  const FIXTURE_NAMES = [
    "longitudinal_bar_layer_single_straight", "longitudinal_bar_layer_straight_layer",
    "longitudinal_bar_layer_bent_layer", "longitudinal_bar_layer_single_bend_layer",
    "stirrup_set_closed_rectangular", "stirrup_set_open_u", "crosstie_set",
  ];
  // Copy only the type reference and the submitted parameters of a global fixture.
  const recordFrom = (fixture, index = 1) => ({
    reinforcement_component_id: `REF${String(index).padStart(4, "0")}`,
    source_id: identifiers.source_id,
    geometry_id: identifiers.geometry_id,
    reinforcement_material_id: identifiers.reinforcement_material_id,
    reinforcement_type_id: fixture.reinforcement_type_id,
    reinforcement_type_version: fixture.reinforcement_type_version,
    parameters: clone(fixture.parameters),
  });
  const run = (record) => validate.validateReinforcementComponentRecord(record);
  function accept(record) {
    const result = run(record);
    assert.equal(result.valid, true, JSON.stringify(result.errors));
    assert.deepEqual(result.errors, []);
    assert.deepEqual(result.warnings, []);
    return result;
  }
  function reject(record, code, at) {
    const result = run(record);
    assert.equal(result.valid, false);
    assert.deepEqual(result.warnings, []);
    assert.equal(result.resolved_parameters, undefined);
    assert.equal(result.derived_parameters, undefined);
    assert.ok(result.errors.some((error) => error.code === code && (at === undefined || error.path === at)), JSON.stringify(result.errors));
    return result;
  }

  before(async () => {
    validate = await createReinforcementComponentValidator({ commonSchemaDir: COMMON });
    vocabulary = JSON.parse(readFileSync(path.join(COMMON, "libraries", "reinforcements", "bar_designations.json"), "utf8")).entries;
    library = JSON.parse(readFileSync(path.join(COMMON, "libraries", "reinforcements", "reinforcement_library.json"), "utf8"));
    for (const name of FIXTURE_NAMES) {
      fixtures[name] = JSON.parse(readFileSync(path.join(COMMON, "tests", "fixtures", `${name}.json`), "utf8"));
    }
  });

  test("initializes from the configured checkout and reports the library version", async () => {
    assert.equal(validate.commonSchemaDir, COMMON);
    assert.equal(validate.reinforcementLibraryVersion, library.version);
    const fromEnvironment = await createReinforcementComponentValidator();
    assert.equal(fromEnvironment.commonSchemaDir, COMMON);
  });

  describe("global reference configurations", () => {
    test("every fixture becomes a structurally valid record without fixture metadata or expectations", () => {
      FIXTURE_NAMES.forEach((name, index) => {
        const record = recordFrom(fixtures[name], index + 1);
        structurallyValid(record);
        assert.equal(Object.hasOwn(record.parameters, "expected_derived_parameters"), false);
        assert.deepEqual(Object.keys(record).sort(), [...schema.required].sort());
      });
    });

    for (const name of ["single_straight", "straight_layer", "bent_layer", "single_bend_layer"]) {
      test(`longitudinal_bar_layer ${name} validates and reproduces the authoritative closed forms`, () => {
        const fixture = fixtures[`longitudinal_bar_layer_${name}`];
        const p = fixture.parameters;
        assert.equal(typeof p.bar_nominal_diameter, "number");
        const result = accept(recordFrom(fixture));
        const d = result.derived_parameters;
        const bends = p.rebar_bent ? (p.bend_location === "both" ? 2 : 1) : 0;
        const length = p.bar_length + (bends ? bends * (p.bend_length + (Math.PI / 2 - 2) * p.bend_radius) : 0);
        assert.equal(d.number_of_bent_ends, bends);
        near(d.developed_bar_length, length, "developed_bar_length");
        near(d.reinforcement_nominal_volume, length * p.bar_count * Math.PI * p.bar_nominal_diameter ** 2 / 4, "reinforcement_nominal_volume");
        near(d.reinforcement_geometric_volume, d.reinforcement_nominal_volume, "reinforcement_geometric_volume");
        near(d.total_nominal_area, p.bar_count * Math.PI / 4 * p.bar_nominal_diameter ** 2, "total_nominal_area");
        near(d.layer_width, p.bar_count > 1 ? p.bar_nominal_diameter + (p.bar_count - 1) * p.bar_spacing : p.bar_nominal_diameter, "layer_width");
        assert.equal(Object.hasOwn(d, "clear_spacing"), p.bar_count > 1);
        assert.deepEqual(result.idealized_derived_parameters, []);
      });
    }

    for (const name of ["stirrup_set_closed_rectangular", "stirrup_set_open_u", "crosstie_set"]) {
      test(`${name} validates and reproduces every authoritative expected output`, () => {
        const fixture = fixtures[name];
        const result = accept(recordFrom(fixture));
        const expected = fixture.expected_derived_parameters;
        assert.deepEqual(Object.keys(result.derived_parameters).sort(), Object.keys(expected).sort());
        for (const [key, value] of Object.entries(expected)) near(result.derived_parameters[key], value, key);
        assert.deepEqual(result.idealized_derived_parameters, []);
      });
    }

    test("all seven reference configurations are valid draft parametrizations", () => {
      for (const name of FIXTURE_NAMES) {
        const definition = Object.values(library.reinforcements).find((entry) => entry.reinforcement_type_id === fixtures[name].reinforcement_type_id);
        assert.equal(definition.status, "draft", name);
        accept(recordFrom(fixtures[name]));
      }
    });
  });

  describe("delegation to the global validator", () => {
    test("rejects an unknown reinforcement type identifier", () => {
      reject(change(recordFrom(fixtures.crosstie_set), { reinforcement_type_id: "GLOB-REINF0999" }), "unresolved_type", "/reinforcement_type_id");
    });

    test("rejects an unavailable parametrization version", () => {
      for (const version of ["1.0.1", "2.0.0", "0.9.0"]) {
        reject(change(recordFrom(fixtures.stirrup_set_open_u), { reinforcement_type_version: version }), "unresolved_type", "/reinforcement_type_id");
      }
    });

    test("resolves the exact requested type and version, not another parametrization", () => {
      const tie = recordFrom(fixtures.crosstie_set);
      reject(change(tie, { reinforcement_type_id: "GLOB-REINF0001" }), "schema");
      reject(change(tie, { reinforcement_type_id: "GLOB-REINF0002" }), "schema");
    });

    test("rejects unknown parameter names in every parametrization", () => {
      for (const name of ["longitudinal_bar_layer_straight_layer", "stirrup_set_closed_rectangular", "crosstie_set"]) {
        reject(params(recordFrom(fixtures[name]), { reinforcement_colour: "blue" }), "schema", "/parameters");
      }
      reject(params(recordFrom(fixtures.stirrup_set_closed_rectangular), { corner_long_bar_nominal_diameter: 12 }), "schema", "/parameters");
    });

    test("rejects missing required parameters", () => {
      reject(omit(recordFrom(fixtures.longitudinal_bar_layer_straight_layer), "bar_length"), "schema", "/parameters");
      reject(omit(recordFrom(fixtures.stirrup_set_closed_rectangular), "height"), "schema", "/parameters");
      reject(omit(recordFrom(fixtures.stirrup_set_open_u), "leg_length"), "schema", "/parameters");
      reject(omit(recordFrom(fixtures.crosstie_set), "end_2"), "schema", "/parameters");
    });

    test("rejects incorrect parameter types, including integers and nested values", () => {
      const layer = recordFrom(fixtures.longitudinal_bar_layer_straight_layer);
      reject(params(layer, { bar_count: 2.5 }), "schema", "/parameters/bar_count");
      reject(params(layer, { bar_count: "3" }), "schema", "/parameters/bar_count");
      reject(params(layer, { rebar_bent: "false" }), "schema", "/parameters/rebar_bent");
      reject(params(layer, { unbonded_segments: [{ start_distance: "29", unbonded_length: 24 }] }), "schema", "/parameters/unbonded_segments/0/start_distance");
      reject(params(recordFrom(fixtures.stirrup_set_closed_rectangular), { piece_count: 3.5 }), "schema", "/parameters/piece_count");
      reject(params(recordFrom(fixtures.crosstie_set), { end_1: { ...fixtures.crosstie_set.parameters.end_1, hook_angle: 45 } }), "schema", "/parameters/end_1/hook_angle");
      reject(params(recordFrom(fixtures.crosstie_set), { end_1: [90] }), "schema", "/parameters/end_1");
    });

    test("rejects invalid conditional parameter combinations", () => {
      reject(params(recordFrom(fixtures.longitudinal_bar_layer_single_straight), { bar_spacing: 20 }), "schema");
      reject(omit(recordFrom(fixtures.longitudinal_bar_layer_straight_layer), "bar_spacing"), "schema");
      reject(omit(recordFrom(fixtures.longitudinal_bar_layer_bent_layer), "bend_direction"), "schema");
      reject(params(recordFrom(fixtures.longitudinal_bar_layer_straight_layer), { bend_length: 20 }), "schema");
      reject(params(recordFrom(fixtures.stirrup_set_closed_rectangular), { base_width: 74 }), "schema");
      reject(params(recordFrom(fixtures.stirrup_set_open_u), { in_plane_angle: 0 }), "schema");
      reject(params(recordFrom(fixtures.crosstie_set), { piece_count: 1 }), "schema");
    });

    test("rejects representative intrinsic scientific constraint violations", () => {
      const layer = recordFrom(fixtures.longitudinal_bar_layer_straight_layer);
      reject(params(layer, { bar_spacing: 9 }), "bar_spacing", "/parameters/bar_spacing");
      reject(params(recordFrom(fixtures.longitudinal_bar_layer_bent_layer), { bend_radius: 4 }), "bend_radius", "/parameters/bend_radius");
      reject(params(layer, { unbonded_segments: [{ start_distance: 10, unbonded_length: 20 }, { start_distance: 25, unbonded_length: 10 }] }),
        "unbonded_overlap", "/parameters/unbonded_segments/1");
      reject(params(layer, { unbonded_segments: [{ start_distance: 80, unbonded_length: 20 }] }), "unbonded_bounds", "/parameters/unbonded_segments/0");
      reject(params(recordFrom(fixtures.stirrup_set_closed_rectangular), { piece_spacing: 12 }), "piece_spacing", "/parameters/piece_spacing");
      reject(params(recordFrom(fixtures.stirrup_set_open_u), { piece_spacing: 6 }), "piece_spacing", "/parameters/piece_spacing");
      reject(params(recordFrom(fixtures.crosstie_set), { piece_spacing: 6 }), "piece_spacing", "/parameters/piece_spacing");
    });

    test("returns record-relative diagnostics while preserving the global codes and messages", () => {
      const result = reject(params(recordFrom(fixtures.longitudinal_bar_layer_straight_layer), { bar_spacing: 9 }), "bar_spacing");
      const error = result.errors.find((item) => item.code === "bar_spacing");
      assert.equal(error.path, "/parameters/bar_spacing");
      assert.equal(error.message, "Bar spacing must exceed the nominal diameter");
    });

    test("does not confuse structural validity with scientific validity", () => {
      const record = params(recordFrom(fixtures.crosstie_set), { unrecognized_parameter: true });
      structurallyValid(record);
      reject(record, "schema");
      const structural = run(change(record, { reinforcement_type_version: "1.0" }));
      assert.equal(structural.valid, false);
      assert.ok(structural.errors.every((error) => error.path !== "/parameters"));
    });
  });

  describe("CIVITA-ADR-EDB-0008 section input through the local interface", () => {
    const designation = "astm_a615_a615m_2016_4";
    let tabulated;
    let cases;
    before(() => {
      tabulated = vocabulary[designation];
      assert.equal(typeof tabulated.bar_nominal_diameter, "number");
      cases = [
        ["longitudinal_bar_layer", withoutSection(recordFrom(fixtures.longitudinal_bar_layer_straight_layer))],
        ["stirrup_set closed_rectangular", withoutSection(recordFrom(fixtures.stirrup_set_closed_rectangular))],
        ["stirrup_set open_u", withoutSection(params(recordFrom(fixtures.stirrup_set_open_u), { base_width: 100 }))],
        ["crosstie_set", withoutSection(recordFrom(fixtures.crosstie_set))],
      ];
    });
    const values = () => ({ bar_designation: designation, bar_nominal_diameter: tabulated.bar_nominal_diameter, bar_nominal_area: tabulated.bar_nominal_area });
    const combinations = [0, 1, 2, 3, 4, 5, 6, 7].map((mask) => SECTION_KEYS.filter((key, bit) => mask & (1 << bit)));

    test("accepts exactly one of the eight section input combinations in every parametrization and profile", () => {
      for (const [label, base] of cases) {
        for (const keys of combinations) {
          const record = params(base, Object.fromEntries(keys.map((key) => [key, values()[key]])));
          const result = run(record);
          assert.equal(result.valid, keys.length === 1, `${label}: ${keys.join("+") || "none"} ${JSON.stringify(result.errors)}`);
          if (keys.length !== 1) assert.ok(result.errors.some((error) => error.code === "schema" && /oneOf/.test(error.message)), label);
        }
      }
    });

    test("a designation alone resolves both nominal dimensions exactly from the vocabulary", () => {
      for (const [label, base] of cases) {
        const record = params(base, { bar_designation: designation });
        const result = accept(record);
        assert.equal(result.resolved_parameters.bar_nominal_diameter, tabulated.bar_nominal_diameter, label);
        assert.equal(result.resolved_parameters.bar_nominal_area, tabulated.bar_nominal_area, label);
        assert.equal(result.resolved_parameters.bar_designation, designation, label);
        assert.deepEqual(Object.keys(record.parameters).filter((key) => SECTION_KEYS.includes(key)), ["bar_designation"]);
      }
    });

    test("every authoritative designation resolves without fabricated values", () => {
      const [, base] = cases[3];
      for (const [key, entry] of Object.entries(vocabulary)) {
        const result = run(params(base, { bar_designation: key }));
        if (result.valid) {
          assert.equal(result.resolved_parameters.bar_nominal_diameter, entry.bar_nominal_diameter, key);
          assert.equal(result.resolved_parameters.bar_nominal_area, entry.bar_nominal_area, key);
        } else {
          // A large standardized bar may not fit the synthetic crosstie; it is never a section input failure.
          assert.ok(result.errors.every((error) => !["section_input", "unresolved_designation"].includes(error.code)), key);
        }
      }
    });

    test("rejects an unknown designation", () => {
      for (const [, base] of cases) {
        for (const unknown of ["#4", "astm_a615_a615m_2016_99", "ASTM_A615_A615M_2016_4"]) {
          reject(params(base, { bar_designation: unknown }), "unresolved_designation", "/parameters/bar_designation");
        }
      }
    });

    test("rejects redundant nominal dimensions accompanying a designation, even when they match", () => {
      for (const [, base] of cases) {
        reject(params(base, { bar_designation: designation, bar_nominal_diameter: tabulated.bar_nominal_diameter }), "schema", "/parameters");
        reject(params(base, { bar_designation: designation, bar_nominal_area: tabulated.bar_nominal_area }), "schema", "/parameters");
      }
    });

    test("a diameter alone or an area alone determines the circular section", () => {
      for (const [label, base] of cases) {
        const byDiameter = accept(params(base, { bar_nominal_diameter: 10 })).resolved_parameters;
        assert.equal(byDiameter.bar_nominal_diameter, 10);
        near(byDiameter.bar_nominal_area, Math.PI * 25, label);
        const byArea = accept(params(base, { bar_nominal_area: 100 * Math.PI / 4 })).resolved_parameters;
        near(byArea.bar_nominal_diameter, 10, label);
        assert.equal(byArea.bar_nominal_area, 100 * Math.PI / 4);
      }
    });

    test("rejects both nominal dimensions, even when consistent, and missing section input", () => {
      for (const [, base] of cases) {
        reject(params(base, { bar_nominal_diameter: 10, bar_nominal_area: 25 * Math.PI }), "schema", "/parameters");
        reject(base, "schema", "/parameters");
      }
    });

    test("rejects nonpositive nominal dimensions", () => {
      for (const [, base] of cases) {
        for (const value of [0, -10]) {
          reject(params(base, { bar_nominal_diameter: value }), "schema");
          reject(params(base, { bar_nominal_area: value }), "schema");
        }
      }
    });

    test("keeps nominal and geometric volumes distinct for standardized bars", () => {
      const circular = Math.PI / 4 * tabulated.bar_nominal_diameter ** 2;
      assert.notEqual(circular, tabulated.bar_nominal_area);
      for (const [label, base] of cases) {
        const { derived_parameters: d } = accept(params(base, { bar_designation: designation }));
        const total = d.total_developed_length ?? base.parameters.bar_count * d.developed_bar_length;
        near(d.reinforcement_nominal_volume, total * tabulated.bar_nominal_area, label);
        near(d.reinforcement_geometric_volume, total * circular, label);
        assert.notEqual(d.reinforcement_nominal_volume, d.reinforcement_geometric_volume, label);
      }
    });
  });

  describe("immutability and computational outputs", () => {
    test("leaves deeply frozen submitted records unchanged for every reference configuration", () => {
      for (const name of FIXTURE_NAMES) {
        const record = deepFreeze(recordFrom(fixtures[name]));
        const snapshot = clone(record);
        const result = accept(record);
        assert.deepEqual(record, snapshot, name);
        for (const key of ["resolved_parameters", "derived_parameters", "idealized_derived_parameters"]) {
          assert.equal(Object.hasOwn(record, key), false, name);
        }
      }
    });

    test("does not insert resolved or derived quantities into submitted parameters", () => {
      const record = params(withoutSection(recordFrom(fixtures.crosstie_set)), { bar_designation: "astm_a615_a615m_2016_3" });
      const snapshot = clone(record);
      const result = accept(record);
      assert.deepEqual(record, snapshot);
      assert.equal(Object.hasOwn(record.parameters, "bar_nominal_diameter"), false);
      assert.equal(Object.hasOwn(record.parameters, "bar_nominal_area"), false);
      for (const key of Object.keys(result.derived_parameters)) assert.equal(Object.hasOwn(record.parameters, key), false, key);
    });

    test("mutating the outputs never changes the submitted record or later results", () => {
      const record = recordFrom(fixtures.longitudinal_bar_layer_bent_layer);
      const snapshot = clone(record);
      const first = accept(record);
      assert.notEqual(first.resolved_parameters, record.parameters);
      assert.notEqual(first.resolved_parameters.unbonded_segments, record.parameters.unbonded_segments);
      first.resolved_parameters.unbonded_segments[0].start_distance = -1;
      first.resolved_parameters.bar_length = -1;
      first.derived_parameters.developed_bar_length = -1;
      first.idealized_derived_parameters.push("bar_length");
      assert.deepEqual(record, snapshot);
      const second = accept(record);
      assert.equal(second.resolved_parameters.unbonded_segments[0].start_distance, 29);
      assert.notEqual(second.derived_parameters.developed_bar_length, -1);
      assert.deepEqual(second.idealized_derived_parameters, []);
    });

    test("resolved parameters apply defaults outside the submitted record", () => {
      const record = omit(recordFrom(fixtures.longitudinal_bar_layer_single_straight), "unbonded_segments");
      const result = accept(record);
      assert.deepEqual(result.resolved_parameters.unbonded_segments, []);
      assert.equal(Object.hasOwn(record.parameters, "unbonded_segments"), false);
      const closed = omit(recordFrom(fixtures.stirrup_set_closed_rectangular), "in_plane_angle");
      assert.equal(accept(closed).resolved_parameters.in_plane_angle, 0);
      assert.equal(Object.hasOwn(closed.parameters, "in_plane_angle"), false);
    });

    test("preserves idealized_derived_parameters for a bent layer without a bend radius", () => {
      const record = deepFreeze(omit(recordFrom(fixtures.longitudinal_bar_layer_bent_layer), "bend_radius"));
      const result = accept(record);
      assert.deepEqual(result.idealized_derived_parameters, IDEALIZED);
      assert.equal(Object.hasOwn(result.resolved_parameters, "bend_radius"), false);
      const p = record.parameters;
      near(result.derived_parameters.developed_bar_length, p.bar_length + 2 * p.bend_length, "mitered developed length");
      assert.deepEqual(accept(recordFrom(fixtures.longitudinal_bar_layer_bent_layer)).idealized_derived_parameters, []);
    });

    test("returns exactly the documented output contract", () => {
      const valid = accept(recordFrom(fixtures.stirrup_set_open_u));
      assert.deepEqual(Object.keys(valid).sort(), ["derived_parameters", "errors", "idealized_derived_parameters", "resolved_parameters", "valid", "warnings"]);
      const invalid = run(change(recordFrom(fixtures.stirrup_set_open_u), { reinforcement_type_id: "GLOB-REINF0999" }));
      assert.deepEqual(Object.keys(invalid).sort(), ["errors", "valid", "warnings"]);
      const structural = run(change(minimal, { reinforcement_layout_id: "RFL0001" }));
      assert.deepEqual(Object.keys(structural).sort(), ["errors", "valid", "warnings"]);
      assert.equal(structural.valid, false);
    });
  });

  describe("lifecycle and validation boundaries", () => {
    test("accepts a scientifically valid draft parametrization without a validation context", () => {
      const record = recordFrom(fixtures.crosstie_set);
      const definition = library.reinforcements.crosstie_set;
      assert.equal(definition.status, "draft");
      assert.equal(validate.validateReinforcementComponentRecord.length, 1);
      const result = accept(record);
      assert.equal(Object.hasOwn(result, "context"), false);
      for (const context of ["new_submission", "historical_dataset", "draft_preview"]) {
        assert.deepEqual(validate.validateReinforcementComponentRecord(record, { context }), result);
      }
    });

    test("needs neither the host geometry nor the reinforcement material record", () => {
      // GEO9999 and RMT9999 are not defined anywhere; intrinsic validation does not resolve them.
      const record = change(recordFrom(fixtures.stirrup_set_closed_rectangular), { geometry_id: "GEO9999", reinforcement_material_id: "RMT9999", source_id: "SRC9999" });
      accept(record);
    });

    test("does not perform dataset or specimen assembly validation", () => {
      // Two components of the same synthetic dataset that would overlap physically remain individually valid.
      const first = recordFrom(fixtures.longitudinal_bar_layer_straight_layer, 1);
      const second = change(recordFrom(fixtures.longitudinal_bar_layer_straight_layer, 1), { notes: "Duplicate identifier and identical placement." });
      accept(first);
      accept(second);
      // A placement far outside any plausible host geometry is not judged here.
      accept(params(recordFrom(fixtures.crosstie_set), { start_x: -1e6, start_y: 1e6 }));
    });
  });
});

describe("dependency diagnostics with modified checkouts", { skip: skipSemantic }, () => {
  const temporary = [];
  after(() => temporary.forEach((dir) => rmSync(dir, { recursive: true, force: true })));

  // A consistent copy of the configured checkout. Validation dependencies are linked, not copied.
  function checkout({ modules = true } = {}) {
    const dir = mkdtempSync(path.join(tmpdir(), "civita-schema-copy-"));
    temporary.push(dir);
    for (const entry of ["scripts", "libraries", "metadata.schema.json", "package.json"]) {
      cpSync(path.join(COMMON, entry), path.join(dir, entry), { recursive: true });
    }
    if (modules) symlinkSync(path.join(COMMON, "node_modules"), path.join(dir, "node_modules"), "dir");
    return dir;
  }
  const libraryPath = (dir) => path.join(dir, "libraries", "reinforcements", "reinforcement_library.json");
  const vocabularyPath = (dir) => path.join(dir, "libraries", "reinforcements", "bar_designations.json");
  const editJson = (file, edit) => {
    const value = JSON.parse(readFileSync(file, "utf8"));
    edit(value);
    writeFileSync(file, JSON.stringify(value, null, 2));
  };
  async function rejectsWith(dir, code, pattern) {
    await assert.rejects(createReinforcementComponentValidator({ commonSchemaDir: dir }), (error) => {
      assert.ok(error instanceof ReinforcementDependencyError, String(error));
      assert.equal(error.name, "ReinforcementDependencyError");
      assert.equal(error.code, code, error.message);
      if (pattern) assert.match(error.message, pattern);
      return true;
    });
  }

  test("an unmodified copy initializes", async () => {
    const validator = await createReinforcementComponentValidator({ commonSchemaDir: checkout() });
    assert.equal(typeof validator.validateReinforcementComponentRecord, "function");
  });

  test("a checkout that predates the Reinforcement Library is outdated", async () => {
    const dir = checkout();
    rmSync(path.join(dir, "scripts", "reinforcement_library_validation.mjs"));
    await rejectsWith(dir, "dependency_outdated", /predates the Reinforcement Library/);
  });

  test("a missing scientific library or vocabulary is a missing dependency", async () => {
    const withoutLibrary = checkout();
    rmSync(libraryPath(withoutLibrary));
    await rejectsWith(withoutLibrary, "dependency_missing", /reinforcement_library\.json/);
    const withoutVocabulary = checkout();
    rmSync(vocabularyPath(withoutVocabulary));
    await rejectsWith(withoutVocabulary, "dependency_missing", /bar_designations\.json/);
  });

  test("uninstalled validation dependencies of the checkout are a missing dependency", async () => {
    await rejectsWith(checkout({ modules: false }), "dependency_missing", /npm ci/);
  });

  test("a validation module without the required interface is outdated", async () => {
    const dir = checkout();
    writeFileSync(path.join(dir, "scripts", "reinforcement_library_validation.mjs"), "export function readReinforcementLibrary() { return {}; }\n");
    await rejectsWith(dir, "dependency_outdated", /validateReinforcementLibrary, validateReinforcementInstance/);
  });

  test("a validation module that cannot be loaded is incompatible", async () => {
    const dir = checkout();
    writeFileSync(path.join(dir, "scripts", "reinforcement_library_validation.mjs"), "export const = ;\n");
    await rejectsWith(dir, "dependency_incompatible");
  });

  test("a library that is not valid JSON is incompatible", async () => {
    const dir = checkout();
    writeFileSync(libraryPath(dir), "{ not json");
    await rejectsWith(dir, "dependency_incompatible");
  });

  test("a library that fails the authoritative validation is incompatible", async () => {
    const duplicate = checkout();
    editJson(libraryPath(duplicate), (library) => { library.reinforcements.crosstie_set.reinforcement_type_id = "GLOB-REINF0001"; });
    await rejectsWith(duplicate, "dependency_incompatible", /Duplicate reinforcement type identifier/);
    const missingFigure = checkout();
    const figure = Object.values(JSON.parse(readFileSync(libraryPath(missingFigure), "utf8")).reinforcements.stirrup_set.reference_system.figures)[0];
    rmSync(path.join(missingFigure, figure.path));
    await rejectsWith(missingFigure, "dependency_incompatible", /asset/);
    const wrongVersion = checkout();
    editJson(libraryPath(wrongVersion), (library) => { library.version = "9.9.9"; });
    await rejectsWith(wrongVersion, "dependency_incompatible");
  });

  test("a library without the CIVITA-ADR-EDB-0008 exclusive section input is outdated", async () => {
    const dir = checkout();
    editJson(libraryPath(dir), (library) => {
      for (const definition of Object.values(library.reinforcements)) {
        const constraints = definition.parameter_constraints.allOf;
        const index = constraints.findIndex((constraint) => constraint.oneOf);
        // The superseded convention: a designation required both explicit dimensions.
        constraints.splice(index, 1,
          { anyOf: [{ required: ["bar_designation"] }, { required: ["bar_nominal_diameter"] }, { required: ["bar_nominal_area"] }] },
          { if: { required: ["bar_designation"] }, then: { required: ["bar_nominal_diameter", "bar_nominal_area"] } });
      }
    });
    await rejectsWith(dir, "dependency_outdated", /CIVITA-ADR-EDB-0008.*longitudinal_bar_layer, stirrup_set, crosstie_set/);
  });

  test("a malformed vocabulary file is incompatible", async () => {
    const dir = checkout();
    writeFileSync(vocabularyPath(dir), "{ not json");
    await rejectsWith(dir, "dependency_incompatible");
  });

  test("a malformed vocabulary entry is a dependency failure, not an invalid record", async () => {
    const dir = checkout();
    editJson(vocabularyPath(dir), (vocabulary) => { vocabulary.entries.astm_a615_a615m_2016_4.bar_nominal_area = -129; });
    const validator = await createReinforcementComponentValidator({ commonSchemaDir: dir });
    const fixture = JSON.parse(readFileSync(path.join(COMMON, "tests", "fixtures", "crosstie_set.json"), "utf8"));
    const record = { ...identifiers, reinforcement_type_id: fixture.reinforcement_type_id, reinforcement_type_version: fixture.reinforcement_type_version, parameters: fixture.parameters };
    assert.equal(validator.validateReinforcementComponentRecord(record).valid, true);
    const designated = withoutSection(record);
    designated.parameters.bar_designation = "astm_a615_a615m_2016_4";
    assert.throws(() => validator.validateReinforcementComponentRecord(designated), (error) =>
      error instanceof ReinforcementDependencyError && error.code === "dependency_incompatible" && error.cause instanceof TypeError);
  });

  test("library definitions and vocabulary come from the configured checkout", async () => {
    const dir = checkout();
    editJson(vocabularyPath(dir), (vocabulary) => { delete vocabulary.entries.astm_a615_a615m_2016_4; });
    const validator = await createReinforcementComponentValidator({ commonSchemaDir: dir });
    assert.equal(validator.commonSchemaDir, dir);
    const fixture = JSON.parse(readFileSync(path.join(COMMON, "tests", "fixtures", "crosstie_set.json"), "utf8"));
    const record = withoutSection({ ...identifiers, reinforcement_type_id: fixture.reinforcement_type_id, reinforcement_type_version: fixture.reinforcement_type_version, parameters: fixture.parameters });
    record.parameters.bar_designation = "astm_a615_a615m_2016_4";
    const result = validator.validateReinforcementComponentRecord(record);
    assert.equal(result.valid, false);
    assert.ok(result.errors.some((error) => error.code === "unresolved_designation"));
  });

  test("an equivalent exclusive section constraint is accepted in any order and position", async () => {
    const dir = checkout();
    editJson(libraryPath(dir), (library) => {
      for (const definition of Object.values(library.reinforcements)) {
        const constraints = definition.parameter_constraints.allOf;
        const [section] = constraints.splice(constraints.findIndex((constraint) => constraint.oneOf), 1);
        section.oneOf.reverse();
        section.$comment = "CIVITA-ADR-EDB-0008";
        constraints.push({ allOf: [section] });
      }
    });
    const validator = await createReinforcementComponentValidator({ commonSchemaDir: dir });
    const fixture = JSON.parse(readFileSync(path.join(COMMON, "tests", "fixtures", "crosstie_set.json"), "utf8"));
    const record = { ...identifiers, reinforcement_type_id: fixture.reinforcement_type_id, reinforcement_type_version: fixture.reinforcement_type_version, parameters: fixture.parameters };
    assert.equal(validator.validateReinforcementComponentRecord(record).valid, true);
    const redundant = { ...record, parameters: { ...record.parameters, bar_nominal_area: 28 } };
    assert.equal(validator.validateReinforcementComponentRecord(redundant).valid, false);
  });

  test("a checkout missing an internal validation module is a dependency error", async () => {
    const dir = checkout();
    rmSync(path.join(dir, "scripts", "transverse_reinforcement.mjs"));
    await rejectsWith(dir, "dependency_missing", /incomplete checkout/);
  });

  test("unexpected results and failures of the authoritative implementation are dependency errors", async () => {
    const dir = checkout();
    const scripts = path.join(dir, "scripts");
    renameSync(path.join(scripts, "reinforcement_library_validation.mjs"), path.join(scripts, "reinforcement_library_validation_original.mjs"));
    // A synthetic wrapper of the authoritative module that misbehaves on request.
    writeFileSync(path.join(scripts, "reinforcement_library_validation.mjs"), `
export * from "./reinforcement_library_validation_original.mjs";
import { validateReinforcementInstance as original } from "./reinforcement_library_validation_original.mjs";
export function validateReinforcementInstance(library, typeId, version, parameters, options) {
  switch (parameters.synthetic_behavior) {
    case "throw": throw new RangeError("synthetic failure");
    case "malformed": return { valid: true, resolved_parameters: null, derived_parameters: {}, idealized_derived_parameters: [] };
    case "silent": return { valid: false, errors: [] };
    case "nonfinite": return { valid: false, errors: [{ code: "nonfinite_derived", path: "/developed_bar_length", message: "Derived value is not finite" }] };
    default: return original(library, typeId, version, parameters, options);
  }
}
`);
    const validator = await createReinforcementComponentValidator({ commonSchemaDir: dir });
    const record = (synthetic_behavior) => ({ ...minimal, parameters: { synthetic_behavior } });
    for (const behavior of ["throw", "malformed", "silent"]) {
      assert.throws(() => validator.validateReinforcementComponentRecord(record(behavior)),
        (error) => error instanceof ReinforcementDependencyError && error.code === "dependency_incompatible", behavior);
    }
    const nonfinite = validator.validateReinforcementComponentRecord(record("nonfinite"));
    assert.deepEqual(nonfinite.errors, [{ code: "nonfinite_derived", path: "/parameters", message: "Derived value is not finite", derived_parameter: "developed_bar_length" }]);
  });

  test("an authoritative parametrization without a semantic validator is a dependency error", async () => {
    const dir = checkout();
    let added = false;
    editJson(libraryPath(dir), (library) => {
      const future = structuredClone(library.reinforcements.crosstie_set);
      future.name = "synthetic_future_set";
      future.reinforcement_type_id = "GLOB-REINF0099";
      library.reinforcements.synthetic_future_set = future;
      added = true;
    });
    assert.ok(added);
    const validator = await createReinforcementComponentValidator({ commonSchemaDir: dir });
    const fixture = JSON.parse(readFileSync(path.join(COMMON, "tests", "fixtures", "crosstie_set.json"), "utf8"));
    const record = { ...identifiers, reinforcement_type_id: "GLOB-REINF0099", reinforcement_type_version: "1.0.0", parameters: fixture.parameters };
    assert.throws(() => validator.validateReinforcementComponentRecord(record), (error) =>
      error instanceof ReinforcementDependencyError && error.code === "dependency_incompatible" && /GLOB-REINF0099/.test(error.message));
    assert.equal(validator.validateReinforcementComponentRecord({ ...record, reinforcement_type_id: "GLOB-REINF0003" }).valid, true);
  });
});
