// Loading Histories entity (CIVITA-ADR-EDB-0021, LH-D01 to LH-D21): resource integrity, validation
// schema generation, structural validation and local mathematical and scientific validation.
//
// Validation levels (specification section 18): (1) structural validation against the generated Draft 2020-12 schema;
// (2) local scientific validation of one record, implemented here; (3) dataset-level reference
// validation (identifier uniqueness, same-source and same-Test resolution of test_id,
// boundary_interface_id and measurement_device_ids), deferred to ingestion, except that measurement_device_ids are
// resolved by validateMeasurementDeviceReferences in measurement_devices.mjs (CIVITA-ADR-EDB-0022); (4) downstream
// application-specific suitability, outside the database. Incomplete information alone produces no
// error and no warning. Definite structural, mathematical-domain, chronological and scientific
// contradictions are errors; independently reported redundant values that disagree beyond the
// computational tolerance are warnings with the discrepancy quantified (LH-R03). Stages that cannot be
// reconstructed unambiguously are listed under limitations (downstream suitability), without changing
// admissibility. Checks that need unavailable shared capabilities (unit dimensions and conversions of
// the CIVITA-wide Units Library, Task 08.09) are reported as unverified, never as passed. Records are
// never modified. Corrected under LH-T08.1 (decisions LH-R01 to LH-R08, findings LH-F01 to LH-F15).
import { existsSync, readFileSync } from "node:fs";
import { createRequire } from "node:module";
import { isAbsolute, join, resolve } from "node:path";
import { CANONICAL_IDENTIFIER } from "./tests.mjs";
import {
  PERIODIC_PARAMETRIZATIONS, TEMPORAL_PARAMETRIZATIONS, canonicalLawsEqual, comparable, effectiveStages, evolutionEvidence, externalMapping, prescriptionEvidence,
  externalRepresentation, maxAbs, periodicPlacementCompatible, nearlyEqual, compareTemporal, coordinateUncertainty, initialScale, minPositive, terminalScale, observedRepresentations, resolveHistory, resolveStage, stageDomain, stageRepresentation,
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
  // Fundamental external quantities admissible in each loading category (LH-F12).
  const quantitiesByCategory = new Map();
  for (const q of quantities.values()) {
    if (q.quantity_class !== "fundamental_external") continue;
    for (const c of q.loading_categories) {
      const list = quantitiesByCategory.get(c) ?? [];
      list.push(q);
      quantitiesByCategory.set(c, list);
    }
  }
  const siUnitOf = (term) => { const q = quantities.get(term); return q && q.si_reference_unit ? q.si_reference_unit.units_library_term : undefined; };
  return { quantities, roles, transformations, transformationList: [...transformations.values()], units, referenceParametersByTarget, quantitiesByCategory, siUnitOf };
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
  // Every one of the 61 quantities has admissible representations and an SI reference unit (LH-R01): a
  // Units Library identifier when one exists, otherwise null with the scientific SI symbol preserved.
  for (const e of q) {
    if (!Array.isArray(e.value_types) || !e.value_types.length || !e.value_types.every((v) => v === "scalar" || v === "vector") || !e.value_types.includes("scalar") ||
        new Set(e.value_types).size !== e.value_types.length) problems.push(`${e.term}: invalid value types`);
    if (!e.si_reference_unit || typeof e.si_reference_unit.symbol !== "string" || !e.si_reference_unit.symbol) problems.push(`${e.term}: SI reference unit missing`);
    else if (e.si_reference_unit.units_library_term !== null && !units.has(e.si_reference_unit.units_library_term)) problems.push(`${e.term}: ${e.si_reference_unit.units_library_term} is not a Units Library identifier`);
  }
  for (const e of fundamental) {
    if (!e.loading_categories.length || !e.loading_categories.every((c) => categories.has(c))) problems.push(`${e.term}: invalid loading categories`);
    for (const ap of e.application_parameters) if (!appParams.includes(ap)) problems.push(`${e.term}: unknown application parameter ${ap}`);
    if (!e.boundary_interface_roles.includes("application")) problems.push(`${e.term}: application role must be admissible`);
    for (const r of e.boundary_interface_roles) if (!roleTerms.has(r)) problems.push(`${e.term}: unknown role ${r}`);
  }
  for (const e of additional) {
    if (e.loading_categories.length || e.application_parameters.length || e.boundary_interface_roles.length) {
      problems.push(`${e.term}: additional control quantities carry no loading categories, application parameters or roles`);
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
 * limitations, derived }. derived lists quantities derived from sufficient information; limitations lists
 * stages that cannot be numerically reconstructed unambiguously (downstream suitability). Both are
 * reported only and never written into the record.
 */
export function checkLoadingHistorySemantics(record, index) {
  const errors = [];
  const warnings = [];
  const unverified = [];
  const limitations = [];
  const quantity = record.loading_quantity !== undefined ? index.quantities.get(record.loading_quantity) : undefined;
  const qName = record.loading_quantity;
  const categoryQuantities = quantity ? [quantity] : (index.quantitiesByCategory.get(record.loading_category) ?? []);
  const scope = quantity ? qName : `any quantity of the ${record.loading_category} category`;

  // Category, value type and quantity (specification sections 7 to 9).
  if (quantity && !quantity.loading_categories.includes(record.loading_category)) {
    errors.push(err("category_quantity_mismatch", "/loading_category",
      `${qName} is admissible only in the categories ${quantity.loading_categories.join(", ")}.`));
  }
  if (quantity && record.value_type === "vector" && !quantity.value_types.includes("vector")) {
    errors.push(err("value_type_not_admissible", "/value_type", `${qName} admits only scalar values.`));
  }

  // Application parameters (specification section 11). Without a quantity, a parameter is an error only
  // when no admissible quantity of the category accepts it (LH-F12); the quantity is never inferred.
  if (record.application_parameters) {
    for (const name of Object.keys(record.application_parameters)) {
      if (!categoryQuantities.some((q) => q.application_parameters.includes(name))) {
        errors.push(err("application_parameter_not_applicable", `/application_parameters/${name}`, `${name} is not applicable to ${scope}.`));
      }
    }
  }

  // Boundary Interface associations (specification section 12; LH-F12 for an omitted quantity).
  if (Array.isArray(record.boundary_interface_associations)) {
    const seen = new Map();
    record.boundary_interface_associations.forEach((a, i) => {
      if (seen.has(a.boundary_interface_id)) {
        errors.push(err("boundary_interface_duplicate", `/boundary_interface_associations/${i}/boundary_interface_id`,
          `${a.boundary_interface_id} appears more than once.`));
      }
      seen.set(a.boundary_interface_id, i);
      if (a.role !== undefined && !categoryQuantities.some((q) => q.boundary_interface_roles.includes(a.role))) {
        errors.push(err("boundary_interface_role_not_admissible", `/boundary_interface_associations/${i}/role`, `The role ${a.role} is not admissible for ${scope}.`));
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

  // Controls (specification section 13) at record level and in every stage and constituent.
  const controls = [];
  if (record.control) controls.push({ control: record.control, path: "/control" });
  (record.temporal_evolution ?? []).forEach((s, i) => {
    if (s.control) controls.push({ control: s.control, path: `/temporal_evolution/${i}/control` });
    if (s.type === "repeated_sequence" && s.parameters && Array.isArray(s.parameters.sequence)) {
      s.parameters.sequence.forEach((c, j) => { if (c.control) controls.push({ control: c.control, path: `/temporal_evolution/${i}/parameters/sequence/${j}/control` }); });
    }
  });
  const external = externalRepresentation(record);
  const externalType = external.declared ?? (external.consistent ? external.inferred : undefined);
  for (const { control, path } of controls) checkControl(record, control, path, index, errors, externalType);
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

  // Mathematical representations (LH-R08, LH-F07).
  checkRepresentations(record, index, errors);

  // Temporal evolution (specification sections 14 and 15).
  const effective = effectiveStages(record);
  const resolved = resolveHistory(record);
  effective.forEach((entry, i) => {
    const path = `/temporal_evolution/${i}`;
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
    const limited = [s, ...(s.constituents ?? [])].filter((x) => x.reconstructionLimited);
    for (const x of limited) {
      const entry = { code: "numerical_reconstruction_ambiguous", path: x.path,
        message: "Redundant reported values disagree; the record remains admissible, but the stage is not numerically reconstructed and no value is selected (LH-R03)." };
      // An unresolved temporal domain (LH-F18, LH-F19) is identified: the candidate boundaries, the part common to every
      // candidate domain (established ownership; null when empty) and their envelope (possible, not established).
      const domain = stageDomain(x);
      if (domain.status === "unresolved") {
        entry.details = { unresolved_domain: { candidate_begin_times: domain.candidates.begin, candidate_end_times: domain.candidates.end,
          established: !(domain.certainBegin > domain.certainEnd) ? [domain.certainBegin, domain.certainEnd ?? null] : null, envelope: [domain.envelopeBegin, domain.envelopeEnd ?? null] } };
        entry.message += " Its temporal domain is unresolved: ownership is established only where every candidate domain agrees, and possible overlaps outside it are not definitive.";
      }
      limitations.push(entry);
    }
  }

  // Assembly: order, overlap, adjacency, transitions and continuity (LH-R06).
  const context = { loadingQuantity: record.loading_quantity, unit: record.unit, transformations: index.transformationList, siUnitOf: index.siUnitOf };
  const mappingOf = (s) => externalMapping(s.temporal, s.control, context);
  // Chronology (order, overlap, transitions across gaps) is assessed by the shared temporal module with explicit and
  // derived boundaries alike (LH-F17, LH-F19) and reported above as stage issues.
  for (const s of resolved) if (s.type === "repeated_sequence" && s.constituents) checkSequenceContinuity(s, errors, warnings, mappingOf);
  for (let k = 0; k < resolved.length; k += 1) checkContinuity(resolved, k, warnings, mappingOf);

  // Qualifier consistency with the prescribed evolution of the fundamental external quantity (LH-R08).
  const qualifierClassification = checkQualifierConsistency(record, resolved, qualifiers, errors, mappingOf, externalType);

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
  return { errors, warnings, unverified, limitations, derived, qualifierClassification };
}

/** Approved transformations relating a target quantity to an external quantity (LH-R02, LH-F05). */
function transformationsFor(index, target, loading) {
  return index.transformationList.filter((t) => (target === undefined || t.target_quantity === target) && (loading === undefined || t.loading_quantity === loading));
}

function checkControl(record, control, path, index, errors, externalType) {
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
    } else if (target !== undefined && record.loading_quantity !== undefined && target !== record.loading_quantity &&
               control.transformation === undefined && !transformationsFor(index, target, record.loading_quantity).length) {
      // LH-F05: no approved transformation can relate this target to this external quantity, even though
      // the transformation identifier is omitted. Incomplete configurations remain admissible.
      errors.push(err("control_derived_combination_not_approved", `${path}/target_quantity`,
        `No approved control transformation relates the target ${target} to the external loading quantity ${record.loading_quantity}.`));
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
    // The approved transformations are scalar relations between scalar quantities (LH-R01, LH-R08): a vector
    // external quantity or target cannot be related through any of them.
    const candidates = control.transformation !== undefined ? [index.transformations.get(control.transformation)]
      : transformationsFor(index, target, record.loading_quantity);
    if (candidates.length && (externalType === "vector" || control.target_value_type === "vector")) {
      errors.push(err("control_transformation_representation_incompatible", `${path}`,
        "The approved derived-control transformations relate scalar quantities; a vector representation cannot be related through them."));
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

/**
 * Representation consistency (LH-R08, LH-F07): one representation of the fundamental external quantity
 * throughout the history, whether or not value_type is declared; one representation of each control target;
 * stage values consistent with the declared representation and admissible for the quantity. Representations
 * are inferred only from unambiguous information and never converted.
 */
function checkRepresentations(record, index, errors) {
  const effective = effectiveStages(record);
  const check = (entry, path) => {
    const rep = stageRepresentation(entry.stage, path, { recursive: false });
    if (rep.mixed) { errors.push(err("value_representation_mixed", `${path}/parameters`, "Scalar and vector values are mixed within the stage.")); return; }
    if (!rep.valueType) return;
    const declared = entry.temporal.valueType;
    if (declared !== undefined && declared !== rep.valueType) {
      errors.push(err("value_representation_mismatch", `${path}/parameters`,
        `The stage values are ${rep.valueType} but the ${entry.temporal.role === "loading_quantity" ? "value_type" : "target_value_type"} is ${declared}.`));
      return;
    }
    if (declared === undefined && rep.valueType === "vector" && entry.temporal.quantity !== undefined) {
      const q = index.quantities.get(entry.temporal.quantity);
      if (q && Array.isArray(q.value_types) && !q.value_types.includes("vector")) {
        errors.push(err("value_type_not_admissible", `${path}/parameters`, `${entry.temporal.quantity} admits only scalar values.`));
      }
    }
  };
  effective.forEach((entry, i) => {
    const path = `/temporal_evolution/${i}`;
    if (entry.constituents) entry.constituents.forEach((c, j) => check(c, `${path}/parameters/sequence/${j}`));
    else check(entry, path);
  });
  const { external, targets } = observedRepresentations(record, effective);
  if (record.value_type === undefined && new Set(external.map((x) => x.valueType)).size > 1) {
    errors.push(err("value_representation_inconsistent", "/temporal_evolution",
      "The fundamental external loading quantity changes between scalar and vector representations; one representation applies to the complete history.",
      { observed: external.map(({ path, valueType }) => ({ path, valueType })) }));
  }
  for (const [target, list] of targets) {
    const kinds = new Set([...list.map((x) => x.valueType), ...list.map((x) => x.declared).filter(Boolean)]);
    if (kinds.size > 1 && !list.some((x) => x.declared !== undefined && x.declared !== x.valueType)) {
      errors.push(err("control_target_representation_inconsistent", "/temporal_evolution",
        `The control target ${target} changes between scalar and vector representations.`, { observed: list.map(({ path, valueType }) => ({ path, valueType })) }));
    }
  }
}

/**
 * Continuity at an established shared boundary (LH-R06): the outgoing left limit (not the individual
 * terminal tabulated observation) against the incoming boundary value, for scientifically comparable
 * quantities only; never after event-dependent termination, whose terminal value is not established.
 * A declared continuous transition whose values disagree is a redundant numerical discrepancy (LH-R03).
 */
function checkContinuity(resolved, k, warnings, mappingOf) {
  const s = resolved[k];
  if (k === 0 || s.transition !== "continuous") return;
  const prev = resolved[k - 1];
  if (prev.eventDependent || prev.end === undefined || s.begin === undefined || !boundaryMeets(prev, s)) return;
  const outgoing = boundaryValue(prev, prev.end, "left");
  const incoming = boundaryValue(s, s.begin, "right");
  compareAcross(outgoing, incoming, mappingOf, warnings, `${s.path}/transition`, "transition_continuity_discrepancy");
}

/**
 * Established shared boundary of two consecutive resolved stages or constituents (LH-R06, LH-R17.4 to LH-R17.8): the relation of the
 * outgoing terminal coordinate and the incoming initial coordinate at the local scale of the two domains. Returns the relation.
 */
function boundaryRelation(prev, cur) {
  const L = minPositive(terminalScale(prev), cur.pointDomain ? 0 : initialScale(cur));
  return compareTemporal(prev.end, cur.begin, L, { uncertainty: coordinateUncertainty(prev, "end") + coordinateUncertainty(cur, "begin") });
}
const boundaryMeets = (prev, cur) => boundaryRelation(prev, cur) === "equivalent";

function boundaryValue(s, t, side) {
  if (s.type === "repeated_sequence" && s.locateDetailed) {
    const located = s.locateDetailed(t, side, { openEnded: true });
    if (!located || located.value === undefined) return undefined;
    const c = s.constituents[located.index];
    return { value: located.value, temporal: c.temporal, control: c.control, stage: c };
  }
  const value = s.evaluate(t, side, { openEnded: true });
  return value ? { value, temporal: s.temporal, control: s.control, stage: s } : undefined;
}

function compareAcross(a, b, mappingOf, warnings, path, code) {
  if (!a || !b || a.value.length !== b.value.length) return;
  let x = a.value, y = b.value;
  if (!comparable(a.temporal, b.temporal)) {
    const ma = mappingOf(a.stage), mb = mappingOf(b.stage);
    if (!ma || !mb || ma.kind !== "numeric" || mb.kind !== "numeric") return; // incomparable: not verified
    x = x.map((v) => v * ma.factor); y = y.map((v) => v * mb.factor);
  }
  const bad = x.map((v, i) => ({ i, residual: y[i] - v, scale: maxAbs(v, y[i]) })).filter((d) => !nearlyEqual(x[d.i], y[d.i], 0));
  if (bad.length) {
    warnings.push(err(code, path, "The transition is declared continuous, but the outgoing left limit differs from the incoming boundary value beyond the computational tolerance.",
      { outgoing: x, incoming: y, discrepancies: bad.map((d) => ({ component: d.i, residual: d.residual, relative_discrepancy: d.scale > 0 ? Math.abs(d.residual) / d.scale : undefined })) }));
  }
}

/** Constituent transitions and the cycle transition of a repeated sequence (LH-R06). */
function checkSequenceContinuity(s, errors, warnings, mappingOf) {
  const cs = s.constituents;
  for (let i = 1; i < cs.length; i += 1) {
    const prev = cs[i - 1], cur = cs[i];
    if (cur.transition !== undefined && prev.end !== undefined && cur.begin !== undefined && cur.begin > prev.end && boundaryRelation(prev, cur) === "distinct") {
      errors.push(err("transition_across_gap", `${cur.path}/transition`,
        `A ${cur.transition} transition establishes adjacency, but an undocumented interval separates the constituents.`, { preceding_end: prev.end, begin: cur.begin }));
      continue;
    }
    if (cur.transition === "continuous" && prev.end !== undefined && cur.begin !== undefined && boundaryMeets(prev, cur)) {
      const a = prev.evaluate(prev.end, "left", { openEnded: true }), b = cur.evaluate(cur.begin, "right", { openEnded: true });
      compareAcross(a && { value: a, temporal: prev.temporal, control: prev.control, stage: prev }, b && { value: b, temporal: cur.temporal, control: cur.control, stage: cur },
        mappingOf, warnings, `${cur.path}/transition`, "transition_continuity_discrepancy");
    }
  }
  // Successive repetitions are adjacent by definition; continuity is verified only when both boundary
  // values are established (missing constituent coverage at the boundary does not invalidate the declaration).
  if (s.law && s.begin !== undefined && s.cycleTransition === "continuous") {
    const T = s.law.period;
    const outgoing = boundaryValueSequence(s, s.begin + T, "left");
    const incoming = boundaryValueSequence(s, s.begin, "right");
    compareAcross(outgoing, incoming, mappingOf, warnings, `${s.path}/parameters/cycle_transition`, "transition_continuity_discrepancy");
  }
}

function boundaryValueSequence(s, tau, side) {
  const cs = s.constituents;
  for (let i = cs.length - 1; i >= 0; i -= 1) {
    const c = cs[i];
    if (c.begin === undefined) continue;
    if (side === "left" ? !(c.begin < tau) : c.begin > tau) continue;
    // The repetition boundary at the local scale of the constituent and the reference cycle (LH-R17.9), never the absolute time.
    const L = minPositive(s.law.period, side === "left" ? terminalScale(c) : initialScale(c));
    if (side === "left" ? !(c.end !== undefined && compareTemporal(c.end - s.begin, tau - s.begin, L) === "equivalent")
      : compareTemporal(c.begin - s.begin, tau - s.begin, L) !== "equivalent") return undefined;
    const value = c.evaluate(side === "left" ? c.end : c.begin, side, { openEnded: true });
    return value ? { value, temporal: c.temporal, control: c.control, stage: c } : undefined;
  }
  return undefined;
}

/**
 * Qualifier verification (LH-R08, LH-R11): qualifiers characterize the complete prescribed history of the
 * fundamental external loading quantity. Each declared qualifier is classified internally as consistent,
 * contradicted or undetermined; only a definitive contradiction is an error, insufficient information produces
 * no diagnostic, and no qualifier is assigned, removed or replaced (LH-R11.4 to LH-R11.7). Stages whose redundant
 * values disagree are not used.
 *
 * evidence: { directions, changed, complete, continuous, stepForms, levelChanged, monotonicComplete, prescriptions }, from
 * evolutionEvidence and prescriptionEvidence of the shared temporal module (combined over the vector components).
 */
export function classifyQualifier(qualifier, evidence) {
  const both = evidence.directions.size > 1;
  if (qualifier === "constant") return evidence.changed ? "contradicted" : evidence.complete ? "consistent" : "undetermined";
  if (qualifier === "monotonic") return both ? "contradicted" : evidence.complete ? (evidence.changed ? "consistent" : "contradicted") : "undetermined";
  if (qualifier === "nonmonotonic") return both ? "consistent" : evidence.complete ? "contradicted" : "undetermined";
  if (!["periodic", "cyclic", "stepwise"].includes(qualifier)) return "undetermined";
  const prescriptions = evidence.prescriptions ?? [];
  const recurring = prescriptions.filter((p) => p.kind === "periodic" || p.kind === "sequence");
  // An explicitly prescribed nonconstant periodic law or repeated reference cycle (LH-R11.12, LH-R11.13, LH-R11.21).
  const nonconstantLaw = recurring.some((p) => p.status === "nonconstant");
  // A periodic or cyclic prescription that is not definitively constant (it may contain cyclic excursions).
  const possibleLaw = recurring.some((p) => p.status !== "constant");
  const constantComplete = !evidence.changed && evidence.complete;
  // A definitively constant complete history contradicts periodic, cyclic and stepwise (LH-R11.11, LH-R11.23, LH-R11.29). A
  // constant attained segment of an explicitly prescribed nonconstant law is not uniquely determined by the approved
  // principles (section 8.2): conservative undetermined.
  if (qualifier === "stepwise" && evidence.continuous) return "contradicted"; // LH-R11.31
  if (constantComplete) return nonconstantLaw ? "undetermined" : "contradicted";
  // A definitively nonconstant, monotonic complete protocol without any periodic or cyclic prescription excludes cyclic
  // excursions and a periodic law (LH-R11.24; matrix rows "complete nonrepeating staircase" and "isolated linear ramp").
  const monotonicWithoutLaw = evidence.monotonicComplete && !possibleLaw;
  if (qualifier === "periodic") {
    // A single explicitly prescribed nonconstant periodic law, or a repeated sequence with a completely established nonconstant
    // reference cycle, governs the whole history; a finite or fractional execution remains periodic (LH-R11.12 to LH-R11.15,
    // LH-R14.8 to LH-R14.10, LH-R14.14).
    if (prescriptions.length === 1 && prescriptions[0].status === "nonconstant" &&
        (prescriptions[0].kind === "periodic" || (prescriptions[0].kind === "sequence" && prescriptions[0].completeCycle))) return "consistent";
    if (monotonicWithoutLaw) return "contradicted";
    // Global periodicity of successive periodic blocks (LH-R14, LH-R16): consistent when every block is one common periodic law
    // placed as its continuation; contradicted only by an established violation (LH-R14.15, LH-R14.18, LH-R14.19); otherwise neither
    // established nor excluded (LH-R14.21, LH-R14.22).
    const blocks = periodicBlocks(prescriptions, evidence);
    if (blocks === "consistent") return "consistent";
    if (blocks === "contradicted") return "contradicted";
    return "undetermined";
  }
  if (qualifier === "cyclic") {
    // Identifiable loading-unloading cycle structure of the fundamental external quantity, independent of temporal parametrization
    // and segmentation (LH-R18 Option B2, LH-R19; implementation interpretation LH-II42, replacing LH-II35):
    // - an explicitly established cyclic prescription (a nonconstant periodic law prescribing at least two cycles, or a repeated
    //   sequence whose reference reverses and which prescribes at least two repetitions), including its partial execution, is
    //   consistent (LH-R18.5, LH-R18.17);
    // - at least two established excursions of a scalar quantity along contiguous established evidence are consistent (LH-R18.6 to
    //   LH-R18.10), never inferred across undocumented intervals (LH-R18.19, LH-R19);
    // - a complete monotonic scalar history without an established cyclic prescription is contradicted (LH-R18.24);
    // - a single excursion, an isolated reversal or any other insufficient evidence is undetermined (LH-R18.4, LH-R18.15, LH-R18.26).
    // Parametrization, repetition and a repetition count of one establish nothing by themselves (LH-R18.11 to LH-R18.13); the
    // submitted qualifier is never evidence (LH-R18.29). Scalar criteria do not apply to vectors (LH-R18.21).
    if (prescriptions.some((p) => p.cyclicPrescription === true)) return "consistent";
    if (!evidence.vector && (evidence.excursions ?? 0) >= 2) return "consistent";
    if (!evidence.vector && evidence.monotonicComplete) return "contradicted";
    return "undetermined";
  }
  // Stepwise: constant levels of positive duration separated by at least one discrete change, over the complete history, with
  // every executed interval established as constant or piecewise constant (LH-R11.28, LH-R11.30); undocumented intervals and
  // unspecified interpolation establish nothing (LH-R11.33); point domains are not levels.
  if (evidence.complete && evidence.levelChanged && evidence.stepForms) return "consistent";
  return "undetermined";
}

/**
 * Global periodicity of a complete history composed only of successive canonical periodic blocks of one comparable external scale
 * (LH-R14, LH-R16): "consistent", "contradicted" or undefined (neither established nor excluded). Local laws are compared through
 * their canonical mathematical form, never through parametrization identifiers (LH-R14.11, LH-R14.12, LH-R16.3, LH-R16.4), within
 * one identical effective control configuration (LH-R16.8, LH-R16.10, LH-R16.11).
 * - Every block one common periodic law, each placed as the continuation of the first: the history is that periodic law, consistent
 *   (LH-R14-A, LH-R14-K, LH-R16-B, LH-R16-C).
 * - Every block the common law with at least one complete cycle, placed incompatibly with the explicitly prescribed common period:
 *   an established violation of the governing periodic prescription, contradicted (LH-R14.19, LH-R14-I, LH-R16-F).
 * - At least three blocks of one waveform, period and midpoint whose amplitudes change strictly monotonically, each with at least one
 *   complete cycle: explicitly nonrepeating cycle evolution excluding a larger pattern over the complete protocol, contradicted
 *   (LH-R14.18, LH-R14-H).
 * Differences between local laws alone, such as two distinct blocks, different amplitudes, frequencies, means or waveforms, do not
 * exclude an enclosing pattern (LH-R14.4, LH-R14.16, LH-R14.17, LH-R14.22). No fundamental period is discovered (LH-R14.26).
 */
function periodicBlocks(prescriptions, evidence) {
  if (prescriptions.length < 2 || !evidence.complete) return undefined;
  if (!prescriptions.every((p) => p.kind === "periodic" && p.status === "nonconstant" && p.canonical && p.mapping)) return undefined;
  const first = prescriptions[0];
  const comparable = (m) => m.kind === first.mapping.kind && m.key === first.mapping.key &&
    (m.kind === "numeric" ? nearlyEqual(m.factor, first.mapping.factor, 0) : m.sign === first.mapping.sign);
  if (!prescriptions.every((p) => comparable(p.mapping))) return undefined;
  const laws = prescriptions.map((p) => p.canonical);
  const full = prescriptions.every((p) => p.fullCycles);
  if (laws.every((c) => canonicalLawsEqual(laws[0], c))) {
    if (laws.every((c) => periodicPlacementCompatible(laws[0], c))) return "consistent";
    return full ? "contradicted" : undefined;
  }
  if (laws.length >= 3 && full && laws[0].midpoint.length === 1) {
    const sameShape = laws.every((c) => c.wave === laws[0].wave && c.fractions.every((x, i) => nearlyEqual(x, laws[0].fractions[i], 1)) &&
      nearlyEqual(c.period, laws[0].period, 0) && nearlyEqual(c.midpoint[0], laws[0].midpoint[0], Math.max(Math.abs(c.midpoint[0]), Math.abs(laws[0].midpoint[0]), c.amplitude[0], laws[0].amplitude[0])));
    const amplitudes = laws.map((c) => c.amplitude[0]);
    const steps = amplitudes.slice(1).map((A, i) => (nearlyEqual(A, amplitudes[i], 0) ? 0 : Math.sign(A - amplitudes[i])));
    if (sameShape && steps.every((d) => d !== 0 && d === steps[0])) return "contradicted";
  }
  return undefined;
}

function checkQualifierConsistency(record, resolved, qualifiers, errors, mappingOf, externalType) {
  const classification = {};
  if (!qualifiers.length) return classification;
  const vector = externalType === "vector" || record.value_type === "vector";
  if (vector && (qualifiers.includes("monotonic") || qualifiers.includes("nonmonotonic"))) {
    errors.push(err("qualifier_vector_monotonicity", "/qualifiers", "monotonic and nonmonotonic do not apply to an entire vector; describe components or magnitude in notes."));
  }
  if (!resolved.length) return classification;
  const components = vector ? [0, 1, 2] : [0];
  const evidence = components.map((c) => evolutionEvidence(resolved, mappingOf, c));
  const combined = { directions: new Set(), changed: evidence.some((e) => e.changed), complete: evidence.every((e) => e.complete),
    continuous: evidence.some((e) => e.continuous), stepForms: evidence.every((e) => e.stepForms), levelChanged: evidence.some((e) => e.levelChanged),
    // Every component without reversal and at least one changing, over the complete history (LH-R11.24).
    monotonicComplete: evidence.every((e) => e.complete && e.directions.size <= 1) && evidence.some((e) => e.changed),
    // Reversals of a scalar quantity along contiguous established evidence (LH-R13.7, LH-R13.8); not used for vectors (LH-R13.23).
    vector, reversals: vector ? 0 : evidence[0].reversals, excursions: vector ? 0 : evidence[0].excursions,
    prescriptions: prescriptionEvidence(resolved, mappingOf, components.length) };
  if (!vector) for (const d of evidence[0].directions) combined.directions.add(d);
  const codes = { constant: "qualifier_constant_violated", monotonic: "qualifier_monotonic_violated", nonmonotonic: "qualifier_nonmonotonic_violated",
    periodic: "qualifier_periodic_violated", cyclic: "qualifier_cyclic_violated", stepwise: "qualifier_stepwise_violated" };
  const messages = {
    constant: "The qualifier constant contradicts an established change of the fundamental external loading quantity.",
    monotonic: "The qualifier monotonic contradicts the established prescribed history: it either reverses or never changes.",
    nonmonotonic: "The qualifier nonmonotonic contradicts the complete established prescribed history, which has no reversal.",
    periodic: "The qualifier periodic contradicts the complete established prescribed history: it is definitively constant, or monotonic without any periodic prescription, or it violates its explicitly prescribed governing periodic law, or its cycle evolution is explicitly nonrepeating (LH-R11, LH-R14). A zero-amplitude periodic parametrization does not establish periodic behaviour.",
    cyclic: "The qualifier cyclic contradicts the complete established prescribed history: it is definitively constant, or it is a complete monotonic scalar history without an explicitly established cyclic prescription, so it has no identifiable loading cycle (LH-R11, LH-R13, LH-R18.24, LH-R18.25).",
    stepwise: "The qualifier stepwise contradicts the established prescribed history: it contains a nonconstant continuously varying interval, or it is definitively constant (LH-R11).",
  };
  for (const q of ["constant", "monotonic", "nonmonotonic", "periodic", "cyclic", "stepwise"]) {
    if (!qualifiers.includes(q) || (vector && (q === "monotonic" || q === "nonmonotonic"))) continue;
    classification[q] = classifyQualifier(q, combined);
    if (classification[q] === "contradicted") errors.push(err(codes[q], "/qualifiers", messages[q]));
  }
  for (const q of qualifiers) if (classification[q] === undefined && !(vector && (q === "monotonic" || q === "nonmonotonic"))) classification[q] = "undetermined";
  return classification;
}

/** Maps Ajv errors to { code, path, message }. */
function structuralErrors(ajvErrors) {
  return (ajvErrors ?? []).map((e) => ({ code: `schema_${e.keyword}`, path: e.instancePath || "/", message: e.message, details: e.params }));
}

/**
 * Creates the validator from the authoritative resources: { validateLoadingHistory, schema, resources }.
 * validateLoadingHistory(record) returns { valid, errors, warnings, unverified, limitations, derived };
 * classifyLoadingHistoryQualifiers(record) returns the internal qualifier classification.
 */
export function createLoadingHistoriesValidator(options = {}) {
  const resources = options.resources ?? loadAuthoritativeLoadingHistoriesResources(options);
  const schema = buildLoadingHistoriesValidationSchema(resources);
  const ajv = createLoadingHistoriesAjv();
  const validate = ajv.compile(schema);
  const index = indexResources(resources);
  const validateLoadingHistory = (record) => {
    const copy = structuredClone(record);
    if (!validate(copy)) return { valid: false, errors: structuralErrors(validate.errors), warnings: [], unverified: [], limitations: [], derived: [] };
    const { qualifierClassification, ...result } = checkLoadingHistorySemantics(Object.freeze(copy), index);
    return { valid: result.errors.length === 0, ...result };
  };
  // Internal qualifier classification (LH-R08): consistent, contradicted or undetermined for every declared
  // qualifier of a structurally valid record; only a contradiction is reported, as an error.
  const classifyLoadingHistoryQualifiers = (record) => {
    const copy = structuredClone(record);
    if (!validate(copy)) return undefined;
    return checkLoadingHistorySemantics(Object.freeze(copy), index).qualifierClassification;
  };
  return { validateLoadingHistory, classifyLoadingHistoryQualifiers, schema, resources, index };
}

export { resolveStage };
