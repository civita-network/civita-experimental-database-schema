#!/usr/bin/env node
// Generate and verify the nonauthoritative compatibility copy of the CIVITA-wide Units Library
// (CIVITA-ADR-0017; Workstream 08, Task 08.09, UL-T00).
//
// The authoritative library is libraries/units/units_types.json in civita-schema. This repository
// keeps a byte-identical copy at concrete-experimental-database-vocab/units_types.json only for
// existing consumers of that path. Never edit the copy by hand: regenerate it with this script.
//
//   node tools/units/sync_units_library.mjs            # copy from civita-schema and update the pin
//   node tools/units/sync_units_library.mjs --check    # verify only; exit 1 on any difference
//
// The civita-schema checkout is --schema-dir <dir>, else CIVITA_COMMON_SCHEMA_DIR, else ../civita-schema.
// Only the Node.js standard library is used.

import { createHash } from "node:crypto";
import { existsSync, readFileSync, writeFileSync } from "node:fs";
import { execFileSync } from "node:child_process";
import path from "node:path";
import { fileURLToPath } from "node:url";

export const REPOSITORY_ROOT = path.resolve(path.dirname(fileURLToPath(import.meta.url)), "..", "..");
export const AUTHORITATIVE_PATH = "libraries/units/units_types.json";
export const COMPATIBILITY_PATH = "concrete-experimental-database-vocab/units_types.json";
export const PIN_PATH = "tools/units/units_library_compatibility.json";

export const sha256 = (bytes) => createHash("sha256").update(bytes).digest("hex");

export function readPin(root = REPOSITORY_ROOT) {
  return JSON.parse(readFileSync(path.join(root, PIN_PATH), "utf8"));
}

export function resolveSchemaDir(explicit) {
  return path.resolve(explicit ?? process.env.CIVITA_COMMON_SCHEMA_DIR ?? path.join(REPOSITORY_ROOT, "..", "civita-schema"));
}

function gitCommit(dir) {
  try {
    return execFileSync("git", ["-C", dir, "rev-parse", "HEAD"], { encoding: "utf8", stdio: ["ignore", "pipe", "ignore"] }).trim();
  } catch {
    return undefined;
  }
}

function gitIsModified(dir, file) {
  try {
    return execFileSync("git", ["-C", dir, "status", "--porcelain", "--", file], { encoding: "utf8", stdio: ["ignore", "pipe", "ignore"] }).trim() !== "";
  } catch {
    return false;
  }
}

// Returns a list of problems; an empty list means the copy, the pin and (if given) the authoritative file agree.
export function checkCompatibility({ root = REPOSITORY_ROOT, schemaDir } = {}) {
  const problems = [];
  const pin = readPin(root);
  const copy = readFileSync(path.join(root, COMPATIBILITY_PATH));
  if (pin.compatibility_path !== COMPATIBILITY_PATH || pin.authoritative_path !== AUTHORITATIVE_PATH) {
    problems.push(`${PIN_PATH} names unexpected paths`);
  }
  if (!/^[0-9a-f]{40}$/.test(pin.authoritative_commit ?? "")) problems.push(`${PIN_PATH}: authoritative_commit is not a full commit hash`);
  if (sha256(copy) !== pin.sha256) problems.push(`${COMPATIBILITY_PATH} does not match the pinned SHA-256; it was edited by hand or not regenerated`);
  if (copy.length !== pin.bytes) problems.push(`${COMPATIBILITY_PATH} does not have the pinned size`);
  if (schemaDir !== undefined) {
    const authoritative = path.join(schemaDir, AUTHORITATIVE_PATH);
    if (!existsSync(authoritative)) {
      problems.push(`${authoritative} does not exist; the civita-schema checkout predates the Units Library`);
    } else if (!readFileSync(authoritative).equals(copy)) {
      problems.push(`${COMPATIBILITY_PATH} differs from the authoritative ${AUTHORITATIVE_PATH}; run node tools/units/sync_units_library.mjs`);
    }
  }
  return problems;
}

export function synchronize({ root = REPOSITORY_ROOT, schemaDir }) {
  const authoritative = path.join(schemaDir, AUTHORITATIVE_PATH);
  if (!existsSync(authoritative)) throw new Error(`${authoritative} does not exist`);
  if (gitIsModified(schemaDir, AUTHORITATIVE_PATH)) {
    throw new Error(`${AUTHORITATIVE_PATH} has uncommitted changes in ${schemaDir}; synchronize only from a committed revision`);
  }
  const commit = gitCommit(schemaDir);
  if (!commit) throw new Error(`${schemaDir} is not a Git checkout; the source commit cannot be recorded`);
  const bytes = readFileSync(authoritative);
  const entries = JSON.parse(bytes.toString("utf8")).entries;
  writeFileSync(path.join(root, COMPATIBILITY_PATH), bytes);
  const pin = readPin(root);
  Object.assign(pin, {
    authoritative_commit: commit,
    sha256: sha256(bytes),
    bytes: bytes.length,
    entries: Array.isArray(entries) ? entries.length : null
  });
  writeFileSync(path.join(root, PIN_PATH), JSON.stringify(pin, null, 2) + "\n");
  return pin;
}

if (process.argv[1] && path.resolve(process.argv[1]) === fileURLToPath(import.meta.url)) {
  const args = process.argv.slice(2);
  const index = args.indexOf("--schema-dir");
  const schemaDir = resolveSchemaDir(index >= 0 ? args[index + 1] : undefined);
  if (args.includes("--check")) {
    const problems = checkCompatibility({ schemaDir });
    for (const problem of problems) console.error("[FAILED] " + problem);
    if (problems.length) process.exit(1);
    console.log(`[PASSED] ${COMPATIBILITY_PATH} is identical to ${AUTHORITATIVE_PATH} in ${schemaDir}`);
  } else {
    const pin = synchronize({ schemaDir });
    console.log(`Synchronized ${COMPATIBILITY_PATH} from civita-schema@${pin.authoritative_commit} (SHA-256 ${pin.sha256}).`);
  }
}
