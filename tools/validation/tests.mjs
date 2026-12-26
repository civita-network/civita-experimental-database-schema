// Tests entity (CIVITA-ADR-EDB-0012): resource integrity, validation schema generation,
// structural validation and local semantic validation.
import { readFileSync } from "node:fs";
import { createRequire } from "node:module";

const require = createRequire(import.meta.url);
const Ajv2020 = require("ajv/dist/2020").default;

export const testsSchemaUrl = new URL("../../tests.schema.json", import.meta.url);
export const STANDARD_STATUSES = Object.freeze(["active", "withdrawn", "unknown"]);
export const TEST_TYPE_DEFINITION_POINTER = "#/$defs/test_types/$defs/";

/**
 * CIVITA canonical identifier syntax: lowercase letters and digits in underscore-separated
 * groups, starting with a letter; no uppercase letters, spaces, hyphens, other characters,
 * or leading, trailing or repeated underscores. Identical to IDENTIFIER_PATTERN of the
 * civita-schema Geometry Library validation. It applies to canonical test and conditioning
 * terms, parameter names and, under TST-20, test type aliases. Test-specific canonical-name
 * restrictions such as the omitted _test suffix are checked separately and do not apply to
 * aliases.
 */
export const CANONICAL_IDENTIFIER = /^[a-z][a-z0-9]*(?:_[a-z0-9]+)*$/;
const SYNTHETIC_TERM_PREFIX = "synthetic_";
const SYNTHETIC_STANDARD_PREFIX = "SYNTHETIC-";
const CUSTOM_KEYWORDS = ["metadata", "x-civita-vocabulary", "x-civita-test-standards", "x-civita-unit"];
const METADATA_KEYS = ["id", "title", "description", "type", "version", "status", "repository"];

/**
 * Test-specific semantic validators, keyed by canonical test type. Every approved test type
 * needs an entry: a function, or null when its approved definition has no semantic
 * constraints beyond the schema. A function receives a frozen copy of a structurally valid
 * record and returns { errors, warnings }, arrays of { code, path, message }.
 *
 * unconfined_compression (CIVITA-ADR-EDB-0015, UC-08): the approved local structural constraints are
 * complete; no intrinsic semantic rule is approved. Geometry, specimen, reinforcement and apparatus
 * compatibility (UC-03, UC-09) are deferred dataset-level checks.
 */
export const testTypeSemanticValidators = Object.freeze({
  unconfined_compression: null,
});

export class TestsResourceError extends Error {
  constructor(issues) {
    super("Invalid Tests resources:\n" + issues.map(({ path, message }) => `- ${path}: ${message}`).join("\n"));
    this.name = "TestsResourceError";
    this.code = "resource_invalid";
    this.issues = issues;
  }
}

const readJson = (url) => JSON.parse(readFileSync(url, "utf8"));
const isObject = (value) => value !== null && typeof value === "object" && !Array.isArray(value)
  && Object.getPrototypeOf(value) === Object.prototype;
const isText = (value) => typeof value === "string" && value.trim() !== "" && value === value.trim();
const vocabularyOf = (schema) => schema.properties.test_type["x-civita-vocabulary"];
const conditioningVocabularyOf = (schema) =>
  schema.properties.conditioning_history.items.properties.conditioning_type["x-civita-vocabulary"];

/** Reads tests.schema.json and the two vocabularies it names. */
export function loadAuthoritativeTestsResources() {
  const schema = readJson(testsSchemaUrl);
  return {
    schema,
    testTypes: readJson(new URL(vocabularyOf(schema), testsSchemaUrl)),
    conditioningTypes: readJson(new URL(conditioningVocabularyOf(schema), testsSchemaUrl)),
  };
}

function checkVocabulary(vocabulary, { file, name, field, entryKeys, synthetic }, issues) {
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
  if (vocabulary.vocabulary_name !== name) report("/vocabulary_name", `must be ${name}`);
  if (vocabulary.field_name !== field) report("/field_name", `must be ${field}`);
  if (!Array.isArray(vocabulary.entries)) {
    report("/entries", "must be an array");
    return [];
  }
  const terms = [];
  vocabulary.entries.forEach((entry, index) => {
    const path = `/entries/${index}`;
    if (!isObject(entry)) return report(path, "must be an object");
    const keys = Object.keys(entry).sort();
    if (keys.join() !== [...entryKeys].sort().join()) report(path, `must contain exactly ${entryKeys.join(", ")}`);
    const { term } = entry;
    if (typeof term !== "string" || !CANONICAL_IDENTIFIER.test(term)) return report(`${path}/term`, "must be lowercase_underscore_separated");
    if (terms.includes(term)) report(`${path}/term`, `duplicates canonical identifier ${term}`);
    if (term.startsWith(SYNTHETIC_TERM_PREFIX) !== synthetic) {
      report(`${path}/term`, synthetic
        ? `synthetic fixture terms must start with ${SYNTHETIC_TERM_PREFIX}`
        : "synthetic terms are not admissible in authoritative resources");
    }
    if (!isText(entry.definition)) report(`${path}/definition`, "must be a nonempty string");
    terms.push(term);
  });
  return terms;
}

// TST-20: aliases follow the canonical identifier syntax and are compared literally.
// Nonconforming aliases are rejected, never normalized or repaired.
function checkAliases(vocabulary, terms, file, issues) {
  const canonical = new Set(terms);
  const occurrences = new Map();
  vocabulary.entries.forEach((entry, index) => {
    if (!isObject(entry) || typeof entry.term !== "string") return;
    const path = `${file}/entries/${index}`;
    if (entry.term.endsWith("_test") || entry.term === "test") {
      issues.push({ path: `${path}/term`, message: "canonical identifiers omit the redundant _test suffix" });
    }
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
      if (own.has(key)) issues.push({ path: `${at}/alias`, message: `repeats alias "${item.alias}" of ${entry.term}` });
      own.add(key);
      if (canonical.has(key)) {
        issues.push({ path: `${at}/alias`, message: `coincides with canonical identifier ${key}` });
      }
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
    report("", "must be false (zero-parameter definition) or a parameters object schema");
    return [];
  }
  if (parameters.type !== "object") report("/type", "must be object");
  if (parameters.additionalProperties !== false) report("/additionalProperties", "must be false: arbitrary parameters are not admissible");
  const properties = parameters.properties;
  if (!isObject(properties) || Object.keys(properties).length === 0) {
    report("/properties", "must define at least one parameter; use false for a zero-parameter definition");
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

function checkDefinitions(schema, terms, synthetic, issues) {
  const definitions = schema.$defs?.test_types?.$defs;
  const catalogue = schema["x-civita-test-standards"];
  if (!isObject(definitions)) return issues.push({ path: "tests.schema.json/$defs/test_types/$defs", message: "must be an object" });
  if (!isObject(catalogue)) return issues.push({ path: "tests.schema.json/x-civita-test-standards", message: "must be an object" });

  for (const [designation, standard] of Object.entries(catalogue)) {
    const path = `tests.schema.json/x-civita-test-standards/${designation}`;
    if (!isText(designation)) issues.push({ path, message: "designations must be nonempty trimmed strings" });
    if (designation.startsWith(SYNTHETIC_STANDARD_PREFIX) !== synthetic) {
      issues.push({ path, message: synthetic
        ? `synthetic standards must start with ${SYNTHETIC_STANDARD_PREFIX}`
        : "synthetic standards are not admissible in authoritative resources" });
    }
    if (!isObject(standard) || Object.keys(standard).some((key) => !["status", "title"].includes(key))) {
      issues.push({ path, message: "must contain status and optional title only" });
      continue;
    }
    if (!STANDARD_STATUSES.includes(standard.status)) issues.push({ path: `${path}/status`, message: `must be one of ${STANDARD_STATUSES.join(", ")}` });
    if (standard.title !== undefined && !isText(standard.title)) issues.push({ path: `${path}/title`, message: "must be a nonempty string" });
  }

  const associated = new Set();
  for (const term of terms) if (!Object.hasOwn(definitions, term)) {
    issues.push({ path: `test_types.json/${term}`, message: "has no test type definition in tests.schema.json" });
  }
  for (const [term, definition] of Object.entries(definitions)) {
    const path = `tests.schema.json/$defs/test_types/$defs/${term}`;
    if (!terms.includes(term)) {
      issues.push({ path, message: "is not an approved test_types.json entry; keep proposed definitions outside authoritative resources" });
    }
    if (!isObject(definition)) {
      issues.push({ path, message: "must be a schema object" });
      continue;
    }
    for (const key of Object.keys(definition)) if (!["type", "description", "$comment", "properties", "required"].includes(key)) {
      issues.push({ path: `${path}/${key}`, message: "is not admissible: definitions constrain parameters and test_standard only" });
    }
    if (definition.type !== "object") issues.push({ path: `${path}/type`, message: "must be object" });
    const properties = definition.properties;
    if (!isObject(properties) || Object.keys(properties).sort().join() !== "parameters,test_standard") {
      issues.push({ path: `${path}/properties`, message: "must explicitly define exactly parameters and test_standard (false when none)" });
      continue;
    }
    const required = definition.required ?? [];
    const requiredParameters = checkParameters(schema, properties.parameters, `${path}/properties/parameters`, issues);
    const mustRequire = requiredParameters.length > 0;
    if (!Array.isArray(required) || required.some((key) => key !== "parameters") || required.includes("parameters") !== mustRequire) {
      issues.push({ path: `${path}/required`, message: mustRequire
        ? "must be [\"parameters\"] because the definition has mandatory parameters"
        : "must not require parameters, because the definition has no mandatory parameters" });
    }
    const standard = properties.test_standard;
    if (standard === false) continue;
    const designations = standard?.enum;
    if (!isObject(standard) || Object.keys(standard).join() !== "enum" || !Array.isArray(designations)
      || designations.length === 0 || new Set(designations).size !== designations.length) {
      issues.push({ path: `${path}/properties/test_standard`, message: "must be false or { enum } with distinct applicable designations" });
      continue;
    }
    for (const designation of designations) {
      if (typeof designation !== "string" || !Object.hasOwn(catalogue, designation)) {
        issues.push({ path: `${path}/properties/test_standard`, message: `${designation} has no x-civita-test-standards definition` });
      }
      associated.add(designation);
    }
  }
  for (const designation of Object.keys(catalogue)) if (!associated.has(designation)) {
    issues.push({ path: `tests.schema.json/x-civita-test-standards/${designation}`, message: "is not applicable to any approved test type" });
  }
}

/**
 * Checks the consistency of tests.schema.json, test_types.json and conditioning_types.json.
 * Returns issues { path, message }; an empty array means the resources are consistent.
 */
export function checkTestsResources({ schema, testTypes, conditioningTypes }, { syntheticTestFixture = false } = {}) {
  const issues = [];
  const synthetic = syntheticTestFixture === true;
  if (!isObject(schema) || !isObject(schema.properties)) return [{ path: "tests.schema.json", message: "must be a JSON Schema object" }];
  const terms = checkVocabulary(testTypes, {
    file: "test_types.json", name: "test_types", field: "test_type",
    entryKeys: ["term", "definition", "aliases", "schema"], synthetic,
  }, issues);
  checkVocabulary(conditioningTypes, {
    file: "conditioning_types.json", name: "conditioning_types", field: "conditioning_type",
    entryKeys: ["term", "definition"], synthetic,
  }, issues);
  if (Array.isArray(testTypes?.entries)) {
    checkAliases(testTypes, terms, "test_types.json", issues);
    testTypes.entries.forEach((entry, index) => {
      if (isObject(entry) && entry.schema !== `tests.schema.json${TEST_TYPE_DEFINITION_POINTER}${entry.term}`) {
        issues.push({ path: `test_types.json/entries/${index}/schema`, message: `must be tests.schema.json${TEST_TYPE_DEFINITION_POINTER}${entry.term}` });
      }
    });
  }
  checkDefinitions(schema, terms, synthetic, issues);
  return issues;
}

function setMembership(node, terms) {
  delete node.not;
  delete node.enum;
  // An empty enum is not a valid schema; "not": {} rejects every value.
  if (terms.length > 0) node.enum = terms;
  else node.not = {};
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
 * Builds the standard Draft 2020-12 validation schema: exact vocabulary membership and
 * dispatch from each approved test type to its definition. Throws TestsResourceError
 * when the resources are inconsistent.
 */
export function buildTestsValidationSchema(resources, options = {}) {
  const issues = checkTestsResources(resources, options);
  if (issues.length > 0) throw new TestsResourceError(issues);
  const schema = structuredClone(resources.schema);
  const terms = resources.testTypes.entries.map(({ term }) => term);
  setMembership(schema.properties.test_type, terms);
  setMembership(schema.properties.conditioning_history.items.properties.conditioning_type,
    resources.conditioningTypes.entries.map(({ term }) => term));
  const dispatch = terms.map((term) => ({
    if: { required: ["test_type"], properties: { test_type: { const: term } } },
    then: { $ref: TEST_TYPE_DEFINITION_POINTER + term },
  }));
  if (dispatch.length > 0) schema.allOf = [...(schema.allOf ?? []), ...dispatch];
  delete schema.metadata;
  stripAnnotations(schema);
  return schema;
}

export function createTestsAjv() {
  // Conditional and dispatched clauses refer to properties defined at the record root.
  return new Ajv2020({ allErrors: true, strict: true, strictRequired: false, keywords: CUSTOM_KEYWORDS });
}

/**
 * Detects demonstrable contradictions in a conditioning history. Stages are consecutive
 * intervals of positive duration in array order, starting no earlier than age zero (binder-water
 * contact) and optionally followed by the testing age (TST-17):
 * 0 <= start_0 < end_0 <= start_1 < end_1 <= ... <= age_days. Every pair of known values,
 * including values of nonadjacent stages and the age origin, must be compatible with this chain.
 * Unknown values are never imputed, and values are never reordered or modified.
 */
export function checkConditioningChronology(record) {
  const stages = Array.isArray(record?.conditioning_history) ? record.conditioning_history : [];
  // The age origin behaves as the end of a virtual stage preceding the first stage: only the
  // first stage start, or the testing age of a record without stages, may coincide with it.
  const points = [{ value: 0, kind: "end", stage: -1, origin: true }];
  stages.forEach((stage, index) => {
    for (const kind of ["start", "end"]) {
      const value = stage?.[`${kind}_age_days`];
      if (typeof value === "number") points.push({ value, kind, stage: index, path: `/conditioning_history/${index}/${kind}_age_days` });
    }
  });
  if (typeof record?.age_days === "number") points.push({ value: record.age_days, kind: "test", stage: stages.length, path: "/age_days" });

  const errors = [];
  for (let later = 1; later < points.length; later++) {
    for (let earlier = 0; earlier < later; earlier++) {
      const a = points[earlier];
      const b = points[later];
      // Only the end of one stage and the start of the next (or the testing age) may coincide.
      const mayCoincide = a.kind === "end" && b.stage === a.stage + 1 && b.kind !== "end";
      if (mayCoincide ? b.value >= a.value : b.value > a.value) continue;
      const relation = mayCoincide ? "must not be earlier than" : "must be later than";
      if (a.origin) {
        const count = b.kind === "end" ? b.stage + 1 : b.stage;
        const reason = b.kind === "end" && b.stage === 0
          ? "the stage must have a positive duration after age zero"
          : `${count} conditioning ${count === 1 ? "stage" : "stages"} of positive duration must fit between age zero and this value`;
        errors.push({ code: b.kind === "test" ? "conditioning_exceeds_test_age"
          : b.kind === "end" && b.stage === 0 ? "conditioning_interval_not_increasing" : "conditioning_sequence_contradiction",
        path: b.path, message: `Value ${b.value} ${relation} age zero (binder-water contact): ${reason}.` });
      } else if (a.stage === b.stage) {
        errors.push({ code: "conditioning_interval_not_increasing", path: b.path,
          message: `end_age_days ${b.value} must exceed start_age_days ${a.value} of the same stage.` });
      } else if (b.kind === "test") {
        errors.push({ code: "conditioning_exceeds_test_age", path: a.path,
          message: `Conditioning value ${a.value} is incompatible with age_days ${b.value}: the testing age ${relation} it.` });
      } else {
        errors.push({ code: "conditioning_sequence_contradiction", path: b.path,
          message: `Value ${b.value} of stage ${b.stage} ${relation} value ${a.value} at ${a.path} of earlier stage ${a.stage}.` });
      }
    }
  }
  return errors;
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
    throw new TestsResourceError([{ path: `semantic validator ${term}`, message: `returned malformed ${kind}` }]);
  }
  return list.map((item) => ({ code: item.code, path: item.path, message: item.message }));
}

/**
 * Creates a Tests record validator. Without options it uses the authoritative resources and
 * the authoritative semantic validator registry. Pass syntheticTestFixture: true only with
 * explicitly injected synthetic schema, vocabularies and semantic validators in tests.
 */
export function createTestsValidator(options = {}) {
  const syntheticTestFixture = options.syntheticTestFixture === true;
  const injected = ["schema", "testTypes", "conditioningTypes", "semanticValidators"].filter((key) => options[key] !== undefined);
  if (syntheticTestFixture && injected.length !== 4) {
    throw new TypeError("Synthetic fixtures must inject schema, testTypes, conditioningTypes and semanticValidators.");
  }
  const resources = injected.length === 4 ? options : { ...loadAuthoritativeTestsResources(), ...options };
  const semanticValidators = resources.semanticValidators ?? testTypeSemanticValidators;

  const ajv = createTestsAjv();
  if (!ajv.validateSchema(resources.schema)) {
    throw new TestsResourceError([{ path: "tests.schema.json", message: ajv.errorsText(ajv.errors) }]);
  }
  const validationSchema = buildTestsValidationSchema(resources, { syntheticTestFixture });
  const terms = resources.testTypes.entries.map(({ term }) => term);
  const registryIssues = [];
  for (const term of terms) {
    const entry = semanticValidators[term];
    if (!Object.hasOwn(semanticValidators, term) || (entry !== null && typeof entry !== "function")) {
      registryIssues.push({ path: `semantic validators/${term}`, message: "must be a function or null" });
    }
  }
  for (const term of Object.keys(semanticValidators)) if (!terms.includes(term)) {
    registryIssues.push({ path: `semantic validators/${term}`, message: "is not an approved test type" });
  }
  if (registryIssues.length > 0) throw new TestsResourceError(registryIssues);

  const validateStructure = ajv.compile(validationSchema);
  const aliasOwners = new Map();
  for (const { term, aliases } of resources.testTypes.entries) for (const { alias } of aliases) {
    aliasOwners.set(alias, [...(aliasOwners.get(alias) ?? []), term]);
  }

  function validateTestRecord(record) {
    const errors = [];
    const warnings = [];
    // TST-21: omitting optional information is not a validation deficiency. The field is kept
    // for interface compatibility and is never populated by absent optional values.
    const missing = [];
    if (isObject(record) && typeof record.test_type === "string" && !terms.includes(record.test_type)) {
      // Exact match only: nonconforming input is never transformed into an alias or identifier.
      const owners = aliasOwners.get(record.test_type);
      errors.push(owners
        ? { code: "test_type_alias", path: "/test_type",
          message: `${record.test_type} is an alias of ${owners.join(", ")}. Submit a canonical identifier and preserve the original terminology in notes.` }
        : { code: "test_type_not_approved", path: "/test_type",
          message: `${record.test_type} is not a scientifically approved canonical test type.` });
    }
    if (!validateStructure(record)) {
      for (const { instancePath, keyword, message } of validateStructure.errors) {
        if (instancePath === "/test_type" && errors.length > 0 && errors[0].path === "/test_type") continue;
        errors.push({ code: `schema_${keyword}`, path: instancePath, message });
      }
      return { valid: false, errors, warnings, missing_information: missing };
    }
    errors.push(...checkConditioningChronology(record));
    const semantic = semanticValidators[record.test_type];
    if (semantic) {
      const result = semantic(deepFreeze(structuredClone(record)));
      if (!isObject(result)) throw new TestsResourceError([{ path: `semantic validator ${record.test_type}`, message: "must return { errors, warnings }" }]);
      errors.push(...checkIssues(result.errors, record.test_type, "errors"));
      warnings.push(...checkIssues(result.warnings, record.test_type, "warnings"));
    }
    return { valid: errors.length === 0, errors, warnings, missing_information: missing };
  }

  return { validateTestRecord, validationSchema, admissibleTestTypes: Object.freeze([...terms]) };
}
