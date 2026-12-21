// Tests for experimental geometry records (geometries.schema.json).
//
// Structural tests always run. Semantic tests use the authoritative geometry
// validation implementation in civita-schema and run when
// CIVITA_COMMON_SCHEMA_DIR names that checkout:
//
//   $env:CIVITA_COMMON_SCHEMA_DIR = "<path to civita-schema>"
//   node --test tests/geometries.test.mjs
//
// Record identifiers are synthetic. Standard geometries are terms of the
// authoritative Geometry Standards vocabulary (CIVITA-ADR-EDB-0013).

import assert from "node:assert/strict";
import { existsSync, mkdtempSync, mkdirSync, readFileSync, rmSync, writeFileSync, copyFileSync } from "node:fs";
import { createRequire } from "node:module";
import { tmpdir } from "node:os";
import path from "node:path";
import { describe, test } from "node:test";
import {
  geometrySchema,
  validateGeometryStructure,
  createGeometryValidator,
  GeometryDependencyError,
} from "../tools/validation/geometries.mjs";

const require = createRequire(import.meta.url);
const Ajv2020 = require("ajv/dist/2020").default;
const COMMON = process.env.CIVITA_COMMON_SCHEMA_DIR;
const COMMON_LIBRARY_DIR = COMMON && path.join(COMMON, "libraries", "geometry");
const skipSemantic = COMMON ? false : "CIVITA_COMMON_SCHEMA_DIR is not set; semantic geometry tests need the civita-schema checkout";

const cylinder = {
  geometry_id: "GEO0001", source_id: "SRC0001",
  geometry_type_id: "GLOB-GEO0003", geometry_type_version: "1.0.0",
  parameters: { length: 200, diameter: 100 },
};
// The illustrative record of the approval brief.
const typeI = {
  geometry_id: "GEO0002", source_id: "SRC0001", standard_geometry: "aashto_pci_type_i",
  geometry_type_id: "GLOB-GEO0008", geometry_type_version: "1.0.0",
  parameters: {
    length: 10000, depth: 711.2, web_thickness: 152.4, top_flange_width: 304.8, top_flange_thickness: 101.6,
    bottom_flange_width: 406.4, bottom_flange_thickness: 127, top_transition_height: 76.2, bottom_transition_height: 127,
  },
};
const typeV = {
  ...structuredClone(typeI), standard_geometry: "aashto_pci_type_v",
  parameters: {
    length: 30000, depth: 1600.2, web_thickness: 203.2, top_flange_width: 1066.8, top_flange_thickness: 127,
    bottom_flange_width: 711.2, bottom_flange_thickness: 203.2, top_transition_height: 118.035, bottom_transition_height: 254,
  },
};
const { standard_geometry: _omit, ...genericTypeI } = typeI;
function change(record, changes) { return { ...structuredClone(record), ...structuredClone(changes) }; }
const params = (record, changes) => change(record, { parameters: { ...record.parameters, ...changes } });
const drop = (record, name) => { const r = structuredClone(record); delete r.parameters[name]; return r; };

describe("geometries.schema.json structure", () => {
  test("conforms to Draft 2020-12", () => {
    const ajv = new Ajv2020({ strict: true, allowUnionTypes: true, keywords: ["metadata", "x-civita-geometry-library", "x-civita-geometry-standards"] });
    assert.equal(geometrySchema.$schema, "https://json-schema.org/draft/2020-12/schema");
    assert.equal(ajv.validateSchema(geometrySchema), true);
  });
  test("remains a draft specification at its pre-release version 1.0.0", () => {
    assert.equal(geometrySchema.metadata.version, "1.0.0");
    assert.equal(geometrySchema.metadata.status, "draft");
  });
  test("declares the Geometry Library and Geometry Standards vocabulary dependencies", () => {
    assert.match(geometrySchema["x-civita-geometry-library"], /\/civita-schema\/.+\/geometry_library\.json$/);
    assert.match(geometrySchema["x-civita-geometry-standards"], /\/civita-schema\/.+\/libraries\/geometry\/geometry_standards\.json$/);
    assert.equal(geometrySchema["x-civita-standard-geometry-library"], undefined);
    assert.doesNotMatch(JSON.stringify(geometrySchema), /GLOB-SGEO|Standardized Geometry Library|standard_geometry_library/);
  });
  test("preserves the existing fields and adds only the optional standard_geometry", () => {
    assert.deepEqual(Object.keys(geometrySchema.properties).sort(),
      ["geometry_id", "geometry_type_id", "geometry_type_version", "notes", "parameters", "source_id", "standard_geometry"]);
    assert.deepEqual(geometrySchema.required, ["geometry_id", "source_id", "geometry_type_id", "geometry_type_version", "parameters"]);
    assert.equal(geometrySchema.additionalProperties, false);
  });
  for (const [i, example] of geometrySchema.examples.entries()) {
    test(`schema example ${i + 1} is structurally valid`, () => assert.deepEqual(validateGeometryStructure(example).errors, []));
  }
  test("a generic record without standard_geometry is valid", () => assert.equal(validateGeometryStructure(cylinder).valid, true));
  test("a record with a standard_geometry term is valid", () => assert.equal(validateGeometryStructure(typeI).valid, true));
  for (const bad of ["GLOB-SGEO0001", "GLOB-SGEO9101", "SGEO0001", "GLOB-GEO0008", "AASHTO_PCI_TYPE_I", "aashto-pci-type-i", "aashto pci type i", "aashto__pci", "_aashto", "1aashto", ""]) {
    test(`malformed standard_geometry ${JSON.stringify(bad)} is rejected`, () => assert.equal(validateGeometryStructure(change(typeI, { standard_geometry: bad })).valid, false));
  }
  test("non-string standard_geometry is rejected", () => assert.equal(validateGeometryStructure(change(typeI, { standard_geometry: 9101 })).valid, false));
  for (const field of ["specimen_geometry_file_name", "geometry_file_name", "specimen_geometry_type", "standard_parameters", "contributor_parameters", "geometry_library_revision"]) {
    test(`acquisition-specific, split, or unapproved field ${field} is rejected`, () => assert.equal(validateGeometryStructure(change(cylinder, { [field]: "x" })).valid, false));
  }
  for (const field of ["geometry_id", "source_id", "geometry_type_id", "geometry_type_version", "parameters"]) {
    test(`missing ${field} is rejected`, () => { const r = structuredClone(cylinder); delete r[field]; assert.equal(validateGeometryStructure(r).valid, false); });
  }
  test("parameter values other than numbers or strings are rejected", () => {
    for (const value of [null, true, [1], { value: 1 }]) assert.equal(validateGeometryStructure(params(cylinder, { length: value })).valid, false);
  });
});

describe("geometry records: semantic validation through civita-schema", { skip: skipSemantic }, () => {
  let validate;
  let compose;
  test("validators load from CIVITA_COMMON_SCHEMA_DIR", async () => {
    ({ validateGeometryRecord: validate, composeStandardGeometry: compose } = await createGeometryValidator());
  });
  const codes = (record) => validate(record).errors.map((e) => e.code);

  test("existing valid generic records", () => {
    for (const example of geometrySchema.examples) assert.deepEqual(validate(example).errors, []);
    assert.deepEqual(validate(cylinder).errors, []);
    assert.deepEqual(validate(genericTypeI).errors, []);
  });
  test("invalid generic type identifier", () => assert.deepEqual(codes(change(cylinder, { geometry_type_id: "GLOB-GEO0999" })), ["unresolved_geometry_type"]));
  test("invalid generic version", () => assert.deepEqual(codes(change(cylinder, { geometry_type_version: "1.0.1" })), ["unresolved_geometry_type"]));
  test("missing generic parameter", () => assert.deepEqual(codes(drop(cylinder, "diameter")), ["missing_required_parameter"]));
  test("incorrect parameter type", () => assert.deepEqual(codes(params(cylinder, { diameter: "100" })), ["type_mismatch"]));
  test("invalid geometric constraint in a generic record", () => {
    assert.deepEqual(codes(params(genericTypeI, { web_thickness: 304.8 })), ["constraint_violation"]);
  });
  test("the illustrative standard record is valid and keeps one complete parameters object", () => {
    const result = validate(typeI);
    assert.deepEqual(result.errors, []);
    assert.deepEqual(result.contributor_parameters, ["length"]);
    assert.equal(result.standard_defined_parameters.length, 8);
  });
  test("an approximate standard record is valid with the vocabulary value", () => assert.deepEqual(validate(typeV).errors, []));
  test("every term composes a valid record from length alone", () => {
    for (const term of ["aashto_pci_type_i", "aashto_pci_type_ii", "aashto_pci_type_iii", "aashto_pci_type_iv", "aashto_pci_type_v", "aashto_pci_type_vi", "aashto_pci_bt_54", "aashto_pci_bt_63", "aashto_pci_bt_72"]) {
      const composed = compose(term, { length: 12000 });
      assert.equal(composed.valid, true, term);
      assert.deepEqual(validate({ geometry_id: "GEO0009", source_id: "SRC0001", ...composed.record_fields }).errors, [], term);
    }
  });
  test("composition rejects overrides of standard-defined values", () => {
    assert.deepEqual(compose("aashto_pci_type_i", { length: 1, depth: 700 }).errors.map((e) => e.code), ["standard_parameter_override"]);
  });
  test("composition validates contributor values like the record validator (GS-AUDIT-01)", () => {
    const cases = [[10000, []], [0, ["bound_violation"]], [-1, ["bound_violation"]], ["10000", ["type_mismatch"]],
      [null, ["type_mismatch"]], [Infinity, ["nonfinite_number"]], [NaN, ["nonfinite_number"]]];
    for (const [length, expected] of cases) {
      const composed = compose("aashto_pci_type_i", { length });
      assert.deepEqual(composed.errors.map((e) => e.code), expected, String(length));
      assert.equal(composed.valid, expected.length === 0, String(length));
      assert.equal(validate({ geometry_id: "GEO0009", source_id: "SRC0001", ...composed.record_fields }).valid, composed.valid, String(length));
    }
    assert.deepEqual(compose("aashto_pci_type_v", {}).errors.map((e) => e.code), ["missing_contributor_parameter"]);
    assert.deepEqual(compose("aashto_pci_type_v", { length: 1, deck_width: 2 }).errors.map((e) => e.code), ["unexpected_parameter"]);
    assert.deepEqual(compose("aashto_pci_type_v", { length: 1, top_transition_height: 118.035 }).errors.map((e) => e.code), ["standard_parameter_override"]);
    assert.deepEqual(compose("aashto_pci_type_vii", { length: 1 }).errors.map((e) => e.code), ["unknown_geometry_standard"]);
  });
  test("an unknown term is rejected", () => {
    assert.deepEqual(codes(change(typeI, { standard_geometry: "aashto_pci_type_vii" })), ["unknown_geometry_standard"]);
    assert.deepEqual(codes(change(typeI, { standard_geometry: "other" })), ["unknown_geometry_standard"]);
  });
  test("a retired GLOB-SGEO identifier is rejected structurally", () => assert.deepEqual(codes(change(typeI, { standard_geometry: "GLOB-SGEO0001" })), ["schema"]));
  test("incompatible standard and generic types", () => {
    const result = codes(change(typeI, { geometry_type_id: "GLOB-GEO0003", parameters: { length: 200, diameter: 100 } }));
    assert.equal(result[0], "standard_geometry_type_mismatch");
    assert.ok(result.includes("missing_standard_parameter"));
  });
  test("incompatible versions", () => assert.deepEqual(codes(change(typeI, { geometry_type_version: "2.0.0" })), ["standard_geometry_version_mismatch", "unresolved_geometry_type"]));
  test("missing length", () => assert.deepEqual(codes(drop(typeI, "length")), ["missing_required_parameter"]));
  test("missing standard-defined parameter", () => assert.deepEqual(codes(drop(typeI, "depth")), ["missing_standard_parameter", "missing_required_parameter"]));
  test("wrong standard dimensions are rejected", () => {
    assert.deepEqual(codes(params(typeI, { depth: 711 })), ["standard_parameter_override"]);
    assert.deepEqual(codes(params(typeI, { web_thickness: "152.4" })), ["standard_parameter_override", "type_mismatch"]);
  });
  test("approximation-derived dimensions other than the vocabulary value are rejected", () => {
    for (const value of [101.6, 118.03529411764706, 118.04]) assert.deepEqual(codes(params(typeV, { top_transition_height: value })), ["standard_parameter_override"], String(value));
  });
  test("supplied derived parameters are rejected", () => {
    assert.deepEqual(codes(params(typeI, { clear_web_height: 279.4 })), ["derived_parameter_supplied"]);
    assert.deepEqual(codes(params(typeI, { cross_sectional_area: 178064.16 })), ["derived_parameter_supplied"]);
  });
  test("unsupported extra parameters are rejected", () => assert.deepEqual(codes(params(typeI, { deck_width: 2000 })), ["unknown_parameter"]));
  test("generic fallback: a modified section is valid without a standard claim", () => {
    assert.deepEqual(validate(params(genericTypeI, { depth: 762 })).errors, []);
    assert.deepEqual(codes(params(typeI, { depth: 762 })), ["standard_parameter_override"]);
  });
  test("structural errors are reported before semantic checks", () => {
    assert.deepEqual(codes(change(typeI, { geometry_file_name: "dims.csv" })), ["schema"]);
  });
  test("numerical values are never modified", () => {
    const record = Object.freeze(change(typeV, { parameters: Object.freeze({ ...typeV.parameters, top_transition_height: 118.0353 }) }));
    const before = JSON.stringify(record);
    validate(record);
    assert.equal(JSON.stringify(record), before);
  });
  test("an inconsistent vocabulary is refused as incompatible", async () => {
    const standards = JSON.parse(readFileSync(path.join(COMMON_LIBRARY_DIR, "geometry_standards.json"), "utf8"));
    standards.entries.aashto_pci_type_v.standard_parameters.top_transition_height.value = 118.04;
    await assert.rejects(createGeometryValidator({ standards }), (e) => e instanceof GeometryDependencyError && e.code === "dependency_incompatible" && /value_mismatch|differs from/.test(e.message));
  });
  test("an injected generic library must pass the common structural checks", async () => {
    const library = JSON.parse(readFileSync(path.join(COMMON_LIBRARY_DIR, "geometry_library.json"), "utf8"));
    delete library.metadata;
    await assert.rejects(createGeometryValidator({ library }), (e) => e.code === "dependency_incompatible" && /metadata/.test(e.message));
  });
});

describe("dependency errors", () => {
  test("a missing civita-schema location", async () => {
    await assert.rejects(createGeometryValidator({ commonSchemaDir: "" }), (e) => e instanceof GeometryDependencyError && e.code === "dependency_missing" && /CIVITA_COMMON_SCHEMA_DIR/.test(e.message));
  });
  test("a nonexistent civita-schema location", async () => {
    await assert.rejects(createGeometryValidator({ commonSchemaDir: path.join(tmpdir(), "civita-no-such-checkout-7f3a") }), (e) => e.code === "dependency_missing");
  });
  test("a checkout that still has the retired Standardized Geometry Library is outdated", async (t) => {
    const dir = mkdtempSync(path.join(tmpdir(), "civita-outdated-schema-"));
    t.after(() => rmSync(dir, { recursive: true, force: true }));
    mkdirSync(path.join(dir, "scripts"));
    mkdirSync(path.join(dir, "libraries", "geometry"), { recursive: true });
    writeFileSync(path.join(dir, "scripts", "geometry_library_validation.mjs"), "export const unrelated = 1;\n");
    writeFileSync(path.join(dir, "libraries", "geometry", "geometry_library.json"), "{}");
    writeFileSync(path.join(dir, "libraries", "geometry", "standard_geometry_library.json"), "{}");
    await assert.rejects(createGeometryValidator({ commonSchemaDir: dir }), (e) => e.code === "dependency_outdated" && /retired Standardized Geometry Library/.test(e.message));
  });
  test("a checkout whose implementation lacks the required exports", { skip: skipSemantic }, async (t) => {
    const dir = mkdtempSync(path.join(tmpdir(), "civita-outdated-schema-"));
    t.after(() => rmSync(dir, { recursive: true, force: true }));
    mkdirSync(path.join(dir, "scripts"));
    mkdirSync(path.join(dir, "libraries", "geometry"), { recursive: true });
    writeFileSync(path.join(dir, "scripts", "geometry_library_validation.mjs"), "export const unrelated = 1;\n");
    writeFileSync(path.join(dir, "scripts", "geometry_standards_validation.mjs"), "export function validateGeometryRecordSemantics() {}\n");
    for (const file of ["geometry_library.json", "geometry_standards.json"]) copyFileSync(path.join(COMMON_LIBRARY_DIR, file), path.join(dir, "libraries", "geometry", file));
    await assert.rejects(createGeometryValidator({ commonSchemaDir: dir }), (e) => e.code === "dependency_outdated" && /validateGeometryResources/.test(e.message));
  });
});
