// Verifies the nonauthoritative compatibility copy of the CIVITA-wide Units Library
// (CIVITA-ADR-0017; Workstream 08, Task 08.09, UL-T00).
//
// The pin check always runs. The comparison with the authoritative file runs when
// CIVITA_COMMON_SCHEMA_DIR names the civita-schema checkout:
//
//   $env:CIVITA_COMMON_SCHEMA_DIR = "<path to civita-schema>"
//   node --test tests/units_library_compatibility.test.mjs

import assert from "node:assert/strict";
import { cpSync, mkdtempSync, mkdirSync, readFileSync, rmSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import path from "node:path";
import { test } from "node:test";
import {
  REPOSITORY_ROOT, COMPATIBILITY_PATH, PIN_PATH, AUTHORITATIVE_PATH, checkCompatibility, readPin, sha256
} from "../tools/units/sync_units_library.mjs";

const COMMON = process.env.CIVITA_COMMON_SCHEMA_DIR && path.resolve(process.env.CIVITA_COMMON_SCHEMA_DIR);
const skipAuthoritative = COMMON ? false : "CIVITA_COMMON_SCHEMA_DIR is not set; the comparison needs the civita-schema checkout";

test("the compatibility copy matches its pin", () => {
  assert.deepEqual(checkCompatibility(), []);
  const pin = readPin();
  const copy = readFileSync(path.join(REPOSITORY_ROOT, COMPATIBILITY_PATH));
  assert.equal(sha256(copy), pin.sha256);
  assert.equal(JSON.parse(copy.toString("utf8")).entries.length, pin.entries);
});

test("the compatibility copy is byte-identical to the authoritative Units Library", { skip: skipAuthoritative }, () => {
  assert.deepEqual(checkCompatibility({ schemaDir: COMMON }), []);
});

test("a hand edit or an outdated copy is detected", () => {
  const root = mkdtempSync(path.join(tmpdir(), "units-compat-"));
  try {
    for (const relative of [COMPATIBILITY_PATH, PIN_PATH]) {
      mkdirSync(path.dirname(path.join(root, relative)), { recursive: true });
      cpSync(path.join(REPOSITORY_ROOT, relative), path.join(root, relative));
    }
    const schemaDir = path.join(root, "schema");
    mkdirSync(path.dirname(path.join(schemaDir, AUTHORITATIVE_PATH)), { recursive: true });
    const original = readFileSync(path.join(root, COMPATIBILITY_PATH));
    writeFileSync(path.join(schemaDir, AUTHORITATIVE_PATH), original);
    assert.deepEqual(checkCompatibility({ root, schemaDir }), []);
    // Authoritative file revised, copy not regenerated (synthetic change in a temporary directory only).
    writeFileSync(path.join(schemaDir, AUTHORITATIVE_PATH), Buffer.concat([original, Buffer.from("\n")]));
    assert.match(checkCompatibility({ root, schemaDir }).join("\n"), /differs from the authoritative/);
    // Copy edited by hand.
    writeFileSync(path.join(root, COMPATIBILITY_PATH), Buffer.concat([original, Buffer.from(" ")]));
    assert.match(checkCompatibility({ root }).join("\n"), /does not match the pinned SHA-256/);
  } finally {
    rmSync(root, { recursive: true, force: true });
  }
});
