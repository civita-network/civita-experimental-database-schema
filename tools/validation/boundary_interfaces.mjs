// Boundary Interfaces entity (CIVITA-ADR-EDB-0014): resource integrity, validation schema
// generation, structural validation and local intrinsic semantic validation.
import { createHash } from "node:crypto";
import { lstatSync, readFileSync, realpathSync, statSync } from "node:fs";
import { createRequire } from "node:module";
import { join, resolve, sep } from "node:path";
import { fileURLToPath } from "node:url";
// The authoritative CIVITA canonical identifier rule, shared with the Tests entity (TST-20, BI-12).
import { CANONICAL_IDENTIFIER } from "./tests.mjs";

export { CANONICAL_IDENTIFIER };

const require = createRequire(import.meta.url);
const Ajv2020 = require("ajv/dist/2020").default;

export const boundaryInterfacesSchemaUrl = new URL("../../boundary_interfaces.schema.json", import.meta.url);
export const SCHEMA_FILE = "boundary_interfaces.schema.json";
export const VOCABULARY_FILE = "boundary_interface_types.json";
export const BOUNDARY_INTERFACE_TYPE_DEFINITION_POINTER = "#/$defs/boundary_interface_types/$defs/";

/** Keys of a vocabulary entry: every approved definition documents these (BI-11a). */
export const REQUIRED_ENTRY_KEYS = Object.freeze(["term", "definition", "scope", "limitations", "aliases", "schema"]);
/** Optional companion documentation and reference illustrations of a vocabulary entry (BI-11a). */
export const OPTIONAL_ENTRY_KEYS = Object.freeze(["documentation", "illustrations"]);

const SYNTHETIC_TERM_PREFIX = "synthetic_";
const CUSTOM_KEYWORDS = ["metadata", "x-civita-vocabulary", "x-civita-unit"];
const METADATA_KEYS = ["id", "title", "description", "type", "version", "status", "repository"];
const DEFINITION_KEYS = ["type", "description", "$comment", "properties", "required"];

// BI-F13 (CIVITA-ADR-EDB-0018, Option B): companion file references of Boundary Interface Type vocabulary entries are
// repository-root-relative paths, resolved against the root of civita-experimental-database-schema and restricted to
// the authorized directories below, with integrity verification and no parent-directory traversal. The convention
// applies to Boundary Interface Type companion resources only.
//   documentation: concrete-experimental-database-vocab/boundary_interface_types/{term}/{name}.md
//   illustrations: boundary-interface-figures/generated/{term}.svg, an illustration recorded as adopted in
//                  boundary-interface-figures/integrity.json, whose TikZ source and PDF are taken from that record.
export const repositoryRootUrl = new URL("../../", import.meta.url);
export const AUTHORIZED_COMPANION_DIRECTORIES = Object.freeze({
  documentation: "concrete-experimental-database-vocab/boundary_interface_types",
  illustrations: "boundary-interface-figures/generated",
});
export const FIGURE_DIRECTORY = "boundary-interface-figures";
export const FIGURE_INTEGRITY_FILE = `${FIGURE_DIRECTORY}/integrity.json`;
export const ADOPTED_ILLUSTRATION_STATUS = "adopted";
/** Paths of the three assets of the canonical illustration of a term, relative to the repository root (BIF-D12). */
export const illustrationAssetPaths = (term) => ({
  source: `${FIGURE_DIRECTORY}/tikz/${term}.tex`,
  pdf: `${FIGURE_DIRECTORY}/generated/${term}.pdf`,
  svg: `${FIGURE_DIRECTORY}/generated/${term}.svg`,
});
const SAFE_SEGMENT = /^[A-Za-z0-9][A-Za-z0-9._-]*$/;
const DOCUMENTATION_FILE_NAME = /^[a-z0-9][a-z0-9_-]*\.md$/;
const sha256 = (buffer) => createHash("sha256").update(buffer).digest("hex");

/**
 * Type-specific intrinsic semantic validators, keyed by canonical boundary interface type. Every
 * approved type needs an entry: a function, or null when its approved definition has no semantic
 * constraints beyond the schema (BI-14). A function receives a frozen copy of a structurally valid
 * record and returns { errors, warnings }, arrays of { code, path, message }.
 * platen: null. Its approved intrinsic constraints are expressed entirely in JSON Schema (PL-D10); no
 * platen-specific semantic validator is defined. Dataset-level compatibility checks are separate (BI-15).
 */
export const boundaryInterfaceTypeSemanticValidators = Object.freeze({ platen: null });

export class BoundaryInterfacesResourceError extends Error {
  constructor(issues) {
    super("Invalid Boundary Interfaces resources:\n" + issues.map(({ path, message }) => `- ${path}: ${message}`).join("\n"));
    this.name = "BoundaryInterfacesResourceError";
    this.code = "resource_invalid";
    this.issues = issues;
  }
}

const readJson = (url) => JSON.parse(readFileSync(url, "utf8"));
const isObject = (value) => value !== null && typeof value === "object" && !Array.isArray(value)
  && Object.getPrototypeOf(value) === Object.prototype;
const isText = (value) => typeof value === "string" && value.trim() !== "" && value === value.trim();
const vocabularyOf = (schema) => schema?.properties?.boundary_interface_type?.["x-civita-vocabulary"];

/** Reads boundary_interfaces.schema.json and the vocabulary it names. */
export function loadAuthoritativeBoundaryInterfacesResources() {
  const schema = readJson(boundaryInterfacesSchemaUrl);
  return {
    schema,
    boundaryInterfaceTypes: readJson(new URL(vocabularyOf(schema), boundaryInterfacesSchemaUrl)),
  };
}

/**
 * Syntactic BI-F13 check of one companion reference of the vocabulary entry of term. kind is "documentation" or
 * "illustrations". Returns null when the reference follows the convention, otherwise the reason it is refused:
 * URLs, absolute paths, backslashes, parent-directory traversal, empty or "." segments, characters outside
 * [A-Za-z0-9._-], unauthorized directories, a canonical identifier other than the entry's own, or a wrong format.
 */
export function companionReferenceIssue(kind, term, reference) {
  if (typeof reference !== "string" || reference === "") return "must be a nonempty repository-root-relative path";
  if (/[^\x21-\x7e]/.test(reference)) return "must consist of printable ASCII characters without spaces";
  if (/^[A-Za-z][A-Za-z0-9+.-]*:/.test(reference) || reference.startsWith("//")) return "must not be a URL";
  if (reference.startsWith("/") || /^[A-Za-z]:/.test(reference)) return "must not be an absolute path";
  if (reference.includes("\\")) return "must use / as the only path separator";
  const segments = reference.split("/");
  if (segments.includes("..")) return "must not traverse to a parent directory (..)";
  if (segments.some((segment) => segment === "" || segment === ".")) return "must not contain empty or . segments";
  if (segments.some((segment) => !SAFE_SEGMENT.test(segment))) {
    return "path segments must consist of letters, digits, dots, hyphens and underscores, starting with a letter or digit";
  }
  const directory = AUTHORIZED_COMPANION_DIRECTORIES[kind];
  if (!reference.startsWith(`${directory}/`)) return `must be in the authorized directory ${directory}/`;
  if (kind === "illustrations") {
    if (!reference.endsWith(".svg")) return "must reference the SVG format of the illustration (.svg)";
    const expected = illustrationAssetPaths(term).svg;
    if (reference !== expected) return `must be ${expected}: the illustration file name is the canonical identifier`;
    return null;
  }
  const own = `${directory}/${term}/`;
  if (!reference.startsWith(own)) return `must be in the companion directory of its canonical identifier, ${own}`;
  if (!DOCUMENTATION_FILE_NAME.test(reference.slice(own.length))) {
    return `must be a Markdown file (.md, lowercase name) directly in ${own}`;
  }
  return null;
}

/**
 * Securely reads a repository file below one authorized directory: the path is joined to the real repository root,
 * every component is checked to exist and not to be a symbolic link, the real path must remain inside the real
 * authorized directory, and the target must be a regular file. Returns { bytes } or { error }.
 */
export function readContainedRepositoryFile(reference, directory, { root = fileURLToPath(repositoryRootUrl) } = {}) {
  if (typeof reference !== "string" || !reference.startsWith(`${directory}/`)
    || reference.split("/").some((segment) => !SAFE_SEGMENT.test(segment) || /^\.+$/.test(segment))) {
    return { error: `must be a path below ${directory}/` };
  }
  let rootReal;
  try { rootReal = realpathSync(root); } catch { return { error: "the repository root cannot be resolved" }; }
  const authorized = resolve(rootReal, ...directory.split("/"));
  const absolute = resolve(rootReal, ...reference.split("/"));
  if (!absolute.startsWith(authorized + sep)) return { error: `resolves outside the authorized directory ${directory}/` };
  let current = rootReal;
  for (const segment of reference.split("/")) {
    current = join(current, segment);
    let stats;
    try { stats = lstatSync(current); } catch { return { error: `companion file ${reference} does not exist` }; }
    if (stats.isSymbolicLink()) return { error: `${reference} must not resolve through a symbolic link` };
  }
  let real;
  let authorizedReal;
  try { real = realpathSync(absolute); authorizedReal = realpathSync(authorized); } catch { return { error: `companion file ${reference} does not exist` }; }
  if (!real.startsWith(authorizedReal + sep)) return { error: `resolves outside the authorized directory ${directory}/` };
  if (!statSync(real).isFile()) return { error: `${reference} is not a regular file` };
  return { bytes: readFileSync(real) };
}

/**
 * Companion file access for the authoritative repository (BI-F13): read(reference) returns { bytes } or { error } for
 * a file below an authorized companion directory or the figure directory; integrity() returns the parsed figure
 * integrity register or { error }. Tests inject an equivalent in-memory object.
 */
export function authoritativeCompanionFiles({ root = fileURLToPath(repositoryRootUrl) } = {}) {
  return {
    read(reference) {
      const directory = [...Object.values(AUTHORIZED_COMPANION_DIRECTORIES), FIGURE_DIRECTORY]
        .find((candidate) => typeof reference === "string" && reference.startsWith(`${candidate}/`));
      if (directory === undefined) return { error: "is outside the authorized companion directories" };
      return readContainedRepositoryFile(reference, directory, { root });
    },
    integrity() {
      const result = readContainedRepositoryFile(FIGURE_INTEGRITY_FILE, FIGURE_DIRECTORY, { root });
      if (result.error) return { error: result.error };
      try { return JSON.parse(result.bytes.toString("utf8")); } catch (error) { return { error: `is not valid JSON: ${error.message}` }; }
    },
  };
}

const isSvg = (bytes) => /^(?:\uFEFF)?(?:<\?xml[^>]*\?>\s*)?<svg\b/.test(bytes.subarray(0, 512).toString("utf8"));
const isPdf = (bytes) => bytes.subarray(0, 5).equals(Buffer.from("%PDF-"));

// BI-F13 integrity verification of an illustration reference against boundary-interface-figures/integrity.json.
function checkIllustrationIntegrity(term, reference, svgBytes, companions, at, issues) {
  const report = (message) => issues.push({ path: at, message });
  if (!isSvg(svgBytes)) report(`${reference} is not an SVG document`);
  const integrity = companions.integrity();
  if (!isObject(integrity) || integrity.error !== undefined) {
    return report(`${FIGURE_INTEGRITY_FILE} ${integrity?.error ?? "is unavailable"}`);
  }
  const record = integrity.illustrations?.[term];
  if (!isObject(record)) return report(`has no illustration record for ${term} in ${FIGURE_INTEGRITY_FILE}`);
  if (record.status !== ADOPTED_ILLUSTRATION_STATUS) {
    return report(`references an illustration that has not been canonically adopted (${FIGURE_INTEGRITY_FILE} status ${record.status})`);
  }
  const expected = illustrationAssetPaths(term);
  for (const key of ["source", "pdf", "svg"]) {
    if (record[key] !== expected[key]) report(`${FIGURE_INTEGRITY_FILE} ${term}.${key} must be ${expected[key]}`);
  }
  if (record.svg_sha256 !== sha256(svgBytes)) report(`${reference}: checksum mismatch with ${FIGURE_INTEGRITY_FILE}`);
  for (const key of ["source", "pdf"]) {
    const asset = companions.read(expected[key]);
    if (asset.error !== undefined) { report(`${expected[key]}: ${asset.error}`); continue; }
    if (record[`${key}_sha256`] !== sha256(asset.bytes)) report(`${expected[key]}: checksum mismatch with ${FIGURE_INTEGRITY_FILE}`);
    if (key === "pdf" && !isPdf(asset.bytes)) report(`${expected[key]} is not a PDF document`);
  }
}

function checkCompanions(entry, term, path, companions, issues) {
  const checkReference = (kind, value, at) => {
    const problem = companionReferenceIssue(kind, term, value);
    if (problem !== null) {
      issues.push({ path: at, message: `${JSON.stringify(value)} ${problem} (BI-F13 repository-root-relative companion reference)` });
      return null;
    }
    const result = companions.read(value);
    if (result.error !== undefined) {
      issues.push({ path: at, message: result.error.startsWith("companion file") ? result.error : `${value} ${result.error}` });
      return null;
    }
    return result.bytes;
  };
  if (Object.hasOwn(entry, "documentation")) {
    const list = entry.documentation;
    if (!Array.isArray(list) || list.length === 0 || new Set(list).size !== list.length) {
      issues.push({ path: `${path}/documentation`, message: "must be a nonempty array of distinct companion file paths" });
    } else list.forEach((file, index) => checkReference("documentation", file, `${path}/documentation/${index}`));
  }
  if (Object.hasOwn(entry, "illustrations")) {
    const list = entry.illustrations;
    if (!Array.isArray(list) || list.length === 0) {
      issues.push({ path: `${path}/illustrations`, message: "must be a nonempty array of { file, caption }" });
      return;
    }
    const files = new Set();
    list.forEach((item, index) => {
      const at = `${path}/illustrations/${index}`;
      if (!isObject(item) || Object.keys(item).sort().join() !== "caption,file") {
        issues.push({ path: at, message: "must contain exactly file and caption" });
        return;
      }
      if (!isText(item.caption)) issues.push({ path: `${at}/caption`, message: "must be a nonempty string" });
      if (files.has(item.file)) issues.push({ path: `${at}/file`, message: `repeats illustration ${item.file}` });
      files.add(item.file);
      const bytes = checkReference("illustrations", item.file, `${at}/file`);
      if (bytes !== null) checkIllustrationIntegrity(term, item.file, bytes, companions, `${at}/file`, issues);
    });
  }
}

function checkVocabulary(vocabulary, synthetic, companions, issues) {
  const file = VOCABULARY_FILE;
  const report = (path, message) => issues.push({ path: file + path, message });
  if (!isObject(vocabulary)) {
    report("", "must be a JSON object");
    return [];
  }
  const { metadata } = vocabulary;
  if (!isObject(metadata)) report("/metadata", "must be an object");
  else {
    for (const key of METADATA_KEYS) if (!isText(metadata[key])) report(`/metadata/${key}`, "must be a nonempty string");
    if (metadata.type !== "vocabulary") report("/metadata/type", "must be vocabulary");
    if ((metadata.synthetic === true) !== synthetic) {
      report("/metadata/synthetic", synthetic
        ? "synthetic fixtures must declare synthetic: true"
        : "authoritative vocabularies must not be synthetic");
    }
  }
  if (vocabulary.vocabulary_name !== "boundary_interface_types") report("/vocabulary_name", "must be boundary_interface_types");
  if (vocabulary.field_name !== "boundary_interface_type") report("/field_name", "must be boundary_interface_type");
  if (vocabulary.naming_convention !== "lowercase_underscore_separated") report("/naming_convention", "must be lowercase_underscore_separated");
  if (!Array.isArray(vocabulary.entries)) {
    report("/entries", "must be an array");
    return [];
  }
  const terms = [];
  vocabulary.entries.forEach((entry, index) => {
    const path = `/entries/${index}`;
    if (!isObject(entry)) return report(path, "must be an object");
    for (const key of REQUIRED_ENTRY_KEYS) if (!Object.hasOwn(entry, key)) report(`${path}/${key}`, "is required");
    for (const key of Object.keys(entry)) if (!REQUIRED_ENTRY_KEYS.includes(key) && !OPTIONAL_ENTRY_KEYS.includes(key)) {
      report(`${path}/${key}`, "is not admissible: entries have no individual version, status or other properties");
    }
    const { term } = entry;
    if (typeof term !== "string" || !CANONICAL_IDENTIFIER.test(term)) return report(`${path}/term`, "must be lowercase_underscore_separated");
    if (terms.includes(term)) report(`${path}/term`, `duplicates canonical identifier ${term}`);
    if (term.startsWith(SYNTHETIC_TERM_PREFIX) !== synthetic) {
      report(`${path}/term`, synthetic
        ? `synthetic fixture terms must start with ${SYNTHETIC_TERM_PREFIX}`
        : "synthetic terms are not admissible in authoritative resources");
    }
    for (const key of ["definition", "scope", "limitations"]) {
      if (!isText(entry[key])) report(`${path}/${key}`, "must be a nonempty string");
    }
    const pointer = `${SCHEMA_FILE}${BOUNDARY_INTERFACE_TYPE_DEFINITION_POINTER}${term}`;
    if (entry.schema !== pointer) report(`${path}/schema`, `must be ${pointer}`);
    if (CANONICAL_IDENTIFIER.test(term)) checkCompanions(entry, term, file + path, companions, issues);
    terms.push(term);
  });
  return terms;
}

// BI-12 (reusing TST-05/05a and TST-20): aliases follow the canonical identifier syntax and are
// compared literally. Nonconforming aliases are rejected, never normalized or repaired.
function checkAliases(vocabulary, terms, issues) {
  const canonical = new Set(terms);
  const occurrences = new Map();
  vocabulary.entries.forEach((entry, index) => {
    if (!isObject(entry) || typeof entry.term !== "string" || !Object.hasOwn(entry, "aliases")) return;
    const path = `${VOCABULARY_FILE}/entries/${index}`;
    if (!Array.isArray(entry.aliases)) return issues.push({ path: `${path}/aliases`, message: "must be an array" });
    const own = new Set();
    entry.aliases.forEach((item, position) => {
      const at = `${path}/aliases/${position}`;
      if (!isObject(item) || Object.keys(item).sort().join() !== "alias,ambiguous") {
        return issues.push({ path: at, message: "must contain exactly alias and ambiguous" });
      }
      if (typeof item.ambiguous !== "boolean") issues.push({ path: `${at}/ambiguous`, message: "must be a Boolean" });
      if (typeof item.alias !== "string" || !CANONICAL_IDENTIFIER.test(item.alias)) {
        return issues.push({ path: `${at}/alias`, message: "must follow the CIVITA canonical identifier syntax "
          + "(lowercase letters and digits separated by single underscores, starting with a letter); "
          + "nonconforming aliases are rejected, not normalized" });
      }
      const key = item.alias;
      if (own.has(key)) issues.push({ path: `${at}/alias`, message: `repeats alias "${key}" of ${entry.term}` });
      own.add(key);
      if (canonical.has(key)) issues.push({ path: `${at}/alias`, message: `coincides with canonical identifier ${key}` });
      if (!occurrences.has(key)) occurrences.set(key, []);
      occurrences.get(key).push({ at, term: entry.term, ambiguous: item.ambiguous });
    });
  });
  for (const list of occurrences.values()) {
    const owners = new Set(list.map(({ term }) => term));
    if (owners.size < 2) continue;
    for (const { at, ambiguous } of list) {
      if (ambiguous !== true) {
        issues.push({ path: `${at}/ambiguous`, message: `alias is shared by ${[...owners].join(", ")} and must be ambiguous` });
      }
    }
  }
}

function resolveLocal(schema, definition) {
  if (typeof definition?.$ref !== "string" || !definition.$ref.startsWith("#/")) return definition;
  const target = definition.$ref.slice(2).split("/")
    .map((part) => part.replace(/~1/g, "/").replace(/~0/g, "~"))
    .reduce((node, part) => (isObject(node) ? node[part] : undefined), schema);
  return isObject(target) ? { ...target, ...definition } : definition;
}

function checkParameters(schema, parameters, path, issues) {
  if (parameters === false) return [];
  const report = (at, message) => issues.push({ path: path + at, message });
  if (!isObject(parameters)) {
    report("", "must be false (approved zero-parameter definition) or a parameters object schema");
    return [];
  }
  if (parameters.type !== "object") report("/type", "must be object");
  if (parameters.additionalProperties !== false) report("/additionalProperties", "must be false: arbitrary parameters are not admissible");
  const properties = parameters.properties;
  if (!isObject(properties) || Object.keys(properties).length === 0) {
    report("/properties", "must define at least one parameter; use false for an approved zero-parameter definition");
    return [];
  }
  for (const [name, definition] of Object.entries(properties)) {
    if (!CANONICAL_IDENTIFIER.test(name)) report(`/properties/${name}`, "parameter names must be lowercase_underscore_separated");
    if (!isObject(definition)) {
      report(`/properties/${name}`, "must be a schema object");
      continue;
    }
    const resolved = resolveLocal(schema, definition);
    if (definition.$ref !== undefined && resolved === definition) report(`/properties/${name}/$ref`, "must resolve to a local shared subschema");
    if (!isText(resolved.description)) report(`/properties/${name}/description`, "must describe the physical meaning");
    const types = [resolved.type].flat();
    if ((types.includes("number") || types.includes("integer")) && !isText(resolved["x-civita-unit"])) {
      report(`/properties/${name}/x-civita-unit`, "numerical parameters must state their canonical unit");
    }
  }
  const required = parameters.required ?? [];
  if (!Array.isArray(required) || required.some((name) => !Object.hasOwn(properties, name))) {
    report("/required", "must list defined parameters only");
    return [];
  }
  return required;
}

function checkDefinitions(schema, terms, issues) {
  const definitions = schema.$defs?.boundary_interface_types?.$defs;
  const base = `${SCHEMA_FILE}/$defs/boundary_interface_types/$defs`;
  if (!isObject(definitions)) return issues.push({ path: base, message: "must be an object" });
  for (const term of terms) if (!Object.hasOwn(definitions, term)) {
    issues.push({ path: `${VOCABULARY_FILE}/${term}`, message: `has no boundary interface type definition in ${SCHEMA_FILE}` });
  }
  for (const [term, definition] of Object.entries(definitions)) {
    const path = `${base}/${term}`;
    if (!terms.includes(term)) {
      issues.push({ path, message: `is not an approved ${VOCABULARY_FILE} entry; keep proposed definitions outside authoritative resources` });
    }
    if (!isObject(definition)) {
      issues.push({ path, message: "must be a schema object" });
      continue;
    }
    for (const key of Object.keys(definition)) if (!DEFINITION_KEYS.includes(key)) {
      issues.push({ path: `${path}/${key}`, message: "is not admissible: definitions constrain parameters only" });
    }
    if (definition.type !== "object") issues.push({ path: `${path}/type`, message: "must be object" });
    if (!isText(definition.description)) issues.push({ path: `${path}/description`, message: "must reference the approval record" });
    const properties = definition.properties;
    if (!isObject(properties) || Object.keys(properties).join() !== "parameters") {
      issues.push({ path: `${path}/properties`, message: "must explicitly define exactly parameters (false for an approved zero-parameter definition); "
        + "a definition without it is incomplete" });
      continue;
    }
    const requiredParameters = checkParameters(schema, properties.parameters, `${path}/properties/parameters`, issues);
    const mustRequire = requiredParameters.length > 0;
    const required = definition.required ?? [];
    if (!Array.isArray(required) || required.some((key) => key !== "parameters") || required.includes("parameters") !== mustRequire) {
      issues.push({ path: `${path}/required`, message: mustRequire
        ? "must be [\"parameters\"] because the definition has mandatory parameters"
        : "must not require parameters, because the definition has no mandatory parameters" });
    }
  }
}

/**
 * Checks the consistency of boundary_interfaces.schema.json and boundary_interface_types.json.
 * Returns issues { path, message }; an empty array means the resources are consistent.
 * companionFiles resolves companion documentation and illustrations under the BI-F13 convention (see
 * authoritativeCompanionFiles); it defaults to the authoritative repository files.
 */
export function checkBoundaryInterfacesResources({ schema, boundaryInterfaceTypes },
  { syntheticTestFixture = false, companionFiles = authoritativeCompanionFiles() } = {}) {
  const issues = [];
  const synthetic = syntheticTestFixture === true;
  if (!isObject(schema) || !isObject(schema.properties) || !isObject(schema.properties.boundary_interface_type)) {
    return [{ path: SCHEMA_FILE, message: "must be a JSON Schema object defining boundary_interface_type" }];
  }
  const vocabulary = vocabularyOf(schema);
  if (vocabulary !== `concrete-experimental-database-vocab/${VOCABULARY_FILE}`) {
    issues.push({ path: `${SCHEMA_FILE}/properties/boundary_interface_type/x-civita-vocabulary`,
      message: `must be concrete-experimental-database-vocab/${VOCABULARY_FILE}` });
  }
  const terms = checkVocabulary(boundaryInterfaceTypes, synthetic, companionFiles, issues);
  if (Array.isArray(boundaryInterfaceTypes?.entries)) checkAliases(boundaryInterfaceTypes, terms, issues);
  checkDefinitions(schema, terms, issues);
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
 * Builds the standard Draft 2020-12 validation schema: exact vocabulary membership and dispatch
 * from each approved boundary interface type to its definition. With an empty vocabulary the
 * type keeps "not": {} (an empty enum is not a valid schema), so every record is rejected.
 * Throws BoundaryInterfacesResourceError when the resources are inconsistent.
 */
export function buildBoundaryInterfacesValidationSchema(resources, options = {}) {
  const issues = checkBoundaryInterfacesResources(resources, options);
  if (issues.length > 0) throw new BoundaryInterfacesResourceError(issues);
  const schema = structuredClone(resources.schema);
  const terms = resources.boundaryInterfaceTypes.entries.map(({ term }) => term);
  const type = schema.properties.boundary_interface_type;
  delete type.not;
  delete type.enum;
  if (terms.length > 0) type.enum = terms;
  else type.not = {};
  const dispatch = terms.map((term) => ({
    if: { required: ["boundary_interface_type"], properties: { boundary_interface_type: { const: term } } },
    then: { $ref: BOUNDARY_INTERFACE_TYPE_DEFINITION_POINTER + term },
  }));
  if (dispatch.length > 0) schema.allOf = [...(schema.allOf ?? []), ...dispatch];
  delete schema.metadata;
  stripAnnotations(schema);
  return schema;
}

export function createBoundaryInterfacesAjv() {
  // Dispatched clauses refer to properties defined at the record root.
  return new Ajv2020({ allErrors: true, strict: true, strictRequired: false, keywords: CUSTOM_KEYWORDS });
}

function deepFreeze(value) {
  if (value && typeof value === "object") {
    Object.values(value).forEach(deepFreeze);
    Object.freeze(value);
  }
  return value;
}

function checkIssues(list, term, kind) {
  if (list === undefined) return [];
  if (!Array.isArray(list) || list.some((item) => !isObject(item) || !isText(item.code)
    || typeof item.path !== "string" || !isText(item.message))) {
    throw new BoundaryInterfacesResourceError([{ path: `semantic validator ${term}`, message: `returned malformed ${kind}` }]);
  }
  return list.map((item) => ({ code: item.code, path: item.path, message: item.message }));
}

/**
 * Creates a Boundary Interfaces record validator. Without options it uses the authoritative
 * resources and semantic validator registry. Pass syntheticTestFixture: true only with explicitly
 * injected synthetic schema, boundaryInterfaceTypes and semanticValidators in tests.
 */
export function createBoundaryInterfacesValidator(options = {}) {
  const syntheticTestFixture = options.syntheticTestFixture === true;
  const injected = ["schema", "boundaryInterfaceTypes", "semanticValidators"].filter((key) => options[key] !== undefined);
  if (syntheticTestFixture && injected.length !== 3) {
    throw new TypeError("Synthetic fixtures must inject schema, boundaryInterfaceTypes and semanticValidators.");
  }
  const resources = injected.length === 3 ? options : { ...loadAuthoritativeBoundaryInterfacesResources(), ...options };
  const semanticValidators = resources.semanticValidators ?? boundaryInterfaceTypeSemanticValidators;
  const checkOptions = { syntheticTestFixture };
  if (options.companionFiles !== undefined) checkOptions.companionFiles = options.companionFiles;

  const ajv = createBoundaryInterfacesAjv();
  if (!ajv.validateSchema(resources.schema)) {
    throw new BoundaryInterfacesResourceError([{ path: SCHEMA_FILE, message: ajv.errorsText(ajv.errors) }]);
  }
  const validationSchema = buildBoundaryInterfacesValidationSchema(resources, checkOptions);
  const terms = resources.boundaryInterfaceTypes.entries.map(({ term }) => term);
  if (!isObject(semanticValidators)) {
    throw new BoundaryInterfacesResourceError([{ path: "semantic validators", message: "must be an object" }]);
  }
  const registryIssues = [];
  for (const term of terms) {
    const entry = semanticValidators[term];
    if (!Object.hasOwn(semanticValidators, term) || (entry !== null && typeof entry !== "function")) {
      registryIssues.push({ path: `semantic validators/${term}`, message: "must be a function or null" });
    }
  }
  for (const term of Object.keys(semanticValidators)) if (!terms.includes(term)) {
    registryIssues.push({ path: `semantic validators/${term}`, message: "is not an approved boundary interface type" });
  }
  if (registryIssues.length > 0) throw new BoundaryInterfacesResourceError(registryIssues);

  const validateStructure = ajv.compile(validationSchema);
  const aliasOwners = new Map();
  for (const { term, aliases } of resources.boundaryInterfaceTypes.entries) for (const { alias } of aliases) {
    aliasOwners.set(alias, [...(aliasOwners.get(alias) ?? []), term]);
  }

  /**
   * Validates one record without modifying it. Returns { valid, errors, warnings,
   * missing_information }. Omitted optional information never produces an error, warning or
   * missing_information entry (BI-09, BI-14); missing_information is always empty and kept for
   * interface consistency with the Tests validator.
   */
  function validateBoundaryInterfaceRecord(record) {
    const errors = [];
    const warnings = [];
    const missing = [];
    const type = isObject(record) ? record.boundary_interface_type : undefined;
    if (typeof type === "string" && !terms.includes(type)) {
      // Exact match only: nonconforming input is never transformed into an alias or identifier.
      const owners = aliasOwners.get(type);
      errors.push(owners
        ? { code: "boundary_interface_type_alias", path: "/boundary_interface_type",
          message: `${type} is an alias of ${owners.join(", ")}. Submit a canonical identifier and preserve the original terminology in notes.` }
        : { code: "boundary_interface_type_not_approved", path: "/boundary_interface_type",
          message: `${type} is not a scientifically approved canonical boundary interface type.` });
    }
    if (!validateStructure(record)) {
      for (const { instancePath, keyword, message } of validateStructure.errors) {
        if (instancePath === "/boundary_interface_type" && errors.length > 0 && errors[0].path === "/boundary_interface_type") continue;
        errors.push({ code: `schema_${keyword}`, path: instancePath, message });
      }
      return { valid: false, errors, warnings, missing_information: missing };
    }
    const semantic = semanticValidators[type];
    if (semantic) {
      const result = semantic(deepFreeze(structuredClone(record)));
      if (!isObject(result)) {
        throw new BoundaryInterfacesResourceError([{ path: `semantic validator ${type}`, message: "must return { errors, warnings }" }]);
      }
      errors.push(...checkIssues(result.errors, type, "errors"));
      warnings.push(...checkIssues(result.warnings, type, "warnings"));
    }
    return { valid: errors.length === 0, errors, warnings, missing_information: missing };
  }

  return {
    validateBoundaryInterfaceRecord,
    validationSchema,
    admissibleBoundaryInterfaceTypes: Object.freeze([...terms]),
  };
}
