import assert from "node:assert/strict";
import { execFileSync } from "node:child_process";
import { createHash } from "node:crypto";
import { mkdirSync, mkdtempSync, readFileSync, readdirSync, rmSync, symlinkSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import test from "node:test";
import {
  BOUNDARY_INTERFACE_TYPE_DEFINITION_POINTER, BoundaryInterfacesResourceError, CANONICAL_IDENTIFIER, OPTIONAL_ENTRY_KEYS,
  AUTHORIZED_COMPANION_DIRECTORIES, REQUIRED_ENTRY_KEYS, authoritativeCompanionFiles, boundaryInterfaceTypeSemanticValidators,
  companionReferenceIssue,
  buildBoundaryInterfacesValidationSchema, checkBoundaryInterfacesResources, createBoundaryInterfacesAjv,
  createBoundaryInterfacesValidator, loadAuthoritativeBoundaryInterfacesResources,
} from "../tools/validation/boundary_interfaces.mjs";
import { CANONICAL_IDENTIFIER as TESTS_CANONICAL_IDENTIFIER } from "../tools/validation/tests.mjs";

const root = new URL("../", import.meta.url);
const read = (file) => JSON.parse(readFileSync(new URL(file, root), "utf8"));
const source = read("boundary_interfaces.schema.json");
const vocabulary = read("concrete-experimental-database-vocab/boundary_interface_types.json");
const fixture = read("tests/fixtures/synthetic_boundary_interfaces_resources.json");
const generated = JSON.parse(execFileSync(process.execPath, ["build_boundary_interfaces_schema.mjs"], { cwd: root }));

const COMMON = ["boundary_interface_id", "source_id", "test_id", "boundary_interface_type", "parameters", "supporting_files", "notes"];
const REQUIRED = ["boundary_interface_id", "source_id", "test_id", "boundary_interface_type"];
const PILOTS = ["platen", "roller", "bearing_pad", "moisture_sealing"];
const UNAPPROVED_PILOTS = PILOTS.filter((pilot) => pilot !== "platen");
// In-memory companion files and figure integrity register of the synthetic fixture (BI-F13 convention).
const inMemoryCompanionFiles = (files = fixture.companion_files, integrity = fixture.figure_integrity) => ({
  read: (path) => (Object.hasOwn(files, path) ? { bytes: Buffer.from(files[path]) } : { error: `companion file ${path} does not exist` }),
  integrity: () => structuredClone(integrity),
});
const companionFiles = inMemoryCompanionFiles();

// Builds synthetic resources from the authoritative common schema and the isolated fixture.
function syntheticResources(mutate = () => {}) {
  const schema = structuredClone(source);
  schema.$defs.boundary_interface_types.$defs = structuredClone(fixture.boundary_interface_type_definitions);
  schema.$defs.shared = { $defs: structuredClone(fixture.shared_definitions) };
  const resources = {
    schema,
    boundaryInterfaceTypes: structuredClone(fixture.boundary_interface_types),
    semanticValidators: {
      synthetic_alpha: (record) => {
        const { synthetic_width_mm: width, synthetic_offset_mm: offset } = record.parameters;
        return offset !== undefined && offset >= width / 2
          ? { errors: [{ code: "synthetic_offset_too_large", path: "/parameters/synthetic_offset_mm", message: "Synthetic offset must be smaller than half the width." }] }
          : { errors: [], warnings: [] };
      },
      synthetic_beta: null,
      synthetic_gamma: (record) => ({
        warnings: (record.parameters?.synthetic_thickness_mm ?? 0) > 100
          ? [{ code: "synthetic_thick_layer", path: "/parameters/synthetic_thickness_mm", message: "Synthetic warning." }] : [],
      }),
    },
  };
  mutate(resources);
  return resources;
}
const synthetic = (mutate) => createBoundaryInterfacesValidator({ ...syntheticResources(mutate), syntheticTestFixture: true, companionFiles });
const issuesOf = (mutate) => checkBoundaryInterfacesResources(syntheticResources(mutate), { syntheticTestFixture: true, companionFiles });
const { validateBoundaryInterfaceRecord: validate } = synthetic();

const base = { boundary_interface_id: "BIN0001", source_id: "SRC0001", test_id: "TST0001", boundary_interface_type: "synthetic_beta" };
const alpha = { ...base, boundary_interface_type: "synthetic_alpha", parameters: { synthetic_width_mm: 150 } };
const gamma = { ...base, boundary_interface_type: "synthetic_gamma" };
const full = {
  ...alpha,
  parameters: { synthetic_width_mm: 150, synthetic_offset_mm: 20, synthetic_shape: "shape_b", synthetic_radius_mm: 12.5 },
  supporting_files: ["interface_photo.jpg", "interface_drawing.pdf"],
  notes: " Original: steel loading plate ",
};
const codes = (result) => result.errors.map(({ code }) => code);
const accepts = (record, validator = validate) => {
  const before = structuredClone(record);
  const result = validator(record);
  assert.deepEqual(result.errors, [], JSON.stringify(record));
  assert.equal(result.valid, true);
  assert.deepEqual(record, before);
  return result;
};
const rejects = (record, code, validator = validate) => {
  const before = structuredClone(record);
  const result = validator(record);
  assert.equal(result.valid, false, JSON.stringify(record));
  if (code) assert.ok(codes(result).includes(code), `${code} not in ${codes(result)}`);
  assert.deepEqual(record, before);
  return result;
};
const without = (record, ...keys) => {
  const copy = structuredClone(record);
  for (const key of keys) delete copy[key];
  return copy;
};

// 10.1 Authoritative resource integrity

test("closed draft schema with exactly the seven approved common properties", () => {
  assert.deepEqual(source.metadata, {
    id: "civita.experimental.boundary_interfaces", title: source.title, description: source.description,
    type: "record_schema", version: "1.0.0", status: "draft",
    repository: "https://github.com/civita-network/civita-experimental-database-schema",
  });
  assert.equal(source.$schema, "https://json-schema.org/draft/2020-12/schema");
  assert.equal(source.$id, "https://civita.network/schemas/experimental/boundary_interfaces.schema.json");
  assert.deepEqual(Object.keys(source.properties), COMMON);
  assert.deepEqual(source.required, REQUIRED);
  assert.equal(source.additionalProperties, false);
  assert.equal(source.properties.boundary_interface_id.pattern, "^BIN[0-9]{4}$");
  assert.equal(source.properties.source_id.pattern, "^SRC[0-9]{4}$");
  assert.equal(source.properties.test_id.pattern, "^TST[0-9]{4}$");
  for (const schema of [source, generated]) for (const property of Object.values(schema.properties)) {
    assert.equal(property.default, undefined);
  }
});

test("BI-01 approved scientific definition is the schema description", () => {
  const definition = "A Boundary Interface represents a physical interface through which interactions between an experimental "
    + "specimen and its external environment are established, controlled, or restricted during testing. It may involve a distinct "
    + "physical component, a surrounding medium, or a treated or exposed specimen surface. Its interface function does not provide measurements.";
  assert.ok(source.description.startsWith(definition));
  assert.ok(source.metadata.description.startsWith(definition));
});

test("source and generated schemas conform to the Draft 2020-12 metaschema", () => {
  const ajv = createBoundaryInterfacesAjv();
  assert.ok(ajv.validateSchema(source), ajv.errorsText(ajv.errors));
  assert.ok(ajv.validateSchema(generated), ajv.errorsText(ajv.errors));
  assert.ok(ajv.validateSchema(synthetic().validationSchema), ajv.errorsText(ajv.errors));
  assert.equal(JSON.stringify(generated).includes("x-civita-"), false);
  assert.equal(generated.metadata, undefined);
});

test("the common record introduces no unapproved common properties", () => {
  for (const key of ["specimen_id", "geometry_id", "coordinate_system", "position", "orientation", "geometry", "location",
    "physical_phenomena", "measurement_device_id", "loading_id", "boundary_interface_type_version", "status", "version"]) {
    assert.equal(Object.hasOwn(source.properties, key), false, key);
  }
});

test("hierarchy agrees with the schema and records the BI-01 definition", () => {
  const document = read("database_hierarchy.json");
  const h = document.database_hierarchy;
  assert.equal(Object.keys(h).length, 14);
  const entity = h.boundary_interfaces;
  assert.equal(entity.identifier, "boundary_interface_id");
  assert.equal(entity.format, "BIN0001");
  assert.equal(entity.parent, "tests");
  assert.equal(entity.relationship, "many_to_one");
  assert.equal(entity.children, undefined);
  assert.ok(source.required.includes(h.tests.identifier));
  assert.ok(h.tests.children.includes("boundary_interfaces"));
  assert.ok(h.literature_sources.children.includes("boundary_interfaces"));
  assert.equal(document.source_association.applies_to, "all_entities");
  assert.equal(document.source_association.submission_scope, "single_source");
  assert.ok(entity.description.startsWith(source.description.split(" Only scientifically approved")[0]));
  // EDB-LIB-07: no direct interface, device or loading history relationships.
  assert.equal(h.loading_histories.parent, "tests");
  assert.equal(h.measurement_devices.parent, "tests");
  for (const key of ["measurement_device_id", "loading_id"]) assert.equal(Object.hasOwn(source.properties, key), false);
});

test("vocabulary metadata, naming and schema reference", () => {
  assert.deepEqual(vocabulary.metadata, {
    id: "civita.experimental.boundary_interface_types", title: "CIVITA Boundary Interface Types",
    description: vocabulary.metadata.description, type: "vocabulary", version: "1.0.0", status: "draft",
    repository: "https://github.com/civita-network/civita-experimental-database-schema",
  });
  assert.equal(vocabulary.vocabulary_name, "boundary_interface_types");
  assert.equal(vocabulary.field_name, "boundary_interface_type");
  assert.equal(vocabulary.naming_convention, "lowercase_underscore_separated");
  assert.equal(source.properties.boundary_interface_type["x-civita-vocabulary"],
    "concrete-experimental-database-vocab/boundary_interface_types.json");
  assert.deepEqual(REQUIRED_ENTRY_KEYS, ["term", "definition", "scope", "limitations", "aliases", "schema"]);
  assert.deepEqual(OPTIONAL_ENTRY_KEYS, ["documentation", "illustrations"]);
});

test("authoritative resources are consistent, admit exactly the approved platen and contain no synthetic definitions (BI-T07)", () => {
  const resources = loadAuthoritativeBoundaryInterfacesResources();
  assert.deepEqual(checkBoundaryInterfacesResources(resources), []);
  assert.deepEqual(resources.boundaryInterfaceTypes.entries.map(({ term }) => term), ["platen"]);
  assert.deepEqual(Object.keys(source.$defs.boundary_interface_types.$defs), ["platen"]);
  assert.equal(source.$defs.shared, undefined);
  // PL-D10: no platen-specific intrinsic semantic validator; the registry entry is null.
  assert.deepEqual(boundaryInterfaceTypeSemanticValidators, { platen: null });
  assert.ok(Object.isFrozen(boundaryInterfaceTypeSemanticValidators));
  // The source schema still fails closed; only the generated schema resolves the approved vocabulary.
  assert.deepEqual(source.properties.boundary_interface_type.not, {});
  assert.equal(source.properties.boundary_interface_type.enum, undefined);
  assert.equal(generated.properties.boundary_interface_type.not, undefined);
  assert.deepEqual(generated.properties.boundary_interface_type.enum, ["platen"]);
  const production = createBoundaryInterfacesValidator();
  assert.deepEqual(production.admissibleBoundaryInterfaceTypes, ["platen"]);
  assert.equal(production.validateBoundaryInterfaceRecord({ ...base, boundary_interface_type: "platen", parameters: { normal_direction: "+z" } }).valid, true);
  for (const boundary_interface_type of [...UNAPPROVED_PILOTS, "synthetic_alpha", "synthetic_beta", "unknown", "other", "generic",
    "pad_support", "roller_support", "pin_support", "fixed_support", "sealed", "insulated", "Platen", "platens", "loading_platen", "plate"]) {
    const result = production.validateBoundaryInterfaceRecord({ ...base, boundary_interface_type });
    assert.equal(result.valid, false);
    assert.equal(result.errors[0].code, "boundary_interface_type_not_approved");
  }
  for (const file of ["boundary_interfaces.schema.json", "concrete-experimental-database-vocab/boundary_interface_types.json",
    "build_boundary_interfaces_schema.mjs"]) {
    const text = readFileSync(new URL(file, root), "utf8");
    assert.equal(/synthetic/i.test(text), false, file);
    for (const pilot of UNAPPROVED_PILOTS) assert.equal(text.includes(`"${pilot}"`), false, `${pilot} in ${file}`);
  }
});

test("the generated schema has no empty enum and dispatches exactly the approved platen", () => {
  assert.equal(JSON.stringify(generated).includes("\"enum\":[]"), false);
  assert.deepEqual(generated.allOf, [{
    if: { required: ["boundary_interface_type"], properties: { boundary_interface_type: { const: "platen" } } },
    then: { $ref: "#/$defs/boundary_interface_types/$defs/platen" },
  }]);
  const validateGenerated = createBoundaryInterfacesAjv().compile(generated);
  for (const boundary_interface_type of ["anything", ...UNAPPROVED_PILOTS]) {
    assert.equal(validateGenerated({ ...base, boundary_interface_type }), false);
  }
  assert.equal(validateGenerated({ ...base, boundary_interface_type: "platen" }), false, "parameters with normal_direction are required");
  assert.equal(validateGenerated({ ...base, boundary_interface_type: "platen", parameters: { normal_direction: "-x" } }), true);
});

test("generic validators reading the source schema alone reject every record", () => {
  const ajv = createBoundaryInterfacesAjv();
  const validateSource = ajv.compile(source);
  assert.equal(validateSource(base), false);
  assert.equal(validateSource({ ...base, boundary_interface_type: "platen" }), false);
});

test("synthetic resources are refused outside isolated fixtures and vice versa", () => {
  const resources = syntheticResources();
  assert.throws(() => createBoundaryInterfacesValidator(resources), BoundaryInterfacesResourceError);
  assert.throws(() => buildBoundaryInterfacesValidationSchema(resources, { companionFiles }), BoundaryInterfacesResourceError);
  assert.throws(() => createBoundaryInterfacesValidator({ syntheticTestFixture: true }), TypeError);
  assert.throws(() => createBoundaryInterfacesValidator({ ...loadAuthoritativeBoundaryInterfacesResources(), semanticValidators: {},
    syntheticTestFixture: true }), BoundaryInterfacesResourceError);
  assert.equal(fixture.metadata.synthetic, true);
  assert.equal(fixture.boundary_interface_types.metadata.synthetic, true);
  assert.deepEqual(issuesOf(), []);
  // Synthetic terms are refused in authoritative resources even without the metadata flag.
  const unflagged = syntheticResources((r) => { delete r.boundaryInterfaceTypes.metadata.synthetic; });
  assert.ok(checkBoundaryInterfacesResources(unflagged, { companionFiles })
    .some(({ path, message }) => path.endsWith("/term") && message.includes("synthetic terms are not admissible")));
  // Fixture terms must be identifiable as synthetic.
  assert.ok(issuesOf((r) => { defsRename(r, "synthetic_beta", "beta_interface"); })
    .some(({ message }) => message.includes("synthetic fixture terms must start with")));
});

test("vocabulary entries and type definitions must agree", () => {
  const defs = (r) => r.schema.$defs.boundary_interface_types.$defs;
  // Entry without definition, definition without entry.
  assert.throws(() => synthetic((r) => { delete defs(r).synthetic_beta; }), BoundaryInterfacesResourceError);
  assert.ok(issuesOf((r) => { delete defs(r).synthetic_beta; }).some(({ message }) => message.includes("has no boundary interface type definition")));
  assert.ok(issuesOf((r) => { defs(r).synthetic_delta = structuredClone(defs(r).synthetic_beta); })
    .some(({ message }) => message.includes("is not an approved")));
  assert.ok(issuesOf((r) => { r.boundaryInterfaceTypes.entries.pop(); }).length > 0);
});

test("invalid or unresolved type-definition references are rejected", () => {
  const entry = (r) => r.boundaryInterfaceTypes.entries[1];
  for (const schema of [
    "boundary_interfaces.schema.json#/$defs/boundary_interface_types/$defs/synthetic_alpha",
    "boundary_interfaces.schema.json#/$defs/boundary_interface_types/$defs/synthetic_delta",
    "tests.schema.json#/$defs/test_types/$defs/synthetic_beta",
    "#/$defs/boundary_interface_types/$defs/synthetic_beta",
    "https://civita.network/schemas/experimental/boundary_interfaces.schema.json#/$defs/boundary_interface_types/$defs/synthetic_beta",
    "", null]) {
    assert.ok(issuesOf((r) => { entry(r).schema = schema; }).some(({ path }) => path.endsWith("/schema")), String(schema));
  }
  assert.ok(issuesOf((r) => { r.schema.properties.boundary_interface_type["x-civita-vocabulary"] = "concrete-experimental-database-vocab/test_types.json"; }).length > 0);
  assert.equal(BOUNDARY_INTERFACE_TYPE_DEFINITION_POINTER, "#/$defs/boundary_interface_types/$defs/");
});

test("incomplete definitions are refused and approved zero-parameter definitions are distinguished", () => {
  const defs = (r) => r.schema.$defs.boundary_interface_types.$defs;
  assert.equal(fixture.boundary_interface_type_definitions.synthetic_beta.properties.parameters, false);
  const incomplete = issuesOf((r) => { delete defs(r).synthetic_beta.properties.parameters; });
  assert.ok(incomplete.some(({ message }) => message.includes("incomplete")));
  assert.ok(issuesOf((r) => { delete defs(r).synthetic_beta.properties; }).length > 0);
  assert.ok(issuesOf((r) => { defs(r).synthetic_beta.properties.parameters = true; }).length > 0);
  assert.ok(issuesOf((r) => { defs(r).synthetic_beta.properties.parameters = {}; }).length > 0);
  assert.ok(issuesOf((r) => { defs(r).synthetic_beta.properties.parameters = { type: "object", additionalProperties: false, properties: {} }; }).length > 0);
});

test("definition completeness and closure checks", () => {
  const defs = (r) => r.schema.$defs.boundary_interface_types.$defs;
  const params = (r) => defs(r).synthetic_alpha.properties.parameters;
  const cases = [
    (r) => { params(r).additionalProperties = true; },
    (r) => { delete params(r).additionalProperties; },
    (r) => { params(r).type = "array"; },
    (r) => { params(r).properties = {}; },
    (r) => { delete params(r).properties.synthetic_width_mm["x-civita-unit"]; },
    (r) => { delete params(r).properties.synthetic_width_mm.description; },
    (r) => { params(r).properties["Synthetic Width"] = { type: "string", description: "x" }; },
    (r) => { params(r).properties.synthetic_extra = "number"; },
    (r) => { params(r).required = ["undefined_parameter"]; },
    (r) => { delete defs(r).synthetic_alpha.required; },
    (r) => { defs(r).synthetic_beta.required = ["parameters"]; },
    (r) => { defs(r).synthetic_gamma.required = ["parameters"]; },
    (r) => { defs(r).synthetic_beta.properties.notes = { type: "string" }; },
    (r) => { defs(r).synthetic_beta.properties.test_standard = false; },
    (r) => { defs(r).synthetic_beta.additionalProperties = true; },
    (r) => { defs(r).synthetic_beta.status = "approved"; },
    (r) => { defs(r).synthetic_beta.version = "1.0.0"; },
    (r) => { defs(r).synthetic_beta.type = "string"; },
    (r) => { delete defs(r).synthetic_beta.description; },
    (r) => { defs(r).synthetic_gamma.properties.parameters.properties.synthetic_thickness_mm.$ref = "#/$defs/shared/$defs/absent"; },
    (r) => { r.schema.$defs.boundary_interface_types.$defs = []; },
  ];
  assert.deepEqual(issuesOf(), []);
  cases.forEach((mutate, index) => assert.ok(issuesOf(mutate).length > 0, `case ${index}`));
});

test("vocabulary structure checks", () => {
  const terms = (r) => r.boundaryInterfaceTypes.entries;
  const cases = [
    (r) => { r.boundaryInterfaceTypes.metadata.version = ""; },
    (r) => { r.boundaryInterfaceTypes.metadata.type = "record_schema"; },
    (r) => { delete r.boundaryInterfaceTypes.metadata.synthetic; },
    (r) => { r.boundaryInterfaceTypes.vocabulary_name = "devices_and_supports"; },
    (r) => { r.boundaryInterfaceTypes.field_name = "device_type"; },
    (r) => { r.boundaryInterfaceTypes.naming_convention = "free_text"; },
    (r) => { r.boundaryInterfaceTypes.entries = {}; },
    (r) => { terms(r)[1] = "synthetic_beta"; },
    (r) => { terms(r)[1].definition = ""; },
    (r) => { terms(r)[1].definition = " padded "; },
    (r) => { delete terms(r)[1].scope; },
    (r) => { terms(r)[1].limitations = 1; },
    (r) => { delete terms(r)[1].aliases; },
    (r) => { terms(r)[1].status = "approved"; },
    (r) => { terms(r)[1].version = "1.0.0"; },
    (r) => { terms(r)[1].parameters = {}; },
    (r) => { terms(r)[1].parameter_schema_status = "pending"; },
  ];
  cases.forEach((mutate, index) => assert.ok(issuesOf(mutate).length > 0, `case ${index}`));
});

// BI-F13 (CIVITA-ADR-EDB-0018, Option B): repository-root-relative companion references restricted to authorized
// directories, with integrity verification and no parent-directory traversal.
const DOC = "concrete-experimental-database-vocab/boundary_interface_types/synthetic_alpha/synthetic_alpha.md";
const SVG = "boundary-interface-figures/generated/synthetic_alpha.svg";
const PDF = "boundary-interface-figures/generated/synthetic_alpha.pdf";
const issuesWith = (mutate, { files = fixture.companion_files, integrity = fixture.figure_integrity } = {}) =>
  checkBoundaryInterfacesResources(syntheticResources(mutate),
    { syntheticTestFixture: true, companionFiles: inMemoryCompanionFiles(files, integrity) });
const reports = (issues, pattern, label) => assert.ok(issues.some(({ message }) => pattern.test(message)),
  `${label}: ${pattern} not in ${JSON.stringify(issues)}`);

test("companion documentation and illustration references (BI-F13)", () => {
  const entry = (r) => r.boundaryInterfaceTypes.entries[0];
  assert.deepEqual(issuesOf(), []);
  // Optional: entries without companions, or with only one kind, are complete (BI-F02).
  assert.deepEqual(issuesOf((r) => { delete entry(r).documentation; delete entry(r).illustrations; }), []);
  assert.deepEqual(issuesOf((r) => { delete entry(r).illustrations; }), []);
  assert.deepEqual(issuesOf((r) => { delete entry(r).documentation; }), []);
  const documentation = [
    [[], /nonempty array/], ["x", /nonempty array/], [[DOC, DOC], /distinct/],
    [["concrete-experimental-database-vocab/boundary_interface_types/synthetic_alpha/absent.md"], /does not exist/],
    [["synthetic-docs/synthetic_alpha.md"], /authorized directory concrete-experimental-database-vocab\/boundary_interface_types\//],
    [["../concrete-experimental-database-vocab/boundary_interface_types/synthetic_alpha/synthetic_alpha.md"], /parent directory/],
    [["concrete-experimental-database-vocab/boundary_interface_types/synthetic_alpha/../synthetic_alpha/synthetic_alpha.md"], /parent directory/],
    [["/etc/passwd"], /absolute path/], [["C:/civita/synthetic_alpha.md"], /absolute path|URL/],
    [["https://example.org/synthetic_alpha.md"], /URL/], [["file:///etc/passwd"], /URL/], [["//example.org/x.md"], /URL/],
    [[DOC.replaceAll("/", "\\")], /separator/], [[DOC.replace("synthetic_alpha/", "synthetic_alpha//")], /empty or \. segments/],
    [[DOC.replace("synthetic_alpha/", "synthetic_alpha/./")], /empty or \. segments/], [[`${DOC}/`], /empty or \. segments/],
    [[DOC.replace("synthetic_alpha.md", "synthetic alpha.md")], /printable ASCII/], [[DOC.replace("synthetic_alpha.md", "s%2e%2e.md")], /segments/],
    [["concrete-experimental-database-vocab/boundary_interface_types/synthetic_beta/synthetic_alpha.md"], /companion directory of its canonical identifier/],
    [["concrete-experimental-database-vocab/units_types.json"], /authorized directory/],
    [["boundary-interface-figures/README.md"], /authorized directory/],
    [[DOC.replace(".md", ".pdf")], /Markdown file/], [[DOC.replace("synthetic_alpha.md", "sub/synthetic_alpha.md")], /Markdown file/],
    [["Concrete-experimental-database-vocab/boundary_interface_types/synthetic_alpha/synthetic_alpha.md"], /authorized directory/],
  ];
  documentation.forEach(([value, pattern], index) => reports(issuesOf((r) => { entry(r).documentation = value; }), pattern, `documentation ${index}`));
  const illustrations = [
    [(r) => { entry(r).illustrations = []; }, /nonempty array/],
    [(r) => { entry(r).illustrations = [SVG]; }, /exactly file and caption/],
    [(r) => { entry(r).illustrations[0].caption = ""; }, /nonempty string/],
    [(r) => { delete entry(r).illustrations[0].caption; }, /exactly file and caption/],
    [(r) => { entry(r).illustrations[0].width = 10; }, /exactly file and caption/],
    [(r) => { entry(r).illustrations.push(structuredClone(entry(r).illustrations[0])); }, /repeats illustration/],
    [(r) => { entry(r).illustrations[0].file = "synthetic-figures/synthetic_alpha.svg"; }, /authorized directory boundary-interface-figures\/generated\//],
    [(r) => { entry(r).illustrations[0].file = `../${SVG}`; }, /parent directory/],
    [(r) => { entry(r).illustrations[0].file = `/${SVG}`; }, /absolute path/],
    [(r) => { entry(r).illustrations[0].file = `https://raw.githubusercontent.com/civita-network/civita-experimental-database-schema/main/${SVG}`; }, /URL/],
    [(r) => { entry(r).illustrations[0].file = PDF; }, /SVG format/],
    [(r) => { entry(r).illustrations[0].file = "boundary-interface-figures/tikz/synthetic_alpha.tex"; }, /authorized directory/],
    [(r) => { entry(r).illustrations[0].file = "boundary-interface-figures/generated/synthetic_beta.svg"; }, /file name is the canonical identifier/],
    [(r) => { entry(r).illustrations[0].file = "boundary-interface-figures/generated/Synthetic_alpha.svg"; }, /canonical identifier/],
    [(r) => { entry(r).illustrations[0].file = SVG.replace("generated/", "generated/./"); }, /empty or \. segments/],
  ];
  illustrations.forEach(([mutate, pattern], index) => reports(issuesOf(mutate), pattern, `illustration ${index}`));
});

test("illustration references require an adopted, integrity-consistent illustration (BI-F13)", () => {
  const record = (edit) => { const integrity = structuredClone(fixture.figure_integrity); edit(integrity.illustrations.synthetic_alpha, integrity); return integrity; };
  const without = (path) => Object.fromEntries(Object.entries(fixture.companion_files).filter(([key]) => key !== path));
  const cases = [
    [{ integrity: record((r) => { r.status = "candidate_pending_adoption"; }) }, /not been canonically adopted/],
    [{ integrity: record((r, all) => { delete all.illustrations.synthetic_alpha; }) }, /no illustration record for synthetic_alpha/],
    [{ integrity: { error: "is unavailable for the test" } }, /integrity\.json is unavailable for the test/],
    [{ integrity: record((r) => { r.svg_sha256 = "0".repeat(64); }) }, /synthetic_alpha\.svg: checksum mismatch/],
    [{ integrity: record((r) => { r.pdf_sha256 = "0".repeat(64); }) }, /synthetic_alpha\.pdf: checksum mismatch/],
    [{ integrity: record((r) => { r.source_sha256 = "0".repeat(64); }) }, /synthetic_alpha\.tex: checksum mismatch/],
    [{ integrity: record((r) => { r.svg = "boundary-interface-figures/generated/other.svg"; }) }, /synthetic_alpha\.svg must be boundary-interface-figures\/generated\/synthetic_alpha\.svg/],
    [{ integrity: record((r) => { r.pdf = "boundary-interface-figures/other.pdf"; }) }, /synthetic_alpha\.pdf must be/],
    [{ files: without(SVG) }, /does not exist/],
    [{ files: without(PDF) }, /synthetic_alpha\.pdf: companion file .* does not exist/],
    [{ files: without("boundary-interface-figures/tikz/synthetic_alpha.tex") }, /synthetic_alpha\.tex: companion file .* does not exist/],
    [{ files: { ...fixture.companion_files, [SVG]: "<svg>modified</svg>" } }, /checksum mismatch/],
  ];
  // Wrong formats with self-consistent checksums.
  const forged = (path, text) => {
    const files = { ...fixture.companion_files, [path]: text };
    const integrity = record((r) => { r[path === SVG ? "svg_sha256" : "pdf_sha256"] = createHash("sha256").update(text).digest("hex"); });
    return { files, integrity };
  };
  cases.push([forged(SVG, "PNG not an svg"), /is not an SVG document/], [forged(PDF, "not a pdf"), /is not a PDF document/]);
  cases.forEach(([options, pattern], index) => reports(issuesWith(undefined, options), pattern, `integrity ${index}`));
  // Entries without illustrations need no integrity record.
  assert.deepEqual(issuesWith((r) => { delete r.boundaryInterfaceTypes.entries[0].illustrations; }, { integrity: { illustrations: {} } }), []);
});

test("companion reference convention is explicit and specific to Boundary Interface Types (BI-F13)", () => {
  assert.deepEqual(AUTHORIZED_COMPANION_DIRECTORIES, {
    documentation: "concrete-experimental-database-vocab/boundary_interface_types",
    illustrations: "boundary-interface-figures/generated",
  });
  assert.ok(Object.isFrozen(AUTHORIZED_COMPANION_DIRECTORIES));
  assert.equal(companionReferenceIssue("documentation", "platen", "concrete-experimental-database-vocab/boundary_interface_types/platen/platen.md"), null);
  assert.equal(companionReferenceIssue("illustrations", "platen", "boundary-interface-figures/generated/platen.svg"), null);
  assert.match(companionReferenceIssue("illustrations", "platen", "boundary-interface-figures/generated/platen.pdf"), /SVG/);
  // The production vocabulary uses the convention.
  const [platen] = vocabulary.entries;
  assert.deepEqual(platen.documentation, ["concrete-experimental-database-vocab/boundary_interface_types/platen/platen.md"]);
  assert.deepEqual(platen.illustrations.map(({ file }) => file), ["boundary-interface-figures/generated/platen.svg"]);
});

test("authoritative companion resolution is contained, rejects symbolic links and reads only authorized directories (BI-F13)", () => {
  const authoritative = authoritativeCompanionFiles();
  assert.ok(authoritative.read("concrete-experimental-database-vocab/boundary_interface_types/platen/platen.md").bytes.length > 0);
  assert.ok(authoritative.read("boundary-interface-figures/generated/platen.svg").bytes.length > 0);
  assert.equal(authoritative.integrity().illustrations.platen.status, "adopted");
  for (const outside of ["README.md", "concrete-experimental-database-vocab/units_types.json", "tests/fixtures/synthetic_boundary_interfaces_resources.json"]) {
    assert.match(authoritative.read(outside).error, /outside the authorized companion directories/);
  }
  assert.match(authoritative.read("concrete-experimental-database-vocab/boundary_interface_types/platen/absent.md").error, /does not exist/);
  assert.match(authoritative.read("concrete-experimental-database-vocab/boundary_interface_types/platen").error, /not a regular file/);
  // Isolated temporary repository: symbolic-link escapes of files and directories.
  const temporary = mkdtempSync(join(tmpdir(), "civita-bi-f13-"));
  try {
    const documents = join(temporary, "concrete-experimental-database-vocab", "boundary_interface_types");
    mkdirSync(join(documents, "real_term"), { recursive: true });
    writeFileSync(join(documents, "real_term", "real_term.md"), "SYNTHETIC\n");
    const outside = join(temporary, "outside");
    mkdirSync(outside);
    writeFileSync(join(outside, "secret.md"), "outside\n");
    symlinkSync(join(outside, "secret.md"), join(documents, "real_term", "linked.md"));
    symlinkSync(outside, join(documents, "linked_term"));
    symlinkSync(join(documents, "real_term", "real_term.md"), join(documents, "real_term", "inside_link.md"));
    const files = authoritativeCompanionFiles({ root: temporary });
    assert.equal(files.read("concrete-experimental-database-vocab/boundary_interface_types/real_term/real_term.md").bytes.toString(), "SYNTHETIC\n");
    assert.match(files.read("concrete-experimental-database-vocab/boundary_interface_types/real_term/linked.md").error, /symbolic link/);
    assert.match(files.read("concrete-experimental-database-vocab/boundary_interface_types/linked_term/secret.md").error, /symbolic link/);
    assert.match(files.read("concrete-experimental-database-vocab/boundary_interface_types/real_term/inside_link.md").error, /symbolic link/);
    assert.match(files.integrity().error, /does not exist/);
  } finally {
    rmSync(temporary, { recursive: true, force: true });
  }
});

// 10.2 Common record validation

test("valid minimal and fully populated records are accepted and preserved", () => {
  const minimal = accepts(base);
  assert.deepEqual(Object.keys(minimal).sort(), ["errors", "missing_information", "valid", "warnings"]);
  accepts(alpha);
  const result = accepts(full);
  assert.deepEqual(result.warnings, []);
  assert.deepEqual(result.missing_information, []);
});

for (const key of REQUIRED) test(`requires ${key}`, () => {
  rejects(without(full, key), key === "boundary_interface_type" ? "schema_required" : "schema_required");
  rejects({ ...full, [key]: null });
  rejects({ ...full, [key]: 1 });
});

for (const [key, prefix] of [["boundary_interface_id", "BIN"], ["source_id", "SRC"], ["test_id", "TST"]]) test(`identifier pattern ${key}`, () => {
  accepts({ ...base, [key]: `${prefix}0000` });
  accepts({ ...base, [key]: `${prefix}9999` });
  for (const value of [`${prefix}001`, `${prefix}00001`, `${prefix.toLowerCase()}0001`, `XYZ0001`, ` ${prefix}0001`, `${prefix}0001 `,
    `${prefix}000a`, `${prefix}-0001`, `${prefix}０００１`, "", 1, [], {}]) {
    rejects({ ...base, [key]: value }, typeof value === "string" ? "schema_pattern" : "schema_type");
  }
});

test("identifier prefixes of other entities are rejected", () => {
  rejects({ ...base, boundary_interface_id: "DEV0001" }, "schema_pattern");
  rejects({ ...base, boundary_interface_id: "BND0001" }, "schema_pattern");
  rejects({ ...base, test_id: "SPC0001" }, "schema_pattern");
  rejects({ ...base, source_id: "TST0001" }, "schema_pattern");
});

test("rejects unauthorized common and legacy properties", () => {
  for (const key of ["specimen_id", "geometry_id", "coordinate_system", "position", "orientation", "location", "extent",
    "physical_phenomena", "interaction_type", "measurement_device_id", "loading_id", "data_id", "device_id", "device_type",
    "support_type", "thermal_boundary_condition", "hygral_boundary_condition", "boundary_interface_type_version", "status",
    "version", "name", "Notes", "supporting_file", "extra"]) {
    rejects({ ...base, [key]: "value" }, "schema_additionalProperties");
  }
});

test("rejects non-object records", () => {
  for (const record of [null, undefined, [], "BIN0001", 1, true]) {
    const result = validate(record);
    assert.equal(result.valid, false);
    assert.ok(result.errors.length > 0);
  }
});

test("unknown and noncanonical type identifiers are rejected without normalization", () => {
  for (const boundary_interface_type of ["synthetic_delta", "SYNTHETIC_BETA", "Synthetic_beta", " synthetic_beta", "synthetic_beta ",
    "synthetic-beta", "synthetic beta", "other", "unknown", ...PILOTS]) {
    const record = { ...base, boundary_interface_type };
    const result = rejects(record, "boundary_interface_type_not_approved");
    assert.equal(codes(result).includes("boundary_interface_type_alias"), false);
    assert.equal(record.boundary_interface_type, boundary_interface_type);
    // The specific error is not duplicated by the generic structural one.
    assert.equal(result.errors.filter(({ path }) => path === "/boundary_interface_type").length, 1);
  }
  rejects({ ...base, boundary_interface_type: "" });
  rejects({ ...base, boundary_interface_type: 1 }, "schema_type");
});

test("type-dependent parameter admissibility: required, optional and forbidden parameters", () => {
  accepts(alpha);
  accepts({ ...alpha, parameters: { synthetic_width_mm: 1000, synthetic_offset_mm: 0, synthetic_shape: "shape_a" } });
  rejects(without(alpha, "parameters"), "schema_required");
  rejects({ ...alpha, parameters: { synthetic_offset_mm: 1 } }, "schema_required");
  rejects({ ...alpha, parameters: { synthetic_width_mm: 150, arbitrary_parameter: 1 } }, "schema_additionalProperties");
  // A parameter of another type is not admissible.
  rejects({ ...alpha, parameters: { synthetic_width_mm: 150, synthetic_thickness_mm: 2 } }, "schema_additionalProperties");
  rejects({ ...gamma, parameters: { synthetic_width_mm: 150 } }, "schema_additionalProperties");
});

test("parameters are omitted or nonempty", () => {
  assert.equal(source.properties.parameters.minProperties, 1);
  assert.equal(generated.properties.parameters.minProperties, 1);
  for (const boundary_interface_type of ["synthetic_alpha", "synthetic_beta", "synthetic_gamma"]) {
    rejects({ ...base, boundary_interface_type, parameters: {} }, "schema_minProperties");
  }
  for (const parameters of [null, [], "x", 1]) rejects({ ...alpha, parameters }, "schema_type");
});

test("approved zero-parameter synthetic definitions prohibit parameters", () => {
  accepts(base);
  for (const parameters of [{}, { synthetic_width_mm: 150 }, { anything: 1 }]) rejects({ ...base, parameters });
});

test("optional-only definitions and shared subschemas", () => {
  accepts(gamma);
  accepts({ ...gamma, parameters: { synthetic_thickness_mm: 2.5 } });
  accepts({ ...gamma, parameters: { synthetic_coverage_percent: 100 } });
  rejects({ ...gamma, parameters: { synthetic_thickness_mm: 0 } }, "schema_exclusiveMinimum");
  rejects({ ...gamma, parameters: { synthetic_thickness_mm: "2" } }, "schema_type");
});

test("numerical ranges, categorical values and type-specific conditional requirements", () => {
  for (const synthetic_width_mm of [0.001, 1, 999.5, 1000]) accepts({ ...alpha, parameters: { synthetic_width_mm } });
  for (const synthetic_width_mm of [0, -1, 1000.01, "150", null, true, Number.NaN, Number.POSITIVE_INFINITY]) {
    rejects({ ...alpha, parameters: { synthetic_width_mm } });
  }
  for (const synthetic_coverage_percent of [-0.1, 100.1]) rejects({ ...gamma, parameters: { synthetic_coverage_percent } });
  rejects({ ...alpha, parameters: { synthetic_width_mm: 150, synthetic_shape: "shape_c" } }, "schema_enum");
  rejects({ ...alpha, parameters: { synthetic_width_mm: 150, synthetic_shape: "Shape_A" } }, "schema_enum");
  // Conditional: shape_b requires a radius; shape_a and an unreported shape prohibit it.
  accepts({ ...alpha, parameters: { synthetic_width_mm: 150, synthetic_shape: "shape_b", synthetic_radius_mm: 5 } });
  rejects({ ...alpha, parameters: { synthetic_width_mm: 150, synthetic_shape: "shape_b" } }, "schema_required");
  rejects({ ...alpha, parameters: { synthetic_width_mm: 150, synthetic_shape: "shape_a", synthetic_radius_mm: 5 } }, "schema_not");
  rejects({ ...alpha, parameters: { synthetic_width_mm: 150, synthetic_radius_mm: 5 } }, "schema_not");
});

test("supporting files: optional nonempty arrays of distinct nonempty strings", () => {
  accepts({ ...base, supporting_files: ["a.pdf"] });
  accepts({ ...base, supporting_files: ["photos/interface 1.jpg", "drawing.dwg", "a.PDF"] });
  for (const supporting_files of [[], [""], ["a.pdf", "a.pdf"], "a.pdf", [1], [null], null, {}]) {
    rejects({ ...base, supporting_files });
  }
  rejects({ ...base, supporting_files: ["a.pdf", "a.pdf"] }, "schema_uniqueItems");
  rejects({ ...base, supporting_files: [] }, "schema_minItems");
});

test("notes are optional strings preserved verbatim", () => {
  for (const notes of ["", " leading and trailing ", "Original: Teflon sheets with grease"]) {
    const record = { ...base, notes };
    accepts(record);
    assert.equal(record.notes, notes);
  }
  for (const notes of [null, 1, [], {}]) rejects({ ...base, notes }, "schema_type");
});

test("submitted input values are preserved and never imputed", () => {
  const record = structuredClone(full);
  const before = structuredClone(record);
  validate(record);
  assert.deepEqual(record, before);
  const partial = structuredClone(alpha);
  accepts(partial);
  assert.deepEqual(Object.keys(partial.parameters), ["synthetic_width_mm"]);
  const invalid = { ...alpha, parameters: { synthetic_width_mm: "150 " } };
  rejects(invalid);
  assert.equal(invalid.parameters.synthetic_width_mm, "150 ");
  assert.equal(Object.isFrozen(record), false);
});

test("validation results are deterministic", () => {
  for (const record of [base, full, { ...alpha, parameters: { synthetic_width_mm: -1, arbitrary: 1 } }, { ...base, extra: 1, test_id: "x" }]) {
    assert.deepEqual(validate(record), validate(structuredClone(record)));
    assert.deepEqual(synthetic().validateBoundaryInterfaceRecord(record), validate(record));
  }
  assert.deepEqual(synthetic().validationSchema, synthetic().validationSchema);
});

test("generated synthetic schema dispatches each approved type to its definition", () => {
  const { validationSchema } = synthetic();
  assert.deepEqual(validationSchema.properties.boundary_interface_type.enum, ["synthetic_alpha", "synthetic_beta", "synthetic_gamma"]);
  assert.equal(validationSchema.properties.boundary_interface_type.not, undefined);
  assert.deepEqual(validationSchema.allOf.map(({ then }) => then.$ref),
    ["synthetic_alpha", "synthetic_beta", "synthetic_gamma"].map((term) => BOUNDARY_INTERFACE_TYPE_DEFINITION_POINTER + term));
  assert.equal(JSON.stringify(validationSchema).includes("x-civita-"), false);
});

// 10.3 Alias validation (BI-12, reusing TST-05/05a and TST-20)

test("alias syntax reuses the authoritative canonical identifier rule", () => {
  assert.equal(CANONICAL_IDENTIFIER, TESTS_CANONICAL_IDENTIFIER);
  assert.equal(CANONICAL_IDENTIFIER.source, "^[a-z][a-z0-9]*(?:_[a-z0-9]+)*$");
});

test("canonical identifiers are unique and follow the naming convention", () => {
  const terms = (r) => r.boundaryInterfaceTypes.entries;
  assert.ok(issuesOf((r) => {
    terms(r)[1].term = "synthetic_alpha";
    terms(r)[1].schema = terms(r)[0].schema;
  }).some(({ message }) => message.includes("duplicates canonical identifier")));
  for (const term of ["Synthetic_beta", "synthetic-beta", "synthetic beta", "synthetic__beta", "synthetic_beta_", " synthetic_beta", "", 1]) {
    assert.ok(issuesOf((r) => { terms(r)[1].term = term; }).length > 0, String(term));
  }
  // The Tests-specific _test suffix restriction is not imported into Boundary Interfaces.
  assert.deepEqual(issuesOf((r) => {
    defsRename(r, "synthetic_beta", "synthetic_beta_test");
  }), []);
});

function defsRename(r, from, to) {
  const defs = r.schema.$defs.boundary_interface_types.$defs;
  defs[to] = defs[from];
  delete defs[from];
  const entry = r.boundaryInterfaceTypes.entries.find(({ term }) => term === from);
  entry.term = to;
  entry.schema = `boundary_interfaces.schema.json${BOUNDARY_INTERFACE_TYPE_DEFINITION_POINTER}${to}`;
  r.semanticValidators[to] = r.semanticValidators[from];
  delete r.semanticValidators[from];
}

test("aliases require exactly alias and a Boolean ambiguity flag", () => {
  const aliases = (r) => r.boundaryInterfaceTypes.entries[0].aliases;
  assert.ok(issuesOf((r) => { delete aliases(r)[1].ambiguous; }).length > 0);
  assert.ok(issuesOf((r) => { aliases(r)[1].ambiguous = "false"; }).length > 0);
  assert.ok(issuesOf((r) => { aliases(r)[1].ambiguous = null; }).length > 0);
  assert.ok(issuesOf((r) => { aliases(r)[1].ambiguous = 0; }).length > 0);
  assert.ok(issuesOf((r) => { aliases(r)[1].note = "x"; }).length > 0);
  assert.ok(issuesOf((r) => { aliases(r)[1] = "synthetic_alpha_term"; }).length > 0);
  assert.ok(issuesOf((r) => { r.boundaryInterfaceTypes.entries[0].aliases = {}; }).length > 0);
  assert.deepEqual(issuesOf((r) => { r.boundaryInterfaceTypes.entries[0].aliases = []; }).filter(({ path }) => path.includes("entries/0")), []);
});

const aliasIssues = (alias, entry = 0) => issuesOf((r) => { r.boundaryInterfaceTypes.entries[entry].aliases.push({ alias, ambiguous: false }); });

test("aliases conforming to the canonical identifier syntax are accepted", () => {
  for (const alias of ["synthetic_steel_plate", "synthetic_loading_block", "synthetic3_layer", "synthetic_mode_2", "synthetic_historical_test"]) {
    assert.ok(CANONICAL_IDENTIFIER.test(alias), alias);
    assert.deepEqual(aliasIssues(alias), [], alias);
  }
  for (const { aliases } of fixture.boundary_interface_types.entries) for (const { alias } of aliases) assert.ok(CANONICAL_IDENTIFIER.test(alias), alias);
});

test("nonconforming aliases are rejected, not normalized", () => {
  for (const alias of ["Synthetic_Steel_Plate", "SYNTHETIC_STEEL_PLATE", "synthetic steel plate", "synthetic-steel-plate",
    "synthetic_steel_plate ", " synthetic_steel_plate", "synthetic__steel_plate", "_synthetic_steel_plate", "synthetic_steel_plate_",
    "3_synthetic_plate", "synthetic.steel", "synthetic/steel", "synthetic_stéel", "synthetic\tsteel", "synthetic_steel\n", "", 1, null]) {
    const issues = aliasIssues(alias);
    assert.ok(issues.some(({ path, message }) => path.endsWith("/alias") && message.includes("canonical identifier syntax")),
      `${JSON.stringify(alias)}: ${JSON.stringify(issues)}`);
  }
});

test("duplicate aliases within a definition are prohibited, compared literally", () => {
  assert.ok(aliasIssues("synthetic_alpha_term").some(({ message }) => message.includes("repeats alias")));
  // A case variant is rejected for its syntax, not equated with the existing alias.
  const variant = aliasIssues("Synthetic_Alpha_Term");
  assert.equal(variant.length, 1);
  assert.match(variant[0].message, /canonical identifier syntax/);
});

test("aliases must not coincide with any canonical identifier", () => {
  for (const [alias, entry] of [["synthetic_alpha", 0], ["synthetic_alpha", 2], ["synthetic_beta", 0]]) {
    assert.ok(issuesOf((r) => { r.boundaryInterfaceTypes.entries[entry].aliases.push({ alias, ambiguous: true }); })
      .some(({ message }) => message.includes("coincides with canonical identifier")), `${alias} in ${entry}`);
  }
});

test("shared aliases must be ambiguous in every occurrence", () => {
  assert.ok(issuesOf((r) => { r.boundaryInterfaceTypes.entries[1].aliases[0].ambiguous = false; }).length > 0);
  assert.ok(issuesOf((r) => { r.boundaryInterfaceTypes.entries[0].aliases[0].ambiguous = false; }).length > 0);
  assert.ok(issuesOf((r) => { r.boundaryInterfaceTypes.entries[2].aliases.push({ alias: "synthetic_alpha_term", ambiguous: true }); }).length > 0);
  assert.deepEqual(issuesOf((r) => {
    r.boundaryInterfaceTypes.entries[2].aliases.push({ alias: "synthetic_alpha_term", ambiguous: true });
    r.boundaryInterfaceTypes.entries[0].aliases[1].ambiguous = true;
  }), []);
});

test("an alias may be ambiguous with only one implemented canonical type", () => {
  const entry = fixture.boundary_interface_types.entries.find(({ term }) => term === "synthetic_gamma");
  assert.deepEqual(entry.aliases, [{ alias: "synthetic_lonely_ambiguous_term", ambiguous: true }]);
  assert.deepEqual(issuesOf(), []);
});

test("aliases are not admissible canonical record values", () => {
  for (const [alias, owners] of [["synthetic_alpha_term", "synthetic_alpha"], ["synthetic_shared_term", "synthetic_alpha, synthetic_beta"],
    ["synthetic_lonely_ambiguous_term", "synthetic_gamma"]]) {
    const result = rejects({ ...base, boundary_interface_type: alias }, "boundary_interface_type_alias");
    assert.ok(result.errors[0].message.includes(owners));
    assert.equal(result.errors.filter(({ path }) => path === "/boundary_interface_type").length, 1);
  }
});

test("nonconforming record values are not resolved to aliases or canonical identifiers", () => {
  for (const boundary_interface_type of ["Synthetic_Alpha_Term", "synthetic alpha term", "synthetic-alpha-term", "synthetic_alpha_term ",
    "SYNTHETIC_SHARED_TERM"]) {
    const record = { ...base, boundary_interface_type };
    const result = rejects(record, "boundary_interface_type_not_approved");
    assert.equal(codes(result).includes("boundary_interface_type_alias"), false, boundary_interface_type);
    assert.equal(record.boundary_interface_type, boundary_interface_type);
  }
});

// 10.4 Intrinsic semantic validation (synthetic)

test("type-specific semantic validation dispatch", () => {
  rejects({ ...alpha, parameters: { synthetic_width_mm: 100, synthetic_offset_mm: 50 } }, "synthetic_offset_too_large");
  accepts({ ...alpha, parameters: { synthetic_width_mm: 100, synthetic_offset_mm: 49.9 } });
  const warned = accepts({ ...gamma, parameters: { synthetic_thickness_mm: 120 } });
  assert.deepEqual(warned.warnings.map(({ code }) => code), ["synthetic_thick_layer"]);
  // Semantic validators do not run for structurally invalid records.
  const structural = rejects({ ...alpha, parameters: { synthetic_width_mm: 100, synthetic_offset_mm: 50, extra: 1 } });
  assert.equal(codes(structural).includes("synthetic_offset_too_large"), false);
});

test("semantic validators receive a frozen copy and cannot modify the record", () => {
  let received;
  const { validateBoundaryInterfaceRecord } = synthetic((r) => {
    r.semanticValidators.synthetic_beta = (record) => {
      received = record;
      assert.throws(() => { record.notes = "changed"; }, TypeError);
      return { errors: [] };
    };
  });
  const record = structuredClone({ ...base, supporting_files: ["a.pdf"] });
  validateBoundaryInterfaceRecord(record);
  assert.ok(Object.isFrozen(received));
  assert.ok(Object.isFrozen(received.supporting_files));
  assert.notEqual(received, record);
  assert.equal(Object.isFrozen(record), false);
  assert.equal(record.notes, undefined);
});

test("semantic validator registry must match the approved types exactly", () => {
  assert.throws(() => synthetic((r) => { delete r.semanticValidators.synthetic_beta; }), BoundaryInterfacesResourceError);
  assert.throws(() => synthetic((r) => { r.semanticValidators.synthetic_delta = null; }), BoundaryInterfacesResourceError);
  assert.throws(() => synthetic((r) => { r.semanticValidators.synthetic_beta = "none"; }), BoundaryInterfacesResourceError);
  assert.throws(() => synthetic((r) => { r.semanticValidators = null; }), BoundaryInterfacesResourceError);
  assert.throws(() => synthetic((r) => { r.semanticValidators = []; }), BoundaryInterfacesResourceError);
  const malformed = synthetic((r) => { r.semanticValidators.synthetic_beta = () => ({ errors: [{ code: "x" }] }); });
  assert.throws(() => malformed.validateBoundaryInterfaceRecord(base), BoundaryInterfacesResourceError);
  const nonObject = synthetic((r) => { r.semanticValidators.synthetic_beta = () => "ok"; });
  assert.throws(() => nonObject.validateBoundaryInterfaceRecord(base), BoundaryInterfacesResourceError);
});

// 10.5 Optional information (BI-09, BI-14)

const silent = (record) => {
  const result = accepts(record);
  assert.deepEqual(result.warnings, [], JSON.stringify(record));
  assert.deepEqual(result.missing_information, [], JSON.stringify(record));
  return result;
};

test("records with only mandatory information produce no notifications", () => {
  const record = structuredClone(base);
  silent(record);
  assert.deepEqual(Object.keys(record), Object.keys(base));
  silent(alpha);
  silent(gamma);
});

test("each omitted optional common property produces no notification", () => {
  for (const key of ["supporting_files", "notes"]) silent(without(full, key));
  silent(without(full, "supporting_files", "notes"));
  silent(without({ ...gamma, parameters: { synthetic_thickness_mm: 2 }, notes: "x" }, "parameters"));
});

test("each omitted optional type-specific parameter produces no notification", () => {
  silent({ ...alpha, parameters: { synthetic_width_mm: 150 } });
  silent({ ...alpha, parameters: { synthetic_width_mm: 150, synthetic_shape: "shape_a" } });
  silent({ ...gamma, parameters: { synthetic_thickness_mm: 2 } });
  silent({ ...gamma, parameters: { synthetic_coverage_percent: 50 } });
});

test("optional omission does not weaken mandatory, conditional or semantic requirements", () => {
  for (const key of REQUIRED) assert.deepEqual(rejects(without(base, key)).missing_information, []);
  rejects(without(alpha, "parameters"), "schema_required");
  rejects({ ...alpha, parameters: { synthetic_width_mm: 150, synthetic_shape: "shape_b" } }, "schema_required");
  rejects({ ...alpha, parameters: { synthetic_width_mm: 10, synthetic_offset_mm: 5 } }, "synthetic_offset_too_large");
});

// 10.6 Preservation of existing resources

test("legacy interface resources and the workbook are preserved", () => {
  const vocab = readdirSync(new URL("concrete-experimental-database-vocab/", root));
  for (const legacy of ["devices_and_supports_library.json", "thermal_boundary_conditions.json", "hygral_boundary_conditions.json"]) {
    assert.ok(vocab.includes(legacy), legacy);
  }
  assert.equal(read("concrete-experimental-database-vocab/devices_and_supports_library.json").entries.length, 59);
  for (const legacy of ["thermal_boundary_conditions.json", "hygral_boundary_conditions.json"]) {
    assert.equal(read(`concrete-experimental-database-vocab/${legacy}`).terms.length, 3);
  }
  assert.ok(readdirSync(root).includes("concrete_data_collection_template.xlsx"));
});

test("legacy interface resources are superseded and nonauthoritative under BI-F14 and none of their terms is admissible", () => {
  const devices = read("concrete-experimental-database-vocab/devices_and_supports_library.json");
  const thermal = read("concrete-experimental-database-vocab/thermal_boundary_conditions.json");
  const hygral = read("concrete-experimental-database-vocab/hygral_boundary_conditions.json");
  for (const legacy of [devices, thermal, hygral]) {
    assert.match(legacy.notice, /^NONAUTHORITATIVE LEGACY MATERIAL\. Superseded under BI-F14 \(CIVITA-ADR-EDB-0018/);
    assert.match(legacy.notice, /without conferring canonical admissibility/);
    assert.match(legacy.notice, /not classified, reconciled, mapped or migrated automatically/);
  }
  // Legacy content is preserved: the notice is the only added key.
  assert.deepEqual(Object.keys(devices), ["library_name", "version", "description", "notice", "field_name", "naming_convention",
    "common_parameters", "entries"]);
  assert.equal(devices.common_parameters.length, 4);
  assert.deepEqual(devices.entries.filter((entry) => entry.parameter_schema_status === "defined").map(({ term }) => term), ["pad_support"]);
  for (const legacy of [thermal, hygral]) {
    assert.deepEqual(Object.keys(legacy), ["vocabulary_name", "version", "description", "notice", "applicable_fields", "naming_convention", "terms"]);
  }
  assert.deepEqual(thermal.terms.map(({ term }) => term), ["insulated", "uninsulated", "unknown"]);
  assert.deepEqual(hygral.terms.map(({ term }) => term), ["sealed", "unsealed", "unknown"]);
  // Canonical admission stays fail-closed: no legacy term becomes a Boundary Interface type, alias or mapping.
  const production = createBoundaryInterfacesValidator();
  assert.deepEqual(production.admissibleBoundaryInterfaceTypes, ["platen"]);
  const legacyTerms = [...devices.entries, ...thermal.terms, ...hygral.terms].map(({ term }) => term);
  assert.equal(legacyTerms.length, 65);
  for (const boundary_interface_type of legacyTerms) {
    const result = production.validateBoundaryInterfaceRecord({ ...base, boundary_interface_type });
    assert.equal(result.valid, false, boundary_interface_type);
    assert.equal(result.errors[0].code, "boundary_interface_type_not_approved", boundary_interface_type);
  }
  const authoritative = JSON.stringify(read("concrete-experimental-database-vocab/boundary_interface_types.json"));
  for (const file of ["devices_and_supports", "thermal_boundary_conditions", "hygral_boundary_conditions"]) {
    assert.equal(authoritative.includes(file), false, file);
    assert.equal(JSON.stringify(source).includes(file), false, file);
  }
});
