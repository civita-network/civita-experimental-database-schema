import assert from "node:assert/strict";
import { execFileSync } from "node:child_process";
import { readFileSync } from "node:fs";
import test from "node:test";
import Ajv2020 from "ajv/dist/2020.js";

const root = new URL("../", import.meta.url);
const read = file => JSON.parse(readFileSync(new URL(file, root)));
const source = read("specimens.schema.json");
const schema = JSON.parse(execFileSync(process.execPath, ["build_specimens_schema.mjs"], { cwd: root }));
const validate = new Ajv2020({ strict: true, strictRequired: false }).compile(schema);
const cast = { specimen_id: "SPC0001", source_id: "SRC0001", batch_id: "BAT0001",
  geometry_id: "GEO9999", manufacturing_method: "cast" };
const printed = { ...cast, manufacturing_method: "printed", printing_id: "PRI0001" };
const full = { ...printed, reinforcement_layout_id: "RFL0001", structural_form_type: "beam", notes: " original " };

test("closed draft and hierarchy", () => {
  assert.equal(source.metadata.status, "draft");
  assert.equal(source.metadata.id, "civita.experimental.specimens");
  assert.equal(source.metadata.version, "1.0.0");
  assert.deepEqual(Object.keys(schema.properties).sort(), Object.keys(full).sort());
  assert.deepEqual(schema.required, Object.keys(cast));
  assert.equal(schema.additionalProperties, false);
  const h = read("database_hierarchy.json").database_hierarchy;
  assert.deepEqual(h.specimens.children, ["tests"]);
  assert.deepEqual(h.specimens.relationship, {source:"many_to_one", material_batches:"many_to_one",
    geometries:"many_to_one", printing_variables:"many_to_one_optional", reinforcement_layouts:"many_to_one_optional"});
  for (const parent of h.specimens.parents) {
    const key = parent === "source" ? "source_id" : h[parent].identifier;
    assert.ok(key in full);
    assert.equal(schema.required.includes(key), h.specimens.relationship[parent] === "many_to_one");
  }
});
for (const base of [cast, printed]) for (const reinforced of [false, true]) {
  test(base.manufacturing_method + " reinforced=" + reinforced + " preserves unresolved values", () => {
    const record = reinforced ? { ...base, reinforcement_layout_id: full.reinforcement_layout_id, notes: full.notes } : {...base};
    const before = structuredClone(record);
    assert.ok(validate(record));
    assert.deepEqual(record, before);
  });
}
for (const key of Object.keys(cast)) test("requires " + key, () => {
  const record = {...full};
  delete record[key];
  assert.equal(validate(record), false);
  assert.equal(validate({...cast, [key]: null}), false);
});
for (const key of Object.keys(full).filter(k => k.endsWith("_id"))) test("syntax " + key, () => {
  for (const value of ["XYZ0001", full[key].slice(0,-1), full[key]+"0", "", 123, null, []])
    assert.equal(validate({...full, [key]: value}), false);
});
test("manufacturing conditions", () => {
  assert.equal(validate({...cast, manufacturing_method:"printed"}), false);
  for (const printing_id of ["PRI0001", null, ""]) assert.equal(validate({...cast, printing_id}), false);
  for (const manufacturing_method of ["hybrid","other","unknown","",false,1,[],{}])
    assert.equal(validate({...cast, manufacturing_method}), false);
});
test("exact authoritative vocabulary", () => {
  const terms = read(source.properties.structural_form_type["x-civita-vocabulary"]).entries.map(e => e.term);
  assert.deepEqual(terms, "arch beam column foundation joint shell slab tie wall".split(" "));
  assert.deepEqual(schema.properties.structural_form_type.enum, terms);
  for (const structural_form_type of terms) assert.ok(validate({...full, structural_form_type}));
  for (const structural_form_type of ["other","frame","Beam","invalid",null,1,[]])
    assert.equal(validate({...full, structural_form_type}), false);
});
test("reject flags, duplication and invalid notes", () => {
  for (const key of ["longitudinal_reinforcement","transverse_reinforcement","external_reinforcement",
    "printed_specimen","parameters","reinforcement_component_ids","number_of_specimens","extra"])
    assert.equal(validate({...cast, [key]:"yes"}), false);
  for (const notes of [null,1,[]]) assert.equal(validate({...full, notes}), false);
});
