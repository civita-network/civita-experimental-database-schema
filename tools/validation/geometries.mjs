// Validation of experimental geometry records (geometries.schema.json).
//
// Stage 1, structural: Ajv in strict Draft 2020-12 mode against
//   geometries.schema.json in this repository. Unknown record properties are
//   rejected.
// Stage 2, semantic: delegated to the single authoritative geometry validation
//   implementation in civita-schema, scripts/geometry_library_validation.mjs
//   (validateGeometryRecordSemantics). It resolves the generic geometry type
//   and version in the Generic Geometry Library (geometry_library.json),
//   resolves the optional standard_geometry in the Standardized Geometry
//   Library (standard_geometry_library.json), applies the entry lifecycle for
//   the validation context, checks compatibility and exact nominal values, and
//   validates the complete parameters object against the generic definition.
//   No geometry rule or algorithm is duplicated here.
//
// Runtime dependencies:
//   - ajv 8 (Draft 2020-12), resolved from this repository's module path;
//   - a local civita-schema checkout with its validation dependencies, located explicitly through the
//     commonSchemaDir option or the CIVITA_COMMON_SCHEMA_DIR environment
//     variable. During development this may be any local checkout. For a
//     formally published dataset, use a checkout at the immutable Git revision
//     or formally released version that the dataset identifies.
// Every record is validated in an explicit context: "new_submission",
// "historical_dataset", or "draft_preview" (review of draft library entries,
// never a formal submission or publication). No value in a record is modified.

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
  keywords: ["metadata", "x-civita-geometry-library", "x-civita-standard-geometry-library"],
});
const validateSchema = ajv.compile(geometrySchema);

const REQUIRED_EXPORTS = ["validateGeometryRecordSemantics", "VALIDATION_CONTEXTS", "IDENTIFIER_RANGES", "validateGeometryLibraries"];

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

function readLibrary(file, label) {
  try {
    return JSON.parse(readFileSync(file, "utf8"));
  } catch (error) {
    throw new GeometryDependencyError("dependency_incompatible", `${label} ${file} could not be read as JSON: ${error.message}`);
  }
}

/**
 * Create a full record validator.
 * Options:
 *   commonSchemaDir  civita-schema checkout (default: CIVITA_COMMON_SCHEMA_DIR)
 *   library          parsed Generic Geometry Library
 *                    (default: <commonSchemaDir>/libraries/geometry/geometry_library.json)
 *   standardLibrary  parsed Standardized Geometry Library
 *                    (default: <commonSchemaDir>/libraries/geometry/standard_geometry_library.json)
 *   syntheticTestFixture
 *                    true only for a synthetic test library, whose identifiers
 *                    must use GLOB-SGEO9000 to GLOB-SGEO9999; otherwise the
 *                    production range GLOB-SGEO0001 to GLOB-SGEO8999 applies
 * The common validator checks the structure and semantics of both libraries
 * before use. Throws GeometryDependencyError for a missing, outdated, or
 * incompatible dependency.
 * Returns { validateGeometryRecord(record, { context }), VALIDATION_CONTEXTS, commonSchemaDir }.
 * Immutability of released definitions is verified by the civita-schema
 * validation command against its Git release baseline, not here.
 */
export async function createGeometryValidator({
  commonSchemaDir = process.env.CIVITA_COMMON_SCHEMA_DIR,
  library,
  standardLibrary,
  syntheticTestFixture = false,
} = {}) {
  if (!commonSchemaDir) {
    throw new GeometryDependencyError("dependency_missing", "Semantic geometry validation needs a civita-schema checkout. Set CIVITA_COMMON_SCHEMA_DIR or pass commonSchemaDir.");
  }
  const root = path.resolve(commonSchemaDir);
  if (!existsSync(root)) {
    throw new GeometryDependencyError("dependency_missing", `CIVITA_COMMON_SCHEMA_DIR ${root} does not exist`);
  }
  const modulePath = path.join(root, "scripts", "geometry_library_validation.mjs");
  if (!existsSync(modulePath)) {
    throw new GeometryDependencyError("dependency_missing", `${modulePath} does not exist; CIVITA_COMMON_SCHEMA_DIR must name a civita-schema checkout`);
  }
  const geometryDir = path.join(root, "libraries", "geometry");
  const libraryDir = existsSync(geometryDir) ? geometryDir : root;
  const genericPath = path.join(libraryDir, "geometry_library.json");
  const standardPath = path.join(libraryDir, "standard_geometry_library.json");
  if (!library && !existsSync(genericPath)) {
    throw new GeometryDependencyError("dependency_missing", `${genericPath} does not exist; the civita-schema checkout has no Generic Geometry Library`);
  }
  if (!standardLibrary && !existsSync(standardPath)) {
    const legacy = existsSync(path.join(root, "standard_geometry_types.json")) ? " It contains the former standard_geometry_types.json; update the checkout." : "";
    throw new GeometryDependencyError("dependency_outdated", `${standardPath} does not exist; the civita-schema checkout has no Standardized Geometry Library.${legacy}`);
  }

  let common;
  try {
    common = await import(pathToFileURL(modulePath).href);
  } catch (error) {
    throw new GeometryDependencyError("dependency_incompatible", `${modulePath} could not be loaded: ${error.message}`);
  }
  const missingExports = REQUIRED_EXPORTS.filter((name) => common[name] === undefined);
  if (!missingExports.length && common.VALIDATION_CONTEXTS.DRAFT_PREVIEW === undefined) missingExports.push("VALIDATION_CONTEXTS.DRAFT_PREVIEW");
  if (missingExports.length) {
    throw new GeometryDependencyError("dependency_outdated", `${modulePath} does not export ${missingExports.join(", ")}; the civita-schema checkout predates the current Standardized Geometry Library validation (GEO-28 to GEO-33)`);
  }

  const genericLibrary = library ?? readLibrary(genericPath, "Generic Geometry Library");
  const standard = standardLibrary ?? readLibrary(standardPath, "Standardized Geometry Library");
  let libraryCheck;
  try {
    libraryCheck = await common.validateGeometryLibraries(genericLibrary, standard, { identifierRange: syntheticTestFixture ? "synthetic_test" : "production" });
  } catch (error) {
    throw new GeometryDependencyError("dependency_incompatible", `Could not validate the common geometry libraries: ${error.message}`);
  }
  if (!libraryCheck.valid) {
    throw new GeometryDependencyError("dependency_incompatible", `the common geometry libraries failed structural or semantic validation:\n${libraryCheck.errors.map((e) => `  ${e.message}`).join("\n")}`);
  }

  /**
   * Validate one record. options.context is required: "new_submission",
   * "historical_dataset", or "draft_preview". Returns { valid, errors, warnings, context,
   * resolved_parameters, derived_parameters, standard_defined_parameters,
   * contributor_parameters }.
   */
  function validateGeometryRecord(record, options = {}) {
    const context = options?.context;
    if (!Object.values(common.VALIDATION_CONTEXTS).includes(context)) {
      throw new TypeError(`validateGeometryRecord requires options.context to be one of ${Object.values(common.VALIDATION_CONTEXTS).join(", ")}; got ${JSON.stringify(context)}`);
    }
    const structure = validateGeometryStructure(record);
    if (!structure.valid) return { valid: false, errors: structure.errors, warnings: [], context };
    const semantic = common.validateGeometryRecordSemantics(genericLibrary, standard, record, { context });
    return {
      valid: semantic.valid,
      errors: semantic.errors,
      warnings: semantic.warnings,
      context,
      resolved_parameters: semantic.resolved_parameters,
      derived_parameters: semantic.derived_parameters,
      standard_defined_parameters: semantic.standard_defined_parameters,
      contributor_parameters: semantic.contributor_parameters,
    };
  }
  return { validateGeometryRecord, VALIDATION_CONTEXTS: common.VALIDATION_CONTEXTS, commonSchemaDir: root };
}
