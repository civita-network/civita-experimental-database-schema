// Loading Histories entity (CIVITA-ADR-EDB-0021, LH-D01 to LH-D21): resource integrity, validation
// schema generation, structural validation and local mathematical and scientific validation.
//
// Validation levels (specification section 18): (1) structural validation against the generated Draft 2020-12 schema;
// (2) local scientific validation of one record, implemented here; (3) dataset-level reference
// validation (identifier uniqueness, same-source and same-Test resolution of test_id,
// boundary_interface_id and measurement_device_ids), deferred to ingestion; (4) downstream
// application-specific suitability, outside the database. Incomplete information alone produces no
// error and no warning. Definite inconsistencies are errors; scientifically relevant potential
// inconsistencies are warnings. Checks that need unavailable shared capabilities (unit dimensions and
// conversions of the CIVITA-wide Units Library, Task 08.09) are reported as unverified, never as
// passed. Records are never modified.
import { existsSync, readFileSync } from "node:fs";
import { createRequire } from "node:module";
import { isAbsolute, join, resolve } from "node:path";
import { CANONICAL_IDENTIFIER } from "./tests.mjs";
import {
  PERIODIC_PARAMETRIZATIONS, TEMPORAL_PARAMETRIZATIONS, comparable, effectiveStages, nearlyEqual,
  resolveHistory, resolveStage, stageRepresentation,
} from "../loading_histories/temporal.mjs";

export { CANONICAL_IDENTIFIER };

const require = createRequire(import.meta.url);
const Ajv2020 = require("ajv/dist/2020").default;

export const loadingHistoriesSchemaUrl = new URL("../../loading_histories.schema.json", import.meta.url);
export const SCHEMA_FILE = "loading_histories.schema.json";
export const VOCABULARY_DIR = "concrete-experimental-database-vocab";
export const UNITS_LIBRARY_PATH = "libraries/units/units_types.json";
export const TEMPORAL_PARAMETRIZATION_POINTER = "#/$defs/temporal_parametrizations/$defs/";

/** Vocabulary files of the entity, their key in the resources object and the approved term counts. */
export const VOCABULARIES = Object.freeze({
  loadingCategories: { file: "loading_categories.json", count: 8 },
  loadingQuantities: { file: "loading_quantities.json", count: 61 },
  qualifiers: { file: "loading_history_qualifiers.json", count: 7 },
  conditionBases: { file: "condition_bases.json", count: 3 },
  environmentalMedia: { file: "environmental_media.json", count: 9 },
  chemicalSpecies: { file: "chemical_species.json", count: 25 },
  pressureReferences: { file: "pressure_references.json", count: 3 },
  boundaryInterfaceRoles: { file: "boundary_interface_roles.json", count: 8 },
  controlModes: { file: "control_modes.json", count: 3 },
  controlTransformations: { file: "control_transformations.json", count: 5 },
  temporalParametrizations: { file: "temporal_parametrizations.json", count: 9 },
  terminationCriterionTypes: { file: "termination_criterion_types.json", count: 4 },
});
export const FUNDAMENTAL_QUANTITY_COUNT = 41;
export const ADDITIONAL_CONTROL_QUANTITY_COUNT = 20;
export const REFERENCE_PARAMETERS = Object.freeze(["reference_area", "reference_length", "reference_section_modulus", "flexural_conversion_coefficient"]);
const CUSTOM_KEYWORDS = ["metadata", "x-civita-vocabulary", "x-civita-vocabulary-subset", "x-civita-unit", "x-civita-units-library"];
const METADATA_KEYS = ["id", "title", "description", "type", "version", "status", "repository"];

export class LoadingHistoriesResourceError extends Error {
  constructor(message, problems = []) {
    super(problems.length ? `${message}\n- ${problems.join("\n- ")}` : message);
    this.name = "LoadingHistoriesResourceError";
    this.problems = problems;
  }
}

export class LoadingHistoriesDependencyError extends Error {
  constructor(code, message) {
    super(message);
    this.name = "LoadingHistoriesDependencyError";
    this.code = code;
  }
}

const readJson = (url) => JSON.parse(readFileSync(url, "utf8"));

/** Locates the civita-schema checkout providing the CIVITA-wide Units Library (CIVITA-ADR-0017). */
export function resolveCommonSchemaDir(commonSchemaDir = process.env.CIVITA_COMMON_SCHEMA_DIR) {
  if (!commonSchemaDir) {
    throw new LoadingHistoriesDependencyError("dependency_missing",
      "Set CIVITA_COMMON_SCHEMA_DIR (or commonSchemaDir) to a civita-schema checkout: the CIVITA-wide Units Library is read from its libraries/units/units_types.json.");
  }
  const dir = isAbsolute(commonSchemaDir) ? commonSchemaDir : resolve(commonSchemaDir);
  if (!existsSync(join(dir, UNITS_LIBRARY_PATH))) {
    throw new LoadingHistoriesDependencyError("dependency_missing", `No CIVITA-wide Units Library at ${join(dir, UNITS_LIBRARY_PATH)}.`);
  }
  return dir;
}

/** Loads the authoritative schema, vocabularies and the CIVITA-wide Units Library. */
export function loadAuthoritativeLoadingHistoriesResources(options = {}) {
  const dir = resolveCommonSchemaDir(options.commonSchemaDir);
  const root = new URL("../../", import.meta.url);
  const resources = { schema: readJson(new URL(SCHEMA_FILE, root)), commonSchemaDir: dir };
  for (const [key, { file }] of Object.entries(VOCABULARIES)) resources[key] = readJson(new URL(`${VOCABULARY_DIR}/${file}`, root));
  resources.unitsLibrary = JSON.parse(readFileSync(join(dir, UNITS_LIBRARY_PATH), "utf8"));
  return resources;
}

const terms = (vocabulary) => (vocabulary && Array.isArray(vocabulary.entries) ? vocabulary.entries.map((e) => e.term) : []);

/** Indexes the resources for validation. */
export function indexResources(resources) {
  const quantities = new Map(resources.loadingQuantities.entries.map((e) => [e.term, e]));
  const roles = new Map(resources.boundaryInterfaceRoles.entries.map((e) => [e.term, e]));
  const transformations = new Map(resources.controlTransformations.entries.map((e) => [e.term, e]));
  const units = new Set(resources.unitsLibrary.entries);
  // Reference parameter admissible for a control target quantity (via the approved transformations).
  const referenceParametersByTarget = new Map();
  for (const t of transformations.values()) {
    const list = referenceParametersByTarget.get(t.target_quantity) ?? new Set();
    list.add(t.reference_parameter.name);
    referenceParametersByTarget.set(t.target_quantity, list);
  }
  return { quantities, roles, transformations, units, referenceParametersByTarget };
}

/**
 * Integrity of the authoritative resources: approved term counts, canonical identifiers, metadata,
 * schema correspondence and Units Library references. Returns a list of problems.
 */
export function checkLoadingHistoriesResources(resources) {
  const problems = [];
  const { schema } = resources;
  for (const key of METADATA_KEYS) if (!schema.metadata || !(key in schema.metadata)) problems.push(`schema metadata lacks ${key}`);
  if (schema.metadata && (schema.metadata.version !== "1.0.0" || schema.metadata.status !== "draft")) problems.push("schema must remain version 1.0.0, status draft (CIVITA-ADR-0004)");
  for (const [key, { file, count }] of Object.entries(VOCABULARIES)) {
    const v = resources[key];
    if (!v || !Array.isArray(v.entries)) { problems.push(`${file}: entries missing`); continue; }
    for (const mk of METADATA_KEYS) if (!v.metadata || !(mk in v.metadata)) problems.push(`${file}: metadata lacks ${mk}`);
    if (v.metadata && (v.metadata.version !== "1.0.0" || v.metadata.status !== "draft")) problems.push(`${file}: must remain version 1.0.0, status draft`);
    if (v.entries.length !== count) problems.push(`${file}: ${v.entries.length} entries, ${count} approved`);
    const seen = new Set();
    for (const e of v.entries) {
      if (typeof e.term !== "string" || !CANONICAL_IDENTIFIER.test(e.term)) problems.push(`${file}: noncanonical term ${JSON.stringify(e.term)}`);
      if (seen.has(e.term)) problems.push(`${file}: duplicate term ${e.term}`);
      seen.add(e.term);
      if (typeof e.definition !== "string" || !e.definition) problems.push(`${file}: ${e.term} lacks a definition`);
    }
  }
  const q = resources.loadingQuantities.entries;
  const categories = new Set(terms(resources.loadingCategories));
  const appParams = Object.keys(schema.properties.application_parameters.properties);
  const roleTerms = new Set(terms(resources.boundaryInterfaceRoles));
  const units = new Set(resources.unitsLibrary.entries);
  const fundamental = q.filter((e) => e.quantity_class === "fundamental_external");
  const additional = q.filter((e) => e.quantity_class === "additional_control");
  if (fundamental.length !== FUNDAMENTAL_QUANTITY_COUNT) problems.push(`loading_quantities.json: ${fundamental.length} fundamental external quantities, ${FUNDAMENTAL_QUANTITY_COUNT} approved`);
  if (additional.length !== ADDITIONAL_CONTROL_QUANTITY_COUNT) problems.push(`loading_quantities.json: ${additional.length} additional control quantities, ${ADDITIONAL_CONTROL_QUANTITY_COUNT} approved`);
  for (const e of fundamental) {
    if (!e.loading_categories.length || !e.loading_categories.every((c) => categories.has(c))) problems.push(`${e.term}: invalid loading categories`);
    if (!Array.isArray(e.value_types) || !e.value_types.length || !e.value_types.every((v) => v === "scalar" || v === "vector") || !e.value_types.includes("scalar")) problems.push(`${e.term}: invalid value types`);
    if (!e.si_reference_unit || typeof e.si_reference_unit.symbol !== "string") problems.push(`${e.term}: SI reference unit missing`);
    else if (e.si_reference_unit.units_library_term !== null && !units.has(e.si_reference_unit.units_library_term)) problems.push(`${e.term}: ${e.si_reference_unit.units_library_term} is not a Units Library identifier`);
    for (const ap of e.application_parameters) if (!appParams.includes(ap)) problems.push(`${e.term}: unknown application parameter ${ap}`);
    if (!e.boundary_interface_roles.includes("application")) problems.push(`${e.term}: application role must be admissible`);
    for (const r of e.boundary_interface_roles) if (!roleTerms.has(r)) problems.push(`${e.term}: unknown role ${r}`);
  }
  for (const e of additional) {
    if (e.loading_categories.length || e.value_types !== null || e.si_reference_unit !== null || e.application_parameters.length || e.boundary_interface_roles.length) {
      problems.push(`${e.term}: additional control quantities carry no categories, value types, reference unit, application parameters or roles`);
    }
  }
  // Role admissibility consistency (role vocabulary vs quantity entries).
  for (const role of resources.boundaryInterfaceRoles.entries) {
    const admissible = role.admissible_quantities === "all" ? fundamental.map((e) => e.term) : role.admissible_quantities;
    for (const e of fundamental) {
      if (admissible.includes(e.term) !== e.boundary_interface_roles.includes(role.term)) problems.push(`role ${role.term} and quantity ${e.term} disagree`);
    }
  }
  const quantityTerms = new Set(q.map((e) => e.term));
  for (const t of resources.controlTransformations.entries) {
    if (!quantityTerms.has(t.target_quantity) || !quantityTerms.has(t.loading_quantity)) problems.push(`${t.term}: unknown quantity`);
    if (!REFERENCE_PARAMETERS.includes(t.reference_parameter && t.reference_parameter.name)) problems.push(`${t.term}: unknown reference parameter`);
  }
  // Temporal parametrizations correspond one to one with the schema definitions and the module.
  const defs = schema.$defs.temporal_parametrizations.$defs;
  const tp = resources.temporalParametrizations.entries;
  if (JSON.stringify(tp.map((e) => e.term)) !== JSON.stringify(TEMPORAL_PARAMETRIZATIONS)) problems.push("temporal_parametrizations.json order differs from the evaluation module");
  if (JSON.stringify(Object.keys(defs)) !== JSON.stringify(TEMPORAL_PARAMETRIZATIONS)) problems.push("schema temporal parametrization definitions differ from the vocabulary");
  for (const e of tp) {
    if (e.schema !== `${SCHEMA_FILE}${TEMPORAL_PARAMETRIZATION_POINTER}${e.term}`) problems.push(`${e.term}: schema pointer`);
    const schemaParams = defs[e.term] ? Object.keys(defs[e.term].properties) : [];
    const documented = e.parameters.map((x) => x.name);
    if (JSON.stringify([...schemaParams].sort()) !== JSON.stringify([...documented].sort())) problems.push(`${e.term}: documented parameters differ from the schema`);
  }
  if (JSON.stringify(terms(resources.terminationCriterionTypes)) !== JSON.stringify(["specimen_failure", "quantity_threshold", "operator_intervention", "other"])) problems.push("termination criterion types differ from specification section 16");
  if (JSON.stringify(terms(resources.controlModes)) !== JSON.stringify(["direct", "derived", "feedback_loop"])) problems.push("control modes differ from specification section 13");
  // Every vocabulary annotation resolves to an entity vocabulary file.
  const files = new Set(Object.values(VOCABULARIES).map((v) => `${VOCABULARY_DIR}/${v.file}`));
  walk(schema, (node, ptr) => {
    if (node["x-civita-vocabulary"] && !files.has(node["x-civita-vocabulary"])) problems.push(`${ptr}: unknown vocabulary ${node["x-civita-vocabulary"]}`);
    if (node["x-civita-units-library"] && node["x-civita-units-library"] !== UNITS_LIBRARY_PATH) problems.push(`${ptr}: unexpected Units Library path`);
    if ((node["x-civita-vocabulary"] || node["x-civita-units-library"]) && !(node.not && Object.keys(node.not).length === 0)) problems.push(`${ptr}: source must fail closed`);
  });
  return problems;
}

function walk(node, visit, ptr = "#") {
  if (Array.isArray(node)) { node.forEach((x, i) => walk(x, visit, `${ptr}/${i}`)); return; }
  if (node && typeof node === "object") {
    visit(node, ptr);
    for (const [k, v] of Object.entries(node)) walk(v, visit, `${ptr}/${k.replace(/~/g, "~0").replace(/\//g, "~1")}`);
  }
}

/**
 * Emits the standard Draft 2020-12 validation schema: each fail-closed vocabulary or unit field
 * receives the exact enum of the authoritative vocabulary (or its subset) or of the Units Library.
 */
export function buildLoadingHistoriesValidationSchema(resources) {
  const problems = checkLoadingHistoriesResources(resources);
  if (problems.length) throw new LoadingHistoriesResourceError("Invalid Loading Histories resources", problems);
  const byFile = new Map(Object.entries(VOCABULARIES).map(([key, { file }]) => [`${VOCABULARY_DIR}/${file}`, resources[key]]));
  const schema = structuredClone(resources.schema);
  walk(schema, (node) => {
    if (node["x-civita-vocabulary"]) {
      const v = byFile.get(node["x-civita-vocabulary"]);
      let entries = v.entries;
      if (node["x-civita-vocabulary-subset"]) entries = entries.filter((e) => e.quantity_class === node["x-civita-vocabulary-subset"]);
      delete node.not;
      node.enum = entries.map((e) => e.term);
    }
    if (node["x-civita-units-library"]) {
      delete node.not;
      node.enum = [...resources.unitsLibrary.entries];
    }
  });
  return schema;
}

export function createLoadingHistoriesAjv() {
  return new Ajv2020({ allErrors: true, strict: true, strictRequired: false, keywords: CUSTOM_KEYWORDS });
}

// ------------------------------------------------------------------------------------------
// Semantic validation

const err = (code, path, message, details) => ({ code, path, message, ...(details !== undefined ? { details } : {}) });

/**
 * Local scientific validation of a structurally valid record. Returns { errors, warnings, unverified,
 * derived }. derived lists quantities derived from sufficient information; they are reported only.
 */
export function checkLoadingHistorySemantics(record, index) {
  const errors = [];
  const warnings = [];
  const unverified = [];
  const quantity = record.loading_quantity !== undefined ? index.quantities.get(record.loading_quantity) : undefined;
  const qName = record.loading_quantity;

  // Category, value type and quantity (specification sections 7 to 9).
  if (quantity && !quantity.loading_categories.includes(record.loading_category)) {
    errors.push(err("category_quantity_mismatch", "/loading_category",
      `${qName} is admissible only in the categories ${quantity.loading_categories.join(", ")}.`));
  }
  if (quantity && record.value_type === "vector" && !quantity.value_types.includes("vector")) {
    errors.push(err("value_type_not_admissible", "/value_type", `${qName} admits only scalar values.`));
  }

  // Application parameters (specification section 11).
  if (record.application_parameters && quantity) {
    for (const name of Object.keys(record.application_parameters)) {
      if (!quantity.application_parameters.includes(name)) {
        errors.push(err("application_parameter_not_applicable", `/application_parameters/${name}`, `${name} is not applicable to ${qName}.`));
      }
    }
  }

  // Boundary Interface associations (specification section 12).
  if (Array.isArray(record.boundary_interface_associations)) {
    const seen = new Map();
    record.boundary_interface_associations.forEach((a, i) => {
      if (seen.has(a.boundary_interface_id)) {
        errors.push(err("boundary_interface_duplicate", `/boundary_interface_associations/${i}/boundary_interface_id`,
          `${a.boundary_interface_id} appears more than once.`));
      }
      seen.set(a.boundary_interface_id, i);
      if (a.role !== undefined && quantity && !quantity.boundary_interface_roles.includes(a.role)) {
        errors.push(err("boundary_interface_role_not_admissible", `/boundary_interface_associations/${i}/role`, `The role ${a.role} is not admissible for ${qName}.`));
      }
      if ((a.role === "positive_reference" || a.role === "negative_reference") && record.application_parameters &&
          record.application_parameters.pressure_reference !== undefined && record.application_parameters.pressure_reference !== "differential") {
        errors.push(err("boundary_interface_role_pressure_reference", `/boundary_interface_associations/${i}/role`,
          "Positive and negative reference roles apply to differential pressure only."));
      }
    });
  }

  // Qualifiers (specification section 10).
  const qualifiers = Array.isArray(record.qualifiers) ? record.qualifiers : [];
  const exclusive = qualifiers.filter((x) => ["constant", "monotonic", "nonmonotonic"].includes(x));
  if (exclusive.length > 1) {
    errors.push(err("qualifiers_mutually_exclusive", "/qualifiers", `${exclusive.join(", ")} are mutually exclusive.`));
  }

  // Controls (specification section 13) at record level and in every stage.
  const controls = [];
  if (record.control) controls.push({ control: record.control, path: "/control" });
  (record.temporal_evolution ?? []).forEach((s, i) => {
    if (s.control) controls.push({ control: s.control, path: `/temporal_evolution/${i}/control` });
    if (s.type === "repeated_sequence" && s.parameters && Array.isArray(s.parameters.sequence)) {
      s.parameters.sequence.forEach((c, j) => { if (c.control) controls.push({ control: c.control, path: `/temporal_evolution/${i}/parameters/sequence/${j}/control` }); });
    }
  });
  for (const { control, path } of controls) checkControl(record, control, path, index, errors);
  if (record.condition_basis === "measured" && controls.length) {
    for (const { path } of controls) errors.push(err("measured_condition_with_control", path, "Measured environmental histories must not contain prescribed control configurations."));
  }

  // Termination criteria (specification section 16).
  (record.temporal_evolution ?? []).forEach((s, i) => {
    (s.termination_criteria ?? []).forEach((c, j) => {
      if (c.type !== "quantity_threshold") return;
      const tq = index.quantities.get(c.quantity);
      if (c.component !== undefined && tq && Array.isArray(tq.value_types) && !tq.value_types.includes("vector")) {
        errors.push(err("threshold_component_not_admissible", `/temporal_evolution/${i}/termination_criteria/${j}/component`,
          `${c.quantity} admits no vector representation; a component cannot be selected.`));
      }
    });
  });

  // Temporal evolution (specification sections 14 and 15).
  const effective = effectiveStages(record);
  const resolved = resolveHistory(record);
  effective.forEach((entry, i) => {
    const path = `/temporal_evolution/${i}`;
    checkRepresentation(record, entry, path, index, errors);
    if (entry.constituents) entry.constituents.forEach((c, j) => checkRepresentation(record, c, `${path}/parameters/sequence/${j}`, index, errors, true));
    const p = entry.stage.parameters;
    if (p && p.load_ratio !== undefined && PERIODIC_PARAMETRIZATIONS.includes(entry.stage.type) && record.loading_category !== "mechanical") {
      errors.push(err("load_ratio_not_applicable", `${path}/parameters/load_ratio`, "load_ratio is the scalar mechanical load ratio; it applies to mechanical histories only."));
    }
    if (entry.constituents) entry.constituents.forEach((c, j) => {
      const cp = c.stage.parameters;
      if (cp && cp.load_ratio !== undefined && record.loading_category !== "mechanical") {
        errors.push(err("load_ratio_not_applicable", `${path}/parameters/sequence/${j}/parameters/load_ratio`, "load_ratio applies to mechanical histories only."));
      }
    });
  });
  for (const s of resolved) {
    for (const x of s.issues) (x.severity === "error" ? errors : warnings).push(err(x.code, x.path, x.message, x.details));
  }

  // Assembly: order, overlap, transitions and continuity.
  checkAssembly(resolved, errors, warnings);
  for (const s of resolved) if (s.type === "repeated_sequence" && s.constituents) checkSequenceContinuity(s, errors);

  // Qualifier consistency with the evolution, for one scientifically comparable quantity.
  checkQualifierConsistency(record, resolved, qualifiers, errors, warnings);

  // Unverified: dimensional compatibility of reported units requires Units Library capabilities
  // that do not exist yet (Task 08.09).
  const unitPaths = [];
  if (record.unit !== undefined && record.loading_quantity !== undefined) unitPaths.push("/unit");
  for (const { control, path } of controls) {
    if (control.target_unit !== undefined && control.target_quantity !== undefined) unitPaths.push(`${path}/target_unit`);
    for (const [name, rp] of Object.entries(control.reference_parameters ?? {})) if (rp.unit !== undefined) unitPaths.push(`${path}/reference_parameters/${name}/unit`);
  }
  (record.temporal_evolution ?? []).forEach((s, i) => (s.termination_criteria ?? []).forEach((c, j) => {
    if (c.unit !== undefined) unitPaths.push(`/temporal_evolution/${i}/termination_criteria/${j}/unit`);
  }));
  if (unitPaths.length) {
    unverified.push({ code: "unit_dimension_unverified", paths: unitPaths,
      message: "Unit identifiers are verified against the CIVITA-wide Units Library, but their dimensional compatibility with the quantities is not verified: the library defines no dimensions or conversions yet (Task 08.09)." });
  }

  const derived = resolved.map((s, i) => ({ stage: i, begin_time: s.beginDerived ? s.begin : undefined, end_time: s.endDerived ? s.end : undefined, parameters: s.derived }))
    .filter((d) => d.begin_time !== undefined || d.end_time !== undefined || Object.keys(d.parameters ?? {}).length);
  return { errors, warnings, unverified, derived };
}

function checkControl(record, control, path, index, errors) {
  const { mode } = control;
  const target = control.target_quantity;
  if (mode === "feedback_loop" && target !== undefined && record.loading_quantity !== undefined && target === record.loading_quantity) {
    errors.push(err("control_target_equals_loading_quantity", `${path}/target_quantity`,
      "Feedback-loop control regulates the external action using a quantity distinct from the fundamental external loading quantity."));
  }
  if (mode === "derived") {
    if (target !== undefined && record.loading_quantity !== undefined && target === record.loading_quantity) {
      errors.push(err("control_target_equals_loading_quantity", `${path}/target_quantity`,
        "A derived target coinciding with the external loading quantity is direct control."));
    }
    if (target !== undefined && !index.referenceParametersByTarget.has(target)) {
      errors.push(err("control_derived_target_not_transformable", `${path}/target_quantity`,
        `No approved control transformation relates ${target} to an external loading quantity.`));
    }
    if (control.transformation !== undefined) {
      const t = index.transformations.get(control.transformation);
      if (target !== undefined && target !== t.target_quantity) {
        errors.push(err("control_transformation_target_mismatch", `${path}/transformation`, `${t.term} requires the target quantity ${t.target_quantity}.`));
      }
      if (record.loading_quantity !== undefined && record.loading_quantity !== t.loading_quantity) {
        errors.push(err("control_transformation_loading_quantity_mismatch", `${path}/transformation`, `${t.term} relates to the external loading quantity ${t.loading_quantity}.`));
      }
      for (const name of Object.keys(control.reference_parameters ?? {})) {
        if (name !== t.reference_parameter.name) {
          errors.push(err("control_reference_parameter_not_applicable", `${path}/reference_parameters/${name}`, `${t.term} uses only ${t.reference_parameter.name}.`));
        }
      }
    }
  }
  if ((mode === "derived" && control.transformation === undefined) || mode === "feedback_loop") {
    if (target !== undefined && control.reference_parameters) {
      const admissible = index.referenceParametersByTarget.get(target) ?? new Set();
      for (const name of Object.keys(control.reference_parameters)) {
        if (!admissible.has(name)) {
          errors.push(err("control_reference_parameter_not_applicable", `${path}/reference_parameters/${name}`, `${name} is not a reference parameter of the target quantity ${target}.`));
        }
      }
    }
  }
  if (target !== undefined && control.target_value_type === "vector") {
    const tq = index.quantities.get(target);
    if (tq && Array.isArray(tq.value_types) && !tq.value_types.includes("vector")) {
      errors.push(err("value_type_not_admissible", `${path}/target_value_type`, `${target} admits only scalar values.`));
    }
  }
}

function checkRepresentation(record, entry, path, index, errors, constituent = false) {
  const rep = stageRepresentation(entry.stage, path);
  if (rep.mixed) {
    errors.push(err("value_representation_mixed", `${path}/parameters`, "Scalar and vector values are mixed within the stage."));
    return;
  }
  if (!rep.valueType) return;
  const declared = entry.temporal.valueType;
  if (declared !== undefined && declared !== rep.valueType) {
    errors.push(err("value_representation_mismatch", `${path}/parameters`,
      `The stage values are ${rep.valueType} but the ${entry.temporal.role === "loading_quantity" ? "value_type" : "target_value_type"} is ${declared}.`));
    return;
  }
  // An inferred vector representation of a scalar-only quantity is a definite inconsistency.
  if (declared === undefined && rep.valueType === "vector" && entry.temporal.quantity !== undefined) {
    const q = index.quantities.get(entry.temporal.quantity);
    if (q && Array.isArray(q.value_types) && !q.value_types.includes("vector")) {
      errors.push(err("value_type_not_admissible", `${path}/parameters`, `${entry.temporal.quantity} admits only scalar values.`));
    }
  }
  void constituent;
}

function checkAssembly(resolved, errors, warnings) {
  resolved.forEach((s, k) => {
    const path = s.path;
    if (s.transition !== undefined && k === 0) {
      errors.push(err("transition_without_preceding_stage", `${path}/transition`, "The first stage has no preceding stage."));
    }
    for (let j = 0; j < k; j += 1) {
      const prev = resolved[j];
      if (s.begin === undefined || s.beginDerived && !explicitTabulated(s)) continue;
      if (prev.begin !== undefined && s.begin < prev.begin) {
        errors.push(err("stage_order_violated", `${path}/begin_time`, `Stage ${k} begins before stage ${j}; the array order establishes chronology.`));
      } else if (prev.end !== undefined && s.begin < prev.end && !nearlyEqual(s.begin, prev.end, prev.end)) {
        // Apparent nominal overlap is admissible only when explained by event-dependent termination.
        if (!prev.terminationCriteria.length) {
          errors.push(err("stage_overlap", `${path}/begin_time`, `Known interiors of stages ${j} and ${k} overlap.`));
        }
      }
    }
    if (k === 0) return;
    const prev = resolved[k - 1];
    if (s.transition !== undefined && prev.end !== undefined && s.begin !== undefined && s.begin > prev.end && !nearlyEqual(s.begin, prev.end, prev.end)) {
      warnings.push(err("transition_across_gap", `${path}/transition`, "A transition is stated across a documented interval between stages."));
    }
    if (s.transition === "continuous" && comparable(prev.temporal, s.temporal) && !prev.terminationCriteria.length &&
        prev.end !== undefined && s.begin !== undefined && nearlyEqual(prev.end, s.begin, prev.end)) {
      const a = prev.evaluate(prev.end, "left");
      const b = s.evaluate(s.begin, "right");
      if (a && b && a.length === b.length && a.some((x, i) => !nearlyEqual(x, b[i], 0))) {
        errors.push(err("transition_continuity_violated", `${path}/transition`,
          "The transition is continuous, but the terminal value of the preceding stage differs from the initial value of this stage.", { preceding: a, initial: b }));
      }
    }
  });
}

function explicitTabulated(s) { return s.type === "tabulated" && s.beginDerived; }

function checkSequenceContinuity(s, errors) {
  const cs = s.constituents;
  for (let i = 1; i < cs.length; i += 1) {
    const prev = cs[i - 1], cur = cs[i];
    // A constituent control override may change the temporal quantity: continuity is then not comparable.
    if (JSON.stringify(prev.stageControl) !== JSON.stringify(cur.stageControl)) continue;
    if (cur.transition === "continuous" && prev.end !== undefined && cur.begin !== undefined && nearlyEqual(prev.end, cur.begin, prev.end)) {
      const a = prev.evaluate(prev.end, "left"), b = cur.evaluate(cur.begin, "right");
      if (a && b && a.length === b.length && a.some((x, k) => !nearlyEqual(x, b[k], 0))) {
        errors.push(err("transition_continuity_violated", `${cur.path}/transition`, "The constituent transition is continuous, but the values differ.", { preceding: a, initial: b }));
      }
    }
  }
}

function checkQualifierConsistency(record, resolved, qualifiers, errors, warnings) {
  if (!qualifiers.length) return;
  const vector = record.value_type === "vector" || resolved.some((s) => s.components === 3 && s.temporal && s.temporal.role === "loading_quantity");
  if (vector && (qualifiers.includes("monotonic") || qualifiers.includes("nonmonotonic"))) {
    errors.push(err("qualifier_vector_monotonicity", "/qualifiers", "monotonic and nonmonotonic do not apply to an entire vector; describe components or magnitude in notes."));
    return;
  }
  if (!resolved.length) return;
  // Only one scientifically comparable quantity across all stages (specification section 10).
  if (!resolved.every((s) => comparable(resolved[0].temporal, s.temporal))) return;
  if (qualifiers.includes("constant")) {
    const levels = [];
    for (const s of resolved) {
      const change = establishedChange(s);
      if (change === "varies") {
        errors.push(err("qualifier_constant_violated", "/qualifiers", `The qualifier constant contradicts the established variation of stage ${s.path.split("/").pop()}.`));
        return;
      }
      const v = s.law && s.law.kind === "constant" ? s.law.value : undefined;
      if (v) levels.push(v);
    }
    for (let i = 1; i < levels.length; i += 1) {
      if (levels[i].some((x, k) => !nearlyEqual(x, levels[0][k], 0))) {
        errors.push(err("qualifier_constant_violated", "/qualifiers", "The qualifier constant contradicts different constant levels of the stages."));
        return;
      }
    }
  }
  if (qualifiers.includes("monotonic") && !vector) {
    const signs = new Set();
    for (const s of resolved) {
      if (s.law && s.law.kind === "periodic" && s.law.amplitude[0] > 0) {
        errors.push(err("qualifier_monotonic_violated", "/qualifiers", "The qualifier monotonic contradicts a periodic stage with positive amplitude."));
        return;
      }
      if (s.periodic && s.periodic.band && s.periodic.band.max[0] > s.periodic.band.min[0]) {
        errors.push(err("qualifier_monotonic_violated", "/qualifiers", "The qualifier monotonic contradicts a periodic stage with positive amplitude."));
        return;
      }
      const r = establishedRate(s);
      if (r !== undefined && r !== 0) signs.add(Math.sign(r));
      if (s.law && s.law.kind === "tabulated") {
        const pts = s.points();
        const dir = new Set();
        for (let i = 1; i < pts.length; i += 1) { const d = pts[i][1][0] - pts[i - 1][1][0]; if (d !== 0) dir.add(Math.sign(d)); }
        if (dir.size > 1) warnings.push(err("qualifier_monotonic_tabulated_reversal", `${s.path}/parameters/values`,
          "The tabulated values reverse although the history is qualified as monotonic; reversals may reflect measurement noise."));
        // Tabulated reversals are reported as a warning only (possible measurement noise).
      }
    }
    if (signs.size > 1) errors.push(err("qualifier_monotonic_violated", "/qualifiers", "The qualifier monotonic contradicts established rates of opposite sign."));
  }
}

/** The established scalar rate of a linear or ramp stage, from the resolved law or the supplied/derived rate. */
function establishedRate(s) {
  if (s.components === 3) return undefined;
  if (s.law && (s.law.kind === "linear" || s.law.kind === "constant_with_initial_ramp")) return s.law.rate[0];
  const r = s.type === "linear" ? s.derived.rate ?? s.suppliedRate : s.type === "constant_with_initial_ramp" ? s.derived.ramp_rate ?? s.suppliedRate : undefined;
  return typeof r === "number" ? r : undefined;
}

function establishedChange(s) {
  if (!s.law) {
    if ((s.type === "linear" || s.type === "constant_with_initial_ramp") && s.suppliedRates && s.suppliedRates.some((r) => r !== 0)) return "varies";
    if (s.periodic && s.periodic.band && s.periodic.band.max.some((x, i) => x !== s.periodic.band.min[i])) return "varies";
    if (s.derived && s.derived.amplitude !== undefined && [].concat(s.derived.amplitude).some((a) => a > 0)) return "varies";
    return undefined;
  }
  switch (s.law.kind) {
    case "linear": case "constant_with_initial_ramp": return s.law.rate.some((r) => r !== 0) ? "varies" : "constant";
    case "periodic": return s.law.amplitude.some((a) => a > 0) ? "varies" : "constant";
    case "tabulated": {
      const pts = s.points();
      return pts.some(([, v]) => v.some((x, k) => x !== pts[0][1][k])) ? "varies" : "constant";
    }
    case "repeated_sequence": return s.constituents.some((c) => establishedChange(c) === "varies") ? "varies" : undefined;
    default: return "constant";
  }
}

/** Maps Ajv errors to { code, path, message }. */
function structuralErrors(ajvErrors) {
  return (ajvErrors ?? []).map((e) => ({ code: `schema_${e.keyword}`, path: e.instancePath || "/", message: e.message, details: e.params }));
}

/**
 * Creates the validator from the authoritative resources: { validateLoadingHistory, schema, resources }.
 * validateLoadingHistory(record) returns { valid, errors, warnings, unverified, derived }.
 */
export function createLoadingHistoriesValidator(options = {}) {
  const resources = options.resources ?? loadAuthoritativeLoadingHistoriesResources(options);
  const schema = buildLoadingHistoriesValidationSchema(resources);
  const ajv = createLoadingHistoriesAjv();
  const validate = ajv.compile(schema);
  const index = indexResources(resources);
  const validateLoadingHistory = (record) => {
    const copy = structuredClone(record);
    if (!validate(copy)) return { valid: false, errors: structuralErrors(validate.errors), warnings: [], unverified: [], derived: [] };
    const result = checkLoadingHistorySemantics(Object.freeze(copy), index);
    return { valid: result.errors.length === 0, ...result };
  };
  return { validateLoadingHistory, schema, resources, index };
}

export { resolveStage };
