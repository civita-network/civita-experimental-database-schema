// Data entity (CIVITA-ADR-EDB-0023, DAT-D01 to DAT-D15): resource integrity, validation schema generation and the
// three implemented validation levels of DAT-D13:
//   (1) structural validation against the generated Draft 2020-12 schema;
//   (2) local scientific consistency of one record (tools/data/core.mjs, shared with the CIVITA Browser);
//   (3) external CSV file validation within a dataset package, with safe dataset-relative resolution.
// Level (4), dataset-level validation (identifier uniqueness, Test and Measurement Device resolution), is documented
// and deferred: those checks are reported as not evaluated. Records and files are never modified, expressions are never
// evaluated, and validity does not imply experimental accuracy or scientific reliability.
import { existsSync, lstatSync, readFileSync, realpathSync } from "node:fs";
import { createRequire } from "node:module";
import { isAbsolute, join, relative, resolve, sep } from "node:path";
import {
  COLUMN_PROPERTIES, DATA_TYPES, EXTRACTION_METHODS, OPTIONAL_PROPERTIES, PROVENANCE_PROPERTIES, QUANTITY_ORIGINS,
  REQUIRED_PROPERTIES, ROLES, SOURCE_PRESENTATIONS, STATISTICS, STATUS, STORAGE_TYPES, checkDataRecord, checkObservations,
  createContext, parseDataCsv, storageReferenceIssue, summarize,
} from "../data/core.mjs";

export * from "../data/core.mjs";

const require = createRequire(import.meta.url);
const Ajv2020 = require("ajv/dist/2020").default;

export const dataSchemaUrl = new URL("../../data.schema.json", import.meta.url);
export const UNITS_LIBRARY_PATH = "libraries/units/units_types.json";
export const UNITS_LIBRARY_COMPATIBILITY_COPY = "concrete-experimental-database-vocab/units_types.json";
export const PHYSICAL_QUANTITIES_LIBRARY_PATH = "libraries/physical_quantities/physical_quantities.json";

/** The approved controlled vocabularies of the Data entity, in approved order, keyed by vocabulary file. */
export const APPROVED_VOCABULARIES = Object.freeze({
  "data_column_types.json": { field: "data_type", terms: DATA_TYPES },
  "statistical_descriptors.json": { field: "statistic", terms: STATISTICS },
  "data_column_roles.json": { field: "role", terms: Object.keys(ROLES) },
  "source_presentation_types.json": { field: "source_presentation", terms: SOURCE_PRESENTATIONS },
  "extraction_methods.json": { field: "extraction_methods", terms: EXTRACTION_METHODS },
  "quantity_origins.json": { field: "quantity_origin", terms: QUANTITY_ORIGINS },
  "data_storage_types.json": { field: "type", terms: STORAGE_TYPES },
});
const METADATA_KEYS = ["id", "title", "description", "type", "version", "status", "repository"];
const CUSTOM_KEYWORDS = ["metadata", "x-civita-vocabulary", "x-civita-physical-quantities-library", "x-civita-units-library"];

export class DataResourceError extends Error {
  constructor(issues) {
    super("Invalid Data resources:\n" + issues.map(({ path, message }) => `- ${path}: ${message}`).join("\n"));
    this.name = "DataResourceError";
    this.code = "resource_invalid";
    this.issues = issues;
  }
}

const readJson = (path) => JSON.parse(readFileSync(path, "utf8"));
const isObject = (value) => value !== null && typeof value === "object" && !Array.isArray(value);

/** Every schema node annotated with x-civita-vocabulary, with its JSON pointer. */
function vocabularyNodes(node, pointer = "", found = []) {
  if (Array.isArray(node)) node.forEach((item, index) => vocabularyNodes(item, `${pointer}/${index}`, found));
  else if (isObject(node)) {
    if (typeof node["x-civita-vocabulary"] === "string") found.push({ pointer, node });
    for (const [key, value] of Object.entries(node)) vocabularyNodes(value, `${pointer}/${key}`, found);
  }
  return found;
}

/**
 * Reads the schema, its vocabularies and the CIVITA-wide libraries. With commonSchemaDir or CIVITA_COMMON_SCHEMA_DIR
 * (a civita-schema checkout), the authoritative Units Library and Physical Quantities Library are read. Without it,
 * units use the nonauthoritative, CI-verified compatibility copy and the Physical Quantities Library is unavailable,
 * so quantity checks are reported as not evaluated. physicalQuantities may also be supplied explicitly (for example a
 * clearly identified synthetic test library).
 */
export function loadAuthoritativeDataResources({ commonSchemaDir = process.env.CIVITA_COMMON_SCHEMA_DIR, physicalQuantities } = {}) {
  const schema = readJson(dataSchemaUrl);
  const vocabularies = {};
  for (const { node } of vocabularyNodes(schema)) {
    const file = node["x-civita-vocabulary"].split("/").pop();
    vocabularies[file] ??= readJson(new URL(node["x-civita-vocabulary"], dataSchemaUrl));
  }
  let units;
  let unitsLibrarySource;
  let physicalQuantitiesSource = physicalQuantities ? "supplied" : "unavailable";
  if (commonSchemaDir) {
    const dir = isAbsolute(commonSchemaDir) ? commonSchemaDir : resolve(commonSchemaDir);
    const unitsPath = join(dir, UNITS_LIBRARY_PATH);
    if (!existsSync(unitsPath)) throw new DataResourceError([{ path: unitsPath, message: "the civita-schema checkout has no Units Library" }]);
    units = readJson(unitsPath);
    unitsLibrarySource = "authoritative";
    const quantitiesPath = join(dir, PHYSICAL_QUANTITIES_LIBRARY_PATH);
    if (!physicalQuantities && existsSync(quantitiesPath)) {
      physicalQuantities = readJson(quantitiesPath);
      physicalQuantitiesSource = "authoritative";
    }
  } else {
    units = readJson(new URL(`../../${UNITS_LIBRARY_COMPATIBILITY_COPY}`, import.meta.url));
    unitsLibrarySource = "compatibility_copy";
  }
  return { schema, vocabularies, units, unitsLibrarySource, physicalQuantities, physicalQuantitiesSource };
}

/** Integrity of the schema and vocabularies against the approved decisions. Returns { path, message } issues. */
export function checkDataResources({ schema, vocabularies }) {
  const issues = [];
  const add = (path, message) => issues.push({ path, message });
  if (schema?.metadata?.version !== "1.0.0" || schema?.metadata?.status !== "draft") add("data.schema.json/metadata", "must remain version 1.0.0, status draft (CIVITA-ADR-0004)");
  const properties = Object.keys(schema?.properties ?? {});
  const expected = [...REQUIRED_PROPERTIES.slice(0, 3), "name", "description", "test_repeat_id", "specimen_label",
    "number_of_specimens", "columns", "storage", "provenance", "plots", "notes"];
  if (properties.join(",") !== expected.join(",")) add("data.schema.json/properties", `must define exactly ${expected.join(", ")} (DAT-D12)`);
  if (schema?.additionalProperties !== false) add("data.schema.json", "must reject undeclared properties (DAT-D12)");
  if ((schema?.required ?? []).join(",") !== REQUIRED_PROPERTIES.join(",")) add("data.schema.json/required", `must require exactly ${REQUIRED_PROPERTIES.join(", ")}`);
  if (OPTIONAL_PROPERTIES.some((name) => !properties.includes(name))) add("data.schema.json/properties", "must define every optional property of DAT-D12");
  const column = schema?.$defs?.column;
  if (Object.keys(column?.properties ?? {}).join(",") !== COLUMN_PROPERTIES.join(",") || column?.additionalProperties !== false) {
    add("data.schema.json/$defs/column", `must define exactly ${COLUMN_PROPERTIES.join(", ")} and reject other properties`);
  }
  if ((column?.required ?? []).join(",") !== "name,data_type") add("data.schema.json/$defs/column/required", "must require exactly name and data_type");
  const provenance = Object.keys(schema?.$defs?.provenance?.properties ?? {});
  if (provenance.join(",") !== PROVENANCE_PROPERTIES.join(",") || schema?.$defs?.provenance?.additionalProperties !== false) {
    add("data.schema.json/$defs/provenance", `must define exactly ${PROVENANCE_PROPERTIES.join(", ")}`);
  }
  for (const { pointer, node } of vocabularyNodes(schema)) {
    if (!isObject(node.not) || Object.keys(node.not).length || node.enum !== undefined) add(`data.schema.json#${pointer}`, "must fail closed with not: {} until the vocabulary is resolved");
  }
  const files = Object.keys(APPROVED_VOCABULARIES);
  for (const file of files) {
    const { field, terms } = APPROVED_VOCABULARIES[file];
    const vocabulary = vocabularies?.[file];
    const at = `concrete-experimental-database-vocab/${file}`;
    if (!isObject(vocabulary)) { add(at, "is missing"); continue; }
    if (!isObject(vocabulary.metadata) || METADATA_KEYS.some((key) => typeof vocabulary.metadata[key] !== "string" || !vocabulary.metadata[key])) add(`${at}/metadata`, `must state ${METADATA_KEYS.join(", ")}`);
    else if (vocabulary.metadata.version !== "1.0.0" || vocabulary.metadata.status !== "draft") add(`${at}/metadata`, "must remain version 1.0.0, status draft");
    if (vocabulary.vocabulary_name !== file.replace(/\.json$/, "") || vocabulary.field_name !== field || vocabulary.naming_convention !== "lowercase_underscore_separated") {
      add(at, `must name vocabulary ${file.replace(/\.json$/, "")}, field ${field}, lowercase_underscore_separated`);
    }
    const actual = Array.isArray(vocabulary.entries) ? vocabulary.entries.map((entry) => entry?.term) : [];
    if (actual.join(",") !== terms.join(",")) add(`${at}/entries`, `must hold exactly the approved terms in order: ${terms.join(", ")}`);
    for (const [index, entry] of (vocabulary.entries ?? []).entries()) {
      if (typeof entry?.definition !== "string" || !entry.definition.trim()) add(`${at}/entries/${index}/definition`, "must be a nonempty definition");
      if (["other", "unknown", "unspecified"].includes(entry?.term)) add(`${at}/entries/${index}`, "fallback terms are not admissible");
    }
  }
  const roles = vocabularies?.["data_column_roles.json"]?.entries ?? [];
  for (const entry of roles) if (ROLES[entry.term] !== entry.data_type) add(`data_column_roles.json/${entry.term}`, `must require data_type ${ROLES[entry.term]} (DAT-D12)`);
  return issues;
}

/** Generated validation schema: every fail-closed vocabulary node admits exactly the terms of its vocabulary. */
export function buildDataValidationSchema(resources) {
  const issues = checkDataResources(resources);
  if (issues.length) throw new DataResourceError(issues);
  const schema = structuredClone(resources.schema);
  for (const { node } of vocabularyNodes(schema)) {
    const file = node["x-civita-vocabulary"].split("/").pop();
    delete node.not;
    node.enum = resources.vocabularies[file].entries.map(({ term }) => term);
  }
  return schema;
}

/**
 * Resolves a dataset-relative reference inside the dataset package. The reference must be admissible
 * (storageReferenceIssue) and its real path, after symbolic links are resolved, must be a regular file inside the
 * real package root. Returns { status: "resolved", path } or { status: "invalid" | "missing", message }.
 */
export function resolvePackageFile(packageRoot, reference) {
  const issue = storageReferenceIssue(reference);
  if (issue) return { status: "invalid", message: issue };
  let root;
  try { root = realpathSync(packageRoot); } catch { return { status: "invalid", message: "the dataset package root does not exist" }; }
  const target = resolve(root, ...reference.split("/"));
  const lexical = relative(root, target);
  if (lexical.startsWith("..") || isAbsolute(lexical)) return { status: "invalid", message: "the reference leaves the dataset package" };
  if (!existsSync(target)) return { status: "missing", message: `${reference} does not exist in the dataset package` };
  const real = realpathSync(target);
  if (real !== root && !real.startsWith(root + sep)) return { status: "invalid", message: "the reference resolves outside the dataset package" };
  if (!lstatSync(real).isFile()) return { status: "invalid", message: `${reference} is not a regular file` };
  return { status: "resolved", path: real };
}

/** Strict UTF-8 decoding: malformed byte sequences are an error, never replaced. */
export function decodeUtf8(bytes) {
  return new TextDecoder("utf-8", { fatal: true, ignoreBOM: false }).decode(bytes);
}

export function createDataValidator(resources = loadAuthoritativeDataResources()) {
  const validationSchema = buildDataValidationSchema(resources);
  const ajv = new Ajv2020({ allErrors: true, strict: true, strictRequired: false, allowUnionTypes: true });
  for (const keyword of CUSTOM_KEYWORDS) ajv.addKeyword(keyword);
  const validateStructure = ajv.compile(validationSchema);
  const context = createContext({ physicalQuantities: resources.physicalQuantities, units: resources.units });

  /**
   * Validates one record. packageRoot is the dataset package directory against which a CSV reference is resolved.
   * Without packageRoot the external file context is intentionally unavailable and file checks are not evaluated;
   * with it, a missing referenced file is an error (DAT-D13).
   */
  function validateDataRecord(record, { packageRoot } = {}) {
    const checks = [];
    const add = (check, status, path, message) => checks.push(message === undefined ? { check, status, path } : { check, status, path, message });
    if (!validateStructure(record)) {
      for (const error of validateStructure.errors) add("structural", STATUS.FAILED, error.instancePath || "/", error.message);
      add("local_consistency", STATUS.NOT_EVALUATED, "/", "the record is structurally invalid");
      return summarize(checks);
    }
    add("structural", STATUS.PASSED, "/");
    checks.push(...checkDataRecord(record, context));
    if (record.storage.type !== "csv") add("csv_file", STATUS.NOT_APPLICABLE, "/storage");
    else if (storageReferenceIssue(record.storage.path)) add("csv_file", STATUS.NOT_EVALUATED, "/storage/path", "the reference is inadmissible");
    else if (packageRoot === undefined) add("csv_file", STATUS.NOT_EVALUATED, "/storage/path", "the dataset package is unavailable; file checks were not evaluated");
    else {
      const file = resolvePackageFile(packageRoot, record.storage.path);
      if (file.status !== "resolved") add("csv_file", STATUS.FAILED, "/storage/path", file.message);
      else {
        let text;
        try { text = decodeUtf8(readFileSync(file.path)); } catch { add("csv_encoding", STATUS.FAILED, "/storage/path", "the file is not valid UTF-8"); }
        if (text !== undefined) {
          add("csv_file", STATUS.PASSED, "/storage/path");
          add("csv_encoding", STATUS.PASSED, "/storage/path");
          const parsed = parseDataCsv(text, record.columns);
          if (parsed.issues) for (const { code, path, message } of parsed.issues) add(code, STATUS.FAILED, path, message);
          else {
            add("csv_syntax", STATUS.PASSED, "/storage/path");
            checkObservations(record, parsed.rows, add, "/storage/path");
          }
        }
      }
    }
    return summarize(checks);
  }

  return { validateDataRecord, validationSchema, context };
}
