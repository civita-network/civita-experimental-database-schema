// Measurement Devices entity (CIVITA-ADR-EDB-0022, MD-01 to MD-08): resource integrity, validation schema
// generation, structural and local numerical validation of one record, and dataset-level reference validation.
//
// Validation levels: (1) structural validation against the generated Draft 2020-12 schema (mandatory properties,
// identifier formats, admissible types, type-specific parameter admissibility, strictly positive parameters,
// point and direction cardinality, rejection of undefined properties); (2) local numerical validation of one record
// (finite values for in-memory inputs, unit measurement direction within the LH-R03 tolerance); (3) dataset-level
// reference validation (identifier uniqueness within the literature source, same-source Test resolution and
// same-Test, same-source resolution of Loading History measurement_device_ids). Physical plausibility of locations,
// directions, capacities and accuracy, and instrumentation requirements of test types, are not validated (MD-07).
// Records are never modified, normalized or completed (MD-07, item 13).
import { existsSync, readFileSync } from "node:fs";
import { createRequire } from "node:module";
import { isAbsolute, join, resolve } from "node:path";
import { CANONICAL_IDENTIFIER } from "./tests.mjs";

export { CANONICAL_IDENTIFIER };

const require = createRequire(import.meta.url);
const Ajv2020 = require("ajv/dist/2020").default;

export const measurementDevicesSchemaUrl = new URL("../../measurement_devices.schema.json", import.meta.url);
export const SCHEMA_FILE = "measurement_devices.schema.json";
export const VOCABULARY_FILE = "measurement_device_types.json";
export const MEASUREMENT_DEVICE_TYPE_DEFINITION_POINTER = "#/$defs/measurement_device_types/$defs/";
export const UNITS_LIBRARY_PATH = "libraries/units/units_types.json";
export const UNITS_LIBRARY_COMPATIBILITY_COPY = "concrete-experimental-database-vocab/units_types.json";

/** MD-08: the 18 approved canonical types, in the order of the approved table. */
export const APPROVED_MEASUREMENT_DEVICE_TYPES = Object.freeze([
  "load_cell", "displacement_transducer", "extensometer", "strain_gauge", "pressure_transducer", "rotation_sensor",
  "accelerometer", "torque_transducer", "temperature_sensor", "humidity_sensor", "moisture_sensor", "heat_flux_sensor",
  "balance", "digital_image_correlation", "camera", "acoustic_emission", "adiabatic_calorimeter", "isothermal_calorimeter",
]);
/** MD-02: fallback categories that are never admissible. */
export const PROHIBITED_TYPES = Object.freeze(["unspecified", "unknown", "other"]);
/** MD-03: the eight common properties. */
export const COMMON_PROPERTIES = Object.freeze(["measurement_device_id", "source_id", "test_id", "measurement_device_type",
  "measurement_points", "measurement_direction", "parameters", "notes"]);
export const REQUIRED_PROPERTIES = Object.freeze(["measurement_device_id", "source_id", "test_id", "measurement_device_type"]);
/**
 * Implementation convention IC-01/IC-02 (specification section 10): canonical unit of each physical dimension of MD-04.
 * Restricted to the approved dimensions; it is not a dimensional classification of the Units Library.
 */
export const CANONICAL_UNITS = Object.freeze({ force: "N", length: "mm", pressure: "MPa" });
/** MD-04: the five approved device-parameter associations and their physical dimensions. */
export const APPROVED_PARAMETERS = Object.freeze({
  load_cell: Object.freeze({ force_capacity: "force" }),
  displacement_transducer: Object.freeze({ measurement_range: "length" }),
  extensometer: Object.freeze({ gauge_length: "length" }),
  strain_gauge: Object.freeze({ gauge_length: "length" }),
  pressure_transducer: Object.freeze({ pressure_capacity: "pressure" }),
});
/**
 * MD-09 (approved 2026-12-30, supersedes IC-04): a measurement direction is admissible when the absolute difference
 * between its Euclidean norm and unity is at most 10^-3. The tolerance accommodates numerical rounding of reported
 * components; it is not an angular measurement uncertainty. Submitted components are never normalized or rounded.
 */
export const UNIT_VECTOR_TOLERANCE = 1e-3;
/**
 * Binary floating-point allowance of the MD-09 comparison only: a few units in the last place of 1, so that decimal
 * components whose norm lies exactly on the approved boundary (for example [0.999, 0, 0] or [1.001, 0, 0]) are
 * admitted as MD-09 principle 3 states. It is not part of the scientific tolerance and has no physical meaning.
 */
const UNIT_VECTOR_COMPARISON_ALLOWANCE = 4 * Number.EPSILON;

const CUSTOM_KEYWORDS = ["metadata", "x-civita-vocabulary", "x-civita-unit", "x-civita-dimension"];
const METADATA_KEYS = ["id", "title", "description", "type", "version", "status", "repository"];
const ENTRY_KEYS = ["term", "definition", "schema"];

export class MeasurementDevicesResourceError extends Error {
  constructor(issues) {
    super("Invalid Measurement Devices resources:\n" + issues.map(({ path, message }) => `- ${path}: ${message}`).join("\n"));
    this.name = "MeasurementDevicesResourceError";
    this.code = "resource_invalid";
    this.issues = issues;
  }
}

const readJson = (path) => JSON.parse(readFileSync(path, "utf8"));
const isObject = (value) => value !== null && typeof value === "object" && !Array.isArray(value)
  && Object.getPrototypeOf(value) === Object.prototype;
const isText = (value) => typeof value === "string" && value.trim() !== "" && value === value.trim();
const vocabularyOf = (schema) => schema?.properties?.measurement_device_type?.["x-civita-vocabulary"];

/**
 * Reads the schema, its vocabulary and the CIVITA-wide Units Library. The Units Library is read from the authoritative
 * civita-schema checkout named by commonSchemaDir or CIVITA_COMMON_SCHEMA_DIR (CIVITA-ADR-0017). Without one, the
 * nonauthoritative, CI-verified compatibility copy of this repository is used and unitsLibrarySource says so.
 */
export function loadAuthoritativeMeasurementDevicesResources({ commonSchemaDir = process.env.CIVITA_COMMON_SCHEMA_DIR } = {}) {
  const schema = readJson(measurementDevicesSchemaUrl);
  const measurementDeviceTypes = readJson(new URL(vocabularyOf(schema), measurementDevicesSchemaUrl));
  let unitsPath;
  let unitsLibrarySource;
  if (commonSchemaDir) {
    const dir = isAbsolute(commonSchemaDir) ? commonSchemaDir : resolve(commonSchemaDir);
    unitsPath = join(dir, UNITS_LIBRARY_PATH);
    if (!existsSync(unitsPath)) {
      throw new MeasurementDevicesResourceError([{ path: unitsPath, message: "the civita-schema checkout has no Units Library" }]);
    }
    unitsLibrarySource = "authoritative";
  } else {
    unitsPath = new URL(`../../${UNITS_LIBRARY_COMPATIBILITY_COPY}`, import.meta.url);
    unitsLibrarySource = "compatibility_copy";
  }
  return { schema, measurementDeviceTypes, unitsLibrary: readJson(unitsPath), unitsLibrarySource };
}

function checkVocabulary(vocabulary, issues) {
  const path = VOCABULARY_FILE;
  if (!isObject(vocabulary)) return [issues.push({ path, message: "must be a JSON object" }), []][1];
  if (!isObject(vocabulary.metadata) || METADATA_KEYS.some((key) => !isText(vocabulary.metadata[key]))) {
    issues.push({ path: `${path}/metadata`, message: `must state ${METADATA_KEYS.join(", ")}` });
  } else if (vocabulary.metadata.version !== "1.0.0" || vocabulary.metadata.status !== "draft") {
    issues.push({ path: `${path}/metadata`, message: "must remain version 1.0.0, status draft (CIVITA-ADR-0004)" });
  }
  if (vocabulary.vocabulary_name !== "measurement_device_types" || vocabulary.field_name !== "measurement_device_type"
    || vocabulary.naming_convention !== "lowercase_underscore_separated") {
    issues.push({ path, message: "must name vocabulary measurement_device_types, field measurement_device_type, lowercase_underscore_separated" });
  }
  if (!Array.isArray(vocabulary.entries)) return [issues.push({ path: `${path}/entries`, message: "must be an array" }), []][1];
  const terms = [];
  vocabulary.entries.forEach((entry, index) => {
    const at = `${path}/entries/${index}`;
    if (!isObject(entry)) return issues.push({ path: at, message: "must be an object" });
    const keys = Object.keys(entry);
    if (keys.length !== ENTRY_KEYS.length || ENTRY_KEYS.some((key) => !keys.includes(key))) {
      issues.push({ path: at, message: `must have exactly ${ENTRY_KEYS.join(", ")} (no aliases, hierarchy or groups; MD-02)` });
    }
    if (typeof entry.term !== "string" || !CANONICAL_IDENTIFIER.test(entry.term)) {
      return issues.push({ path: `${at}/term`, message: "must be a lowercase underscore-separated canonical identifier" });
    }
    if (terms.includes(entry.term)) issues.push({ path: `${at}/term`, message: `${entry.term} is duplicated` });
    if (PROHIBITED_TYPES.includes(entry.term)) issues.push({ path: `${at}/term`, message: `${entry.term} is a prohibited fallback type (MD-02)` });
    if (!isText(entry.definition)) issues.push({ path: `${at}/definition`, message: "must be a nonempty scientific definition" });
    if (entry.schema !== `${SCHEMA_FILE}${MEASUREMENT_DEVICE_TYPE_DEFINITION_POINTER}${entry.term}`) {
      issues.push({ path: `${at}/schema`, message: `must be ${SCHEMA_FILE}${MEASUREMENT_DEVICE_TYPE_DEFINITION_POINTER}${entry.term}` });
    }
    terms.push(entry.term);
  });
  const expected = APPROVED_MEASUREMENT_DEVICE_TYPES.join(",");
  if (terms.join(",") !== expected) {
    issues.push({ path: `${path}/entries`, message: `must hold exactly the 18 approved types of MD-08 in approved order: ${expected}` });
  }
  return terms;
}

function unitEntries(unitsLibrary) {
  return Array.isArray(unitsLibrary?.entries) ? new Set(unitsLibrary.entries.filter((entry) => typeof entry === "string")) : new Set();
}

function checkDefinitions(schema, terms, units, issues) {
  const container = schema?.$defs?.measurement_device_types?.$defs;
  if (!isObject(container)) return issues.push({ path: `${SCHEMA_FILE}/$defs/measurement_device_types/$defs`, message: "must be an object" });
  for (const name of Object.keys(container)) if (!terms.includes(name)) {
    issues.push({ path: `${SCHEMA_FILE}/$defs/measurement_device_types/$defs/${name}`, message: "has no vocabulary entry" });
  }
  for (const term of terms) {
    const at = `${SCHEMA_FILE}/$defs/measurement_device_types/$defs/${term}`;
    const definition = container[term];
    if (!isObject(definition) || !isObject(definition.properties)) { issues.push({ path: at, message: "must define properties" }); continue; }
    const extra = Object.keys(definition.properties).filter((key) => key !== "parameters");
    if (extra.length) issues.push({ path: `${at}/properties`, message: `may constrain parameters only, not ${extra.join(", ")}` });
    if (definition.required !== undefined) issues.push({ path: `${at}/required`, message: "parameters are optional (MD-04)" });
    const approved = APPROVED_PARAMETERS[term];
    const parameters = definition.properties.parameters;
    if (!approved) {
      if (parameters !== false) issues.push({ path: `${at}/properties/parameters`, message: "must be false: no type-specific parameter is approved (MD-04)" });
      continue;
    }
    if (!isObject(parameters) || parameters.additionalProperties !== false || !isObject(parameters.properties) || parameters.required !== undefined) {
      issues.push({ path: `${at}/properties/parameters`, message: "must be a closed object of optional approved parameters" });
      continue;
    }
    const names = Object.keys(parameters.properties);
    if (names.join(",") !== Object.keys(approved).join(",")) {
      issues.push({ path: `${at}/properties/parameters/properties`, message: `must define exactly ${Object.keys(approved).join(", ")} (MD-04)` });
    }
    for (const name of names) {
      const parameter = parameters.properties[name];
      const p = `${at}/properties/parameters/properties/${name}`;
      const dimension = approved[name];
      if (!isObject(parameter)) { issues.push({ path: p, message: "must be an object" }); continue; }
      if (parameter.type !== "number" || parameter.exclusiveMinimum !== 0 || parameter.minimum !== undefined) {
        issues.push({ path: p, message: "must be a number with exclusiveMinimum 0 (strictly positive, MD-04)" });
      }
      if (!isText(parameter.description)) issues.push({ path: `${p}/description`, message: "must state the scientific definition" });
      if (dimension && parameter["x-civita-dimension"] !== dimension) {
        issues.push({ path: `${p}/x-civita-dimension`, message: `incorrect physical dimension: ${name} of ${term} is ${dimension} (MD-04)` });
      }
      const unit = parameter["x-civita-unit"];
      if (dimension && unit !== CANONICAL_UNITS[dimension]) {
        issues.push({ path: `${p}/x-civita-unit`, message: `${unit} is not the canonical ${dimension} unit ${CANONICAL_UNITS[dimension]} (IC-01)` });
      }
      if (!units.has(unit)) issues.push({ path: `${p}/x-civita-unit`, message: `${unit} is not a CIVITA-wide Units Library identifier` });
    }
  }
}

/** Resource integrity: vocabulary, type definitions, approved parameters, dimensions and units. Returns issues. */
export function checkMeasurementDevicesResources({ schema, measurementDeviceTypes, unitsLibrary }) {
  const issues = [];
  if (!isObject(schema) || !isObject(schema.properties) || !isObject(schema.properties.measurement_device_type)) {
    return [{ path: SCHEMA_FILE, message: "must be a JSON Schema object defining measurement_device_type" }];
  }
  if (Object.keys(schema.properties).join(",") !== COMMON_PROPERTIES.join(",")) {
    issues.push({ path: `${SCHEMA_FILE}/properties`, message: `must define exactly the common properties ${COMMON_PROPERTIES.join(", ")} (MD-03)` });
  }
  if (JSON.stringify(schema.required) !== JSON.stringify(REQUIRED_PROPERTIES) || schema.additionalProperties !== false) {
    issues.push({ path: SCHEMA_FILE, message: `must require exactly ${REQUIRED_PROPERTIES.join(", ")} and reject undefined properties` });
  }
  const type = schema.properties.measurement_device_type;
  if (vocabularyOf(schema) !== `concrete-experimental-database-vocab/${VOCABULARY_FILE}`) {
    issues.push({ path: `${SCHEMA_FILE}/properties/measurement_device_type/x-civita-vocabulary`, message: `must be concrete-experimental-database-vocab/${VOCABULARY_FILE}` });
  }
  if (!isObject(type.not) || Object.keys(type.not).length !== 0 || type.enum !== undefined) {
    issues.push({ path: `${SCHEMA_FILE}/properties/measurement_device_type`, message: "source must fail closed (not: {})" });
  }
  const units = unitEntries(unitsLibrary);
  if (units.size === 0) issues.push({ path: "units library", message: "must hold the CIVITA-wide Units Library entries" });
  for (const [pointer, node] of [["measurement_points", schema.properties.measurement_points], ["measurement_direction", schema.properties.measurement_direction]]) {
    const unit = node?.["x-civita-unit"];
    if (!units.has(unit)) issues.push({ path: `${SCHEMA_FILE}/properties/${pointer}/x-civita-unit`, message: `${unit} is not a CIVITA-wide Units Library identifier` });
  }
  const terms = checkVocabulary(measurementDeviceTypes, issues);
  checkDefinitions(schema, terms, units, issues);
  return issues;
}

function stripAnnotations(node) {
  if (Array.isArray(node)) return node.forEach(stripAnnotations);
  if (!isObject(node)) return;
  for (const key of Object.keys(node)) {
    if (key.startsWith("x-civita-")) delete node[key];
    else stripAnnotations(node[key]);
  }
}

/**
 * Builds the standard Draft 2020-12 validation schema: exact vocabulary membership and dispatch from each approved type
 * to its definition. Throws MeasurementDevicesResourceError when the resources are inconsistent.
 */
export function buildMeasurementDevicesValidationSchema(resources) {
  const issues = checkMeasurementDevicesResources(resources);
  if (issues.length > 0) throw new MeasurementDevicesResourceError(issues);
  const schema = structuredClone(resources.schema);
  const terms = resources.measurementDeviceTypes.entries.map(({ term }) => term);
  const type = schema.properties.measurement_device_type;
  delete type.not;
  type.enum = terms;
  schema.allOf = [...(schema.allOf ?? []), ...terms.map((term) => ({
    if: { required: ["measurement_device_type"], properties: { measurement_device_type: { const: term } } },
    then: { $ref: MEASUREMENT_DEVICE_TYPE_DEFINITION_POINTER + term },
  }))];
  delete schema.metadata;
  stripAnnotations(schema);
  return schema;
}

export function createMeasurementDevicesAjv() {
  return new Ajv2020({ allErrors: true, strict: true, strictRequired: false, keywords: CUSTOM_KEYWORDS });
}

// In-memory inputs may hold values that JSON cannot carry (NaN, Infinity, undefined, functions, class instances).
function nonJsonValue(value, path = "") {
  if (typeof value === "number") return Number.isFinite(value) ? null : { path, message: "must be a finite number" };
  if (value === null || typeof value === "string" || typeof value === "boolean") return null;
  if (Array.isArray(value)) {
    for (let i = 0; i < value.length; i += 1) {
      if (!(i in value)) return { path: `${path}/${i}`, message: "must not be a sparse array element" };
      const found = nonJsonValue(value[i], `${path}/${i}`);
      if (found) return found;
    }
    return null;
  }
  if (isObject(value)) {
    for (const key of Object.keys(value)) {
      const found = nonJsonValue(value[key], `${path}/${key.replaceAll("~", "~0").replaceAll("/", "~1")}`);
      if (found) return found;
    }
    return null;
  }
  return { path, message: "must be a JSON value" };
}

/** Euclidean norm without overflow for finite components. */
export function euclideanNorm(vector) {
  const scale = Math.max(...vector.map(Math.abs));
  if (scale === 0) return 0;
  return scale * Math.sqrt(vector.reduce((sum, component) => sum + (component / scale) ** 2, 0));
}

/** Creates the record validator from the authoritative resources (or injected resources in tests). */
export function createMeasurementDevicesValidator(options = {}) {
  const resources = options.schema && options.measurementDeviceTypes && options.unitsLibrary
    ? options : { ...loadAuthoritativeMeasurementDevicesResources(options), ...options };
  const ajv = createMeasurementDevicesAjv();
  if (!ajv.validateSchema(resources.schema)) {
    throw new MeasurementDevicesResourceError([{ path: SCHEMA_FILE, message: ajv.errorsText(ajv.errors) }]);
  }
  const validationSchema = buildMeasurementDevicesValidationSchema(resources);
  const validateStructure = ajv.compile(validationSchema);
  const terms = resources.measurementDeviceTypes.entries.map(({ term }) => term);

  /**
   * Validates one record without modifying it. Returns { valid, errors, warnings }, errors and warnings being arrays
   * of { code, path, message }. Omitted optional information never produces a diagnostic (MD-07, item 12).
   */
  function validateMeasurementDeviceRecord(record) {
    const errors = [];
    if (!isObject(record)) {
      return { valid: false, errors: [{ code: "record_not_object", path: "", message: "must be a plain JSON object" }], warnings: [] };
    }
    const nonJson = nonJsonValue(record);
    if (nonJson) return { valid: false, errors: [{ code: nonJson.message.includes("finite") ? "nonfinite_number" : "non_json_value", ...nonJson }], warnings: [] };
    const type = record.measurement_device_type;
    if (typeof type === "string" && !terms.includes(type)) {
      // Exact match only: nonconforming input is never converted to a canonical or fallback type (MD-02).
      errors.push({ code: PROHIBITED_TYPES.includes(type) ? "measurement_device_type_fallback_prohibited" : "measurement_device_type_not_approved",
        path: "/measurement_device_type",
        message: PROHIBITED_TYPES.includes(type)
          ? `${type} is not admissible: no fallback type exists. Create a record only when an approved type can be identified.`
          : `${type} is not a scientifically approved canonical measurement device type.` });
    }
    if (!validateStructure(record)) {
      for (const { instancePath, keyword, message, params } of validateStructure.errors) {
        if (instancePath === "/measurement_device_type" && errors.some((e) => e.path === "/measurement_device_type")) continue;
        if (keyword === "if") continue;
        const detail = keyword === "additionalProperties" ? `${message}: ${params.additionalProperty}`
          : keyword === "false schema" && instancePath === "/parameters" ? `no type-specific parameter is approved for ${type}` : message;
        errors.push({ code: `schema_${keyword.replaceAll(" ", "_")}`, path: instancePath, message: detail });
      }
      return { valid: false, errors, warnings: [] };
    }
    if (record.measurement_direction !== undefined) {
      const norm = euclideanNorm(record.measurement_direction);
      if (!(Math.abs(norm - 1) <= UNIT_VECTOR_TOLERANCE + UNIT_VECTOR_COMPARISON_ALLOWANCE)) {
        errors.push({ code: "measurement_direction_not_unit", path: "/measurement_direction",
          message: `must be a unit vector: Euclidean norm ${norm} differs from 1 by more than ${UNIT_VECTOR_TOLERANCE} (MD-09). Submitted vectors are not normalized.` });
      }
    }
    return { valid: errors.length === 0, errors, warnings: [] };
  }

  return {
    validateMeasurementDeviceRecord,
    validationSchema,
    admissibleMeasurementDeviceTypes: Object.freeze([...terms]),
    unitsLibrarySource: resources.unitsLibrarySource,
  };
}

/** Collects every measurement_device_ids reference of a Loading History record (control and termination criteria). */
export function loadingHistoryMeasurementDeviceReferences(record) {
  const found = [];
  const walk = (node, path) => {
    if (Array.isArray(node)) return node.forEach((item, index) => walk(item, `${path}/${index}`));
    if (node === null || typeof node !== "object") return;
    for (const [key, value] of Object.entries(node)) {
      if (key === "measurement_device_ids" && Array.isArray(value)) {
        value.forEach((id, index) => found.push({ id, path: `${path}/${key}/${index}` }));
      } else walk(value, `${path}/${key}`);
    }
  };
  walk(record, "");
  return found;
}

/**
 * Dataset-level reference validation (MD-06, MD-07 items 2, 3 and 11). Input: { tests, measurement_devices,
 * loading_histories } collections of individually valid records (missing collections are empty). Checks
 * measurement_device_id uniqueness within the literature source (IC-05), resolution of each device's test_id to a Test
 * of the same source, and resolution of every Loading History measurement_device_ids entry to a device of the same
 * Literature Source and the same Test. Returns { valid, errors } with errors { code, collection, index, path, message }.
 * Zero Measurement Devices is valid (MD-02).
 */
export function validateMeasurementDeviceReferences({ tests = [], measurement_devices: devices = [], loading_histories: histories = [] } = {}) {
  const errors = [];
  const key = (source, id) => `${source}\u0000${id}`;
  const testSources = new Map();
  for (const test of tests) {
    if (!testSources.has(test.test_id)) testSources.set(test.test_id, new Set());
    testSources.get(test.test_id).add(test.source_id);
  }
  const bySourceId = new Map();
  const byId = new Map();
  devices.forEach((device, index) => {
    const k = key(device.source_id, device.measurement_device_id);
    if (bySourceId.has(k)) {
      errors.push({ code: "measurement_device_id_duplicate", collection: "measurement_devices", index, path: "/measurement_device_id",
        message: `${device.measurement_device_id} is not unique within literature source ${device.source_id}.` });
    } else bySourceId.set(k, device);
    if (!byId.has(device.measurement_device_id)) byId.set(device.measurement_device_id, []);
    byId.get(device.measurement_device_id).push(device);
    const sources = testSources.get(device.test_id);
    if (!sources) {
      errors.push({ code: "test_unresolved", collection: "measurement_devices", index, path: "/test_id",
        message: `Test ${device.test_id} does not exist in the dataset.` });
    } else if (!sources.has(device.source_id)) {
      errors.push({ code: "test_source_mismatch", collection: "measurement_devices", index, path: "/test_id",
        message: `Test ${device.test_id} does not belong to literature source ${device.source_id}.` });
    }
  });
  histories.forEach((history, index) => {
    for (const { id, path } of loadingHistoryMeasurementDeviceReferences(history)) {
      const device = bySourceId.get(key(history.source_id, id));
      if (!device) {
        const elsewhere = byId.get(id);
        errors.push(elsewhere
          ? { code: "measurement_device_cross_source_reference", collection: "loading_histories", index, path,
            message: `${id} belongs to literature source ${elsewhere.map((d) => d.source_id).join(", ")}, not to ${history.source_id} of Loading History ${history.loading_id}.` }
          : { code: "measurement_device_unresolved", collection: "loading_histories", index, path,
            message: `${id} does not resolve to a Measurement Device of literature source ${history.source_id}.` });
      } else if (device.test_id !== history.test_id) {
        errors.push({ code: "measurement_device_cross_test_reference", collection: "loading_histories", index, path,
          message: `${id} belongs to Test ${device.test_id}, not to Test ${history.test_id} of Loading History ${history.loading_id}.` });
      }
    }
  });
  return { valid: errors.length === 0, errors };
}
