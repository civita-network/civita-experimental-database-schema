import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import test from "node:test";
import Ajv2020 from "ajv/dist/2020.js";

const read = file => JSON.parse(readFileSync(new URL("../" + file, import.meta.url)));
const schema = read("reinforcement_layouts.schema.json");
const validate = new Ajv2020({ strict: true }).addKeyword("metadata").compile(schema);

// Synthetic, deliberately unresolved identifiers.
const record = {
  reinforcement_layout_id: "RFL0000",
  source_id: "SRC9000",
  geometry_id: "GEO9999",
  reinforcement_component_ids: ["REF9000"]
};

test("draft identity and closed record", () => {
  assert.equal(schema.$schema, "https://json-schema.org/draft/2020-12/schema");
  assert.equal(schema.$id, "https://civita.network/schemas/experimental/reinforcement_layouts.schema.json");
  assert.equal(schema.title, "CIVITA Experimental Reinforcement Layouts Schema");
  assert.deepEqual(schema.metadata, {
    id: "civita.experimental.reinforcement_layouts", title: schema.title, description: schema.description,
    type: "record_schema", version: "1.0.0", status: "draft",
    repository: "https://github.com/civita-network/civita-experimental-database-schema"
  });
  assert.deepEqual(schema.required, Object.keys(record));
  assert.deepEqual(Object.keys(schema.properties), [...schema.required, "notes"]);
  assert.equal(schema.additionalProperties, false);
});

test("hierarchy identifiers and membership", () => {
  const h = read("database_hierarchy.json").database_hierarchy;
  assert.deepEqual(h.reinforcement_layouts.relationship, {
    source: "many_to_one", geometries: "many_to_one", reinforcement_components: "many_to_many"
  });
  for (const entity of [h.reinforcement_layouts, h.literature_sources, h.geometries, h.reinforcement_components]) {
    const field = entity === h.reinforcement_components
      ? schema.properties.reinforcement_component_ids.items : schema.properties[entity.identifier];
    assert.match(entity.format, new RegExp(field.pattern));
    assert.deepEqual(Object.keys(field).sort(), entity === h.reinforcement_components
      ? ["pattern", "type"] : ["description", "pattern", "type"]);
  }
});

test("local membership preserves values and order independently of parametrization", () => {
  assert.ok(validate(record));
  assert.equal(schema.properties.reinforcement_component_ids.maxItems, undefined);
  for (const ids of [["REF9999", "REF0000"], ["REF0000", "REF9999"]]) {
    const input = { ...record, reinforcement_component_ids: ids, notes: "  unchanged  " };
    const before = structuredClone(input);
    assert.ok(validate(input));
    assert.deepEqual(input, before);
  }
});

for (const key of Object.keys(record)) {
  test("required non-null " + key, () => {
    const copy = { ...record };
    delete copy[key];
    assert.equal(validate(copy), false);
    assert.equal(validate({ ...record, [key]: null }), false);
  });
}

test("identifier syntax and types", () => {
  for (const [key, prefix] of Object.entries({
    reinforcement_layout_id: "RFL", source_id: "SRC", geometry_id: "GEO", reinforcement_component_ids: "REF"
  })) {
    const array = Array.isArray(record[key]);
    const field = schema.properties[key];
    assert.equal((array ? field.items : field).pattern, "^" + prefix + "[0-9]{4}$");
    for (const value of [null, 1234, {}, "BAD0000", prefix + "123", prefix + "12345", prefix + "123a"]) {
      assert.equal(validate({ ...record, [key]: array ? ["REF1234", value] : value }), false);
    }
  }
});

test("invalid membership and notes", () => {
  for (const ids of [[], {}, "REF0001", false, 1, ["REF0001", "REF0002", "REF0001"]]) {
    assert.equal(validate({ ...record, reinforcement_component_ids: ids }), false);
  }
  for (const notes of [null, 1, []]) assert.equal(validate({ ...record, notes }), false);
});

test("reject legacy, derived, parametrization and other extra fields", () => {
  for (const key of ["longitudinal_reinforcement", "transverse_reinforcement", "external_reinforcement",
    "reinforcement_file_name", "Notes", "reinforcement_volume", "reinforcement_ratio", "mass",
    "reinforcement_type_id", "unknown"]) {
    assert.equal(validate({ ...record, [key]: "extra" }), false, key);
  }
});
