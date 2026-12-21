// Validation of experimental geometry records (geometries.schema.json).
//
// Stage 1, structural: Ajv in strict Draft 2020-12 mode against
//   geometries.schema.json in this repository. Unknown record properties are
//   rejected.
// Stage 2, semantic: delegated to the single authoritative implementation in
//   civita-schema, scripts/geometry_standards_validation.mjs
//   (validateGeometryRecordSemantics, CIVITA-ADR-EDB-0013). It resolves the
//   generic geometry type and version in the Geometry Library
//   (geometry_library.json), resolves the optional standard_geometry term in
//   the Geometry Standards vocabulary (geometry_standards.json), requires the
//   standard-defined values exactly and only the term's contributor
//   parameters besides them, and validates the complete parameters object
//   against the generic definition. No geometry rule or algorithm is
//   duplicated here.
//
// Runtime dependencies:
//   - ajv 8 (Draft 2020-12), resolved from this repository's module path;
//   - a local civita-schema checkout with its validation dependencies, located explicitly through the
//     commonSchemaDir option or the CIVITA_COMMON_SCHEMA_DIR environment
//     variable. During development this may be any local checkout. For a
//     formally published dataset, use a checkout at the immutable Git revision
//     or formally released version that the dataset identifies.
// No value in a record is modified.

import { readFileSync, existsSync } from "node:fs";
import { createRequire } from "node:module";
import path from "node:path";
import { pathToFileURL } from "node:url";

const require = createRequire(import.meta.url);
const Ajv2020 = require("ajv/dist/2020").default;
const schemaUrl = new URL("../../geometries.schema.json", import.meta.url);
export const geometrySchema = JSON.parse(readFileSync(schemaUrl, "utf8"));

const ajv = new Ajv2020({
  allErrors: true,
  strict: true,
  // parameters values are numbers or strings, declared as a union type.
  allowUnionTypes: true,
  keywords: ["metadata", "x-civita-geometry-library", "x-civita-geometry-standards"],
});
const validateSchema = ajv.compile(geometrySchema);

const REQUIRED_EXPORTS = ["validateGeometryRecordSemantics", "validateGeometryResources", "composeStandardGeometryParameters"];

/**
 * A missing, outdated, or incompatible civita-schema dependency.
 * code is one of dependency_missing, dependency_outdated, dependency_incompatible.
 */
export class GeometryDependencyError extends Error {
  constructor(code, message) {
    super(message);
    this.name = "GeometryDependencyError";
    this.code = code;
  }
}

/** Structural validation only. Returns { valid, errors }. */
export function validateGeometryStructure(record) {
  if (validateSchema(record)) return { valid: true, errors: [] };
  return {
    valid: false,
    errors: validateSchema.errors.map(({ instancePath, message, params }) => ({
      code: "schema",
      path: instancePath || "/",
      message: `${instancePath || "/"} ${message}${params && Object.keys(params).length ? ` ${JSON.stringify(params)}` : ""}`,
    })),
  };
}

function readText(file, label) {
  try {
    const text = readFileSync(file, "utf8");
    return { text, value: JSON.parse(text) };
  } catch (error) {
    throw new GeometryDependencyError("dependency_incompatible", `${label} ${file} could not be read as JSON: ${error.message}`);
  }
}

/**
 * Create a full record validator.
 * Options:
 *   commonSchemaDir  civita-schema checkout (default: CIVITA_COMMON_SCHEMA_DIR)
 *   library          parsed Geometry Library
 *                    (default: <commonSchemaDir>/libraries/geometry/geometry_library.json)
 *   standards        parsed Geometry Standards vocabulary
 *                    (default: <commonSchemaDir>/libraries/geometry/geometry_standards.json)
 * The common validator checks the structure and semantics of both resources
 * before use. Throws GeometryDependencyError for a missing, outdated, or
 * incompatible dependency.
 * Returns { validateGeometryRecord(record), composeStandardGeometry(term, contributorValues), commonSchemaDir }.
 */
export async function createGeometryValidator({
  commonSchemaDir = process.env.CIVITA_COMMON_SCHEMA_DIR,
  library,
  standards,
} = {}) {
  if (!commonSchemaDir) {
    throw new GeometryDependencyError("dependency_missing", "Semantic geometry validation needs a civita-schema checkout. Set CIVITA_COMMON_SCHEMA_DIR or pass commonSchemaDir.");
  }
  const root = path.resolve(commonSchemaDir);
  if (!existsSync(root)) {
    throw new GeometryDependencyError("dependency_missing", `CIVITA_COMMON_SCHEMA_DIR ${root} does not exist`);
  }
  if (!existsSync(path.join(root, "scripts", "geometry_library_validation.mjs"))) {
    throw new GeometryDependencyError("dependency_missing", `${path.join(root, "scripts", "geometry_library_validation.mjs")} does not exist; CIVITA_COMMON_SCHEMA_DIR must name a civita-schema checkout`);
  }
  const libraryDir = path.join(root, "libraries", "geometry");
  const modulePath = path.join(root, "scripts", "geometry_standards_validation.mjs");
  const genericPath = path.join(libraryDir, "geometry_library.json");
  const standardsPath = path.join(libraryDir, "geometry_standards.json");
  if (!existsSync(modulePath) || (!standards && !existsSync(standardsPath))) {
    const legacy = existsSync(path.join(libraryDir, "standard_geometry_library.json"))
      ? " It still contains the retired Standardized Geometry Library (CIVITA-ADR-EDB-0013); update the checkout." : "";
    throw new GeometryDependencyError("dependency_outdated", `the civita-schema checkout ${root} has no Geometry Standards vocabulary and validator.${legacy}`);
  }
  if (!library && !existsSync(genericPath)) {
    throw new GeometryDependencyError("dependency_missing", `${genericPath} does not exist; the civita-schema checkout has no Geometry Library`);
  }

  let common;
  try {
    common = await import(pathToFileURL(modulePath).href);
  } catch (error) {
    throw new GeometryDependencyError("dependency_incompatible", `${modulePath} could not be loaded: ${error.message}`);
  }
  const missingExports = REQUIRED_EXPORTS.filter((name) => typeof common[name] !== "function");
  if (missingExports.length) {
    throw new GeometryDependencyError("dependency_outdated", `${modulePath} does not export ${missingExports.join(", ")}`);
  }

  const genericLibrary = library ?? readText(genericPath, "Geometry Library").value;
  const vocabulary = standards ? { value: standards, text: undefined } : readText(standardsPath, "Geometry Standards vocabulary");
  let check;
  try {
    check = await common.validateGeometryResources(genericLibrary, vocabulary.value, { standardsText: vocabulary.text });
  } catch (error) {
    throw new GeometryDependencyError("dependency_incompatible", `Could not validate the common geometry resources: ${error.message}`);
  }
  if (!check.valid) {
    throw new GeometryDependencyError("dependency_incompatible", `the common geometry resources failed structural or semantic validation:\n${check.errors.map((e) => `  ${e.message}`).join("\n")}`);
  }

  /**
   * Validate one record. Returns { valid, errors, warnings, resolved_parameters,
   * derived_parameters, standard_defined_parameters, contributor_parameters }.
   */
  function validateGeometryRecord(record) {
    const structure = validateGeometryStructure(record);
    if (!structure.valid) return { valid: false, errors: structure.errors, warnings: [] };
    const semantic = common.validateGeometryRecordSemantics(genericLibrary, vocabulary.value, record);
    return {
      valid: semantic.valid,
      errors: semantic.errors,
      warnings: semantic.warnings,
      resolved_parameters: semantic.resolved_parameters,
      derived_parameters: semantic.derived_parameters,
      standard_defined_parameters: semantic.standard_defined_parameters,
      contributor_parameters: semantic.contributor_parameters,
    };
  }

  /** Standard acquisition mode: the record fields of a term with the contributor values. */
  function composeStandardGeometry(term, contributorValues) {
    return common.composeStandardGeometryParameters(vocabulary.value, genericLibrary, term, contributorValues);
  }

  return { validateGeometryRecord, composeStandardGeometry, commonSchemaDir: root };
}
