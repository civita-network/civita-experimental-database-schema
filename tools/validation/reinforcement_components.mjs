// Validation of experimental reinforcement component records
// (reinforcement_components.schema.json, CIVITA-ADR-EDB-0007 and CIVITA-ADR-EDB-0008).
//
// Stage 1, structural: Ajv in strict Draft 2020-12 mode against
//   reinforcement_components.schema.json in this repository, followed by a
//   check that every value nested in parameters is a finite JSON value.
//   Unknown record properties are rejected.
// Stage 2, intrinsic scientific validation: delegated to the single
//   authoritative implementation in civita-schema,
//   scripts/reinforcement_library_validation.mjs (validateReinforcementInstance).
//   It resolves the exact reinforcement_type_id and reinforcement_type_version
//   in the Reinforcement Library, validates the complete parameters object
//   against that definition, resolves the nominal cross section from exactly
//   one of bar_designation, bar_nominal_diameter and bar_nominal_area, checks
//   intrinsic geometric admissibility, and calculates the derived quantities.
//   No reinforcement rule, equation or algorithm is duplicated here.
//
// Validation is independent of the parametrization lifecycle status and has
// no validation context (RC-09). It needs neither the referenced geometry nor
// the referenced reinforcement material: referential integrity belongs to
// dataset validation, and assembly checks to resolved layout or specimen validation as applicable.
//
// Runtime dependencies:
//   - ajv 8 (Draft 2020-12), resolved from this repository's module path;
//   - one local civita-schema checkout, with its validation dependencies
//     installed (npm ci), located through the commonSchemaDir option or the
//     CIVITA_COMMON_SCHEMA_DIR environment variable. The library, the bar
//     designation vocabulary and the validation code are all taken from that
//     checkout. During development this may be any current checkout; for a
//     formally published dataset, use the immutable revision that the dataset
//     identifies.
// No value in a submitted record is modified.

import { readFileSync, existsSync } from "node:fs";
import { createRequire } from "node:module";
import path from "node:path";
import { isDeepStrictEqual } from "node:util";
import { pathToFileURL } from "node:url";

const require = createRequire(import.meta.url);
const Ajv2020 = require("ajv/dist/2020").default;
const schemaUrl = new URL("../../reinforcement_components.schema.json", import.meta.url);
export const reinforcementComponentSchema = JSON.parse(readFileSync(schemaUrl, "utf8"));

export const SCHEMA_KEYWORDS = ["metadata", "x-civita-reinforcement-library"];

const ajv = new Ajv2020({
  allErrors: true,
  strict: true,
  // parameters values are a union of JSON value types.
  allowUnionTypes: true,
  // Reject NaN and infinite JavaScript numbers.
  strictNumbers: true,
  // Required and admitted properties are the record's own properties.
  ownProperties: true,
  keywords: SCHEMA_KEYWORDS,
});
const validateSchema = ajv.compile(reinforcementComponentSchema);

const REQUIRED_EXPORTS = ["readReinforcementLibrary", "validateReinforcementLibrary", "validateReinforcementInstance"];
const LIBRARY_DIR = path.join("libraries", "reinforcements");
const SECTION_INPUTS = ["bar_designation", "bar_nominal_diameter", "bar_nominal_area"];
// Global diagnostics that refer to the record's type reference rather than to a parameter.
const RECORD_LEVEL_CODES = new Set(["unresolved_type"]);
// A library parametrization without executable global validation is a dependency gap.
const DEPENDENCY_CODES = new Set(["unsupported_type"]);
// Global diagnostics about computed quantities rather than submitted values.
const DERIVED_CODES = new Set(["nonfinite_derived"]);

/**
 * A missing, outdated, or incompatible civita-schema dependency, including a
 * failure inside the authoritative implementation. It is never an ordinary
 * record validation error. code is one of dependency_missing,
 * dependency_outdated, dependency_incompatible.
 */
export class ReinforcementDependencyError extends Error {
  constructor(code, message, options) {
    super(message, options);
    this.name = "ReinforcementDependencyError";
    this.code = code;
  }
}

const isPlainObject = (value) => {
  const prototype = Object.getPrototypeOf(value);
  return prototype === Object.prototype || prototype === null;
};

// Every nested parameter value must be representable in JSON: finite numbers,
// strings, Booleans, null, arrays, and plain objects. JSON input always
// satisfies this; it guards in-memory records.
function nonJsonValues(value, at, errors) {
  if (value === null || typeof value === "string" || typeof value === "boolean") return;
  if (typeof value === "number") {
    if (!Number.isFinite(value)) errors.push({ code: "schema", path: at, message: `${at} must be a finite number` });
    return;
  }
  if (Array.isArray(value)) {
    value.forEach((item, index) => nonJsonValues(item, `${at}/${index}`, errors));
    return;
  }
  if (typeof value === "object" && isPlainObject(value)) {
    for (const [key, item] of Object.entries(value)) nonJsonValues(item, `${at}/${key}`, errors);
    return;
  }
  errors.push({ code: "schema", path: at, message: `${at} must be a JSON value` });
}

/** Structural validation only. Returns { valid, errors }. */
export function validateReinforcementComponentStructure(record) {
  if (record !== null && typeof record === "object" && !Array.isArray(record) && !isPlainObject(record)) {
    return { valid: false, errors: [{ code: "schema", path: "/", message: "/ must be a plain JSON object" }] };
  }
  if (!validateSchema(record)) {
    return {
      valid: false,
      errors: validateSchema.errors.map(({ instancePath, message, params }) => ({
        code: "schema",
        path: instancePath || "/",
        message: `${instancePath || "/"} ${message}${params && Object.keys(params).length ? ` ${JSON.stringify(params)}` : ""}`,
      })),
    };
  }
  const errors = [];
  nonJsonValues(record.parameters, "/parameters", errors);
  if (!errors.length) {
    try {
      structuredClone(record.parameters);
    } catch {
      errors.push({ code: "schema", path: "/parameters", message: "/parameters must be a JSON value" });
    }
  }
  return { valid: errors.length === 0, errors };
}

function dependencyFailure(code, message, error) {
  return new ReinforcementDependencyError(code, `${message}: ${error.message}`, { cause: error });
}

// The exclusive section input of CIVITA-ADR-EDB-0008 (CS-01): a oneOf whose alternatives each
// require exactly one of the three section inputs, in any order and with any annotations.
function isExclusiveSectionInput(node) {
  if (!Array.isArray(node?.oneOf) || node.oneOf.length !== SECTION_INPUTS.length) return false;
  const alternatives = node.oneOf.map((alternative) =>
    Array.isArray(alternative?.required) && alternative.required.length === 1 ? alternative.required[0] : undefined);
  return isDeepStrictEqual([...alternatives].sort(), [...SECTION_INPUTS].sort());
}

function hasExclusiveSectionInput(node) {
  if (node === null || typeof node !== "object") return false;
  if (isExclusiveSectionInput(node)) return true;
  return Object.values(node).some(hasExclusiveSectionInput);
}

// Express a global diagnostic path relative to the record.
function recordDiagnostic(error) {
  const at = typeof error.path === "string" ? error.path : "";
  if (RECORD_LEVEL_CODES.has(error.code)) return { ...error, path: at || "/reinforcement_type_id" };
  // A nonfinite derived quantity is caused by the submitted parameters as a whole.
  if (DERIVED_CODES.has(error.code)) return { ...error, path: "/parameters", derived_parameter: at.slice(1) };
  return { ...error, path: `/parameters${at}` };
}

/**
 * Create a full record validator from one civita-schema checkout.
 * Options:
 *   commonSchemaDir  civita-schema checkout (default: CIVITA_COMMON_SCHEMA_DIR)
 * The authoritative library validator checks the library, its schema, the
 * shared metadata schema and the referenced figure assets before use. The
 * library must implement the exclusive section input of CIVITA-ADR-EDB-0008.
 * Throws ReinforcementDependencyError for a missing, outdated, or incompatible
 * dependency.
 * Returns { validateReinforcementComponentRecord(record), commonSchemaDir,
 * reinforcementLibraryVersion }.
 */
export async function createReinforcementComponentValidator({
  commonSchemaDir = process.env.CIVITA_COMMON_SCHEMA_DIR,
} = {}) {
  if (!commonSchemaDir) {
    throw new ReinforcementDependencyError("dependency_missing", "Reinforcement component validation needs a civita-schema checkout. Set CIVITA_COMMON_SCHEMA_DIR or pass commonSchemaDir.");
  }
  const root = path.resolve(commonSchemaDir);
  if (!existsSync(root)) {
    throw new ReinforcementDependencyError("dependency_missing", `CIVITA_COMMON_SCHEMA_DIR ${root} does not exist`);
  }
  const modulePath = path.join(root, "scripts", "reinforcement_library_validation.mjs");
  if (!existsSync(modulePath)) {
    if (existsSync(path.join(root, "scripts", "geometry_library_validation.mjs"))) {
      throw new ReinforcementDependencyError("dependency_outdated", `${modulePath} does not exist; the civita-schema checkout predates the Reinforcement Library`);
    }
    throw new ReinforcementDependencyError("dependency_missing", `${modulePath} does not exist; CIVITA_COMMON_SCHEMA_DIR must name a civita-schema checkout`);
  }
  for (const file of ["reinforcement_library.json", "bar_designations.json"]) {
    const resource = path.join(root, LIBRARY_DIR, file);
    if (!existsSync(resource)) {
      throw new ReinforcementDependencyError("dependency_missing", `${resource} does not exist; the civita-schema checkout is incomplete`);
    }
  }

  let common;
  try {
    // The module reads the bar designation vocabulary of its own checkout when loaded.
    common = await import(pathToFileURL(modulePath).href);
  } catch (error) {
    if (error?.code === "ERR_MODULE_NOT_FOUND") {
      throw dependencyFailure("dependency_missing", `${modulePath} could not load a required module; run npm ci in the civita-schema checkout, or update an incomplete checkout`, error);
    }
    throw dependencyFailure("dependency_incompatible", `${modulePath} could not be loaded`, error);
  }
  const missingExports = REQUIRED_EXPORTS.filter((name) => typeof common[name] !== "function");
  if (missingExports.length) {
    throw new ReinforcementDependencyError("dependency_outdated", `${modulePath} does not export ${missingExports.join(", ")}`);
  }

  let library;
  let libraryCheck;
  try {
    library = common.readReinforcementLibrary(root);
    libraryCheck = common.validateReinforcementLibrary(library, root);
  } catch (error) {
    throw dependencyFailure("dependency_incompatible", "Could not read and validate the common Reinforcement Library", error);
  }
  if (!libraryCheck.valid) {
    throw new ReinforcementDependencyError("dependency_incompatible", `the common Reinforcement Library failed its authoritative validation:\n${libraryCheck.errors.map((e) => `  ${e.path}: ${e.message}`).join("\n")}`);
  }
  const outdated = Object.entries(library.reinforcements)
    .filter(([, definition]) => definition.parameters.some(({ name }) => name === "bar_designation"))
    .filter(([, definition]) => !hasExclusiveSectionInput(definition.parameter_constraints))
    .map(([key]) => key);
  if (outdated.length) {
    throw new ReinforcementDependencyError("dependency_outdated", `the common Reinforcement Library predates the exclusive section input of CIVITA-ADR-EDB-0008 in ${outdated.join(", ")}; update the civita-schema checkout`);
  }

  /**
   * Validate one record. Returns { valid, errors, warnings } and, for a valid
   * record, resolved_parameters, derived_parameters and
   * idealized_derived_parameters from the authoritative global validator.
   * Error paths are relative to the record. A failure inside the
   * authoritative implementation, including a malformed vocabulary entry,
   * throws ReinforcementDependencyError instead of rejecting the record.
   */
  function validateReinforcementComponentRecord(record) {
    const structure = validateReinforcementComponentStructure(record);
    if (!structure.valid) return { valid: false, errors: structure.errors, warnings: [] };
    // A private copy isolates the submitted record from the global computation.
    const parameters = structuredClone(record.parameters);
    let result;
    try {
      result = common.validateReinforcementInstance(library, record.reinforcement_type_id,
        record.reinforcement_type_version, parameters);
    } catch (error) {
      throw dependencyFailure("dependency_incompatible", "The authoritative reinforcement validation failed", error);
    }
    if (result?.valid === false && Array.isArray(result.errors) && result.errors.length) {
      const gap = result.errors.find((error) => DEPENDENCY_CODES.has(error?.code));
      if (gap) {
        throw new ReinforcementDependencyError("dependency_incompatible", `The common Reinforcement Library defines ${record.reinforcement_type_id} ${record.reinforcement_type_version}, but its validation code provides no semantic validator for it (${gap.code})`);
      }
      return { valid: false, errors: result.errors.map(recordDiagnostic), warnings: [] };
    }
    const isRecord = (value) => value !== null && typeof value === "object" && !Array.isArray(value);
    if (result?.valid !== true || !isRecord(result.resolved_parameters) ||
        !isRecord(result.derived_parameters) || !Array.isArray(result.idealized_derived_parameters)) {
      throw new ReinforcementDependencyError("dependency_incompatible", "The authoritative reinforcement validation returned an unexpected result");
    }
    return {
      valid: true,
      errors: [],
      warnings: [],
      resolved_parameters: result.resolved_parameters,
      derived_parameters: result.derived_parameters,
      idealized_derived_parameters: result.idealized_derived_parameters,
    };
  }
  return { validateReinforcementComponentRecord, commonSchemaDir: root, reinforcementLibraryVersion: library.version };
}
