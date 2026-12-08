// Tests for experimental geometry records (geometries.schema.json).
//
// Structural tests always run. Semantic tests use the authoritative geometry
// validation implementation in civita-schema and run when
// CIVITA_COMMON_SCHEMA_DIR names that checkout:
//
//   $env:CIVITA_COMMON_SCHEMA_DIR = "<path to civita-schema>"
//   node --test tests/geometries.test.mjs
//
// Identifiers and parameter values are synthetic. Standardized geometry
// entries come from tests/fixtures/synthetic_standard_geometry_library.json
// and describe no real standard.

import assert from "node:assert/strict";
import { existsSync, mkdtempSync, mkdirSync, readFileSync, rmSync, writeFileSync, copyFileSync } from "node:fs";
import { createRequire } from "node:module";
import { tmpdir } from "node:os";
import path from "node:path";
import { pathToFileURL } from "node:url";
import { describe, test } from "node:test";
import {
  geometrySchema,
  validateGeometryStructure,
  createGeometryValidator,
  GeometryDependencyError,
} from "../tools/validation/geometries.mjs";

const require = createRequire(import.meta.url);
const Ajv2020 = require("ajv/dist/2020").default;
const SYNTHETIC = JSON.parse(readFileSync(new URL("./fixtures/synthetic_standard_geometry_library.json", import.meta.url), "utf8"));
const COMMON = process.env.CIVITA_COMMON_SCHEMA_DIR;
const COMMON_GEOMETRY = COMMON && path.join(COMMON, "libraries", "geometry");
const COMMON_LIBRARY_DIR = COMMON_GEOMETRY && existsSync(COMMON_GEOMETRY) ? COMMON_GEOMETRY : COMMON;
const skipSemantic = COMMON ? false : "CIVITA_COMMON_SCHEMA_DIR is not set; semantic geometry tests need the civita-schema checkout";
const NEW = { context: "new_submission" };
const HISTORICAL = { context: "historical_dataset" };
const PREVIEW = { context: "draft_preview" };

const cylinder = {
  geometry_id: "GEO0001", source_id: "SRC0001",
  geometry_type_id: "GLOB-GEO0003", geometry_type_version: "1.0.0",
  parameters: { length: 200, diameter: 100 },
};
const standardCylinder = {
  geometry_id: "GEO0002", source_id: "SRC0001", standard_geometry: "GLOB-SGEO9101",
  geometry_type_id: "GLOB-GEO0003", geometry_type_version: "1.0.0",
  parameters: { diameter: 152.4, length: 304.8 },
};
const standardDogbone = {
  geometry_id: "GEO0003", source_id: "SRC0001", standard_geometry: "GLOB-SGEO9102",
  geometry_type_id: "GLOB-GEO0005", geometry_type_version: "1.0.0",
  parameters: {
    width: 112, dogbone_central_width: 52, dogbone_thickness: 24, transition_type: "curved_transition",
    length: 170, dogbone_central_length: 46, dogbone_head_length: 32,
  },
};
const deprecatedCylinder = change(standardCylinder, { standard_geometry: "GLOB-SGEO9103", parameters: { diameter: 101.6, length: 203.2 } });
const draftCylinder = change(standardCylinder, { standard_geometry: "GLOB-SGEO9104", parameters: { diameter: 312.42, length: 600 } });
function change(record, changes) { return { ...structuredClone(record), ...structuredClone(changes) }; }
const params = (record, changes) => change(record, { parameters: { ...record.parameters, ...changes } });
const drop = (record, name) => { const r = structuredClone(record); delete r.parameters[name]; return r; };

describe("geometries.schema.json structure", () => {
  test("conforms to Draft 2020-12", () => {
    const ajv = new Ajv2020({ strict: true, allowUnionTypes: true, keywords: ["metadata", "x-civita-geometry-library", "x-civita-standard-geometry-library"] });
    assert.equal(geometrySchema.$schema, "https://json-schema.org/draft/2020-12/schema");
    assert.equal(ajv.validateSchema(geometrySchema), true);
  });
  test("remains a draft specification at its pre-release version 1.0.0", () => {
    assert.equal(geometrySchema.metadata.version, "1.0.0");
    assert.equal(geometrySchema.metadata.status, "draft");
  });
  test("declares both common library dependencies", () => {
    assert.match(geometrySchema["x-civita-geometry-library"], /\/civita-schema\/.+\/geometry_library\.json$/);
    assert.match(geometrySchema["x-civita-standard-geometry-library"], /\/civita-schema\/.+\/standard_geometry_library\.json$/);
    assert.equal(geometrySchema["x-civita-standard-geometry-vocabulary"], undefined);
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
  test("a record with standard_geometry is valid", () => assert.equal(validateGeometryStructure(standardCylinder).valid, true));
  for (const bad of ["SGEO0001", "GLOB-SGEO1", "GLOB-GEO0003", "glob-sgeo0001", "", "other"]) {
    test(`malformed standard_geometry ${JSON.stringify(bad)} is rejected`, () => assert.equal(validateGeometryStructure(change(standardCylinder, { standard_geometry: bad })).valid, false));
  }
  test("non-string standard_geometry is rejected", () => assert.equal(validateGeometryStructure(change(standardCylinder, { standard_geometry: 9101 })).valid, false));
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
  let validateProduction;
  test("validators load from CIVITA_COMMON_SCHEMA_DIR", async () => {
    ({ validateGeometryRecord: validate } = await createGeometryValidator({ standardLibrary: SYNTHETIC, syntheticTestFixture: true }));
    ({ validateGeometryRecord: validateProduction } = await createGeometryValidator());
  });
  const codes = (record, options = NEW, v = () => validate) => v()(record, options).errors.map((e) => e.code);

  test("a validation context is required", () => {
    for (const options of [undefined, {}, { context: "development" }, { context: "preview" }]) assert.throws(() => validate(cylinder, options), TypeError);
  });
  test("existing valid generic records", () => {
    for (const options of [NEW, HISTORICAL, PREVIEW]) {
      for (const example of geometrySchema.examples) assert.deepEqual(validateProduction(example, options).errors, []);
      assert.deepEqual(validateProduction(cylinder, options).errors, []);
    }
  });
  test("invalid generic type identifier", () => assert.deepEqual(codes(change(cylinder, { geometry_type_id: "GLOB-GEO0999" })), ["unresolved_geometry_type"]));
  test("invalid generic version", () => assert.deepEqual(codes(change(cylinder, { geometry_type_version: "1.0.1" })), ["unresolved_geometry_type"]));
  test("missing generic parameter", () => assert.deepEqual(codes(drop(cylinder, "diameter")), ["missing_required_parameter"]));
  test("incorrect parameter type", () => assert.deepEqual(codes(params(cylinder, { diameter: "100" })), ["type_mismatch"]));
  test("invalid geometric constraint", () => {
    assert.deepEqual(codes(params(standardDogbone, { dogbone_central_width: 120 })), ["standard_parameter_mismatch", "constraint_violation", "derived_bound_violation"]);
  });
  test("valid standardized geometry keeps one complete parameters object", () => {
    const result = validate(standardCylinder, NEW);
    assert.deepEqual(result.errors, []);
    assert.deepEqual(result.standard_defined_parameters, ["diameter"]);
    assert.deepEqual(result.contributor_parameters, ["length"]);
  });
  test("invalid standardized identifier", () => assert.deepEqual(codes(change(standardCylinder, { standard_geometry: "GLOB-SGEO9999" })), ["unknown_standard_geometry"]));
  test("standardized identifiers do not resolve in the empty production library", () => {
    for (const options of [NEW, HISTORICAL]) assert.deepEqual(codes(standardCylinder, options, () => validateProduction), ["unknown_standard_geometry"]);
  });
  test("incompatible standardized and generic types", () => {
    const r = change(standardCylinder, { geometry_type_id: "GLOB-GEO0001", parameters: { diameter: 152.4, length: 400, thickness: 100, depth: 100 } });
    assert.deepEqual(codes(r), ["standard_geometry_type_mismatch", "unknown_parameter"]);
  });
  test("incompatible versions", () => assert.deepEqual(codes(change(standardCylinder, { geometry_type_version: "2.0.0" })), ["standard_geometry_version_mismatch", "unresolved_geometry_type"]));
  test("missing fixed nominal parameters", () => {
    assert.deepEqual(codes(drop(standardCylinder, "diameter")), ["missing_standard_parameter", "missing_required_parameter"]);
    assert.deepEqual(codes(drop(standardDogbone, "transition_type")), ["missing_standard_parameter"]);
  });
  test("modified standard-defined nominal parameters", () => {
    assert.deepEqual(codes(params(standardCylinder, { diameter: 152 })), ["standard_parameter_mismatch"]);
    assert.deepEqual(codes(params(standardDogbone, { transition_type: "linear_transition" })), ["standard_parameter_mismatch"]);
  });
  test("valid additional contributor-defined parameters", () => {
    const result = validate(standardDogbone, NEW);
    assert.deepEqual(result.errors, []);
    assert.deepEqual(result.contributor_parameters.sort(), ["dogbone_central_length", "dogbone_head_length", "length"]);
  });
  test("missing required contributor-defined parameters", () => assert.deepEqual(codes(drop(standardDogbone, "dogbone_head_length")), ["missing_required_parameter"]));
  test("unsupported extra parameters", () => {
    assert.deepEqual(codes(params(standardCylinder, { flange_width: 10 })), ["unknown_parameter"]);
    assert.deepEqual(codes(params(standardDogbone, { dogbone_transition_width: 30 })), ["derived_parameter_supplied"]);
  });
  test("released entries are accepted in every context", () => {
    for (const options of [NEW, HISTORICAL, PREVIEW]) assert.deepEqual(validate(standardCylinder, options).errors, []);
  });
  test("deprecated entries are rejected for new submissions", () => {
    assert.deepEqual(codes(deprecatedCylinder, NEW), ["deprecated_standard_geometry"]);
  });
  test("deprecated entries remain valid for historical datasets, with a warning", () => {
    const result = validate(deprecatedCylinder, HISTORICAL);
    assert.equal(result.valid, true);
    assert.deepEqual(result.warnings.map((w) => w.code), ["deprecated_standard_geometry"]);
    assert.deepEqual(codes(params(deprecatedCylinder, { diameter: 101.5 }), HISTORICAL), ["standard_parameter_mismatch"]);
  });
  test("draft entries cannot be referenced in new_submission or historical_dataset", () => {
    for (const options of [NEW, HISTORICAL]) assert.deepEqual(codes(draftCylinder, options), ["draft_standard_geometry"]);
  });
  test("draft_preview accepts draft entries and applies complete geometric validation", () => {
    const result = validate(draftCylinder, PREVIEW);
    assert.deepEqual(result.errors, []);
    assert.equal(result.context, "draft_preview");
    assert.deepEqual(codes(params(draftCylinder, { diameter: 312.4 }), PREVIEW), ["standard_parameter_mismatch"]);
    assert.deepEqual(codes(drop(draftCylinder, "length"), PREVIEW), ["missing_required_parameter"]);
  });
  test("draft_preview accepts deprecated entries with a warning", () => {
    const result = validate(deprecatedCylinder, PREVIEW);
    assert.equal(result.valid, true);
    assert.deepEqual(result.warnings.map((w) => w.code), ["deprecated_standard_geometry"]);
    assert.equal(result.warnings[0].replacement, "GLOB-SGEO9101");
  });
  test("lifecycle matrix for all status and context combinations", () => {
    const expected = {
      new_submission: { released: "accept", deprecated: "reject", draft: "reject" },
      historical_dataset: { released: "accept", deprecated: "warn", draft: "reject" },
      draft_preview: { released: "accept", deprecated: "warn", draft: "accept" },
    };
    const records = { released: standardCylinder, deprecated: deprecatedCylinder, draft: draftCylinder };
    for (const [context, row] of Object.entries(expected)) {
      for (const [status, outcome] of Object.entries(row)) {
        const result = validate(records[status], { context });
        assert.equal(result.valid, outcome !== "reject", `${status} in ${context}`);
        assert.equal(result.warnings.length, outcome === "warn" ? 1 : 0, `${status} in ${context}`);
      }
    }
  });
  test("structural errors are reported before semantic checks", () => {
    assert.deepEqual(codes(change(standardCylinder, { geometry_file_name: "dims.csv" })), ["schema"]);
  });
  test("numerical values are never modified", () => {
    for (const options of [NEW, HISTORICAL, PREVIEW]) {
      const record = Object.freeze(change(standardCylinder, { parameters: Object.freeze({ diameter: 152.40001, length: 304.8 }) }));
      const before = JSON.stringify(record);
      validate(record, options);
      assert.equal(JSON.stringify(record), before);
    }
  });
  test("an inconsistent Standardized Geometry Library is refused as incompatible", async () => {
    const bad = structuredClone(SYNTHETIC); bad.entries[0].nominal_parameters.diameter = -1;
    await assert.rejects(createGeometryValidator({ standardLibrary: bad, syntheticTestFixture: true }), (e) => e instanceof GeometryDependencyError && e.code === "dependency_incompatible" && /nominal_parameters\/diameter/.test(e.message));
  });
  test("synthetic test identifiers are refused as a production library", async () => {
    await assert.rejects(createGeometryValidator({ standardLibrary: SYNTHETIC }), (e) => e.code === "dependency_incompatible" && /outside the production range/.test(e.message));
  });
  test("a library for another record field is refused as incompatible", async () => {
    const bad = structuredClone(SYNTHETIC); bad.field_name = "standard_geometry_type";
    await assert.rejects(createGeometryValidator({ standardLibrary: bad, syntheticTestFixture: true }), (e) => e.code === "dependency_incompatible");
  });
});

describe("dependency errors", () => {
  test("a missing civita-schema location", async () => {
    await assert.rejects(createGeometryValidator({ commonSchemaDir: "" }), (e) => e instanceof GeometryDependencyError && e.code === "dependency_missing" && /CIVITA_COMMON_SCHEMA_DIR/.test(e.message));
  });
  test("a nonexistent civita-schema location", async () => {
    await assert.rejects(createGeometryValidator({ commonSchemaDir: path.join(tmpdir(), "civita-no-such-checkout-7f3a") }), (e) => e.code === "dependency_missing");
  });
  test("a checkout that has no Standardized Geometry Library", async (t) => {
    // Simulates an outdated checkout that still has the former standard_geometry_types.json.
    const dir = mkdtempSync(path.join(tmpdir(), "civita-outdated-schema-"));
    t.after(() => rmSync(dir, { recursive: true, force: true }));
    mkdirSync(path.join(dir, "scripts"));
    writeFileSync(path.join(dir, "scripts", "geometry_library_validation.mjs"), "export const unrelated = 1;\n");
    writeFileSync(path.join(dir, "geometry_library.json"), "{}");
    writeFileSync(path.join(dir, "standard_geometry_types.json"), "{}");
    await assert.rejects(createGeometryValidator({ commonSchemaDir: dir }), (e) => e.code === "dependency_outdated" && /standard_geometry_types\.json/.test(e.message));
  });
  test("a checkout whose implementation lacks the required exports", { skip: skipSemantic }, async (t) => {
    const dir = mkdtempSync(path.join(tmpdir(), "civita-outdated-schema-"));
    t.after(() => rmSync(dir, { recursive: true, force: true }));
    mkdirSync(path.join(dir, "scripts"));
    writeFileSync(path.join(dir, "scripts", "geometry_library_validation.mjs"), "export function validateGeometryRecordSemantics() {}\n");
    copyFileSync(path.join(COMMON_LIBRARY_DIR, "geometry_library.json"), path.join(dir, "geometry_library.json"));
    copyFileSync(path.join(COMMON_LIBRARY_DIR, "standard_geometry_library.json"), path.join(dir, "standard_geometry_library.json"));
    await assert.rejects(createGeometryValidator({ commonSchemaDir: dir }), (e) => e.code === "dependency_outdated" && /VALIDATION_CONTEXTS/.test(e.message));
  });
  test("a checkout without the draft_preview context is outdated", { skip: skipSemantic }, async (t) => {
    const dir = mkdtempSync(path.join(tmpdir(), "civita-outdated-schema-"));
    t.after(() => rmSync(dir, { recursive: true, force: true }));
    mkdirSync(path.join(dir, "scripts"));
    writeFileSync(path.join(dir, "scripts", "geometry_library_validation.mjs"), [
      "export function validateGeometryRecordSemantics() {}",
      "export function validateGeometryLibraries() { return { valid: true, errors: [] }; }",
      "export const VALIDATION_CONTEXTS = { NEW_SUBMISSION: 'new_submission', HISTORICAL_DATASET: 'historical_dataset' };",
      "export const IDENTIFIER_RANGES = {};",
    ].join("\n"));
    copyFileSync(path.join(COMMON_LIBRARY_DIR, "geometry_library.json"), path.join(dir, "geometry_library.json"));
    copyFileSync(path.join(COMMON_LIBRARY_DIR, "standard_geometry_library.json"), path.join(dir, "standard_geometry_library.json"));
    await assert.rejects(createGeometryValidator({ commonSchemaDir: dir }), (e) => e.code === "dependency_outdated" && /DRAFT_PREVIEW/.test(e.message));
  });
});

describe("shared library audit regressions", { skip: skipSemantic }, () => {
  for (const [name, citation] of [["missing", undefined], ["null", null], ["empty object", {}], ["empty string", { citation: "" }], ["whitespace", { citation: "   " }]]) {
    test(`rejects an injected standardized entry when its citation is ${name}`, async () => {
      const positive = await createGeometryValidator({ standardLibrary: SYNTHETIC, syntheticTestFixture: true });
      assert.equal(positive.validateGeometryRecord(standardCylinder, NEW).valid, true);

      const malformed = structuredClone(SYNTHETIC);
      const entry = malformed.entries.find(({ standard_geometry_id }) => standard_geometry_id === standardCylinder.standard_geometry);
      if (citation === undefined) delete entry.authoritative_reference;
      else entry.authoritative_reference = citation;
      await assert.rejects(createGeometryValidator({ standardLibrary: malformed, syntheticTestFixture: true }),
        (e) => e.code === "dependency_incompatible" && /authoritative_reference/.test(e.message));
    });
  }

  test("a numeric nominal parameter missing its original value and unit is rejected", async () => {
    const malformed = structuredClone(SYNTHETIC);
    delete malformed.entries[0].original_dimensions;
    await assert.rejects(createGeometryValidator({ standardLibrary: malformed, syntheticTestFixture: true }),
      (e) => e.code === "dependency_incompatible" && /requires its original value and unit/.test(e.message));
  });

  test("an injected generic library must pass the common structural checks", async () => {
    const library = JSON.parse(readFileSync(path.join(COMMON_LIBRARY_DIR, "geometry_library.json"), "utf8"));
    delete library.metadata;
    await assert.rejects(createGeometryValidator({ library }),
      (e) => e.code === "dependency_incompatible" && /metadata/.test(e.message));
  });

  test("the default on-disk dependency path also checks citations", async (t) => {
    const dir = mkdtempSync(path.join(tmpdir(), "civita-geometry-provenance-"));
    t.after(() => rmSync(dir, { recursive: true, force: true }));
    mkdirSync(path.join(dir, "scripts"));
    const libraryDir = path.join(dir, "libraries", "geometry");
    mkdirSync(libraryDir, { recursive: true });
    const sharedModule = pathToFileURL(path.join(COMMON, "scripts", "geometry_library_validation.mjs"));
    writeFileSync(path.join(dir, "scripts", "geometry_library_validation.mjs"), `export * from ${JSON.stringify(sharedModule.href)};\n`);
    copyFileSync(path.join(COMMON_LIBRARY_DIR, "geometry_library.json"), path.join(libraryDir, "geometry_library.json"));
    const catalog = JSON.parse(readFileSync(path.join(COMMON_LIBRARY_DIR, "standard_geometry_library.json"), "utf8"));
    const entry = { ...structuredClone(SYNTHETIC.entries[0]), standard_geometry_id: "GLOB-SGEO0001" };
    catalog.entries.push(entry);
    const file = path.join(libraryDir, "standard_geometry_library.json");
    writeFileSync(file, JSON.stringify(catalog));
    const validate = await createGeometryValidator({ commonSchemaDir: dir });
    assert.equal(validate.validateGeometryRecord(change(standardCylinder, { standard_geometry: "GLOB-SGEO0001" }), NEW).valid, true);
    delete entry.authoritative_reference;
    writeFileSync(file, JSON.stringify(catalog));
    await assert.rejects(createGeometryValidator({ commonSchemaDir: dir }),
      (e) => e.code === "dependency_incompatible" && /authoritative_reference/.test(e.message));
  });
});
