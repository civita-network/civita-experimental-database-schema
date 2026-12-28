// Contribution archive (BI-F16) and platen unit normalization record (BI-F15), CIVITA-ADR-EDB-0018, BI-T09.2.
// The archive is provenance only: it must stay outside the canonical generators, validators and resources, hold only
// archival records and verified original packages, and its platen record must match the adopted definition exactly.
import assert from "node:assert/strict";
import { createHash } from "node:crypto";
import { existsSync, readFileSync, readdirSync } from "node:fs";
import { join } from "node:path";
import { test } from "node:test";
import { fileURLToPath } from "node:url";

const root = fileURLToPath(new URL("../", import.meta.url));
const ARCHIVE = "contribution-archive";
const PLATEN_RECORD = join(ARCHIVE, "boundary-interface-types", "platen", "README.md");
const PLATEN_PACKAGE = "cusatis_2026_12_27_1_platen.zip";
const PLATEN_SHA256 = "b132152ce2d97263585b9e586044cb57ba3b8a9dba726e8ab95e279bdcc12388";
const read = (path) => readFileSync(join(root, path), "utf8");
const json = (path) => JSON.parse(read(path));
const files = (directory) => readdirSync(join(root, directory), { withFileTypes: true }).flatMap((entry) =>
  entry.isDirectory() ? files(join(directory, entry.name)) : [join(directory, entry.name)]);

const units = (node, pointer = "", found = {}) => {
  if (node && typeof node === "object") {
    for (const [key, value] of Object.entries(node)) {
      if (key === "x-civita-unit") found[pointer] = value;
      else units(value, `${pointer}/${key}`, found);
    }
  }
  return found;
};

test("BI-F16: the archive holds only archival records and checksum-verified original packages", () => {
  for (const path of files(ARCHIVE)) {
    const name = path.split("/").pop();
    if (name === "README.md") continue;
    assert.equal(name, PLATEN_PACKAGE, `${path} is not an archival record or a recorded original package`);
    assert.equal(createHash("sha256").update(readFileSync(join(root, path))).digest("hex"), PLATEN_SHA256,
      `${path} must reproduce the original checksum (BI-F16 principles 2, 3 and 12)`);
  }
  const record = read(PLATEN_RECORD);
  assert.match(record, new RegExp(PLATEN_SHA256));
  assert.match(record, /`cusatis_2026_12_27_1_platen\.zip`/);
  // The record states the deposit status truthfully.
  if (existsSync(join(root, ARCHIVE, "boundary-interface-types", "platen", PLATEN_PACKAGE))) assert.doesNotMatch(record, /\*\*Not deposited/);
  else assert.match(record, /\*\*Not deposited/);
});

test("BI-F16: archived content is excluded from canonical generation, validation and resources", () => {
  const consumers = [
    ...readdirSync(root).filter((name) => /^build_.*\.mjs$/.test(name)),
    ...files("tools").filter((path) => path.endsWith(".mjs")),
    "database_hierarchy.json",
    ...files("concrete-experimental-database-vocab").filter((path) => path.endsWith(".json")),
    ...readdirSync(root).filter((name) => name.endsWith(".schema.json")),
  ];
  for (const path of consumers) assert.doesNotMatch(read(path), /contribution-archive/, `${path} must not reference the archive`);
  // No canonical resource or schema lives in the archive.
  for (const path of files(ARCHIVE)) assert.ok(!path.endsWith(".json") && !path.endsWith(".svg") && !path.endsWith(".tex"), path);
});

test("BI-F15: the four unit substitutions are recorded individually and match the adopted definition", () => {
  const fragment = json("tests/fixtures/platen_accepted_candidate_fragment.json");
  const adopted = json("boundary_interfaces.schema.json").$defs.boundary_interface_types.$defs.platen;
  const before = units(fragment);
  const after = units(adopted);
  assert.deepEqual(Object.keys(after), Object.keys(before), "no unit annotation added or removed");
  const substitutions = Object.entries(before).filter(([pointer, unit]) => after[pointer] !== unit)
    .map(([pointer, unit]) => [pointer, unit, after[pointer]]);
  assert.deepEqual(substitutions, [
    ["/properties/parameters/properties/poisson_ratio", "1", "dimensionless"],
    ["/properties/parameters/properties/density", "kg/m³", "kg_m3"],
    ["/properties/parameters/properties/friction_coefficient", "1", "dimensionless"],
    ["/properties/parameters/properties/intermediate_layers/items/properties/poisson_ratio", "1", "dimensionless"],
  ]);
  const record = read(PLATEN_RECORD);
  for (const [pointer, original, identifier] of substitutions) {
    assert.ok(record.includes(`| \`${pointer}\` | \`${original}\` | \`${identifier}\` |`), `${pointer} must be documented`);
  }
  // Canonical identifiers exist in the Units Library: the compatibility copy, and the authoritative civita-schema file
  // when CIVITA_COMMON_SCHEMA_DIR names a checkout.
  const libraries = [json("concrete-experimental-database-vocab/units_types.json")];
  const common = process.env.CIVITA_COMMON_SCHEMA_DIR;
  if (common && existsSync(join(common, "libraries", "units", "units_types.json"))) {
    libraries.push(JSON.parse(readFileSync(join(common, "libraries", "units", "units_types.json"), "utf8")));
  }
  for (const library of libraries) {
    for (const unit of new Set(Object.values(after))) assert.ok(library.entries.includes(unit), `${unit} must be a Units Library identifier`);
    for (const label of ["1", "kg/m³"]) assert.ok(!library.entries.includes(label));
  }
});
