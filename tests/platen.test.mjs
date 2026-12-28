// Canonical Boundary Interface Type platen (Workstream 01.09, BI-T07; PL-D01 to PL-D15 including PL-D12a, accepted under
// BI-T02). Replays the 76 accepted synthetic candidate validation cases (21 valid, 55 invalid) against the production
// validator and verifies that the integrated definition is semantically equivalent to the accepted candidate fragment.
//   tests/fixtures/platen_validation_cases.json        byte-identical copy of validation/fixtures.json of the accepted
//                                                      package cusatis_2026_12_27_1_platen.zip (SYNTHETIC records)
//   tests/fixtures/platen_accepted_candidate_fragment.json  byte-identical copy of candidate/platen.schema.fragment.json
// Documented integration adaptations (BI-T07.2): the definition description references the approval record, and the
// unit annotations "1" and "kg/m³" are expressed by the equivalent CIVITA-wide Units Library identifiers
// "dimensionless" and "kg_m3" (CIVITA-ADR-0017). No constraint, requirement, enumeration or property changes.
import assert from "node:assert/strict";
import { createHash } from "node:crypto";
import { readFileSync } from "node:fs";
import test from "node:test";
import {
  boundaryInterfaceTypeSemanticValidators, createBoundaryInterfacesValidator, loadAuthoritativeBoundaryInterfacesResources,
} from "../tools/validation/boundary_interfaces.mjs";

const root = new URL("../", import.meta.url);
const bytes = (file) => readFileSync(new URL(file, root));
const read = (file) => JSON.parse(bytes(file).toString("utf8"));
const sha256 = (buffer) => createHash("sha256").update(buffer).digest("hex");
const cases = read("tests/fixtures/platen_validation_cases.json");
const fragment = read("tests/fixtures/platen_accepted_candidate_fragment.json");
const { schema, boundaryInterfaceTypes } = loadAuthoritativeBoundaryInterfacesResources();
const definition = schema.$defs.boundary_interface_types.$defs.platen;
const { validateBoundaryInterfaceRecord: validate } = createBoundaryInterfacesValidator();
const UNIT_ADAPTATIONS = { 1: "dimensionless", "kg/m³": "kg_m3" };

test("accepted candidate resources are byte-identical copies of the package files", () => {
  assert.equal(sha256(bytes("tests/fixtures/platen_validation_cases.json")), "fa7b369f8bf401f0a3d3546f201aa7d0b058f65256aa205e6d27210f2160d4fa");
  assert.equal(sha256(bytes("tests/fixtures/platen_accepted_candidate_fragment.json")), "49c9a82a5b1c60a779f80ad0d34210c3967659f057570e3dd7671bd1520d73ef");
  assert.equal(cases.metadata.synthetic, true);
});

test("all 76 accepted candidate cases keep their expected outcomes (21 valid, 55 invalid)", () => {
  assert.equal(cases.cases.length, 76);
  assert.equal(cases.cases.filter(({ expected_valid }) => expected_valid).length, 21);
  assert.equal(cases.cases.filter(({ expected_valid }) => !expected_valid).length, 55);
  assert.equal(new Set(cases.cases.map(({ id }) => id)).size, 76);
  for (const item of cases.cases) {
    const before = JSON.stringify(item.record);
    const result = validate(item.record);
    assert.equal(JSON.stringify(item.record), before, `${item.id} must not modify the record`);
    assert.equal(result.valid, item.expected_valid, `${item.id} ${item.description}: ${JSON.stringify(result.errors)}`);
    assert.deepEqual(result.warnings, [], item.id);
    assert.deepEqual(result.missing_information, [], item.id);
    if (item.expected_error) {
      const { keyword, path } = item.expected_error;
      assert.ok(result.errors.some((error) => error.path === path && (error.code === `schema_${keyword}`
        || (keyword === "enum" && path === "/boundary_interface_type" && error.code === "boundary_interface_type_not_approved"))),
      `${item.id} ${item.description}: expected ${keyword} at ${path}, got ${JSON.stringify(result.errors)}`);
    }
  }
});

test("the integrated definition is semantically equivalent to the accepted candidate fragment", () => {
  const adapted = structuredClone(fragment);
  const visit = (node) => {
    if (Array.isArray(node)) return node.forEach(visit);
    if (node === null || typeof node !== "object") return;
    for (const [key, value] of Object.entries(node)) {
      if (key === "x-civita-unit" && Object.hasOwn(UNIT_ADAPTATIONS, value)) node[key] = UNIT_ADAPTATIONS[value];
      else visit(value);
    }
  };
  visit(adapted);
  adapted.description = definition.description;
  assert.deepEqual(definition, adapted);
  assert.match(definition.description, /PL-D01 to PL-D15, including PL-D12a/);
  const units = new Set(read("concrete-experimental-database-vocab/units_types.json").entries);
  const used = JSON.stringify(definition).match(/"x-civita-unit":"[^"]*"/g).map((item) => item.slice(17, -1));
  for (const unit of used) assert.ok(units.has(unit), `${unit} must be a Units Library identifier`);
});

test("PL-D09 requirements: parameters object and normal_direction mandatory, all other parameters optional", () => {
  assert.deepEqual(definition.required, ["parameters"]);
  assert.deepEqual(definition.properties.parameters.required, ["normal_direction"]);
  assert.equal(definition.properties.parameters.additionalProperties, false);
  assert.deepEqual(Object.keys(definition.properties.parameters.properties), ["shape", "diameter", "length", "width", "thickness",
    "center", "normal_direction", "material", "elastic_modulus", "poisson_ratio", "density", "contact_condition", "lubricant",
    "bonding_material", "friction_coefficient", "intermediate_layers", "seating_type"]);
  assert.deepEqual(definition.properties.parameters.properties.normal_direction.enum, ["+x", "-x", "+y", "-y", "+z", "-z"]);
  assert.deepEqual(definition.properties.parameters.properties.shape.enum, ["circular", "rectangular"]);
  assert.deepEqual(definition.properties.parameters.properties.seating_type.enum, ["fixed", "spherical", "hinged"]);
  assert.equal(JSON.stringify(definition).includes("\"default\""), false, "no defaults (PL-D06, PL-D09)");
  const base = { boundary_interface_id: "BIN0001", source_id: "SRC0001", test_id: "TST0001", boundary_interface_type: "platen" };
  assert.equal(validate(base).valid, false);
  assert.equal(validate({ ...base, parameters: {} }).valid, false);
  assert.equal(validate({ ...base, parameters: { normal_direction: "+z" } }).valid, true);
  // Shape-specific dimensions (PL-D10).
  assert.equal(validate({ ...base, parameters: { normal_direction: "+z", diameter: 150 } }).valid, false);
  assert.equal(validate({ ...base, parameters: { normal_direction: "+z", shape: "circular", diameter: 150, length: 150 } }).valid, false);
  assert.equal(validate({ ...base, parameters: { normal_direction: "+z", shape: "rectangular", length: 150, width: 100 } }).valid, true);
  assert.equal(validate({ ...base, parameters: { normal_direction: "z" } }).valid, false);
});

test("PL-D10 and PL-D11: no aliases and no platen-specific intrinsic semantic validator", () => {
  const [entry] = boundaryInterfaceTypes.entries;
  assert.equal(entry.term, "platen");
  assert.deepEqual(entry.aliases, []);
  assert.equal(entry.schema, "boundary_interfaces.schema.json#/$defs/boundary_interface_types/$defs/platen");
  assert.ok(Object.hasOwn(boundaryInterfaceTypeSemanticValidators, "platen"));
  assert.equal(boundaryInterfaceTypeSemanticValidators.platen, null);
});

test("the vocabulary entry preserves the accepted definition, scope, limitations and caption", () => {
  const [entry] = boundaryInterfaceTypes.entries;
  assert.equal(entry.definition, "A platen is a plate-like mechanical component with a nominally planar bearing surface through which "
    + "mechanical interactions between a specimen and its external environment are established.");
  assert.equal(entry.illustrations.length, 1);
  // Accepted caption: boundary-interface-figures/README.md revision b454eba (BI-T02.4), accepted under PL-D15.
  const readme = bytes("boundary-interface-figures/README.md").toString("utf8");
  assert.ok(readme.includes(entry.illustrations[0].caption), "the vocabulary caption is the accepted caption recorded in the figure README");
  // SHA-256 of the caption text at schema revision b454ebaa4351f560cbd20c73be4332d612d9b801.
  assert.equal(sha256(Buffer.from(entry.illustrations[0].caption)), "d60eb419e7d4749b1d4295751d61bdbf99b030260de6bcca0807000ad1c489a8");
});
