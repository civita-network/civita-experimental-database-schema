// CIVITA Temporal Parametrization Library: numerical resolution and evaluation (CIVITA-ADR-EDB-0021,
// specification sections 14, 15 and 19).
//
// This module is the single implementation of the mathematical definitions of the nine canonical
// temporal parametrizations of Loading History stages. The scientific validator
// (tools/validation/loading_histories.mjs) and the CIVITA Browser visualization both execute it, so
// validation and visualization share one definition. It is a dependency-free ECMAScript module that
// runs unchanged in Node.js and in web browsers; it must not import anything.
//
// Conventions implemented here (corrected under LH-T08.1, decisions LH-R03 to LH-R08):
// - Common experimental test time t in seconds; no local stage or cycle time coordinates.
// - Values are numbers (scalar) or arrays of three numbers (vector). Internally every value is an
//   array of components.
// - Incomplete information: parameters are individually optional. Quantities are derived only from
//   sufficient independent information, returned separately and never written back. Nothing is
//   assumed: no zero initial value, zero phase, waveform symmetry, interpolation or extrapolation.
// - A stage occupies [t_b, t_e]. Inside a stage the right-continuous convention applies. At its terminal
//   boundary a stage gives its own terminal convention: the left limit, except that an individual
//   tabulated stage gives its final explicitly supplied value (LH-R05). At shared boundaries the incoming
//   stage governs; the governing stage is identified independently of whether its value is known, and an
//   unknown incoming value never falls back to the outgoing stage (LH-F01).
// - Conservative evaluation (LH-R07a): a stage with termination criteria, or without an established end,
//   is evaluated only at its beginning unless { openEnded: true } explicitly requests inspection of the
//   prescribed law, which still respects established intrinsic boundaries and never resolves unknown
//   assembled-history chronology.
// - Numerical consistency (LH-R03): comparable quantities agree when |a - b| <= tau_rel * max(|a|, |b|);
//   a residual R of a relation agrees when |R| <= tau_rel * S, where S is the largest magnitude of the
//   participating terms. tau_rel = 1e-9 is a computational floating-point tolerance only; it is neither an
//   experimental reporting precision nor a physical acceptance tolerance. Independently reported redundant
//   values that disagree are warnings with the discrepancy quantified; no value is recalculated, replaced,
//   averaged or given undocumented precedence, and the affected stage is not numerically reconstructed.
//
// Corrections under LH-T08.3 (findings LH-F16 to LH-F22; no new schema concept, parametrization or tolerance):
// - Chronology (LH-F17, LH-F19): stage chronology is assessed once, here, from established and derived boundaries
//   (assessChronology); the validator reports these diagnostics and the Browser shows them. A definitive overlap of
//   established domains is an error and no stage governs inside it. When redundant information gives more than one
//   candidate boundary, the domain is unresolved (stageDomain): only the part common to every candidate is established,
//   and a possible overlap involving an unresolved boundary is not reported as a definitive contradiction.
// - Adjacency (LH-F20): an explicit transition establishes a missing boundary of adjacent stages and of adjacent
//   constituents of a reference sequence under the same conditions (deriveAdjacency).
// - Repeated sequences (LH-F18): every reported or derived duration relation, D = N T included, is checked against the
//   others; a redundant discrepancy is a quantified warning with reconstruction limited, and no repetition beyond the
//   reported count is evaluated.
// - Ownership (LH-F21): open-ended inspection of an individual prescribed law is reported as conditional, never as an
//   established governing stage of the assembled history.
// - Qualifier evidence (LH-F16): only the executed history is evidence; a terminal observation is excluded where an
//   incoming stage or repetition governs that time; a definitively constant history contradicts periodic.
// - Numerical phase (LH-F22): periodic positions are reduced to a local cycle coordinate before breakpoint comparison.
//
// Final scientific clarifications under LH-T08.3a (decisions LH-R09, LH-R10, LH-R11; no new schema concept, parametrization
// or tolerance):
// - Terminal ownership (LH-R09): at the terminal boundary of a repeated sequence the final executed constituent governs; a
//   positive-duration constituent beginning at that boundary is not activated, while an explicitly included single-point
//   constituent located there governs it (finalExecuted, sequencePieces).
// - Point domains (LH-R10): two point domains at one established coordinate are a structural chronology error, among stages
//   (assessChronology) and among the constituents of a reference sequence before repetition; no value is selected at the
//   contradictory coordinate. Coincidence produced only by translating repetitions is not a duplication.
// - Qualifier evidence (LH-R11): each evidence piece records whether its executed domain is established as constant,
//   piecewise constant or continuously varying (form), and prescriptionEvidence identifies explicitly prescribed periodic laws
//   and repeated reference cycles, so that the validator can verify periodic, cyclic and stepwise conservatively.

export const LIBRARY_VERSION = "1.0.0";
export const RELATIVE_TOLERANCE = 1e-9;
/**
 * Snapping width at waveform breakpoints (dimensionless). It is applied to the local cycle coordinate r / T and to the
 * local phase u, never to the absolute cycle count, so it does not widen with the cycle index (LH-F22). It is the
 * existing computational value, not a new numerical or reporting tolerance.
 */
export const BREAKPOINT_TOLERANCE = 1e-12;

export const TEMPORAL_PARAMETRIZATIONS = Object.freeze([
  "constant", "linear", "constant_with_initial_ramp", "sinusoidal", "triangular", "rectangular",
  "trapezoidal", "repeated_sequence", "tabulated",
]);
export const PERIODIC_PARAMETRIZATIONS = Object.freeze(["sinusoidal", "triangular", "rectangular", "trapezoidal"]);

/** Parameters whose values are expressed in the temporal quantity (scalar or three-component vector). */
export const QUANTITY_VALUED_PARAMETERS = Object.freeze([
  "value", "initial_value", "final_value", "rate", "constant_value", "ramp_rate", "minimum_value",
  "maximum_value", "midpoint_value", "amplitude", "rise_rate", "fall_rate",
]);

const isNumber = (x) => typeof x === "number" && Number.isFinite(x);
const has = (object, key) => object !== null && typeof object === "object" && Object.prototype.hasOwnProperty.call(object, key);

/** Documented comparison of comparable numerical quantities: |a - b| <= tau_rel * max(|a|, |b|, |scale|). */
export function nearlyEqual(a, b, scale = 0, relative = RELATIVE_TOLERANCE) {
  const magnitude = Math.max(Math.abs(a), Math.abs(b), Math.abs(scale));
  return Math.abs(a - b) <= relative * magnitude;
}

/** Residual consistency of a relation (LH-R03): |R| <= tau_rel * S, S the largest participating magnitude. */
export function residualConsistent(residual, scale, relative = RELATIVE_TOLERANCE) {
  return Math.abs(residual) <= relative * Math.abs(scale);
}

/** Largest magnitude of the participating terms of a residual equation (dimensionally consistent scale). */
export const maxAbs = (...xs) => xs.reduce((a, b) => Math.max(a, Math.abs(b)), 0);

/** Smallest strictly positive value among the arguments, or 0 when none is positive. */
export const minPositive = (...xs) => xs.reduce((m, x) => (isNumber(x) && x > 0 && (m === 0 || x < m) ? x : m), 0);

/**
 * Floating-point spacing (unit in the last place) at the largest magnitude among the given coordinates (LH-R17.1, LH-R17.17). It is
 * the resolution with which an absolute temporal coordinate is represented, a property of the IEEE 754 double representation, not a
 * tolerance: it never widens a comparison, it only identifies comparisons that the representation cannot resolve.
 */
export function coordinateSpacing(...xs) {
  const m = maxAbs(...xs.filter(isNumber));
  if (!(m > 0) || !Number.isFinite(m)) return 0;
  let e = Math.floor(Math.log2(m));
  if (2 ** e > m) e -= 1; else if (2 ** (e + 1) <= m) e += 1;
  return 2 ** (e - 52);
}

/** Exact rounding error of a + b (Knuth TwoSum): (a + b) = fl(a + b) + twoSumError(a, b) exactly. */
export function twoSumError(a, b) {
  const s = a + b;
  const bb = s - a;
  return (a - (s - bb)) + (b - bb);
}
function split(a) {
  const c = 134217729 * a;
  const hi = c - (c - a);
  return [hi, a - hi];
}
/** Exact rounding error of a * b (Dekker TwoProduct): a b = fl(a b) + twoProductError(a, b) exactly (barring overflow). */
export function twoProductError(a, b) {
  const p = a * b;
  const [ah, al] = split(a);
  const [bh, bl] = split(b);
  return ((ah * bh - p) + ah * bl + al * bh) + al * bl;
}

/**
 * Local coordinate of t in the reference cycle of a periodic structure beginning at tb with period T (LH-R17.9, LH-R17.10):
 * { k, u, residual }, where k = floor((t - tb) / T) (or the given repetition) and u + residual = t - tb - k T exactly. The residual is the exact rounding error
 * of the reduction, so that local comparisons assess the actual position of t and never the accumulated error of the repetition
 * index (LH-R17.7). No repetition is expanded (LH-R17.22).
 */
export function localCoordinate(t, tb, T, repetition) {
  const k = repetition ?? Math.floor((t - tb) / T);
  const a = t - tb;
  const e1 = twoSumError(t, -tb);
  const p = k * T;
  const e2 = twoProductError(k, T);
  const u = a - p;
  const e3 = twoSumError(a, -p);
  return { k, u, residual: e1 - e2 + e3 };
}

/**
 * Representation uncertainty of a coordinate derived as a + d (LH-R17.11, LH-R17.17): 0 when the derivation is exact, otherwise the
 * coordinate spacing of the result. dExact states whether d itself is exact (supplied, or an exact product of supplied parameters).
 */
export function derivedUncertainty(a, d, dExact) {
  const x = a + d;
  return dExact && twoSumError(a, d) === 0 ? 0 : coordinateSpacing(x);
}
/**
 * Whether a resolved duration is exact: supplied, or the exact product of a supplied number of cycles or repetitions and a period
 * (LH-R17.11). Any other derivation is treated as rounded.
 */
function exactDuration(known, supplied) {
  if (supplied.has("D")) return true;
  return supplied.has("N") && supplied.has("T") && isNumber(known.N) && isNumber(known.T) && known.N * known.T === known.D &&
    twoProductError(known.N, known.T) === 0;
}
/** Representation uncertainty of the beginning ("begin") or terminal ("end") coordinate of a resolved stage (0 when exact). */
export const coordinateUncertainty = (s, which) => (s && isNumber(s[`${which}Uncertainty`]) ? s[`${which}Uncertainty`] : 0);

/**
 * Local temporal comparison (LH-R17): the approved LH-R03 comparison with tau = RELATIVE_TOLERANCE applied in a local temporal scale L,
 * |x - y| <= tau L, where L is derived from established temporal domains and parametrization parameters (LH-R17.4, LH-R17.8), never
 * from the absolute coordinate (LH-R17.5), the total duration (LH-R17.6) or the number of repetitions (LH-R17.7). Returns
 * "equivalent", "distinct" or "unresolved"; for "unresolved", finite precision cannot discriminate (LH-R17.17) and callers establish
 * neither coincidence, ownership nor a contradiction (LH-R17.18). Options:
 * - residual: exact correction of x - y (the rounding error of a reduced coordinate, localCoordinate);
 * - uncertainty: representation uncertainty of x and y (derived coordinates, derivedUncertainty); supplied coordinates are exact;
 * - magnitude: the absolute coordinate a reduced coordinate represents. A computed target that lies strictly between representable
 *   neighbours of the query at that magnitude, beyond tau L, cannot be addressed by any representable query: unresolved.
 * L = 0 (no established local scale) makes only identical coordinates equivalent. No new tolerance is introduced (LH-R17.2,
 * LH-R17.25): the representation measures only identify comparisons the representation cannot resolve.
 */
export function compareTemporal(x, y, L, options = {}) {
  const residual = isNumber(options.residual) ? options.residual : 0;
  if (x === y && residual === 0) return "equivalent";
  if (!isNumber(x) || !isNumber(y)) return "unresolved";
  const uncertainty = isNumber(options.uncertainty) ? options.uncertainty : 0;
  const d = Math.abs(x - y + residual);
  const width = isNumber(L) && L > 0 ? RELATIVE_TOLERANCE * L : 0;
  if (d <= width && uncertainty <= width) return "equivalent";
  if (d > width + uncertainty) {
    if (isNumber(options.magnitude) && d < coordinateSpacing(options.magnitude)) return "unresolved";
    return "distinct";
  }
  return "unresolved";
}

/** Definitive local equivalence (LH-R17): compareTemporal(...) === "equivalent". */
export const temporallyEquivalent = (x, y, L, options) => compareTemporal(x, y, L, options) === "equivalent";
/** Definitive local distinction (LH-R17): compareTemporal(...) === "distinct". */
export const temporallyDistinct = (x, y, L, options) => compareTemporal(x, y, L, options) === "distinct";

/** Quantified discrepancy of a redundant relation (LH-R03 warning details). */
function discrepancy(relation, vars, known, residual, scale) {
  const values = {};
  for (const name of vars) values[name] = known[name];
  return { relation, values, residual, scale, relative_discrepancy: scale > 0 ? Math.abs(residual) / scale : undefined };
}

/** Number of components of a value: 1 (scalar), 3 (vector), or undefined. */
export function componentCount(value) {
  if (isNumber(value)) return 1;
  if (Array.isArray(value) && value.length === 3 && value.every(isNumber)) return 3;
  return undefined;
}

function issue(severity, code, path, message, details) {
  const entry = { severity, code, path, message };
  if (details !== undefined) entry.details = details;
  return entry;
}

/**
 * Representation of the quantity-valued parameters of a stage (recursively for repeated-sequence
 * constituents and tabulated rows): { valueType, mixed, paths }. The phase may be scalar for vectors.
 */
export function stageRepresentation(stage, basePath = "", options = {}) {
  const recursive = options.recursive !== false;
  const counts = new Set();
  const found = [];
  const visit = (s, path) => {
    const p = s && s.parameters;
    if (!p || typeof p !== "object") return;
    for (const name of QUANTITY_VALUED_PARAMETERS) {
      if (!has(p, name)) continue;
      const n = componentCount(p[name]);
      if (n) { counts.add(n); found.push({ path: `${path}/parameters/${name}`, components: n }); }
    }
    if (has(p, "phase") && componentCount(p.phase) === 3) { counts.add(3); found.push({ path: `${path}/parameters/phase`, components: 3 }); }
    if (s.type === "tabulated" && Array.isArray(p.values)) {
      p.values.forEach((row, i) => {
        if (!Array.isArray(row)) return;
        const n = row.length === 2 ? 1 : row.length === 4 ? 3 : undefined;
        if (n) { counts.add(n); found.push({ path: `${path}/parameters/values/${i}`, components: n }); }
      });
    }
    if (recursive && s.type === "repeated_sequence" && Array.isArray(p.sequence)) {
      p.sequence.forEach((c, i) => visit(c, `${path}/parameters/sequence/${i}`));
    }
  };
  visit(stage, basePath);
  const mixed = counts.size > 1;
  const valueType = counts.size === 1 ? (counts.has(3) ? "vector" : "scalar") : undefined;
  return { valueType, mixed, found };
}

// ---------------------------------------------------------------------------------------------
// Relation propagation: equations among named variables; one unknown is solved at a time and every
// fully known equation is then checked. Supplied values are never modified.

function propagate(known, equations) {
  const derived = new Set();
  let progress = true;
  while (progress) {
    progress = false;
    for (const eq of equations) {
      const unknown = eq.vars.filter((name) => !(name in known));
      if (unknown.length !== 1 || !eq.solve || !eq.solve[unknown[0]]) continue;
      const value = eq.solve[unknown[0]](known);
      if (isNumber(value)) { known[unknown[0]] = value; derived.add(unknown[0]); progress = true; }
    }
  }
  const violations = [];
  for (const eq of equations) {
    if (!eq.vars.every((name) => name in known)) continue;
    const [lhs, rhs, scale] = eq.residual(known);
    const S = maxAbs(scale, lhs, rhs);
    if (!residualConsistent(lhs - rhs, S)) violations.push(discrepancy(eq.id, eq.vars, known, lhs - rhs, S));
  }
  return { known, derived, violations };
}

// Scale of a residual: the largest magnitude of its participating terms (LH-R03), not their sum.
const sum = maxAbs;

/** Records redundant-parameter discrepancies as warnings (LH-R03) and withholds numerical reconstruction. */
function redundancyWarnings(resolved, violations, code, message) {
  for (const v of violations) {
    resolved.issues.push(issue("warning", code, `${resolved.path}/parameters`, `${message} (${v.relation}); the reported values are preserved and the stage is not numerically reconstructed.`, v));
  }
  if (violations.length) resolved.reconstructionLimited = true;
}
const indexName = (base, i) => `${base}.${i}`;

// ---------------------------------------------------------------------------------------------
// Resolution of a single stage.

/**
 * Resolves a stage: derives quantities that follow from sufficient supplied information, reports
 * definite mathematical inconsistencies, and returns an evaluator. Never modifies the stage.
 * @param {object} stage A structurally valid stage or constituent stage.
 * @param {object} [options] { path, components } path prefix for issues; components overrides the
 *   number of components (1 or 3) when known from the record.
 */
export function resolveStage(stage, options = {}) {
  const path = options.path ?? "";
  const p = (stage && typeof stage.parameters === "object" && stage.parameters) || {};
  const issues = [];
  // A repeated sequence has no quantity-valued parameters of its own: each constituent is resolved with
  // its own effective temporal quantity and representation (LH-R08).
  const representation = stageRepresentation(stage, path, { recursive: stage.type !== "repeated_sequence" });
  const n = options.components ?? (representation.valueType === "vector" ? 3 : representation.valueType === "scalar" ? 1 : undefined);
  const resolved = {
    type: stage.type,
    components: n,
    valueType: n === 3 ? "vector" : n === 1 ? "scalar" : undefined,
    begin: isNumber(stage.begin_time) ? stage.begin_time : undefined,
    end: isNumber(stage.end_time) ? stage.end_time : undefined,
    beginDerived: false,
    endDerived: false,
    pointDomain: false,
    derived: {},
    issues,
    path,
    transition: stage.transition,
    stageControl: stage.control,
    // Event-dependent termination (specification section 16; LH-R07a): any termination criterion.
    eventDependent: Array.isArray(stage.termination_criteria) && stage.termination_criteria.length > 0,
    terminationCriteria: Array.isArray(stage.termination_criteria) ? stage.termination_criteria : [],
    reconstructionLimited: false,
  };
  // Terminal convention at the stage end (LH-R05): the left limit; tabulated stages override it.
  resolved.terminal = (t) => resolved.evaluate(t, "left", { openEnded: true });
  const comp = (value, i) => (Array.isArray(value) ? value[i] : value);
  const C = n ?? 1;
  if ((options.components === undefined && representation.mixed) ||
      (options.components !== undefined && representation.valueType !== undefined && options.components !== (representation.valueType === "vector" ? 3 : 1))) {
    // Inconsistent value representation: reported by the validator; no numerical resolution.
    resolved.representationConflict = true;
    resolved.evaluate = () => undefined;
    resolved.terminal = () => undefined;
    return resolved;
  }

  if (resolved.begin !== undefined && resolved.end !== undefined && stage.type !== "tabulated" && stage.type !== "repeated_sequence") {
    if (!(resolved.end > resolved.begin)) {
      issues.push(issue("error", "stage_duration_nonpositive", `${path}/end_time`, "end_time must exceed begin_time: a stage has positive duration."));
    }
  }

  // Supplied rates are retained so that qualifier checks can use them without a complete law.
  const rateParameter = stage.type === "linear" ? p.rate : stage.type === "constant_with_initial_ramp" ? p.ramp_rate : undefined;
  if (isNumber(rateParameter)) { resolved.suppliedRate = rateParameter; resolved.suppliedRates = [rateParameter]; }
  else if (Array.isArray(rateParameter) && rateParameter.every(isNumber)) resolved.suppliedRates = rateParameter.slice();

  switch (stage.type) {
    case "constant": resolveConstant(stage, p, resolved, C, comp); break;
    case "linear": resolveLinear(stage, p, resolved, C, comp); break;
    case "constant_with_initial_ramp": resolveRamp(stage, p, resolved, C, comp); break;
    case "sinusoidal": case "triangular": case "rectangular": case "trapezoidal":
      resolvePeriodic(stage, p, resolved, C, comp); break;
    case "repeated_sequence": resolveRepeatedSequence(stage, p, resolved, options); break;
    case "tabulated": resolveTabulated(stage, p, resolved); break;
    default: resolved.evaluate = () => undefined;
  }
  applyTerminalEquivalence(resolved);
  return resolved;
}

/** A stage whose redundant parameters disagree is not numerically reconstructed (LH-R03): no law, no derived values. */
function limitReconstruction(resolved) {
  resolved.law = undefined;
  resolved.derived = {};
  resolved.evaluate = () => undefined;
  resolved.limitation = "Redundant reported parameters disagree; the stage is not numerically reconstructed and no value is selected.";
}

/**
 * Records an unresolved temporal domain (LH-F19): redundant reported or derived information gives more than one candidate
 * value for a boundary. The candidates are kept internally (no schema property); see stageDomain.
 */
function markUnresolvedDomain(resolved, beginCandidates, endCandidates) {
  const keep = (xs) => [...new Set(xs.filter(isNumber))];
  const previous = resolved.unresolvedDomain;
  resolved.unresolvedDomain = {
    begin: keep([...(previous ? previous.begin : []), ...beginCandidates]),
    end: keep([...(previous ? previous.end : []), ...endCandidates]),
  };
}

/**
 * Temporal domain of a resolved stage with its provenance (shared by the validator, the evaluator and the Browser):
 * { status, begin, end, beginSource, endSource, certainBegin, certainEnd, envelopeBegin, envelopeEnd }.
 * - status "established": every known boundary is explicit or unambiguously derived; certain = envelope = [begin, end].
 * - status "unresolved": inconsistent redundant boundary information (LH-R03); certain is the part common to every
 *   candidate domain (possibly empty), envelope the union, used only for conservative reasoning.
 * - status "unknown": no established beginning.
 * Sources: "explicit", "derived" (from sufficient consistent information, LH-R04, LH-R05), "adjacency" (LH-R06).
 * An event-dependent stage keeps its intrinsic domain here; its actual end is not established (LH-R07a).
 */
export function stageDomain(s) {
  const source = (derivedFlag, value) => (value === undefined ? undefined : derivedFlag ? (s.adjacencyDerived ? "adjacency" : "derived") : "explicit");
  const out = { begin: s.begin, end: s.end, beginSource: source(s.beginDerived, s.begin), endSource: source(s.endDerived, s.end) };
  if (s.unresolvedDomain) {
    const { begin, end } = s.unresolvedDomain;
    const pick = (xs, f) => (xs.length ? f(...xs) : undefined);
    return { ...out, status: "unresolved", certainBegin: pick(begin, Math.max), certainEnd: pick(end, Math.min), envelopeBegin: pick(begin, Math.min),
      envelopeEnd: pick(end, Math.max), candidates: { begin: begin.slice(), end: end.slice() } };
  }
  return { ...out, status: s.begin === undefined ? "unknown" : "established", certainBegin: s.begin, certainEnd: s.end, envelopeBegin: s.begin, envelopeEnd: s.end };
}

/**
 * Chronology of an ordered list of resolved stages (specification section 14.3; LH-R06, LH-R07a; LH-F17, LH-F19). Explicit
 * and unambiguously derived boundaries participate equally. A contradiction is definitive only when it holds for every
 * candidate domain of an unresolved stage; a possible overlap that depends on an unresolved discrepancy is not an error.
 * Returns { issues, conflicts }: issues are errors with the stage path; conflicts are the intervals in which the chronology
 * is contradictory, where the evaluator assigns no governing stage.
 */
export function assessChronology(stages) {
  const issues = [];
  const conflicts = [];
  const domains = stages.map(stageDomain);
  // Boundary comparisons are local (LH-R17.4 to LH-R17.8): the scale of the domains that meet there, never the absolute time. Only a
  // definitive distinction is a contradiction; an unresolved comparison establishes none (LH-R17.17, LH-R17.18).
  const distinct = (x, y, u, ...scaleItems) => temporallyDistinct(x, y, minPositive(...scaleItems), { uncertainty: u });
  stages.forEach((s, k) => {
    if (s.transition !== undefined && k === 0) {
      issues.push(issue("error", "transition_without_preceding_stage", `${s.path}/transition`, "The first stage has no preceding stage."));
    }
  });
  // Point-domain uniqueness (LH-R10.4 to LH-R10.7, LH-R10.18): two point domains at one established coordinate are a definitive
  // structural chronology error, whatever their values or control configurations. Only established coordinates (explicit or
  // unambiguously derived) participate; a coincidence that depends on an unresolved discrepancy is not definitive.
  for (const [j, k, t] of duplicatePoints(stages, domains)) {
    issues.push(issue("error", "stage_point_domain_duplicate", `${stages[k].path}`,
      `Stages ${j} and ${k} are both point domains at ${t} s; two point domains cannot occupy the same coordinate of one history, even with equal values (LH-R10).`,
      { stage: k, preceding_stage: j, time: t }));
    pointConflict(conflicts, [j, k], t, pointPairScale(stages, j, k));
  }
  // Point domains whose coincidence finite precision cannot resolve (LH-R17.17, LH-R17.18): no structural error, but no value is
  // selected at either coordinate.
  for (const [j, k, t] of duplicatePoints(stages, domains, "unresolved")) pointConflict(conflicts, [j, k], t, pointPairScale(stages, j, k), true);
  // Cross-hierarchy point-domain uniqueness (LH-R12): executed point-domain constituents of repeated sequences take part with the
  // top-level point domains and with the executed point constituents of other repeated sequences. The structural error and the
  // code are those of LH-R10 (LH-R12.7, LH-R12.20); coincidence produced only by translating repetitions of one reference sequence
  // is not compared (LH-R12.11).
  for (const [j, k, t] of crossHierarchyDuplicatePoints(stages, domains)) {
    issues.push(issue("error", "stage_point_domain_duplicate", `${stages[k].path}`,
      `Stages ${j} and ${k} both execute a point domain at ${t} s (one of them as a constituent of a repeated sequence); two point domains cannot occupy the same coordinate of one history, even with equal values (LH-R12).`,
      { stage: k, preceding_stage: j, time: t, cross_hierarchy: true }));
    pointConflict(conflicts, [j, k], t, crossPairScale(stages, j, k));
  }
  for (const [j, k, t] of crossHierarchyDuplicatePoints(stages, domains, "unresolved")) pointConflict(conflicts, [j, k], t, crossPairScale(stages, j, k), true);
  stages.forEach((s, k) => {
    const d = domains[k];
    const path = s.path;
    for (let j = 0; d.certainBegin !== undefined && j < k; j += 1) {
      const prev = stages[j];
      const pd = domains[j];
      const details = { stage: k, preceding_stage: j, begin: d.certainBegin, begin_source: d.status === "unresolved" ? "unresolved" : d.beginSource };
      if (pd.envelopeBegin !== undefined && d.certainBegin < pd.envelopeBegin && distinct(d.certainBegin, pd.envelopeBegin, coordinateUncertainty(s, "begin") + coordinateUncertainty(prev, "begin"), initialScale(s), initialScale(prev))) {
        issues.push(issue("error", "stage_order_violated", `${path}/begin_time`,
          `Stage ${k} begins before stage ${j}${d.beginSource === "derived" ? ` (its beginning ${d.certainBegin} s is derived)` : ""}; the array order establishes chronology.`,
          { ...details, preceding_begin: pd.envelopeBegin }));
        conflicts.push({ stages: [j, k], from: d.certainBegin, to: Math.max(...[pd.certainEnd, d.certainEnd, pd.envelopeBegin].filter(isNumber)) });
      } else if (pd.certainEnd !== undefined && d.certainBegin < pd.certainEnd && distinct(d.certainBegin, pd.certainEnd, coordinateUncertainty(s, "begin") + coordinateUncertainty(prev, "end"), initialScale(s), terminalScale(prev))) {
        // Apparent nominal overlap: admissible only when the earlier stage may have terminated on an event after its own
        // beginning and before this beginning (LH-R06, LH-R07a).
        const compatible = prev.eventDependent && pd.certainBegin !== undefined && d.certainBegin > pd.certainBegin && distinct(d.certainBegin, pd.certainBegin, coordinateUncertainty(s, "begin") + coordinateUncertainty(prev, "begin"), initialScale(s), initialScale(prev));
        if (!compatible) {
          const derivedNote = d.beginSource === "derived" || d.beginSource === "adjacency" ? ` (the beginning ${d.certainBegin} s of stage ${k} is derived)` : "";
          issues.push(issue("error", "stage_overlap", `${path}/begin_time`,
            `Known interiors of stages ${j} and ${k} overlap from ${d.certainBegin} s to ${pd.certainEnd} s${derivedNote}.`,
            { ...details, preceding_end: pd.certainEnd, preceding_end_source: pd.status === "unresolved" ? "unresolved" : pd.endSource, overlap: [d.certainBegin, pd.certainEnd] }));
          conflicts.push({ stages: [j, k], from: d.certainBegin, to: pd.certainEnd });
        }
      }
    }
    if (k === 0 || s.transition === undefined) return;
    const pd = domains[k - 1];
    // The actual end of an event-dependent stage does not exceed its intrinsic end, so a later beginning is still a
    // definite gap; an explicit transition does not override a definitively established positive gap (LH-R06).
    if (pd.envelopeEnd !== undefined && d.envelopeBegin !== undefined && d.envelopeBegin > pd.envelopeEnd && distinct(d.envelopeBegin, pd.envelopeEnd, coordinateUncertainty(s, "begin") + coordinateUncertainty(stages[k - 1], "end"), initialScale(s), terminalScale(stages[k - 1]))) {
      issues.push(issue("error", "transition_across_gap", `${path}/transition`,
        `A ${s.transition} transition establishes adjacency, but an undocumented interval of ${d.envelopeBegin - pd.envelopeEnd} s separates the stages.`,
        { preceding_end: pd.envelopeEnd, begin: d.envelopeBegin }));
    }
  });
  return { issues, conflicts };
}

// Local scale of each point-domain conflict (LH-R17.12), kept outside the conflict records so that their published shape is unchanged.
const conflictScales = new WeakMap();
function pointConflict(conflicts, stages, t, L) {
  const c = { stages, from: t, to: t, point: true };
  conflictScales.set(c, L);
  conflicts.push(c);
}

/** Local scale of a pair of point domains of one list (LH-R17.12, LH-II41): the scale of the positive-duration domains they adjoin. */
function pointPairScale(items, j, k) {
  const sc = boundaryScales(items);
  return minPositive(sc.point[j], sc.point[k]);
}

/** Local scale of a cross-hierarchy pair: a top-level point domain contributes its adjoining scale, a repeated sequence its period. */
function crossPairScale(items, j, k) {
  const sc = boundaryScales(items);
  const own = (i) => (items[i].type === "repeated_sequence" ? items[i].period : sc.point[i]);
  return minPositive(own(j), own(k));
}

/**
 * Pairs [j, k, t] of point domains (j < k) whose established coordinates have the given local relation (LH-R10, LH-R17): "equivalent"
 * (one coordinate: a duplicate) or "unresolved" (finite precision cannot establish whether they coincide, LH-R17.17). The comparison
 * uses the local scale of the positive-duration domains the points adjoin (LH-R17.12), never the absolute coordinate (LH-F29). Shared
 * by stages and constituents.
 */
export function duplicatePoints(items, domains = items.map(stageDomain), relation = "equivalent") {
  const out = [];
  const points = items.map((s, i) => ({ s, i, d: domains[i] })).filter(({ s, d }) => s.pointDomain && d.status === "established" && d.begin !== undefined);
  for (let a = 0; a < points.length; a += 1) {
    for (let b = a + 1; b < points.length; b += 1) {
      const x = points[a].d.begin, y = points[b].d.begin;
      const uncertainty = coordinateUncertainty(points[a].s, "begin") + coordinateUncertainty(points[b].s, "begin");
      if (compareTemporal(x, y, pointPairScale(items, points[a].i, points[b].i), { uncertainty }) === relation) out.push([points[a].i, points[b].i, y]);
    }
  }
  return out;
}

/**
 * Executed point-domain coordinate of a repeated sequence coinciding with t (LH-R12), or undefined. Every executed coordinate of a
 * point-domain constituent at reference offset o is t_b + k T + o for a repetition k, found in closed form without expanding the
 * repetitions (LH-R12.19, LH-R12-L). Only constituents within the prescribed execution domain take part (LH-R12.12): a point at an
 * offset below the executed duration, and a point located exactly at the terminal coordinate of the final executed repetition
 * (LH-R09.8); no additional repetition is introduced at the terminal boundary (LH-R09.5). Without an established actual end (an
 * event-dependent or unknown-duration stage) only a point at the beginning of the sequence is executed. Unresolved or
 * reconstruction-limited sequences give no definitive coordinate (LH-R12.16). The coincidence uses the existing LH-R10 comparison of
 * point coordinates; the execution test is local to the reference cycle (LH-R15.17, LH-R15.18).
 */
export function executedSequencePointAt(s, t, L = 0, relation = "equivalent") {
  if (!s || s.type !== "repeated_sequence" || !s.law || s.begin === undefined || s.unresolvedDomain || s.reconstructionLimited || !isNumber(t)) return undefined;
  const T = s.law.period;
  const tb = s.begin;
  const established = !s.eventDependent && s.end !== undefined;
  const D = established ? s.end - tb : undefined;
  const finalIndex = established ? Math.max(1, Math.ceil(D / T - BREAKPOINT_TOLERANCE)) - 1 : 0;
  const constituents = s.constituents ?? [];
  const cs = boundaryScales(constituents);
  for (let i = 0; i < constituents.length; i += 1) {
    const c = constituents[i];
    if (!c.pointDomain || c.begin === undefined || c.unresolvedDomain) continue;
    const o = c.begin - tb;
    const k = Math.round((t - tb - o) / T);
    if (k < 0) continue;
    const x = tb + k * T + o;
    // Local coincidence (LH-R17.9 to LH-R17.12): the scale of the reference cycle and of the domains the points adjoin, assessed in
    // the local coordinate of the repetition, with the absolute coordinate as representation magnitude.
    const local = localCoordinate(t, tb, T, k);
    if (compareTemporal(local.u, o, minPositive(T, cs.point[i], L), { residual: local.residual, magnitude: t }) !== relation) continue;
    const offset = k * T + o;
    let executed;
    if (!established) executed = k === 0 && Math.abs(o) <= RELATIVE_TOLERANCE * T;
    else if (Math.abs(offset - D) <= RELATIVE_TOLERANCE * T) executed = k === finalIndex;
    else executed = offset < D;
    if (executed) return x;
  }
  return undefined;
}

/** Executed point coordinates of a repeated sequence at the boundaries of its domain (its beginning and its terminal coordinate). */
function sequenceBoundaryPoints(s) {
  const out = [];
  for (const t of [s.begin, !s.eventDependent ? s.end : undefined]) {
    const x = t === undefined ? undefined : executedSequencePointAt(s, t);
    if (x !== undefined && !out.some((y) => y === x)) out.push(x);
  }
  return out;
}

/**
 * Pairs [j, k, t] (j < k) of stages that execute point domains at one established coordinate t across the temporal hierarchy (LH-R12.1
 * to LH-R12.6): a top-level point-domain stage and an executed point constituent of a repeated sequence, or executed point
 * constituents of two repeated sequences. Only established coordinates take part (LH-R12.15, LH-R12.16). Two repeated sequences are
 * compared at the executed points located at the boundaries of their domains, where adjacent sequences can meet; coincidence in
 * overlapping interiors is already a definitive chronology error (stage_overlap).
 */
export function crossHierarchyDuplicatePoints(items, domains = items.map(stageDomain), relation = "equivalent") {
  const out = [];
  const established = (i) => domains[i].status === "established" && items[i].begin !== undefined;
  const sequences = items.map((s, i) => i).filter((i) => items[i].type === "repeated_sequence" && established(i));
  const points = items.map((s, i) => i).filter((i) => items[i].pointDomain && established(i));
  const add = (a, b, t) => {
    const [j, k] = a < b ? [a, b] : [b, a];
    if (!out.some(([x, y, u]) => x === j && y === k && u === t)) out.push([j, k, t]);
  };
  for (const k of sequences) {
    for (const j of points) {
      const x = executedSequencePointAt(items[k], items[j].begin, crossPairScale(items, j, k), relation);
      if (x !== undefined) add(j, k, items[j].begin);
    }
    for (const m of sequences) {
      if (m <= k) continue;
      const L = crossPairScale(items, k, m);
      for (const t of sequenceBoundaryPoints(items[k])) if (executedSequencePointAt(items[m], t, L, relation) !== undefined) add(k, m, t);
      for (const t of sequenceBoundaryPoints(items[m])) if (executedSequencePointAt(items[k], t, L, relation) !== undefined) add(k, m, t);
    }
  }
  return out.sort((a, b) => a[1] - b[1] || a[0] - b[0]);
}

const chronologyCache = new WeakMap();
function chronologyConflicts(stages) {
  if (!chronologyCache.has(stages)) chronologyCache.set(stages, assessChronology(stages).conflicts);
  return chronologyCache.get(stages);
}

/**
 * Explicit adjacency (LH-R06, LH-II24), shared by stages and repeated-sequence constituents (LH-F20): a declared transition
 * establishes one missing shared boundary from the other, never across unresolved event-dependent termination and never
 * from an unresolved domain. reresolve(k, boundary) resolves element k again with the established boundary.
 */
function deriveAdjacency(stages, raw, reresolve) {
  for (let k = 1; k < stages.length; k += 1) {
    if (raw[k] === undefined || raw[k].transition === undefined) continue;
    const prev = stages[k - 1];
    const s = stages[k];
    if (s.begin === undefined && prev.end !== undefined && !prev.eventDependent && !prev.domainAmbiguous && !prev.reconstructionLimited && !prev.unresolvedDomain) {
      const again = reresolve(k, { begin_time: prev.end });
      again.beginDerived = true;
      again.adjacencyDerived = true;
      again.beginUncertainty = coordinateUncertainty(prev, "end");
      stages[k] = again;
    } else if (prev.end === undefined && s.begin !== undefined && !s.unresolvedDomain && !prev.eventDependent && prev.begin !== undefined && s.begin > prev.begin) {
      const again = reresolve(k - 1, { end_time: s.begin });
      again.endDerived = true;
      again.adjacencyDerived = true;
      again.endUncertainty = coordinateUncertainty(s, "begin");
      stages[k - 1] = again;
    }
  }
  return stages;
}

function stageDomainCheck(resolved) {
  return resolved.begin !== undefined && resolved.end !== undefined && !(resolved.end > resolved.begin);
}

/** Evaluates within [begin, end]; side "left" gives left limits. Returns undefined outside. */
function domainContains(resolved, t, side, openEnded) {
  const { begin, end } = resolved;
  if (begin === undefined || !isNumber(t)) return false;
  if (side === "left") {
    if (!(t > begin)) return false;
  } else if (t < begin) return false;
  if (end === undefined) return openEnded ? true : t === begin && side !== "left";
  return side === "left" ? t <= end : t <= end;
}

function resolveConstant(stage, p, resolved, C, comp) {
  const value = has(p, "value") ? Array.from({ length: C }, (_, i) => comp(p.value, i)) : undefined;
  resolved.derived = {};
  resolved.law = value ? { kind: "constant", value } : undefined;
  resolved.evaluate = (t, side = "right", opts = {}) => {
    if (!value || !domainContains(resolved, t, side, opts.openEnded)) return undefined;
    return value.slice();
  };
}

function resolveLinear(stage, p, resolved, C, comp) {
  const known = {};
  const eqs = [];
  for (let i = 0; i < C; i += 1) {
    if (has(p, "initial_value")) known[indexName("qb", i)] = comp(p.initial_value, i);
    if (has(p, "final_value")) known[indexName("qe", i)] = comp(p.final_value, i);
    if (has(p, "rate")) known[indexName("r", i)] = comp(p.rate, i);
    const qb = indexName("qb", i), qe = indexName("qe", i), r = indexName("r", i);
    eqs.push({
      id: "final_value - initial_value = rate * duration", vars: [qb, qe, r, "D"],
      solve: {
        [qe]: (k) => k[qb] + k[r] * k.D,
        [qb]: (k) => k[qe] - k[r] * k.D,
        [r]: (k) => (k.D > 0 ? (k[qe] - k[qb]) / k.D : undefined),
        D: (k) => (k[r] !== 0 ? (k[qe] - k[qb]) / k[r] : undefined),
      },
      residual: (k) => [k[qe] - k[qb], k[r] * k.D, sum(k[qe], k[qb], k[r] * k.D)],
    });
  }
  if (resolved.begin !== undefined && resolved.end !== undefined) known.D = resolved.end - resolved.begin;
  const supplied = new Set(Object.keys(known));
  // A reported zero rate with different initial and final values is a redundant discrepancy for any
  // duration (LH-R03): a rounded rate may have been reported as zero.
  const zeroRate = [];
  for (let i = 0; i < C; i += 1) {
    const qb = known[indexName("qb", i)], qe = known[indexName("qe", i)], r = known[indexName("r", i)];
    if (r === 0 && isNumber(qb) && isNumber(qe) && !nearlyEqual(qb, qe, 0)) {
      zeroRate.push(discrepancy(`component ${i}: final_value - initial_value = rate * duration with rate = 0`, [indexName("qb", i), indexName("qe", i), indexName("r", i)], known, qe - qb, maxAbs(qe, qb)));
    }
  }
  redundancyWarnings(resolved, zeroRate, "linear_zero_rate_change", "A reported zero rate disagrees with different initial and final values");
  const { derived, violations } = propagate(known, eqs);
  redundancyWarnings(resolved, violations, "linear_relation_inconsistent",
    "Redundant linear parameters disagree beyond the computational tolerance: final_value - initial_value = rate * (end_time - begin_time)");
  if (resolved.reconstructionLimited) { limitReconstruction(resolved); return; }
  if (derived.has("D") && !(known.D > 0)) {
    resolved.issues.push(issue("error", "linear_duration_nonpositive", `${resolved.path}/parameters`,
      "The linear parameters imply a nonpositive stage duration."));
  }
  // Vector: nonzero-rate components implying different durations are caught by the residual check.
  if (known.D > 0 && !supplied.has("D")) {
    if (resolved.begin !== undefined && resolved.end === undefined) {
      resolved.end = resolved.begin + known.D; resolved.endDerived = true;
      resolved.endUncertainty = derivedUncertainty(resolved.begin, known.D, exactDuration(known, supplied));
    } else if (resolved.end !== undefined && resolved.begin === undefined) {
      resolved.begin = resolved.end - known.D; resolved.beginDerived = true;
      resolved.beginUncertainty = derivedUncertainty(resolved.end, -known.D, exactDuration(known, supplied));
    }
  }
  resolved.derived = exportDerived(known, derived, C, { qb: "initial_value", qe: "final_value", r: "rate", D: "duration" });
  const qb = Array.from({ length: C }, (_, i) => known[indexName("qb", i)]);
  const r = Array.from({ length: C }, (_, i) => known[indexName("r", i)]);
  const lawKnown = qb.every(isNumber) && r.every(isNumber);
  resolved.law = lawKnown ? { kind: "linear", initial: qb, rate: r } : undefined;
  resolved.evaluate = (t, side = "right", opts = {}) => {
    if (!lawKnown || !domainContains(resolved, t, side, opts.openEnded)) return undefined;
    return qb.map((q, i) => q + r[i] * (t - resolved.begin));
  };
}

function resolveRamp(stage, p, resolved, C, comp) {
  const known = {};
  const eqs = [];
  if (has(p, "ramp_duration")) known.tr = p.ramp_duration;
  for (let i = 0; i < C; i += 1) {
    const qb = indexName("qb", i), qc = indexName("qc", i), rr = indexName("rr", i);
    if (has(p, "initial_value")) known[qb] = comp(p.initial_value, i);
    if (has(p, "constant_value")) known[qc] = comp(p.constant_value, i);
    if (has(p, "ramp_rate")) known[rr] = comp(p.ramp_rate, i);
    eqs.push({
      id: "constant_value = initial_value + ramp_rate * ramp_duration", vars: [qb, qc, rr, "tr"],
      solve: {
        [qc]: (k) => k[qb] + k[rr] * k.tr,
        [qb]: (k) => k[qc] - k[rr] * k.tr,
        [rr]: (k) => (k.tr > 0 ? (k[qc] - k[qb]) / k.tr : undefined),
        tr: (k) => (k[rr] !== 0 ? (k[qc] - k[qb]) / k[rr] : undefined),
      },
      residual: (k) => [k[qc], k[qb] + k[rr] * k.tr, sum(k[qc], k[qb], k[rr] * k.tr)],
    });
    if (known[rr] === 0 && isNumber(known[qb]) && isNumber(known[qc]) && !nearlyEqual(known[qb], known[qc], 0)) {
      redundancyWarnings(resolved, [discrepancy(`component ${i}: constant_value = initial_value + ramp_rate * ramp_duration with ramp_rate = 0`, [qb, qc, rr], known, known[qc] - known[qb], maxAbs(known[qc], known[qb]))],
        "ramp_zero_rate_change", "A reported zero ramp rate disagrees with different initial and constant values");
    }
  }
  const { derived, violations } = propagate(known, eqs);
  redundancyWarnings(resolved, violations, "ramp_relation_inconsistent",
    "Redundant ramp parameters disagree beyond the computational tolerance: constant_value = initial_value + ramp_rate * ramp_duration");
  if (resolved.reconstructionLimited) { limitReconstruction(resolved); return; }
  if (derived.has("tr") && !(known.tr > 0)) {
    resolved.issues.push(issue("error", "ramp_duration_nonpositive", `${resolved.path}/parameters`,
      "The ramp parameters imply a nonpositive ramp duration."));
  }
  if (isNumber(known.tr) && resolved.begin !== undefined && resolved.end !== undefined && known.tr > 0 && !(resolved.end - resolved.begin > known.tr)) {
    resolved.issues.push(issue("error", "ramp_duration_exceeds_stage", `${resolved.path}/parameters/ramp_duration`,
      "The complete stage duration must exceed the ramp duration."));
  }
  resolved.derived = exportDerived(known, derived, C, { qb: "initial_value", qc: "constant_value", rr: "ramp_rate", tr: "ramp_duration" });
  const qb = Array.from({ length: C }, (_, i) => known[indexName("qb", i)]);
  const qc = Array.from({ length: C }, (_, i) => known[indexName("qc", i)]);
  const rr = Array.from({ length: C }, (_, i) => known[indexName("rr", i)]);
  const lawKnown = known.tr > 0 && qb.every(isNumber) && rr.every(isNumber) && qc.every(isNumber);
  resolved.law = lawKnown ? { kind: "constant_with_initial_ramp", initial: qb, rate: rr, rampDuration: known.tr, constant: qc } : undefined;
  resolved.breakpoints = lawKnown && resolved.begin !== undefined ? [resolved.begin + known.tr] : [];
  resolved.evaluate = (t, side = "right", opts = {}) => {
    if (!lawKnown || !domainContains(resolved, t, side, opts.openEnded)) return undefined;
    const tau = t - resolved.begin;
    // Continuous at the ramp end, so the side is immaterial there.
    return tau < known.tr ? qb.map((q, i) => q + rr[i] * tau) : qc.slice();
  };
}

// --------------------------------------------------------------------------------- periodic

/** Waveform shape function g(u) on the phase-cycle coordinate u, with right or left convention. */
export function waveform(type, shape, u, side = "right") {
  const left = side === "left";
  if (left && u === 0) u = 1;
  switch (type) {
    case "sinusoidal": return -Math.cos(2 * Math.PI * u);
    case "triangular": {
      const a = shape.alpha;
      return (left ? u <= a : u < a) ? -1 + (2 * u) / a : 1 - (2 * (u - a)) / (1 - a);
    }
    case "rectangular":
      return (left ? u > 0 && u <= shape.duty : u < shape.duty) ? 1 : -1;
    case "trapezoidal": {
      const { a, b, c } = shape;
      if (left ? u <= a : u < a) return -1 + (2 * u) / a;
      if (left ? u <= a + b : u < a + b) return 1;
      if (left ? u <= a + b + c : u < a + b + c) return 1 - (2 * (u - a - b)) / c;
      return -1;
    }
    default: return undefined;
  }
}

/** Breakpoints of g in [0, 1) for exact sampling, with discontinuity flags. */
export function waveformBreakpoints(type, shape) {
  switch (type) {
    case "triangular": return [{ u: 0 }, { u: shape.alpha }];
    case "rectangular": return [{ u: 0, jump: true }, { u: shape.duty, jump: true }];
    case "trapezoidal": return [{ u: 0 }, { u: shape.a }, { u: shape.a + shape.b }, { u: shape.a + shape.b + shape.c }];
    default: return [{ u: 0 }];
  }
}

/**
 * Position of a temporal offset tau >= 0 within a cycle of period T (LH-F22): { k, r, boundary }, with the cycle index k
 * and the local temporal coordinate r in [0, T). The reduction is performed in the local coordinate, so the breakpoint
 * comparison never widens with the absolute cycle index: r is identified with a cycle boundary only when it lies within
 * BREAKPOINT_TOLERANCE * T of 0 or T. The supplied time is taken as exactly represented; phase information already lost
 * in the floating-point representation of t (spacing about 2.2e-16 |t|) cannot be recovered and is not claimed.
 */
export function cyclePosition(tau, T) {
  let k = Math.floor(tau / T);
  let r = tau - k * T;
  if (r < 0) { k -= 1; r += T; } else if (r >= T) { k += 1; r -= T; }
  const width = BREAKPOINT_TOLERANCE * T;
  if (Math.abs(r) <= width) r = 0;
  else if (Math.abs(T - r) <= width) { k += 1; r = 0; }
  return { k, r, boundary: r === 0 };
}

/**
 * Local scale of the terminal coordinate of a resolved stage (LH-R15.17, LH-R15.18): for a periodic or repeated-sequence stage the
 * extent of its final executed cycle or repetition (the period for a complete final cycle, otherwise the executed fraction of it),
 * for any other stage its duration. It never grows with the absolute time (LH-R15.16) or with the number of cycles or repetitions
 * (LH-R15.18); 0 when the terminal coordinate is not established (a point domain, an unresolved domain, no end).
 */
export function terminalScale(s) {
  if (!s || s.begin === undefined || s.end === undefined || s.unresolvedDomain || !(s.end > s.begin)) return 0;
  const D = s.end - s.begin;
  const T = s.type === "repeated_sequence" ? s.period : s.law && s.law.kind === "periodic" ? s.law.period : s.periodic ? s.periodic.period : undefined;
  if (isNumber(T) && T > 0 && D > T) {
    const { r, boundary } = cyclePosition(D, T);
    return boundary ? T : r;
  }
  return D;
}

/**
 * Computational equivalence of a coordinate t with the established terminal coordinate of a stage (LH-R15): the existing LH-R03
 * comparison |t - t_e| <= tau_rel * L, applied in the local coordinate of the final executed cycle, repetition or stage, with L its
 * terminalScale. No new tolerance is introduced (LH-R15.1 to LH-R15.3); explicit and derived terminal coordinates are treated alike
 * (LH-R15.5), and the reported values are never changed (LH-R15.6). An unresolved domain has no terminal coordinate to compare
 * with, so redundant parameters are never reconciled (LH-R15.20).
 */
export function terminalEquivalent(s, t) {
  return terminalRelation(s, t) === "equivalent";
}

/**
 * Local relation of a coordinate t to the established terminal coordinate of a stage (LH-R15, LH-R17): "equivalent", "distinct" or
 * "unresolved" (compareTemporal at the terminalScale of the stage). Without an established terminal coordinate the result is
 * "distinct" (nothing to compare with).
 */
export function terminalRelation(s, t, L = terminalScale(s)) {
  if (!s || !isNumber(t) || s.end === undefined || s.unresolvedDomain) return "distinct";
  if (t === s.end) return "equivalent";
  if (!(L > 0)) return "distinct";
  return compareTemporal(t, s.end, L, { uncertainty: coordinateUncertainty(s, "end") });
}

/**
 * Local scale of the initial coordinate of a resolved stage (LH-R17.8), the counterpart of terminalScale: for a periodic or
 * repeated-sequence stage the extent of its first cycle or repetition (the period, or the whole duration when shorter), for any other
 * stage its duration; 0 for a point domain or an unestablished domain. It never grows with the absolute time, the total duration of
 * the history or the number of repetitions (LH-R17.5 to LH-R17.7).
 */
export function initialScale(s) {
  if (!s || s.begin === undefined || s.end === undefined || s.unresolvedDomain || !(s.end > s.begin)) return 0;
  const D = s.end - s.begin;
  const T = s.type === "repeated_sequence" ? s.period : s.law && s.law.kind === "periodic" ? s.law.period : s.periodic ? s.periodic.period : undefined;
  return isNumber(T) && T > 0 && D > T ? T : D;
}

/**
 * Local boundary scales of an ordered list of resolved stages or reference-sequence constituents (LH-R17.4 to LH-R17.8, LH-R17.12). At a
 * boundary where positive-duration domains meet, the local scale is the smallest established extent among them (terminalScale of the
 * outgoing domain, initialScale of the incoming one), so that a long neighbouring domain never widens the comparison of a short one
 * (LH-R17.6). A point domain carries the scale of the positive-duration domains it adjoins; point domains themselves have no extent
 * (LH-R10.1) and are skipped when the neighbouring positive-duration domain is identified. Returns { begin, end, point, previous }:
 * begin[i] and end[i] are the scales of the boundaries of item i, point[i] that of a point domain, previous[i] the index of the nearest
 * preceding positive-duration item with an established end, or -1. Cached per list.
 */
const scalesCache = new WeakMap();
export function boundaryScales(items) {
  if (scalesCache.has(items)) return scalesCache.get(items);
  const n = items.length;
  const own = items.map((s) => ({ b: s && !s.pointDomain ? initialScale(s) : 0, e: s && !s.pointDomain ? terminalScale(s) : 0 }));
  const begin = own.map((o) => o.b), end = own.map((o) => o.e), point = new Array(n).fill(0), previous = new Array(n).fill(-1);
  const interval = (s) => s && !s.pointDomain && s.begin !== undefined;
  const meets = (x, y, L, u = 0) => isNumber(x) && isNumber(y) && compareTemporal(x, y, L, { uncertainty: u }) === "equivalent";
  let last = -1;
  for (let i = 0; i < n; i += 1) {
    previous[i] = last;
    if (interval(items[i]) && items[i].end !== undefined) last = i;
  }
  for (let i = 0; i < n; i += 1) {
    const s = items[i];
    if (!s || s.begin === undefined) continue;
    const j = previous[i];
    const p = j >= 0 ? items[j] : undefined;
    if (s.pointDomain) {
      let L = 0;
      if (p && meets(p.end, s.begin, own[j].e, coordinateUncertainty(p, "end") + coordinateUncertainty(s, "begin"))) L = minPositive(L, own[j].e);
      for (let k = i + 1; k < n; k += 1) {
        const q = items[k];
        if (!interval(q)) continue;
        if (meets(q.begin, s.begin, own[k].b, coordinateUncertainty(q, "begin") + coordinateUncertainty(s, "begin"))) L = minPositive(L, own[k].b);
        break;
      }
      point[i] = L;
      continue;
    }
    if (p && meets(p.end, s.begin, minPositive(own[j].e, own[i].b), coordinateUncertainty(p, "end") + coordinateUncertainty(s, "begin"))) {
      begin[i] = minPositive(own[i].b, own[j].e);
      end[j] = minPositive(end[j], own[i].b);
    }
  }
  const out = { begin, end, point, previous };
  scalesCache.set(items, out);
  return out;
}

/**
 * Domain membership of computationally equivalent terminal coordinates (LH-R15.7, LH-R15.8, LH-R15.23, LH-R15.25): a query that is
 * computationally equivalent to the established terminal coordinate is evaluated at that coordinate, with terminal ownership, by
 * every evaluator of the stage (evaluate, terminal, locateDetailed), so that the validator, the evaluator, the sampler, qualifier
 * verification and the Browser share one treatment. A floating-point overshoot never leaves the domain, and an undershoot never
 * activates an additional cycle, repetition or constituent (LH-R15.10).
 */
function applyTerminalEquivalence(resolved) {
  // A query whose relation to the terminal coordinate is numerically unresolved selects no value (LH-R17.17).
  const UNRESOLVED = Symbol("unresolved");
  const snap = (t) => {
    if (!isNumber(t) || resolved.end === undefined || t === resolved.end) return t;
    const relation = terminalRelation(resolved, t);
    return relation === "equivalent" ? resolved.end : relation === "unresolved" ? UNRESOLVED : t;
  };
  resolved.unsnapped = { evaluate: resolved.evaluate, terminal: resolved.terminal, locateDetailed: resolved.locateDetailed };
  for (const key of ["evaluate", "terminal", "locateDetailed"]) {
    const f = resolved[key];
    if (typeof f === "function") {
      resolved[key] = (t, ...rest) => { const x = snap(t); return x === UNRESOLVED ? undefined : f(x, ...rest); };
    }
  }
}

/** Snaps a dimensionless local phase u in [0, 1] to a waveform breakpoint within BREAKPOINT_TOLERANCE (absolute). */
function snapPhase(u, targets) {
  for (const target of targets) if (Math.abs(u - target) <= BREAKPOINT_TOLERANCE) return target;
  return u;
}

/** Local waveform phase u in [0, 1) at the local temporal coordinate r of a cycle with phase angle phi (radians). */
export function localPhase(r, T, phi, breakpoints = [0]) {
  const offset = phi / (2 * Math.PI);
  let u = r / T + (offset - Math.floor(offset));
  if (u >= 1) u -= 1;
  u = snapPhase(u, [...breakpoints, 1]);
  return u === 1 ? 0 : u;
}

function resolvePeriodic(stage, p, resolved, C, comp) {
  const type = stage.type;
  const known = {};
  const eqs = [];
  const set = (name, value) => { if (isNumber(value)) known[name] = value; };
  set("T", p.period); set("f", p.frequency); set("N", p.number_of_cycles);
  if (resolved.begin !== undefined && resolved.end !== undefined) known.D = resolved.end - resolved.begin;
  eqs.push({ id: "frequency * period = 1", vars: ["f", "T"], solve: { f: (k) => (k.T > 0 ? 1 / k.T : undefined), T: (k) => (k.f > 0 ? 1 / k.f : undefined) },
    residual: (k) => [k.f * k.T, 1, 1] });
  eqs.push({ id: "end_time - begin_time = number_of_cycles * period", vars: ["D", "N", "T"],
    solve: { D: (k) => k.N * k.T, N: (k) => (k.T > 0 ? k.D / k.T : undefined), T: (k) => (k.N > 0 ? k.D / k.N : undefined) },
    residual: (k) => [k.D, k.N * k.T, sum(k.D, k.N * k.T)] });
  const ratioSupplied = isNumber(p.load_ratio);
  if (ratioSupplied) known.R = p.load_ratio;
  for (let i = 0; i < C; i += 1) {
    const mn = indexName("qmin", i), mx = indexName("qmax", i), m = indexName("qm", i), A = indexName("A", i);
    if (has(p, "minimum_value")) set(mn, comp(p.minimum_value, i));
    if (has(p, "maximum_value")) set(mx, comp(p.maximum_value, i));
    if (has(p, "midpoint_value")) set(m, comp(p.midpoint_value, i));
    if (has(p, "amplitude")) set(A, comp(p.amplitude, i));
    eqs.push({ id: "midpoint_value = (maximum_value + minimum_value) / 2", vars: [m, mx, mn],
      solve: { [m]: (k) => (k[mx] + k[mn]) / 2, [mx]: (k) => 2 * k[m] - k[mn], [mn]: (k) => 2 * k[m] - k[mx] },
      residual: (k) => [2 * k[m], k[mx] + k[mn], sum(k[m], k[mx], k[mn])] });
    eqs.push({ id: "amplitude = (maximum_value - minimum_value) / 2", vars: [A, mx, mn],
      solve: { [A]: (k) => (k[mx] - k[mn]) / 2, [mx]: (k) => k[mn] + 2 * k[A], [mn]: (k) => k[mx] - 2 * k[A] },
      residual: (k) => [2 * k[A], k[mx] - k[mn], sum(k[A], k[mx], k[mn])] });
    eqs.push({ id: "maximum_value = midpoint_value + amplitude", vars: [mx, m, A],
      solve: { [mx]: (k) => k[m] + k[A], [m]: (k) => k[mx] - k[A], [A]: (k) => k[mx] - k[m] },
      residual: (k) => [k[mx], k[m] + k[A], sum(k[mx], k[m], k[A])] });
    if (ratioSupplied && C === 1) {
      eqs.push({ id: "minimum_value = load_ratio * maximum_value", vars: [mn, mx, "R"],
        solve: { [mn]: (k) => k.R * k[mx], [mx]: (k) => (k.R !== 0 ? k[mn] / k.R : undefined) },
        residual: (k) => [k[mn], k.R * k[mx], sum(k[mn], k.R * k[mx])] });
    }
    if (type === "triangular") {
      const rr = indexName("rr", i), rf = indexName("rf", i);
      if (has(p, "rise_rate")) set(rr, comp(p.rise_rate, i));
      if (has(p, "fall_rate")) set(rf, comp(p.fall_rate, i));
      eqs.push({ id: "rise_rate * rise_fraction * period = 2 * amplitude", vars: [rr, "alpha", "T", A],
        solve: { [rr]: (k) => (k.alpha * k.T > 0 ? (2 * k[A]) / (k.alpha * k.T) : undefined), [A]: (k) => (k[rr] * k.alpha * k.T) / 2,
          alpha: (k) => (k[rr] > 0 && k.T > 0 ? (2 * k[A]) / (k[rr] * k.T) : undefined), T: (k) => (k[rr] > 0 && k.alpha > 0 ? (2 * k[A]) / (k[rr] * k.alpha) : undefined) },
        residual: (k) => [k[rr] * k.alpha * k.T, 2 * k[A], sum(k[rr] * k.alpha * k.T, 2 * k[A])] });
      eqs.push({ id: "fall_rate * (1 - rise_fraction) * period = -2 * amplitude", vars: [rf, "alpha", "T", A],
        solve: { [rf]: (k) => ((1 - k.alpha) * k.T > 0 ? (-2 * k[A]) / ((1 - k.alpha) * k.T) : undefined), [A]: (k) => (-k[rf] * (1 - k.alpha) * k.T) / 2,
          alpha: (k) => (k[rf] < 0 && k.T > 0 ? 1 + (2 * k[A]) / (k[rf] * k.T) : undefined), T: (k) => (k[rf] < 0 && k.alpha < 1 ? (-2 * k[A]) / (k[rf] * (1 - k.alpha)) : undefined) },
        residual: (k) => [k[rf] * (1 - k.alpha) * k.T, -2 * k[A], sum(k[rf] * (1 - k.alpha) * k.T, 2 * k[A])] });
    }
    if (type === "trapezoidal") {
      const rr = indexName("rr", i), rf = indexName("rf", i);
      if (has(p, "rise_rate")) set(rr, comp(p.rise_rate, i));
      if (has(p, "fall_rate")) set(rf, comp(p.fall_rate, i));
      eqs.push({ id: "rise_rate * rise_duration = 2 * amplitude", vars: [rr, "tr", A],
        solve: { [rr]: (k) => (k.tr > 0 ? (2 * k[A]) / k.tr : undefined), [A]: (k) => (k[rr] * k.tr) / 2, tr: (k) => (k[rr] > 0 ? (2 * k[A]) / k[rr] : undefined) },
        residual: (k) => [k[rr] * k.tr, 2 * k[A], sum(k[rr] * k.tr, 2 * k[A])] });
      eqs.push({ id: "fall_rate * fall_duration = -2 * amplitude", vars: [rf, "tf", A],
        solve: { [rf]: (k) => (k.tf > 0 ? (-2 * k[A]) / k.tf : undefined), [A]: (k) => (-k[rf] * k.tf) / 2, tf: (k) => (k[rf] < 0 ? (-2 * k[A]) / k[rf] : undefined) },
        residual: (k) => [k[rf] * k.tf, -2 * k[A], sum(k[rf] * k.tf, 2 * k[A])] });
    }
  }
  if (type === "triangular") {
    set("alpha", p.rise_fraction); set("trise", p.rise_duration); set("tfall", p.fall_duration);
    eqs.push({ id: "rise_duration = rise_fraction * period", vars: ["trise", "alpha", "T"],
      solve: { trise: (k) => k.alpha * k.T, alpha: (k) => (k.T > 0 ? k.trise / k.T : undefined), T: (k) => (k.alpha > 0 ? k.trise / k.alpha : undefined) },
      residual: (k) => [k.trise, k.alpha * k.T, sum(k.trise, k.alpha * k.T)] });
    eqs.push({ id: "fall_duration = (1 - rise_fraction) * period", vars: ["tfall", "alpha", "T"],
      solve: { tfall: (k) => (1 - k.alpha) * k.T, alpha: (k) => (k.T > 0 ? 1 - k.tfall / k.T : undefined), T: (k) => (k.alpha < 1 ? k.tfall / (1 - k.alpha) : undefined) },
      residual: (k) => [k.tfall, (1 - k.alpha) * k.T, sum(k.tfall, (1 - k.alpha) * k.T)] });
    eqs.push({ id: "rise_duration + fall_duration = period", vars: ["trise", "tfall", "T"],
      solve: { T: (k) => k.trise + k.tfall, trise: (k) => k.T - k.tfall, tfall: (k) => k.T - k.trise },
      residual: (k) => [k.trise + k.tfall, k.T, sum(k.trise, k.tfall, k.T)] });
  }
  if (type === "rectangular") {
    set("duty", p.duty_cycle); set("tu", p.upper_duration); set("tl", p.lower_duration);
    eqs.push({ id: "upper_duration = duty_cycle * period", vars: ["tu", "duty", "T"],
      solve: { tu: (k) => k.duty * k.T, duty: (k) => (k.T > 0 ? k.tu / k.T : undefined), T: (k) => (k.duty > 0 ? k.tu / k.duty : undefined) },
      residual: (k) => [k.tu, k.duty * k.T, sum(k.tu, k.duty * k.T)] });
    eqs.push({ id: "lower_duration = (1 - duty_cycle) * period", vars: ["tl", "duty", "T"],
      solve: { tl: (k) => (1 - k.duty) * k.T, duty: (k) => (k.T > 0 ? 1 - k.tl / k.T : undefined), T: (k) => (k.duty < 1 ? k.tl / (1 - k.duty) : undefined) },
      residual: (k) => [k.tl, (1 - k.duty) * k.T, sum(k.tl, (1 - k.duty) * k.T)] });
    eqs.push({ id: "upper_duration + lower_duration = period", vars: ["tu", "tl", "T"],
      solve: { T: (k) => k.tu + k.tl, tu: (k) => k.T - k.tl, tl: (k) => k.T - k.tu },
      residual: (k) => [k.tu + k.tl, k.T, sum(k.tu, k.tl, k.T)] });
  }
  if (type === "trapezoidal") {
    set("tr", p.rise_duration); set("tu", p.upper_dwell_duration); set("tf", p.fall_duration); set("tl", p.lower_dwell_duration);
    eqs.push({ id: "rise_duration + upper_dwell_duration + fall_duration + lower_dwell_duration = period", vars: ["tr", "tu", "tf", "tl", "T"],
      solve: { T: (k) => k.tr + k.tu + k.tf + k.tl, tr: (k) => k.T - k.tu - k.tf - k.tl, tu: (k) => k.T - k.tr - k.tf - k.tl,
        tf: (k) => k.T - k.tr - k.tu - k.tl, tl: (k) => k.T - k.tr - k.tu - k.tf },
      residual: (k) => [k.tr + k.tu + k.tf + k.tl, k.T, sum(k.tr, k.tu, k.tf, k.tl, k.T)] });
  }
  if (ratioSupplied) {
    if (C !== 1) {
      resolved.issues.push(issue("error", "load_ratio_not_scalar", `${resolved.path}/parameters/load_ratio`, "load_ratio is defined only for scalar histories."));
    }
  }
  const supplied = new Set(Object.keys(known));
  // A stated load ratio with a supplied zero maximum is a definite mathematical domain violation.
  if (ratioSupplied && C === 1 && isNumber(p.maximum_value) && p.maximum_value === 0) {
    resolved.issues.push(issue("error", "load_ratio_undefined", `${resolved.path}/parameters/load_ratio`,
      "load_ratio = minimum_value / maximum_value requires a nonzero maximum_value."));
  }
  const { derived, violations } = propagate(known, eqs);
  if (violations.some((v) => v.relation.startsWith("end_time")) && resolved.begin !== undefined && resolved.end !== undefined) {
    markUnresolvedDomain(resolved, [resolved.begin, resolved.end - known.N * known.T], [resolved.end, resolved.begin + known.N * known.T]);
  }
  redundancyWarnings(resolved, violations.filter((v) => v.relation.startsWith("end_time")), "periodic_duration_inconsistent",
    "Redundant duration, period and number of cycles disagree beyond the computational tolerance");
  redundancyWarnings(resolved, violations.filter((v) => !v.relation.startsWith("end_time")), "periodic_relation_inconsistent",
    "Redundant waveform parameters disagree beyond the computational tolerance");
  if (resolved.reconstructionLimited) { limitReconstruction(resolved); return; }
  if (ratioSupplied && C === 1 && known["qmax.0"] === 0 && !(isNumber(p.maximum_value) && p.maximum_value === 0)) {
    resolved.issues.push(issue("error", "load_ratio_undefined", `${resolved.path}/parameters/load_ratio`,
      "load_ratio = minimum_value / maximum_value requires a nonzero maximum_value."));
  }
  // Admissibility of derived values (supplied values are bounded by the schema).
  const derivedBound = (name, ok, label) => {
    if (derived.has(name) && !ok(known[name])) {
      resolved.issues.push(issue("error", "periodic_derived_value_inadmissible", `${resolved.path}/parameters`,
        `The supplied parameters imply an inadmissible ${label}.`, { quantity: label, value: known[name] }));
    }
  };
  derivedBound("T", (x) => x > 0, "period"); derivedBound("f", (x) => x > 0, "frequency"); derivedBound("N", (x) => x > 0, "number of cycles");
  derivedBound("D", (x) => x > 0, "stage duration");
  for (let i = 0; i < C; i += 1) derivedBound(indexName("A", i), (x) => x >= 0, `amplitude (component ${i})`);
  if (type === "triangular") {
    derivedBound("alpha", (x) => x > 0 && x < 1, "rise fraction"); derivedBound("trise", (x) => x > 0, "rise duration"); derivedBound("tfall", (x) => x > 0, "fall duration");
    for (let i = 0; i < C; i += 1) { derivedBound(indexName("rr", i), (x) => x >= 0, "rise rate"); derivedBound(indexName("rf", i), (x) => x <= 0, "fall rate"); }
  }
  if (type === "rectangular") {
    derivedBound("duty", (x) => x > 0 && x < 1, "duty cycle"); derivedBound("tu", (x) => x > 0, "upper duration"); derivedBound("tl", (x) => x > 0, "lower duration");
  }
  if (type === "trapezoidal") {
    derivedBound("tr", (x) => x > 0, "rise duration"); derivedBound("tf", (x) => x > 0, "fall duration");
    derivedBound("tu", (x) => x >= 0, "upper dwell duration"); derivedBound("tl", (x) => x >= 0, "lower dwell duration");
    for (let i = 0; i < C; i += 1) { derivedBound(indexName("rr", i), (x) => x >= 0, "rise rate"); derivedBound(indexName("rf", i), (x) => x <= 0, "fall rate"); }
  }
  // Stage domain from N * T.
  if (known.D > 0 && !supplied.has("D")) {
    if (resolved.begin !== undefined && resolved.end === undefined) {
      resolved.end = resolved.begin + known.D; resolved.endDerived = true;
      resolved.endUncertainty = derivedUncertainty(resolved.begin, known.D, exactDuration(known, supplied));
    } else if (resolved.end !== undefined && resolved.begin === undefined) {
      resolved.begin = resolved.end - known.D; resolved.beginDerived = true;
      resolved.beginUncertainty = derivedUncertainty(resolved.end, -known.D, exactDuration(known, supplied));
    }
  }
  resolved.derived = exportDerived(known, derived, C, {
    qmin: "minimum_value", qmax: "maximum_value", qm: "midpoint_value", A: "amplitude", T: "period", f: "frequency", N: "number_of_cycles",
    D: "duration", alpha: "rise_fraction", trise: "rise_duration", tfall: "fall_duration", duty: "duty_cycle",
    tu: type === "trapezoidal" ? "upper_dwell_duration" : "upper_duration", tl: type === "trapezoidal" ? "lower_dwell_duration" : "lower_duration",
    tr: "rise_duration", tf: "fall_duration", rr: "rise_rate", rf: "fall_rate", R: "load_ratio",
  });
  // Waveform shape.
  let shape;
  if (type === "sinusoidal") shape = {};
  if (type === "triangular" && known.alpha > 0 && known.alpha < 1) shape = { alpha: known.alpha };
  if (type === "rectangular" && known.duty > 0 && known.duty < 1) shape = { duty: known.duty };
  if (type === "trapezoidal" && known.T > 0 && known.tr > 0 && known.tf > 0 && known.tu >= 0 && known.tl >= 0) {
    shape = { a: known.tr / known.T, b: known.tu / known.T, c: known.tf / known.T };
  }
  const qm = Array.from({ length: C }, (_, i) => known[indexName("qm", i)]);
  const A = Array.from({ length: C }, (_, i) => known[indexName("A", i)]);
  const qmin = Array.from({ length: C }, (_, i) => known[indexName("qmin", i)]);
  const qmax = Array.from({ length: C }, (_, i) => known[indexName("qmax", i)]);
  const phase = has(p, "phase") ? Array.from({ length: C }, (_, i) => comp(p.phase, i)) : undefined;
  const T = known.T > 0 ? known.T : undefined;
  const lawKnown = Boolean(shape) && T !== undefined && qm.every(isNumber) && A.every((a) => isNumber(a) && a >= 0) && Boolean(phase) && phase.every(isNumber);
  resolved.periodic = { type, shape, period: T, cycles: known.N, phase, midpoint: qm, amplitude: A,
    band: qmin.every(isNumber) && qmax.every(isNumber) ? { min: qmin, max: qmax } : undefined };
  resolved.law = lawKnown ? { kind: "periodic", type, shape, period: T, phase, midpoint: qm, amplitude: A, components: C } : undefined;
  const breakpoints = shape ? waveformBreakpoints(type, shape).map((b) => b.u) : [0];
  resolved.evaluate = (t, side = "right", opts = {}) => {
    if (!lawKnown || !domainContains(resolved, t, side, opts.openEnded)) return undefined;
    // At the terminal boundary the left limit applies: no additional cycle is introduced.
    const s = resolved.end !== undefined && t === resolved.end ? "left" : side;
    const { r } = cyclePosition(t - resolved.begin, T);
    return qm.map((m, i) => m + A[i] * waveform(type, shape, localPhase(r, T, phase[i], breakpoints), s));
  };
}

// --------------------------------------------------------------------------------- tabulated

function resolveTabulated(stage, p, resolved) {
  const rows = Array.isArray(p.values) ? p.values : undefined;
  resolved.interpolation = p.interpolation;
  if (!rows || rows.length === 0) {
    resolved.law = undefined;
    resolved.evaluate = () => undefined;
    if (stageDomainCheck(resolved)) resolved.issues.push(issue("error", "stage_duration_nonpositive", `${resolved.path}/end_time`, "end_time must exceed begin_time."));
    return;
  }
  const width = rows[0].length;
  let ok = true;
  rows.forEach((row, i) => {
    if (row.length !== width) {
      ok = false;
      resolved.issues.push(issue("error", "tabulated_row_length_inconsistent", `${resolved.path}/parameters/values/${i}`,
        "All tabulated rows must have the same number of entries."));
    }
    if (i > 0 && !(row[0] > rows[i - 1][0])) {
      ok = false;
      resolved.issues.push(issue("error", "tabulated_times_not_increasing", `${resolved.path}/parameters/values/${i}/0`,
        "Tabulated times must be strictly increasing; duplicates are prohibited and values are never sorted."));
    }
  });
  const first = rows[0][0];
  const last = rows[rows.length - 1][0];
  resolved.pointDomain = rows.length === 1;
  const b = resolved.begin, e = resolved.end;
  if (b !== undefined && e !== undefined && (e < b || (e === b && rows.length > 1))) {
    resolved.issues.push(issue("error", "stage_duration_nonpositive", `${resolved.path}/end_time`,
      "end_time must exceed begin_time; only a single-row tabulated stage has a point domain."));
  }
  // The first and last tabulated times establish the bounding temporal domain; explicit endpoints coincide
  // with them (LH-R05). Independently supplied endpoints that disagree are a redundant discrepancy (LH-R03):
  // no domain is selected silently and the stage is not evaluated.
  const endpoint = [];
  // Compared at the extent of the tabulated domain (LH-R17.4, LH-R17.8); only a definitive equivalence reconciles the endpoints,
  // so an unresolved comparison is reported, never silently reconciled (LH-R17.17, R17-N).
  const tabulatedScale = last > first ? last - first : 0;
  if (b !== undefined && !temporallyEquivalent(b, first, tabulatedScale)) endpoint.push({ ...discrepancy("begin_time = first tabulated time", ["begin_time", "first_time"], { begin_time: b, first_time: first }, b - first, maxAbs(b, first)), path: "begin_time" });
  if (e !== undefined && !temporallyEquivalent(e, last, tabulatedScale)) endpoint.push({ ...discrepancy("end_time = last tabulated time", ["end_time", "last_time"], { end_time: e, last_time: last }, e - last, maxAbs(e, last)), path: "end_time" });
  for (const v of endpoint) {
    resolved.issues.push(issue("warning", "tabulated_endpoint_inconsistent", `${resolved.path}/${v.path}`,
      `The explicit ${v.path} differs from the corresponding tabulated time; the temporal domain is ambiguous and the stage is not evaluated.`, v));
  }
  if (b === undefined) { resolved.begin = first; resolved.beginDerived = true; }
  if (e === undefined) { resolved.end = last; resolved.endDerived = true; }
  resolved.table = { first, last, rows: rows.length, width };
  if (endpoint.length) {
    resolved.reconstructionLimited = true;
    resolved.domainAmbiguous = true;
    // The temporal domain is unresolved (LH-F19): each boundary has two candidate values. Only the part common to every
    // candidate domain is established; the envelope of the candidates is retained for conservative placement only and is
    // never treated as an established physical domain. No value is evaluated.
    markUnresolvedDomain(resolved, [resolved.begin, first], [resolved.end, last]);
    resolved.begin = Math.min(resolved.begin, first);
    resolved.end = Math.max(resolved.end, last);
    limitReconstruction(resolved);
    resolved.terminal = () => undefined;
    return;
  }
  if (!ok) { resolved.law = undefined; resolved.evaluate = () => undefined; return; }
  const values = rows.map((row) => row.slice(1));
  const times = rows.map((row) => row[0]);
  resolved.law = { kind: "tabulated", interpolation: p.interpolation };
  const locate = (t) => {
    // Largest index i with times[i] <= t (binary search); -1 when t < times[0].
    let lo = 0, hi = times.length - 1, idx = -1;
    while (lo <= hi) {
      const mid = (lo + hi) >> 1;
      if (times[mid] <= t) { idx = mid; lo = mid + 1; } else hi = mid - 1;
    }
    return idx;
  };
  resolved.evaluate = (t, side = "right") => {
    if (!isNumber(t) || t < first || t > last) return undefined;
    const i = locate(t);
    if (p.interpolation === undefined) {
      // Only the supplied points are established.
      return side === "left" || times[i] !== t ? undefined : values[i].slice();
    }
    if (p.interpolation === "previous") {
      if (side === "left") {
        if (t === first) return undefined;
        const j = times[i] === t ? i - 1 : i;
        return values[j].slice();
      }
      return values[i].slice();
    }
    // linear
    if (side === "left" && t === first) return undefined;
    if (times[i] === t) return values[i].slice();
    const t0 = times[i], t1 = times[i + 1];
    const w = (t - t0) / (t1 - t0);
    return values[i].map((v, k) => v + (values[i + 1][k] - v) * w);
  };
  // Individual terminal convention (LH-R05): at a tabulated coordinate the explicitly supplied value, in
  // particular the final supplied value at the last coordinate, which may differ from the left limit.
  resolved.terminal = (t) => {
    if (!isNumber(t) || t < first || t > last) return undefined;
    const i = locate(t);
    return times[i] === t ? values[i].slice() : resolved.evaluate(t, "left");
  };
  resolved.points = () => rows.map((row) => [row[0], row.slice(1)]);
}

// --------------------------------------------------------------------------------- repeated sequence

function resolveRepeatedSequence(stage, p, resolved, options) {
  const path = resolved.path;
  const sequence = Array.isArray(p.sequence) ? p.sequence : [];
  // Each constituent is resolved with its own effective representation (LH-R08); options.constituentComponents
  // gives it per constituent, otherwise every constituent infers its own from its values.
  const resolveConstituent = (i, boundary = {}) => {
    const components = Array.isArray(options.constituentComponents) ? options.constituentComponents[i] : options.components;
    return resolveStage({ ...sequence[i], ...boundary }, { path: `${path}/parameters/sequence/${i}`, components });
  };
  // Explicit adjacency applies to constituents exactly as to stages (LH-R06, LH-F20).
  const constituents = deriveAdjacency(sequence.map((c, i) => resolveConstituent(i)), sequence, resolveConstituent);
  for (const c of constituents) resolved.issues.push(...c.issues);
  resolved.constituents = constituents;
  const known = {};
  if (isNumber(p.period)) known.T = p.period;
  if (isNumber(p.frequency)) known.f = p.frequency;
  if (isNumber(p.number_of_cycles)) known.N = p.number_of_cycles;
  // Reference extent completeness (LH-R04): only an explicit true establishes that the first and last
  // constituent boundaries delimit the complete reference cycle. Completeness is never inferred.
  const complete = p.reference_extent_complete === true;
  resolved.referenceExtentComplete = p.reference_extent_complete;
  resolved.cycleTransition = p.cycle_transition;
  const firstBegin = constituents.length ? constituents[0].begin : undefined;
  const lastEnd = constituents.length ? constituents[constituents.length - 1].end : undefined;
  const beginMismatch = [];
  if (complete && firstBegin !== undefined) {
    if (resolved.begin === undefined) { resolved.begin = firstBegin; resolved.beginDerived = true; }
    else if (!temporallyEquivalent(resolved.begin, firstBegin, minPositive(lastEnd - firstBegin, initialScale(constituents[0])))) {
      beginMismatch.push(discrepancy("begin_time = first constituent begin_time (complete reference extent)", ["begin_time", "first_constituent_begin_time"],
        { begin_time: resolved.begin, first_constituent_begin_time: firstBegin }, resolved.begin - firstBegin, maxAbs(resolved.begin, firstBegin)));
    }
  }
  if (complete && firstBegin !== undefined && lastEnd !== undefined) known.X = lastEnd - firstBegin;
  // Intrinsic duration from the established stage boundaries: explicit times, or a beginning derived from the first
  // constituent of a complete reference extent (LH-II22, LH-F18). The end_time is the prescribed intrinsic end; an actual
  // event termination time is never used and never establishes a prescribed period (LH-R04).
  if (resolved.begin !== undefined && resolved.end !== undefined && !resolved.endDerived) known.D = resolved.end - resolved.begin;
  if (resolved.begin !== undefined && resolved.end !== undefined && !(resolved.end > resolved.begin)) {
    resolved.issues.push(issue("error", "stage_duration_nonpositive", `${path}/end_time`, "end_time must exceed begin_time."));
  }
  if (known.X !== undefined && !(known.X > 0)) {
    resolved.issues.push(issue("error", "sequence_reference_extent_nonpositive", `${path}/parameters/reference_extent_complete`,
      "A complete reference extent requires the last constituent end_time to exceed the first constituent begin_time."));
    delete known.X;
  }
  // The period sources of LH-R04 that establish the reference cycle itself (period, frequency, complete reference extent)
  // are propagated before the enclosing duration, so that a disagreeing enclosing end_time is reported against the
  // duration relation (LH-F18); every fully known relation is checked whatever the order.
  const eqs = [
    { id: "frequency * period = 1", vars: ["f", "T"], solve: { f: (k) => 1 / k.T, T: (k) => 1 / k.f }, residual: (k) => [k.f * k.T, 1, 1] },
    { id: "period = last constituent end_time - first constituent begin_time (complete reference extent)", vars: ["X", "T"],
      solve: { T: (k) => k.X, X: () => undefined }, residual: (k) => [k.T, k.X, sum(k.T, k.X)] },
    { id: "end_time - begin_time = number_of_cycles * period", vars: ["D", "N", "T"],
      solve: { D: (k) => k.N * k.T, N: (k) => k.D / k.T, T: (k) => k.D / k.N }, residual: (k) => [k.D, k.N * k.T, sum(k.D, k.N * k.T)] },
  ];
  const supplied = new Set(Object.keys(known));
  const { derived, violations } = propagate(known, eqs);
  // Inconsistent redundant boundary information leaves the domain unresolved (LH-F18, LH-F19): no candidate is selected.
  if (beginMismatch.length) markUnresolvedDomain(resolved, [resolved.begin, firstBegin], [resolved.end]);
  if (violations.some((v) => v.relation.startsWith("end_time")) && resolved.begin !== undefined && resolved.end !== undefined) {
    markUnresolvedDomain(resolved, [resolved.begin, resolved.end - known.N * known.T], [resolved.end, resolved.begin + known.N * known.T]);
  }
  redundancyWarnings(resolved, beginMismatch, "sequence_reference_begin_inconsistent",
    "The stage begin_time differs from the first constituent begin_time of a complete reference extent");
  redundancyWarnings(resolved, violations.filter((v) => v.relation.startsWith("end_time")), "sequence_duration_inconsistent",
    "Redundant duration, period and number of repetitions disagree beyond the computational tolerance");
  redundancyWarnings(resolved, violations.filter((v) => v.relation.startsWith("period =")), "sequence_reference_extent_inconsistent",
    "The period disagrees with the complete reference extent beyond the computational tolerance");
  redundancyWarnings(resolved, violations.filter((v) => v.relation.startsWith("frequency")), "sequence_relation_inconsistent",
    "Redundant period and frequency disagree beyond the computational tolerance");
  if (resolved.reconstructionLimited) {
    limitReconstruction(resolved);
    resolved.terminal = () => undefined;
    resolved.locateDetailed = () => undefined;
    return;
  }
  if (known.D > 0 && !supplied.has("D")) {
    if (resolved.begin !== undefined && resolved.end === undefined) {
      resolved.end = resolved.begin + known.D; resolved.endDerived = true;
      resolved.endUncertainty = derivedUncertainty(resolved.begin, known.D, exactDuration(known, supplied));
    } else if (resolved.end !== undefined && resolved.begin === undefined) {
      resolved.begin = resolved.end - known.D; resolved.beginDerived = true;
      resolved.beginUncertainty = derivedUncertainty(resolved.end, -known.D, exactDuration(known, supplied));
    }
  }
  resolved.derived = exportDerived(known, derived, 1, { T: "period", f: "frequency", N: "number_of_cycles", D: "duration" });
  const T = known.T;
  const tb = resolved.begin;
  resolved.period = T;
  resolved.cycles = known.N;
  // Constituent ordering, overlap and containment within the reference domain [t_b, t_b + T].
  let previous;
  constituents.forEach((c, i) => {
    const cPath = `${path}/parameters/sequence/${i}`;
    // Reference-domain containment and constituent order at the local scale of the constituents and the reference cycle (LH-R17.9).
    const cScale = minPositive(T, c.pointDomain ? 0 : initialScale(c));
    if (tb !== undefined && c.begin !== undefined && c.begin < tb && temporallyDistinct(c.begin - tb, 0, cScale)) {
      resolved.issues.push(issue("error", "sequence_constituent_outside_reference", `${cPath}/begin_time`,
        "Constituent domains must lie within the reference sequence domain."));
    }
    if (tb !== undefined && T !== undefined && c.end !== undefined && c.end > tb + T && temporallyDistinct(c.end - tb, T, minPositive(T, terminalScale(c)))) {
      resolved.issues.push(issue("error", "sequence_constituent_outside_reference", `${cPath}/end_time`,
        "Constituent domains must lie within the reference sequence domain [begin_time, begin_time + period]."));
    }
    if (previous && c.begin !== undefined) {
      if (previous.begin !== undefined && c.begin < previous.begin) {
        resolved.issues.push(issue("error", "sequence_order_violated", `${cPath}/begin_time`, "Constituents must be in chronological order."));
      } else if (previous.end !== undefined && c.begin < previous.end &&
          temporallyDistinct(c.begin, previous.end, minPositive(terminalScale(previous), c.pointDomain ? 0 : initialScale(c)), { uncertainty: coordinateUncertainty(previous, "end") + coordinateUncertainty(c, "begin") })) {
        resolved.issues.push(issue("error", "sequence_constituent_overlap", `${cPath}/begin_time`, "Known constituent interiors must not overlap."));
      }
    }
    if (c.begin !== undefined || c.end !== undefined) previous = c;
  });
  // Point-domain uniqueness within the reference sequence, verified before repetition (LH-R10.14); translated repetitions
  // whose terminal and initial points coincide are not compared (LH-R10.15).
  for (const [j, k, t] of duplicatePoints(constituents)) {
    resolved.issues.push(issue("error", "sequence_point_domain_duplicate", `${path}/parameters/sequence/${k}`,
      `Constituents ${j} and ${k} are both point domains at reference time ${t} s; two point domains cannot occupy the same coordinate of a reference sequence (LH-R10).`,
      { constituent: k, preceding_constituent: j, time: t }));
  }
  const lawKnown = T > 0 && tb !== undefined && constituents.length > 0;
  resolved.law = lawKnown ? { kind: "repeated_sequence", period: T, cycles: known.N } : undefined;
  // Reference coordinate of t: repetition k and tau in [t_b, t_b + T); x snapped at repetition boundaries.
  const lastConstituent = [...constituents].reverse().find((c) => c.end !== undefined && !c.pointDomain);
  const reference = (t) => {
    const { k, r, boundary } = cyclePosition(t - tb, T);
    return { k, tau: tb + r, boundary };
  };
  // Detailed evaluation within the stage domain: { value, constituent } (value may be undefined while the
  // governing constituent is identified). Internal repetition boundaries: the incoming repetition governs;
  // terminal boundary: the final executed constituent's terminal convention, without an additional
  // repetition, including fractional final repetitions (LH-R05).
  resolved.locateDetailed = (t, side = "right", opts = {}) => {
    if (!lawKnown || !isNumber(t) || t < tb || (resolved.end !== undefined && t > resolved.end)) return undefined;
    if (resolved.end === undefined && !opts.openEnded && !(t === tb && side !== "left")) return undefined;
    if (side === "left" && t === tb) return undefined;
    const r = reference(t);
    if (resolved.end !== undefined && t === resolved.end && side !== "left" && t > tb) {
      return r.boundary ? finalExecuted(constituents, tb + T, true, tb, T) : finalExecuted(constituents, r.tau, false, tb, T);
    }
    // Repetition boundaries and constituent boundaries are located in the local coordinate of the reference cycle, at the local scale
    // of the domains that meet there (LH-R17.9 to LH-R17.12), never at the absolute time, the number of repetitions or the total
    // duration. The reduced coordinate keeps the absolute coordinate t as its representation magnitude, so that a relation finite
    // precision cannot resolve selects no value (LH-R17.17). The repeated sequence is never expanded (LH-R12.19).
    const { k: k0, u, residual } = localCoordinate(t, tb, T);
    const cs = boundaryScales(constituents);
    const first = constituents.findIndex((c) => c.begin !== undefined);
    const lastIndex = constituents.length - 1 - [...constituents].reverse().findIndex((c) => c.end !== undefined || c.pointDomain);
    const touches = (x, y) => isNumber(x) && isNumber(y) && compareTemporal(x, y, T) === "equivalent";
    const startScale = first >= 0 && touches(constituents[first].begin, tb) ? (constituents[first].pointDomain ? cs.point[first] : cs.begin[first]) : 0;
    const lastC = constituents[lastIndex];
    const endCoord = lastC ? (lastC.pointDomain ? lastC.begin : lastC.end) : undefined;
    const endScale = lastC && touches(endCoord, tb + T) ? (lastC.pointDomain ? cs.point[lastIndex] : cs.end[lastIndex]) : 0;
    const Lb = minPositive(T, startScale, endScale);
    const atStart = compareTemporal(u, 0, Lb, { residual, magnitude: t });
    const atEnd = compareTemporal(u, T, Lb, { residual, magnitude: t });
    if (atStart === "unresolved" || atEnd === "unresolved") return undefined;
    if (atStart === "equivalent" || atEnd === "equivalent") {
      // A repetition boundary: the incoming repetition governs; the left limit belongs to the completed repetition (LH-R05, LH-R15.11).
      const repetition = atEnd === "equivalent" ? k0 + 1 : k0;
      if (side === "left") return repetition <= 0 ? undefined : locateStage(constituents, tb + T, "left", { magnitude: t });
      return locateStage(constituents, tb, "right", { magnitude: t });
    }
    return locateStage(constituents, tb + u, side, { magnitude: t, residual: residual + twoSumError(tb, u) });
  };
  resolved.evaluate = (t, side = "right", opts = {}) => {
    const located = resolved.locateDetailed(t, side, opts);
    return located ? located.value : undefined;
  };
  resolved.terminal = (t) => {
    if (!lawKnown || !isNumber(t) || t <= tb) return undefined;
    const r = reference(t);
    const located = r.boundary ? finalExecuted(constituents, tb + T, true, tb, T) : finalExecuted(constituents, r.tau, false, tb, T);
    return located ? located.value : undefined;
  };
}

/**
 * Terminal convention of a repeated sequence ending at reference time tauEnd (LH-R05, LH-R09): the final executed
 * constituent governs the terminal boundary. A constituent of positive duration is executed only when it begins before
 * tauEnd; one beginning exactly at tauEnd is not activated and no additional constituent or repetition is introduced
 * (LH-R09.4, LH-R09.5). A single-point constituent explicitly located at tauEnd is executed and governs the terminal boundary,
 * whether the final repetition is complete (closed, tauEnd = t_b + T) or fractional (LH-R09.8, LH-R10.12). Otherwise the last
 * constituent that began before tauEnd applies its terminal convention at its own end (the final supplied value of a
 * tabulated constituent, LH-R09.7) and, truncated within its domain, the supplied value at a tabulated coordinate or its left
 * limit (LH-R09.6). Within an undocumented interval the value is unspecified (LH-R09.9); an unknown value of the governing
 * constituent is never replaced by another constituent's value (LH-R09.10). The closed flag is kept for the callers.
 */
function finalExecuted(constituents, tauEnd, closed = false, tb = undefined, T = undefined) {
  void closed;
  // Reference coordinates are compared in the local coordinate of the reference cycle, at the scale of its period (LH-R15.15 to
  // LH-R15.18): a constituent boundary that coincides computationally with the terminal reference coordinate is a boundary, however
  // large the absolute time, and distinct constituent boundaries are never merged because the absolute time is large.
  const near = (x, y) => (tb !== undefined && T > 0 ? nearlyEqual(x - tb, y - tb, T) : nearlyEqual(x, y, 0));
  for (let i = constituents.length - 1; i >= 0; i -= 1) {
    const c = constituents[i];
    if (c.begin === undefined) continue;
    if (c.pointDomain && near(c.begin, tauEnd)) {
      // Duplicate point domains at the terminal coordinate are contradictory (LH-R10): no value is selected.
      if (constituents.filter((x) => x.pointDomain && x.begin !== undefined && near(x.begin, tauEnd)).length > 1) return undefined;
      return { index: i, value: c.terminal(c.begin) };
    }
    // A positive-duration constituent beginning at the terminal coordinate is not activated (LH-R09.4, LH-R15.10).
    if (!(c.begin < tauEnd) || near(c.begin, tauEnd)) continue;
    if (c.end !== undefined && c.end < tauEnd && !near(c.end, tauEnd)) return undefined; // undocumented interval
    if (c.end === undefined) return { index: i, value: undefined };
    return { index: i, value: c.terminal(near(c.end, tauEnd) ? c.end : tauEnd) };
  }
  return undefined;
}

// --------------------------------------------------------------------------------- assembly

/**
 * Evaluation extent of a resolved stage under the conservative convention (LH-R07a):
 * - established duration without termination criteria: [begin, end];
 * - termination criteria, or no established end: the beginning only, unless options.openEnded requests
 *   inspection of the prescribed law, which then extends to the intrinsic end when established and is
 *   otherwise bounded only by the mathematical domain of the parametrization;
 * - unknown beginning: no absolute-time evaluation (undefined).
 */
export function evaluationExtent(s, options = {}) {
  if (!s || s.begin === undefined) return undefined;
  if (s.pointDomain) return { begin: s.begin, end: s.begin, point: true, restricted: false };
  if (!s.eventDependent && s.end !== undefined) return { begin: s.begin, end: s.end, point: false, restricted: false };
  if (!options.openEnded) return { begin: s.begin, end: s.begin, point: true, restricted: true };
  return { begin: s.begin, end: s.end, point: false, restricted: false, openEnded: true };
}

/**
 * Evaluates an ordered list of resolved stages at time t. Returns the component array, or undefined when
 * the value is unknown, in undocumented intervals and outside every established domain.
 */
export function evaluateStages(resolvedStages, t, side = "right", options = {}) {
  const located = locateStage(resolvedStages, t, side, options);
  return located ? located.value : undefined;
}

/**
 * Locates the stage governing time t: { index, value, openEnded, constituent }. The governing stage is
 * identified from the established temporal domains alone (LH-F01): the latest stage whose established
 * beginning does not follow t determines the result, because chronology requires every earlier stage to
 * have terminated by then. If that stage's evaluation extent does not contain t (an undocumented interval,
 * or the unestablished duration of an event-dependent stage), no stage governs. If it governs but its value
 * is unknown, value is undefined: there is never a fallback to an outgoing stage. At the terminal boundary
 * of the governing stage its own terminal convention applies.
 */
export function locateStage(resolvedStages, t, side = "right", options = {}) {
  if (!isNumber(t)) return undefined;
  // Every coordinate comparison is local (LH-R17.4 to LH-R17.8): at a boundary, the smallest established extent of the domains that
  // meet there (boundaryScales). options.magnitude is the absolute coordinate the query represents when it is a reduced reference
  // coordinate of a repeated sequence (LH-R17.9, LH-R17.10), so that its finite representation is assessed where it was computed.
  const scales = boundaryScales(resolvedStages);
  const query = t;
  // options.residual is the exact rounding error of such a reduced query (localCoordinate).
  const cmp = (x, y, L, uncertainty = 0) => compareTemporal(x, y, L, { residual: x === query ? options.residual : 0, magnitude: options.magnitude, uncertainty });
  // Definitive chronological contradictions (LH-F17): no governing stage is selected within the contradictory interval.
  const conflicts = chronologyConflicts(resolvedStages);
  const inConflict = (i) => conflicts.some((c) => !c.point && c.stages.includes(i) &&
    (side === "left" ? t > c.from && t <= c.to : t >= c.from && t < c.to));
  // Duplicate point domains (LH-R10), and point domains whose coincidence is numerically unresolved (LH-R17.17): no value is
  // selected at the contradictory coordinate, by any stage, nor where the query cannot be distinguished from it.
  if (side !== "left" && conflicts.some((c) => c.point && cmp(t, c.from, conflictScales.get(c) ?? 0) !== "distinct")) return undefined;
  for (let i = resolvedStages.length - 1; i >= 0; i -= 1) {
    const s = resolvedStages[i];
    const domain = stageDomain(s);
    const begin = domain.status === "unresolved" ? domain.envelopeBegin : s.begin;
    if (begin === undefined) continue;
    t = query;
    // Relation of the query to the beginning of the stage at the local boundary scale (LH-R15.11, LH-R15.12, LH-R17.4 to LH-R17.8).
    // A point domain carries the scale of the positive-duration domains it adjoins (LH-R17.12, LH-II41), never that of an adjacent
    // point domain, so a point constituent never deprives the incoming interval of its shared boundary (LH-F33). A query
    // equivalent to the beginning lies at the boundary, which the incoming stage governs; its left limit belongs to the stages before.
    let relation;
    if (domain.status === "established") {
      const c = cmp(query, begin, s.pointDomain ? scales.point[i] : scales.begin[i], coordinateUncertainty(s, "begin"));
      relation = c === "equivalent" ? "at" : c === "unresolved" ? "unresolved" : query < begin ? "before" : "after";
    } else relation = query === begin ? "at" : query < begin ? "before" : "after";
    // Finite precision cannot establish on which side of the boundary the query lies: no value is selected (LH-R17.17, LH-R17.18).
    if (relation === "unresolved") return undefined;
    if (side === "left") {
      if (relation !== "after") continue;
    } else {
      if (relation === "before") continue;
      if (relation === "at") t = begin;
    }
    // A query equivalent to the established terminal coordinate at its local scale is evaluated there, with terminal ownership
    // (LH-R15.7, LH-R15.8, LH-R17.6); a numerically unresolved relation selects no value.
    if (!s.pointDomain && s.end !== undefined && !s.unresolvedDomain && t !== s.end) {
      const L = scales.end[i];
      const c = L > 0 ? cmp(t, s.end, L, coordinateUncertainty(s, "end")) : "distinct";
      if (c === "unresolved") return undefined;
      if (c === "equivalent") t = s.end;
    }
    if (inConflict(i)) return undefined;
    // An unresolved domain (LH-F19) establishes ownership only where every candidate domain agrees.
    const certainEnd = domain.certainEnd ?? Infinity;
    if (domain.status === "unresolved" &&
        (side === "left" ? !(t > domain.certainBegin && t <= certainEnd) : !(t >= domain.certainBegin && t <= certainEnd))) return undefined;
    const extent = evaluationExtent(s, options);
    const openEnded = Boolean(extent.openEnded);
    // The local comparison above has decided the boundary relations; the stage's own (context-free) terminal snapping must not
    // widen them with the extent of a long stage (LH-R17.6).
    const f = s.unsnapped ?? s;
    let value;
    let detail;
    if (side === "left") {
      if (extent.point || (extent.end !== undefined && t > extent.end)) return undefined;
      detail = f.locateDetailed ? f.locateDetailed(t, "left", { openEnded: true }) : undefined;
      value = detail ? detail.value : f.evaluate(t, "left", { openEnded: true });
    } else if (extent.point) {
      if (t !== extent.begin) return undefined;
      detail = f.locateDetailed ? f.locateDetailed(t, "right", { openEnded: true }) : undefined;
      value = detail ? detail.value : f.evaluate(t, "right", { openEnded: true });
    } else {
      if (extent.end !== undefined && t > extent.end) return undefined;
      if (extent.end !== undefined && t === extent.end && t > extent.begin) {
        value = f.terminal(t);
        detail = f.locateDetailed ? f.locateDetailed(t, "right", { openEnded: true }) : undefined;
      } else {
        detail = f.locateDetailed ? f.locateDetailed(t, "right", { openEnded: true }) : undefined;
        value = detail ? detail.value : f.evaluate(t, "right", { openEnded: true });
      }
    }
    // Beyond the beginning of an event-dependent or unknown-duration stage, open-ended inspection evaluates the prescribed law
    // under the explicit conditional assumption that the stage is still executing; it establishes neither execution nor
    // assembled ownership (LH-R07a, LH-F21).
    const conditional = openEnded && t > s.begin;
    const result = { index: i, value, openEnded: conditional, conditional };
    if (detail && detail.index !== undefined) result.constituent = detail.index;
    return result;
  }
  return undefined;
}

function exportDerived(known, derived, C, names) {
  const out = {};
  for (const key of derived) {
    const [base, index] = key.split(".");
    const name = names[base];
    if (!name) continue;
    if (index === undefined) out[name] = known[key];
    else {
      if (!out[name]) out[name] = new Array(C).fill(undefined);
      out[name][Number(index)] = known[key];
    }
  }
  for (const [name, value] of Object.entries(out)) {
    if (Array.isArray(value)) out[name] = value.every(isNumber) ? (C === 1 ? value[0] : value) : undefined;
    if (out[name] === undefined) delete out[name];
  }
  return out;
}

// --------------------------------------------------------------------------------- control

/** Effective temporal quantity of a control configuration (LH-R08): absence of control does not imply direct control. */
function temporalOf(record, control) {
  if (!control || control.mode === "direct") {
    return { role: "loading_quantity", mode: control ? control.mode : undefined, quantity: record.loading_quantity, unit: record.unit, valueType: record.value_type };
  }
  return { role: "control_target", mode: control.mode, quantity: control.target_quantity, unit: control.target_unit, valueType: control.target_value_type };
}

/**
 * Effective control configuration and temporal quantity of every stage and repeated-sequence constituent
 * (specification section 14; LH-R08): history-level, then stage-level (repeated-sequence-level), then
 * constituent-level control. An explicitly supplied control object completely replaces the inherited
 * object; properties of different levels are never merged.
 */
export function effectiveStages(record) {
  const stages = Array.isArray(record.temporal_evolution) ? record.temporal_evolution : [];
  return stages.map((stage, index) => {
    const control = stage.control !== undefined ? stage.control : record.control;
    const entry = { index, stage, control, temporal: temporalOf(record, control) };
    if (stage.type === "repeated_sequence" && stage.parameters && Array.isArray(stage.parameters.sequence)) {
      entry.constituents = stage.parameters.sequence.map((c, j) => {
        const cc = c.control !== undefined ? c.control : control;
        return { index: j, stage: c, control: cc, temporal: temporalOf(record, cc) };
      });
    }
    return entry;
  });
}

/** Value representations observed in the stages and constituents of a record, grouped by effective quantity. */
export function observedRepresentations(record, effective = effectiveStages(record)) {
  const external = [];
  const targets = new Map();
  const add = (entry, path) => {
    const rep = stageRepresentation(entry.stage, path, { recursive: false });
    if (!rep.valueType) return;
    const item = { path, valueType: rep.valueType, declared: entry.temporal.valueType };
    if (entry.temporal.role === "loading_quantity") external.push(item);
    else if (entry.temporal.quantity !== undefined) {
      const list = targets.get(entry.temporal.quantity) ?? [];
      list.push(item);
      targets.set(entry.temporal.quantity, list);
    }
  };
  effective.forEach((entry, i) => {
    const path = `/temporal_evolution/${i}`;
    if (entry.constituents) entry.constituents.forEach((c, j) => add(c, `${path}/parameters/sequence/${j}`));
    else add(entry, path);
  });
  return { external, targets };
}

/**
 * Representation of the fundamental external loading quantity throughout the history (LH-R08): the declared
 * value_type, otherwise inferred only when every observation agrees. Omitting value_type never authorizes a
 * change of representation; scalar and vector values are never converted into each other.
 */
export function externalRepresentation(record, effective = effectiveStages(record)) {
  const { external } = observedRepresentations(record, effective);
  const kinds = [...new Set(external.map((x) => x.valueType))];
  const inferred = kinds.length === 1 ? kinds[0] : undefined;
  return { declared: record.value_type, inferred, consistent: kinds.length <= 1 && (record.value_type === undefined || kinds.every((k) => k === record.value_type)), observed: external };
}

const componentsOf = (valueType) => (valueType === "vector" ? 3 : valueType === "scalar" ? 1 : undefined);

/** Scientific comparability of two effective temporal quantities (specification sections 10 and 14; LH-R08). */
export function comparable(a, b) {
  if (!a || !b) return false;
  if (a.valueType !== undefined && b.valueType !== undefined && a.valueType !== b.valueType) return false;
  if (a.role === "loading_quantity" && b.role === "loading_quantity") return true; // the same record quantity and unit
  if (a.role !== b.role) return false;
  return a.quantity !== undefined && a.quantity === b.quantity && a.unit !== undefined && a.unit === b.unit;
}

/**
 * Relation of an effective temporal quantity to the fundamental external loading quantity (LH-R08), for
 * qualifier and continuity verification. context = { loadingQuantity, unit, transformations (vocabulary
 * entries), siUnitOf(quantity) -> Units Library identifier or null }. Returns
 * - { kind: "numeric", factor, key: "external" }: values convert to the external quantity in the record unit;
 * - { kind: "direction", sign, key }: only the direction of change is established (key identifies one scale);
 * - undefined: the external evolution is not established (feedback control, or insufficient information).
 * Numerical conversion through an approved transformation is used only when every unit is the SI reference
 * unit of its quantity, so that no unit conversion is performed (no local conversion engine); the
 * geometric reference parameters are strictly positive, so their sign is known even when their value is not.
 */
export function externalMapping(temporal, control, context = {}) {
  if (!temporal) return undefined;
  if (temporal.role === "loading_quantity") return { kind: "numeric", factor: 1, key: "external" };
  if (!control || control.mode !== "derived" || !Array.isArray(context.transformations)) return undefined;
  const transformation = control.transformation !== undefined
    ? context.transformations.find((x) => x.term === control.transformation)
    : (() => {
      const candidates = context.transformations.filter((x) => x.target_quantity === control.target_quantity && x.loading_quantity === context.loadingQuantity);
      return candidates.length === 1 ? candidates[0] : undefined;
    })();
  if (!transformation || transformation.loading_quantity !== context.loadingQuantity || transformation.target_quantity !== control.target_quantity) return undefined;
  const name = transformation.reference_parameter.name;
  const parameter = control.reference_parameters ? control.reference_parameters[name] : undefined;
  const value = parameter && isNumber(parameter.value) ? parameter.value : undefined;
  const sign = value !== undefined ? Math.sign(value) : name !== "flexural_conversion_coefficient" ? 1 : undefined;
  if (!sign) return undefined;
  const siRef = { area: "m2", length: "m", "length³": "m3" }[transformation.reference_parameter.dimension];
  const siUnitOf = context.siUnitOf ?? (() => undefined);
  const coherent = value !== undefined && parameter.unit !== undefined && parameter.unit === siRef && control.target_unit !== undefined &&
    control.target_unit === siUnitOf(control.target_quantity) && context.unit !== undefined && context.unit === siUnitOf(context.loadingQuantity);
  if (coherent) return { kind: "numeric", factor: value, key: "external" };
  return { kind: "direction", sign, key: `derived:${JSON.stringify(control)}` };
}

/**
 * Resolves every stage of a record with its effective temporal quantity, unit and representation; every
 * repeated-sequence constituent carries its own effective control metadata (LH-F04).
 */
export function resolveHistory(record) {
  const effective = effectiveStages(record);
  const external = externalRepresentation(record, effective);
  const externalComponents = componentsOf(external.declared) ?? (external.consistent ? componentsOf(external.inferred) : undefined);
  const componentsFor = (entry) => {
    if (entry.temporal.role === "loading_quantity") return externalComponents;
    return componentsOf(entry.temporal.valueType);
  };
  const withType = (temporal, components) => ({ ...temporal, valueType: temporal.valueType ?? (components === 3 ? "vector" : components === 1 ? "scalar" : undefined) });
  const optionsOf = (entry) => {
    const options = { path: `/temporal_evolution/${entry.index}` };
    if (entry.constituents) options.constituentComponents = entry.constituents.map(componentsFor);
    else options.components = componentsFor(entry);
    return options;
  };
  // Explicit adjacency (LH-R06): a transition establishes one missing shared boundary from the other, never
  // across event-dependent termination and never from an ambiguous domain. The stage is then resolved with
  // the established boundary, which is reported as derived.
  const stages = deriveAdjacency(effective.map((entry) => resolveStage(entry.stage, optionsOf(entry))), effective.map((entry) => entry.stage),
    (k, boundary) => resolveStage({ ...effective[k].stage, ...boundary }, optionsOf(effective[k])));
  // Chronology of the assembled history (LH-R06, LH-F17, LH-F19), with explicit and derived boundaries alike. Its errors
  // are stage issues, so that the validator and the Browser report the same contradictions.
  const chronology = assessChronology(stages);
  for (const x of chronology.issues) {
    const k = stages.findIndex((st) => x.path === st.path || x.path.startsWith(`${st.path}/`));
    stages[k].issues.push(x);
  }
  return effective.map((entry, k) => {
    const resolved = stages[k];
    resolved.control = entry.control;
    resolved.temporal = withType(entry.temporal, resolved.components);
    resolved.transition = entry.stage.transition;
    if (entry.constituents && resolved.constituents) {
      resolved.constituents.forEach((c, j) => {
        c.control = entry.constituents[j].control;
        c.temporal = withType(entry.constituents[j].temporal, c.components);
      });
    }
    return resolved;
  });
}

/**
 * Locates the stage (and repeated-sequence constituent) governing time t in a complete Loading History:
 * { stageIndex, constituentIndex, value, temporal, openEnded, conditional, ownership }, with value undefined when the
 * governing stage is identified but its value is not established; undefined when no stage governs or ownership is
 * unresolved (definitive chronological contradiction, unresolved temporal domain, unknown event time).
 * Assembled ownership and conditional law inspection are distinguished (LH-R07a, LH-F21): with { openEnded: true }, a
 * value beyond the beginning of an event-dependent or unknown-duration stage is the conditional value of that stage's
 * prescribed law. It is returned with ownership "conditional", conditional true and conditionalStageIndex; stageIndex is
 * undefined, because no governing stage of the assembled history is established there, and the result implies neither
 * that the termination event has nor that it has not occurred. Established results have ownership "established".
 */
export function locateHistory(record, t, side = "right", options = {}) {
  const stages = resolveHistory(record);
  const located = locateStage(stages, t, side, options);
  if (!located) return undefined;
  const s = stages[located.index];
  const c = located.constituent !== undefined && s.constituents ? s.constituents[located.constituent] : undefined;
  const temporal = c ? c.temporal : s.temporal;
  const components = c ? c.components : s.components;
  const value = located.value === undefined ? undefined : components === 1 || (components === undefined && located.value.length === 1) ? located.value[0] : located.value;
  const conditional = Boolean(located.conditional);
  return { value, stageIndex: conditional ? undefined : located.index, conditionalStageIndex: conditional ? located.index : undefined,
    constituentIndex: located.constituent, temporal, quantity: temporal.quantity, unit: temporal.unit, valueType: temporal.valueType,
    openEnded: conditional, conditional, ownership: conditional ? "conditional" : "established" };
}

/**
 * Evaluates a complete Loading History at time t: the governing stage, its value and the effective quantity,
 * unit and representation of that value (of the governing constituent within a repeated sequence), or
 * undefined when no value is established. Values of incomparable quantities are never joined.
 */
export function evaluateHistory(record, t, side = "right", options = {}) {
  const located = locateHistory(record, t, side, options);
  return located && located.value !== undefined ? located : undefined;
}

// --------------------------------------------------------------------------------- qualifier evidence

/**
 * Established evidence on the evolution of the fundamental external loading quantity (LH-R08), component
 * `component`: { directions: Set of +1/-1 changes, changed, complete }. Directions come from analytically
 * determined turning points, discontinuities and endpoints of the prescribed temporal domain (phase,
 * fractional cycles, constant intervals, intrastage and interstage changes, repeated-sequence constituent and
 * cycle transitions and fractional terminal repetitions), never from graphical sampling or the
 * parametrization identifier. Chronologically ordered established values of one scale may establish a change
 * across undocumented intervals; values inside such intervals are never inferred. complete is true only when
 * the whole history is covered by adjacent established values of one scale.
 *
 * Assembled temporal ownership (LH-R05, LH-R08; LH-F16, LH-II19): the evidence consists of values that govern the
 * assembled history. Each piece lists the values attained in its executed domain up to the left limit at its end; a
 * reported terminal observation that differs from that left limit (the final supplied value of a tabulated stage or
 * constituent, a single-point domain) is evidence only when it governs, that is, when no incoming stage, constituent or
 * repetition begins at the same time. An observation excluded by incoming ownership, or lying in the unexecuted part of
 * a reference sequence, never creates a reversal, extremum or change.
 */
export function evolutionEvidence(resolvedStages, mappingOf, component = 0, options = {}) {
  let pieces = [];
  for (const s of resolvedStages) {
    if (s.type === "repeated_sequence") pieces.push(...sequencePieces(s, mappingOf, component));
    else pieces.push(stagePiece(s, mappingOf(s), s.begin, s.end, component));
  }
  // Evidence of an underlying reference cycle on [t_b, t_b + T) (LH-R11): the closed end belongs to the next cycle, so a point
  // or terminal observation located there is not part of the cycle.
  if (options.excludeAt !== undefined) {
    const L = options.excludeScale ?? 0;
    const at = (t) => t !== undefined && compareTemporal(t, options.excludeAt, L) !== "distinct";
    pieces = pieces.filter((p) => !(p && !p.unknown && p.form === "point" && at(p.begin)));
    for (const p of pieces) if (p && p.terminalObservation && at(p.terminalObservation[0])) p.excludeTerminal = true;
  }
  const directions = new Set();
  let changed = false;
  let complete = pieces.length > 0;
  const last = new Map();
  let previous;
  const step = (a, b) => { if (!nearlyEqual(a, b, 0)) directions.add(Math.sign(b - a)); };
  // Temporal adjacency of evidence pieces at the local scale of the pieces that meet (LH-R17.4 to LH-R17.8); an unresolved relation
  // establishes no adjacency, so nothing is inferred across it (LH-R17.18).
  const meet = (x, y, p, q) => isNumber(x) && isNumber(y) && compareTemporal(x, y, minPositive(p.endScale, q.beginScale),
    { uncertainty: (p.endUncertainty ?? 0) + (q.beginUncertainty ?? 0) }) === "equivalent";
  // LH-R11: changes between values attained over positive durations (levels), excluding point domains and terminal
  // observations, which never establish a sustained level (LH-R10.3, LH-R11 section 8.5).
  let levelChanged = false;
  const lastLevel = new Map();
  const levelStep = (a, b) => { if (!nearlyEqual(a, b, 0)) levelChanged = true; };
  const known = pieces.filter((p) => p && !p.unknown);
  const continuous = known.some((p) => p.form === "continuous");
  const stepForms = pieces.length > 0 && pieces.every((p) => p && !p.unknown && ["constant", "piecewise_constant", "point"].includes(p.form));
  const positive = known.some((p) => p.form !== "point");
  // Incoming ownership: a piece placed at the end time of the preceding piece governs that boundary.
  const incomingAt = (index, t) => {
    const next = pieces[index + 1];
    return next !== undefined && !next.unknown && next.begin !== undefined && t !== undefined && meet(t, next.begin, pieces[index], next);
  };
  // Reversals of direction (LH-R13.7, LH-R13.8): counted only along contiguous established evidence of one comparable scale, from
  // continuous turning points and established discontinuous transitions alike. Nothing is assumed across undocumented intervals,
  // unknown or incompletely established pieces, or between incomparable control targets (LH-R13.19, LH-R13.22).
  let reversals = 0;
  // Established loading-unloading excursions (LH-R18.4 to LH-R18.6, LH-II42): maxima (an increase followed by a decrease) and minima
  // (a decrease followed by an increase) of the comparable scalar quantity along contiguous established evidence. They accumulate
  // over separate contiguous runs, but a change across an undocumented interval or an unknown piece never contributes (LH-R18.19,
  // LH-R19). Point domains that do not govern and unexecuted constituents are excluded with the evidence itself (LH-R18.23).
  let maxima = 0;
  let minima = 0;
  let run;
  const runReset = () => { run = undefined; };
  const runAdvance = (key, v) => {
    if (!run || run.key !== key) { run = { key, value: v, direction: 0 }; return; }
    if (!nearlyEqual(run.value, v, 0)) {
      const d = Math.sign(v - run.value);
      if (run.direction && d !== run.direction) {
        reversals += 1;
        if (run.direction > 0) maxima += 1; else minima += 1;
      }
      run.direction = d;
    }
    run.value = v;
  };
  pieces.forEach((piece, index) => {
    if (!piece || piece.unknown) { complete = false; previous = undefined; runReset(); return; }
    const f = piece.mapping.kind === "numeric" ? piece.mapping.factor : piece.mapping.sign;
    const governing = piece.terminalObservation && !piece.excludeTerminal && !incomingAt(index, piece.terminalObservation[0])
      ? [...piece.points, piece.terminalObservation] : piece.points;
    const pts = governing.map(([t, v]) => [t, v * f]);
    for (const d of piece.directions) if (d) directions.add(Math.sign(d * f));
    if (piece.changed) changed = true;
    {
      const contiguous = previous !== undefined && previous.end !== undefined && piece.begin !== undefined && meet(previous.end, piece.begin, previous, piece) &&
        previous.mapping.key === piece.mapping.key;
      if (!contiguous || !piece.complete || piece.begin === undefined) runReset();
      if (piece.complete && piece.begin !== undefined) for (const [, v] of pts) runAdvance(piece.mapping.key, v);
      if (!piece.complete || piece.end === undefined) runReset();
    }
    for (let i = 1; i < pts.length; i += 1) step(pts[i - 1][1], pts[i][1]);
    const before = last.get(piece.mapping.key);
    if (before && pts.length) step(before[1], pts[0][1]);
    if (piece.form !== "point") {
      const lv = piece.points.map(([t, v]) => [t, v * f]);
      for (let i = 1; i < lv.length; i += 1) levelStep(lv[i - 1][1], lv[i][1]);
      const lb = lastLevel.get(piece.mapping.key);
      if (lb && lv.length) levelStep(lb[1], lv[0][1]);
      if (lv.length) lastLevel.set(piece.mapping.key, lv[lv.length - 1]);
    }
    if (!piece.complete) complete = false;
    if (previous) {
      const adjacent = previous.end !== undefined && piece.begin !== undefined && meet(previous.end, piece.begin, previous, piece);
      if (!adjacent || previous.mapping.key !== piece.mapping.key) complete = false;
    } else if (pieces[0] !== piece) complete = false;
    if (pts.length) last.set(piece.mapping.key, pts[pts.length - 1]);
    previous = piece;
  });
  // A history of point domains only establishes no evolution over a positive duration (LH-R10.3).
  return { directions, changed: changed || directions.size > 0, complete: complete && positive, continuous, stepForms, levelChanged: levelChanged || continuous, reversals,
    excursions: Math.max(maxima, minima) };
}

/**
 * Explicit prescriptions of the complete history for the verification of periodic and cyclic (LH-R11.12 to LH-R11.18,
 * LH-R11.21 to LH-R11.24). Returns one entry per stage of positive duration (point-domain stages are observations, not
 * prescriptions; LH-R10.3), in array order:
 * - kind "periodic" (a canonical periodic parametrization), "sequence" (a repeated sequence) or "other";
 * - status "nonconstant", "constant" or "unknown": whether the explicitly prescribed underlying law (the waveform, or the
 *   reference cycle [t_b, t_b + T) of a repeated sequence) is established as nonconstant or as constant for the external
 *   quantity. A feedback target, an unestablished mapping, a reconstruction-limited stage or missing parameters give
 *   "unknown" (LH-R11.6, LH-R11.34). The status describes the prescribed law, not the attained executed segment (section 8.2).
 * - completeCycle (sequence): the reference cycle is completely established, from t_b to t_b + T, without undocumented
 *   intervals or unknown values (LH-R11.13);
 * - signature (periodic, law established): { key, type, shape, period, midpoint, amplitude } of the external quantity, with
 *   fullCycles true when at least one complete cycle of the intrinsic domain is prescribed, for the conservative comparison of
 *   successive periodic stages (LH-R11.17).
 * No fundamental period is discovered and no cycle is counted (LH-R11.18, LH-R11.27).
 */
export function prescriptionEvidence(resolvedStages, mappingOf, components = 1) {
  const comps = Array.from({ length: components }, (_, i) => i);
  return resolvedStages.filter((s) => !s.pointDomain).map((s) => {
    if (PERIODIC_PARAMETRIZATIONS.includes(s.type)) {
      const mapping = mappingOf(s);
      if (!mapping || s.representationConflict || s.reconstructionLimited || !s.periodic) return { kind: "periodic", status: "unknown" };
      const amplitudeOf = (i) => {
        if (s.law) return s.law.amplitude[i];
        const band = s.periodic.band;
        if (band && isNumber(band.max[i]) && isNumber(band.min[i])) return (band.max[i] - band.min[i]) / 2;
        const derived = s.derived && s.derived.amplitude !== undefined ? [].concat(s.derived.amplitude)[i] : undefined;
        return isNumber(derived) ? derived : isNumber(s.periodic.amplitude[i]) ? s.periodic.amplitude[i] : undefined;
      };
      const amplitudes = comps.map(amplitudeOf);
      const status = amplitudes.some((a) => a > 0) ? "nonconstant" : amplitudes.every((a) => a === 0) ? "constant" : "unknown";
      const entry = { kind: "periodic", status };
      if (s.law && mapping.kind === "numeric") {
        const f = mapping.factor;
        entry.signature = { key: mapping.key, type: s.law.type, shape: s.law.shape, period: s.law.period,
          midpoint: s.law.midpoint.map((m) => m * f), amplitude: s.law.amplitude.map((a) => a * Math.abs(f)) };
      } else if (s.law) {
        entry.signature = { key: mapping.key, type: s.law.type, shape: s.law.shape, period: s.law.period, midpoint: s.law.midpoint.slice(), amplitude: s.law.amplitude.slice() };
      }
      entry.fullCycles = Boolean(s.law) && s.begin !== undefined && s.end !== undefined && !s.eventDependent &&
        (s.end - s.begin >= s.law.period || nearlyEqual(s.end - s.begin, s.law.period, 0));
      // Explicitly established cyclic prescription (LH-R18.5, LH-R18.17, LH-II42): a nonconstant periodic law prescribing at least two
      // cycles, by its number of cycles (also when its execution is terminated by an event) or by its intrinsic domain. One cycle or
      // fewer is a single excursion at most and establishes no cyclic structure by itself (LH-R18.4, LH-R18.11, LH-R18.13).
      entry.prescribedCycles = prescribedCycles(s);
      entry.cyclicPrescription = status === "nonconstant" && atLeastTwo(entry.prescribedCycles);
      // Canonical law and placement for the conservative global-periodicity comparison (LH-R14, LH-R16).
      const canonical = canonicalPeriodicLaw(s);
      if (canonical) { entry.canonical = canonical; entry.mapping = mapping; }
      return entry;
    }
    if (s.type === "repeated_sequence") {
      if (!s.law || s.begin === undefined || !s.constituents) return { kind: "sequence", status: "unknown", completeCycle: false };
      const T = s.law.period;
      const tb = s.begin;
      const evidence = comps.map((i) => evolutionEvidence(s.constituents, mappingOf, i, { excludeAt: tb + T, excludeScale: T }));
      const intervals = s.constituents.filter((c) => !c.pointDomain);
      const covered = intervals.length > 0 && intervals[0].begin !== undefined && nearlyEqual(intervals[0].begin - tb, 0, T) &&
        intervals[intervals.length - 1].end !== undefined && nearlyEqual(intervals[intervals.length - 1].end - tb, T, T);
      const completeCycle = covered && evidence.every((e) => e.complete);
      const status = evidence.some((e) => e.changed) ? "nonconstant" : completeCycle ? "constant" : "unknown";
      const cyclic = sequenceCyclicity(s, mappingOf, components, evidence, status, completeCycle);
      return { kind: "sequence", status, completeCycle, cyclic, cyclicPrescription: cyclic === true };
    }
    return { kind: "other", status: "unknown" };
  });
}

/**
 * Whether a repeated sequence establishes an identifiable cyclic prescription of the external quantity (LH-R13): true, false or
 * undefined (not determined). Repetition or a repetition count alone is insufficient (LH-R13.9, LH-R13.10). For a scalar quantity
 * the prescription is cyclic when its reference sequence contains an established reversal of direction (a loading-unloading
 * excursion, LH-R13.4, LH-R13.7), so that a partial execution belongs to an established cyclic prescription (LH-R13.16), or when
 * the executed history contains a reversal, such as an established reset between repetitions of a unidirectional ramp (LH-R13.8,
 * LH-R13.11, LH-R13-K). It is not cyclic when the reference sequence and the executed history are completely established without
 * any reversal (a single unidirectional repetition, LH-R13-B). For a vector quantity componentwise reversal is not used
 * (LH-R13.23): the prescription is cyclic only when a completely established nonconstant reference sequence is executed at least
 * twice, so that the vector loading cycle recurs; otherwise it is not determined.
 */
/** Prescribed number of cycles or repetitions: the explicit number_of_cycles, otherwise the intrinsic domain over the period. */
function prescribedCycles(s) {
  const N = s.type === "repeated_sequence" ? s.cycles : s.periodic ? s.periodic.cycles : undefined;
  if (isNumber(N)) return N;
  const T = s.type === "repeated_sequence" ? s.period : s.law ? s.law.period : s.periodic ? s.periodic.period : undefined;
  if (isNumber(T) && T > 0 && s.begin !== undefined && s.end !== undefined && !s.unresolvedDomain) return (s.end - s.begin) / T;
  return undefined;
}
/** At least two cycles, under the approved LH-R03 comparison of the dimensionless count. */
const atLeastTwo = (N) => isNumber(N) && (N >= 2 || nearlyEqual(N, 2, 0));

/**
 * Cyclic structure established by a repeated sequence (LH-R18, LH-II42): true when the reference cycle contains a loading-unloading
 * reversal of the scalar quantity and at least two repetitions are prescribed (an explicitly established cyclic prescription, also
 * when partially executed, LH-R18.5, LH-R18.17), or when the executed evidence establishes at least two excursions (LH-R18.6). A
 * repeated-sequence parametrization or a repetition count alone establishes nothing (LH-R18.12, LH-R18.13). For a vector history a
 * complete nonconstant reference executed at least twice is required, because scalar reversal criteria do not apply (LH-R18.21).
 */
function sequenceCyclicity(s, mappingOf, components, reference, status, completeCycle) {
  if (status !== "nonconstant") return status === "constant" ? false : undefined;
  const T = s.law.period;
  const started = s.end !== undefined && !s.eventDependent ? Math.max(1, Math.ceil((s.end - s.begin) / T - BREAKPOINT_TOLERANCE)) : undefined;
  if (components > 1) return completeCycle && started >= 2 ? true : undefined;
  if (reference[0].reversals >= 1 && atLeastTwo(prescribedCycles(s))) return true;
  const executed = evolutionEvidence([s], mappingOf, 0);
  if (executed.excursions >= 2) return true;
  return undefined;
}

// ------------------------------------------------------------------------------ mathematical equivalence (LH-R16)

const TWO_PI = 2 * Math.PI;

/**
 * Canonical periodic law of a resolved canonical periodic stage, in its own effective quantity (LH-R16.15 to LH-R16.17): { wave,
 * fractions, period, midpoint, amplitude, phase, begin, end }, where wave is "sinusoidal", "ramp" (rise, upper dwell and fall
 * fractions of the period; the remainder is the lower dwell) or "rectangular" (duty); phase is the phase-cycle offset phi / 2 pi.
 * A triangular waveform is the ramp waveform without dwell, so it coincides with a trapezoidal waveform whose dwell durations are
 * zero. undefined when the law is not established, or the stage is reconstruction-limited (LH-R16.20).
 */
export function canonicalPeriodicLaw(s) {
  if (!s || !s.law || s.law.kind !== "periodic" || s.reconstructionLimited || s.representationConflict || s.unresolvedDomain) return undefined;
  const { type, shape, period, midpoint, amplitude, phase } = s.law;
  let wave, fractions;
  if (type === "sinusoidal") { wave = "sinusoidal"; fractions = []; }
  else if (type === "triangular") { wave = "ramp"; fractions = [shape.alpha, 0, 1 - shape.alpha]; }
  else if (type === "trapezoidal") { wave = "ramp"; fractions = [shape.a, shape.b, shape.c]; }
  else if (type === "rectangular") { wave = "rectangular"; fractions = [shape.duty]; }
  else return undefined;
  return { wave, fractions, period, midpoint: midpoint.slice(), amplitude: amplitude.slice(), phase: phase.map((p) => p / TWO_PI), begin: s.begin, end: s.end };
}

/** Whether two canonical periodic laws define the same periodic function of the phase-cycle coordinate, placement aside. */
export function canonicalLawsEqual(a, b) {
  if (!a || !b || a.wave !== b.wave || a.midpoint.length !== b.midpoint.length || !nearlyEqual(a.period, b.period, 0)) return false;
  if (!a.fractions.every((x, i) => nearlyEqual(x, b.fractions[i], 1))) return false;
  return a.midpoint.every((m, i) => {
    const scale = Math.max(Math.abs(m), Math.abs(b.midpoint[i]), a.amplitude[i], b.amplitude[i]);
    return nearlyEqual(m, b.midpoint[i], scale) && nearlyEqual(a.amplitude[i], b.amplitude[i], scale);
  });
}

/**
 * Whether two equal canonical periodic laws placed on the time axis are continuations of one periodic law (LH-R16.23): for every
 * nonzero-amplitude component, (b_a - b_b) + (u0_b - u0_a) T is a whole number of periods, compared in the local cycle coordinate
 * with the existing breakpoint convention. Phase representations differing by whole cycles are equivalent (LH-R16.17).
 */
export function periodicPlacementCompatible(a, b) {
  if (!canonicalLawsEqual(a, b) || a.begin === undefined || b.begin === undefined) return false;
  const T = a.period;
  return a.amplitude.every((A, i) => !(A > 0) || cyclePosition((a.begin - b.begin) + (b.phase[i] - a.phase[i]) * T, T).boundary);
}

function sameMapping(a, b) {
  if (!a || !b || a.kind !== b.kind || a.key !== b.key) return false;
  return a.kind === "numeric" ? nearlyEqual(a.factor, b.factor, 0) : a.sign === b.sign;
}

/** Interior breakpoints of a piecewise-linear law over (b, e), or undefined when the law is not piecewise linear or too long. */
function linearBreakpoints(s, b, e) {
  const law = s.law;
  switch (law.kind) {
    case "constant": case "linear": return [];
    case "constant_with_initial_ramp": return b + law.rampDuration < e ? [b + law.rampDuration] : [];
    case "tabulated":
      if (law.interpolation !== "previous" && law.interpolation !== "linear") return undefined;
      return s.points().map(([t]) => t).filter((t) => t > b && t < e);
    case "periodic": {
      if (law.type === "sinusoidal" && law.amplitude.some((A) => A > 0)) return undefined;
      const T = law.period;
      if ((e - b) / T > 256) return undefined;
      const us = waveformBreakpoints(law.type, law.shape).map((x) => x.u);
      const out = [];
      for (const phi of law.phase) {
        const offset = phi / TWO_PI;
        for (let k = -1; b + (k - offset) * T <= e + T; k += 1) for (const u of us) {
          const t = b + (k + u - offset) * T;
          if (t > b && t < e) out.push(t);
        }
      }
      return out;
    }
    default: return undefined;
  }
}

function isConstantLaw(law) {
  switch (law.kind) {
    case "constant": return true;
    case "linear": return law.rate.every((r) => r === 0);
    case "periodic": return law.amplitude.every((A) => A === 0);
    case "constant_with_initial_ramp": return law.rate.every((r) => r === 0) && law.initial.every((q, i) => q === law.constant[i]);
    default: return false;
  }
}

/**
 * Narrowly scoped analytical equivalence of the prescribed evolution of two resolved stages over their prescribed temporal domains
 * (LH-R16; LH-F26): "equivalent", "not_equivalent" or "undetermined". No general symbolic comparison is performed (LH-R16.29,
 * LH-R16.30); the original records and resolved stages are not modified (LH-R16.7). Supported relationships:
 * - two piecewise-linear laws (constant, linear, constant with initial ramp, tabulated with previous or linear interpolation, and the
 *   triangular, trapezoidal and rectangular waveforms, including degenerate constant forms) are compared exactly through their values
 *   on both sides of the union of their breakpoints and at the terminal coordinate under the ownership conventions (LH-R16.6,
 *   LH-R16.14, LH-R16.18, LH-R16.19): between consecutive breakpoints both laws are linear, so equal one-sided limits establish equality;
 * - two canonical periodic laws over at least one complete cycle are compared through their canonical form and placement (LH-R16.15,
 *   LH-R16.17, LH-R16.23);
 * - a nonzero-amplitude sinusoid is equivalent only to the same sinusoid: it is not piecewise linear over any positive interval.
 * Comparison is undetermined when a law, a boundary or comparability of the external quantity is not established (LH-R16.8, LH-R16.11,
 * LH-R16.20): missing parameters, reconstruction-limited or unresolved stages, event-dependent or unknown durations, incomparable
 * effective control (options.mappingOf), repeated sequences, tabulated values without interpolation, or unsupported forms. Failure to
 * establish equivalence is not proof of incompatibility (LH-R16.21).
 */
export function lawEquivalence(a, b, options = {}) {
  const U = "undetermined";
  if (!a || !b) return U;
  for (const s of [a, b]) {
    if (s.reconstructionLimited || s.representationConflict || s.unresolvedDomain || s.domainAmbiguous || s.eventDependent || !s.law) return U;
    if (s.type === "repeated_sequence" || s.begin === undefined || (s.end === undefined && !s.pointDomain)) return U;
  }
  if (options.mappingOf && !sameMapping(options.mappingOf(a), options.mappingOf(b))) return U;
  const C = (s) => (s.evaluate(s.begin, "right", { openEnded: true }) ?? []).length;
  if (C(a) === 0 || C(a) !== C(b)) return U;
  const endOf = (s) => (s.pointDomain ? s.begin : s.end);
  // Domains compared at the local scale of the shorter domain (LH-R17.4 to LH-R17.6); an unresolved comparison determines nothing.
  const span = minPositive(endOf(a) - a.begin, endOf(b) - b.begin);
  const domainRelations = [compareTemporal(a.begin, b.begin, span), compareTemporal(endOf(a), endOf(b), span)];
  if (domainRelations.includes("distinct")) return "not_equivalent";
  if (domainRelations.includes("unresolved")) return U;
  if (a.pointDomain || b.pointDomain) {
    if (!(a.pointDomain && b.pointDomain)) return "not_equivalent";
    const va = a.terminal(a.begin), vb = b.terminal(b.begin);
    if (!va || !vb) return U;
    return va.every((x, i) => nearlyEqual(x, vb[i], 0)) ? "equivalent" : "not_equivalent";
  }
  const ca = canonicalPeriodicLaw(a), cb = canonicalPeriodicLaw(b);
  const sinusoid = (s, c) => c && c.wave === "sinusoidal" && c.amplitude.some((A) => A > 0) && !isConstantLaw(s.law);
  const sa = sinusoid(a, ca), sb = sinusoid(b, cb);
  if (sa || sb) {
    if (!(sa && sb)) return "not_equivalent";
    return canonicalLawsEqual(ca, cb) && periodicPlacementCompatible(ca, cb) ? "equivalent" : "not_equivalent";
  }
  const b0 = a.begin, e0 = a.end;
  const ba = linearBreakpoints(a, a.begin, a.end), bb = linearBreakpoints(b, b.begin, b.end);
  if (ba && bb) {
    const times = [...new Set([b0, ...ba, ...bb, e0])].sort((x, y) => x - y);
    const values = [];
    for (let i = 0; i < times.length; i += 1) {
      const t = times[i];
      const pairs = [];
      if (i < times.length - 1) pairs.push([a.evaluate(t, "right", { openEnded: true }), b.evaluate(t, "right", { openEnded: true })]);
      if (i > 0) pairs.push([a.evaluate(t, "left", { openEnded: true }), b.evaluate(t, "left", { openEnded: true })]);
      if (i === times.length - 1) pairs.push([a.terminal(t), b.terminal(t)]);
      for (const [x, y] of pairs) { if (!x || !y) return U; values.push([x, y]); }
    }
    const scale = Math.max(0, ...values.flatMap(([x, y]) => [...x, ...y].map(Math.abs)));
    return values.every(([x, y]) => x.every((v, i) => nearlyEqual(v, y[i], scale))) ? "equivalent" : "not_equivalent";
  }
  if (ca && cb && e0 - b0 >= Math.max(ca.period, cb.period)) {
    return canonicalLawsEqual(ca, cb) && periodicPlacementCompatible(ca, cb) ? "equivalent" : "not_equivalent";
  }
  return U;
}

/**
 * Analytical direction of a known law immediately after its beginning (LH-II21 as corrected under LH-T08.3): a stage of
 * positive duration executes at least an initial interval, so this direction is established even when its extent is
 * unknown. 0 when the law is locally constant there.
 */
function initialDirection(s, law, comp) {
  switch (law.kind) {
    case "linear": return Math.sign(law.rate[comp]);
    case "constant_with_initial_ramp": return Math.sign(law.rate[comp]);
    case "periodic": {
      if (!(law.amplitude[comp] > 0)) return 0;
      const u = localPhase(0, law.period, law.phase[comp], waveformBreakpoints(law.type, law.shape).map((b) => b.u));
      switch (law.type) {
        case "sinusoidal": { const d = Math.sin(2 * Math.PI * u); return Math.abs(d) < 1e-12 ? (u < 0.5 ? 1 : -1) : Math.sign(d); }
        case "triangular": return u < law.shape.alpha ? 1 : -1;
        case "trapezoidal": { const { a, b, c } = law.shape; return u < a ? 1 : u < a + b ? 0 : u < a + b + c ? -1 : 0; }
        default: return 0;
      }
    }
    default: return 0;
  }
}

/**
 * Established form of the executed domain of a piece (LH-R11.28 to LH-R11.33): "constant", "piecewise_constant" (constant levels
 * separated by discrete changes), "continuous" (a nonconstant continuously varying interval of positive duration is
 * established), "point" (a zero-duration point domain) or undefined (not established). Determined analytically from the
 * prescribed law over the executed domain, never from the parametrization identifier alone or from graphical sampling.
 */
function pieceForm(s, law, b, e, comp) {
  const positive = e === undefined || b === undefined || e > b;
  if (!positive) return undefined;
  const nonzero = (x) => isNumber(x) && x !== 0;
  if (!law) {
    if (s.type === "linear" || s.type === "constant_with_initial_ramp") {
      const r = s.suppliedRates ? s.suppliedRates[comp] : undefined;
      return isNumber(r) ? (r !== 0 ? "continuous" : "constant") : undefined;
    }
    if (PERIODIC_PARAMETRIZATIONS.includes(s.type)) {
      const band = s.periodic && s.periodic.band;
      const amplitude = band && isNumber(band.max[comp]) && isNumber(band.min[comp]) ? (band.max[comp] - band.min[comp]) / 2
        : s.derived && isNumber([].concat(s.derived.amplitude ?? [])[comp]) ? [].concat(s.derived.amplitude)[comp] : undefined;
      if (amplitude === undefined) return undefined;
      if (amplitude === 0) return "constant";
      if (s.type === "sinusoidal" || s.type === "triangular") return "continuous";
      if (s.type === "rectangular") return "piecewise_constant";
      const T = s.periodic ? s.periodic.period : undefined;
      return (T > 0 && b !== undefined && e !== undefined && e - b >= T) || (s.periodic && s.periodic.cycles >= 1) ? "continuous" : undefined;
    }
    return undefined;
  }
  switch (law.kind) {
    case "constant": return "constant";
    case "linear": return nonzero(law.rate[comp]) ? "continuous" : "constant";
    case "constant_with_initial_ramp": return nonzero(law.rate[comp]) && law.rampDuration > 0 ? "continuous" : "constant";
    case "periodic": {
      if (!(law.amplitude[comp] > 0)) return "constant";
      if (law.type === "sinusoidal" || law.type === "triangular") return "continuous";
      if (law.type === "rectangular") return "piecewise_constant";
      // Trapezoidal: continuous when the executed phase interval contains part of the rise or the fall.
      const { a, b: dwell, c } = law.shape;
      const T = law.period;
      if (b === undefined) return undefined;
      if (e === undefined) return initialDirection(s, law, comp) ? "continuous" : undefined;
      if (e - b >= T) return "continuous";
      const u0 = localPhase(0, T, law.phase[comp], waveformBreakpoints(law.type, law.shape).map((x) => x.u));
      const u1 = u0 + (e - b) / T;
      const ramps = [[0, a], [a + dwell, a + dwell + c]].flatMap(([x, y]) => [[x, y], [x + 1, y + 1]]);
      return ramps.some(([x, y]) => Math.min(y, u1) - Math.max(x, u0) > BREAKPOINT_TOLERANCE) ? "continuous" : "piecewise_constant";
    }
    default: return undefined;
  }
}

function stagePiece(s, mapping, b, e, comp, law = s.law) {
  const unknown = { unknown: true };
  if (!mapping || s.representationConflict || s.reconstructionLimited) return unknown;
  // Unplaced stages keep the chronology of the array order: their established values and directions are
  // evidence, but they never establish complete coverage.
  const placed = b !== undefined;
  const piece = { mapping, begin: b, end: e, points: [], directions: [], changed: false, complete: placed, form: law && law.kind === "tabulated" ? undefined : pieceForm(s, law, b, e, comp) };
  // Local scales of the piece boundaries (LH-R17.4 to LH-R17.8): those of the stage, never more than the extent of the piece.
  const extent = placed && e !== undefined && e > b ? e - b : 0;
  piece.beginScale = minPositive(initialScale(s), extent) || extent;
  piece.endScale = minPositive(terminalScale(s), extent) || extent;
  piece.beginUncertainty = b === s.begin ? coordinateUncertainty(s, "begin") : 0;
  piece.endUncertainty = e === s.end ? coordinateUncertainty(s, "end") : 0;
  const at = (t, side) => { const v = s.evaluate(t, side, { openEnded: true }); return v ? v[comp] : undefined; };
  const nonconstantEverywhere = s.type === "sinusoidal" || s.type === "triangular";
  if (!law) {
    piece.complete = false;
    const rates = s.suppliedRates;
    if ((s.type === "linear" || s.type === "constant_with_initial_ramp") && rates && isNumber(rates[comp])) {
      piece.directions.push(Math.sign(rates[comp]));
      if (s.type === "linear") piece.complete = placed;
      return piece;
    }
    const band = s.periodic && s.periodic.band;
    const amplitude = band && isNumber(band.max[comp]) && isNumber(band.min[comp]) ? (band.max[comp] - band.min[comp]) / 2 : s.derived && isNumber([].concat(s.derived.amplitude ?? [])[comp]) ? [].concat(s.derived.amplitude)[comp] : undefined;
    if (amplitude !== undefined) {
      if (amplitude === 0) { piece.complete = placed && e !== undefined; return piece; } // zero amplitude: no change
      // A sinusoidal or triangular waveform with positive amplitude changes over every positive interval; a
      // complete period contains both directions. Shorter or unknown extents establish no direction.
      if (nonconstantEverywhere) piece.changed = true;
      const T = s.periodic ? s.periodic.period : undefined;
      const N = s.periodic ? s.periodic.cycles : undefined;
      if ((T > 0 && placed && e !== undefined && e - b >= T) || N >= 1) { piece.directions.push(1, -1); piece.changed = true; }
      return piece;
    }
    return unknown;
  }
  if (!placed) {
    switch (law.kind) {
      case "constant": piece.points = [[NaN, law.value[comp]]]; return piece;
      case "linear": piece.points = [[NaN, law.initial[comp]]]; piece.directions.push(Math.sign(law.rate[comp])); return piece;
      case "constant_with_initial_ramp": piece.points = [[NaN, law.initial[comp]], [NaN, law.constant[comp]]]; return piece;
      case "periodic":
        if (law.amplitude[comp] > 0 && nonconstantEverywhere) piece.changed = true;
        if (law.amplitude[comp] > 0 && s.periodic && s.periodic.cycles >= 1) piece.directions.push(1, -1);
        return piece;
      default: return unknown;
    }
  }
  switch (law.kind) {
    case "constant": piece.points = e !== undefined ? [[b, law.value[comp]], [e, law.value[comp]]] : [[b, law.value[comp]]]; return piece;
    case "linear":
      piece.points = [[b, law.initial[comp]]];
      if (e !== undefined) piece.points.push([e, law.initial[comp] + law.rate[comp] * (e - b)]);
      else piece.directions.push(Math.sign(law.rate[comp]));
      return piece;
    case "constant_with_initial_ramp": {
      const tr = b + law.rampDuration;
      if (e === undefined) { piece.points = [[b, law.initial[comp]]]; piece.directions.push(Math.sign(law.rate[comp])); piece.complete = false; return piece; }
      piece.points = [[b, law.initial[comp]], [Math.min(tr, e), e < tr ? law.initial[comp] + law.rate[comp] * (e - b) : law.constant[comp]]];
      if (e > tr) piece.points.push([e, law.constant[comp]]);
      return piece;
    }
    case "periodic": {
      if (e === undefined) {
        // Unknown extent: the initial value and the initial direction of the law are established (LH-II21).
        piece.points = [[b, at(b, "right")]].filter(([, v]) => isNumber(v));
        if (law.amplitude[comp] > 0 && nonconstantEverywhere) piece.changed = true;
        const d = initialDirection(s, law, comp);
        if (d) piece.directions.push(d);
        piece.complete = false;
        return piece;
      }
      const T = law.period;
      if (law.amplitude[comp] === 0) { piece.points = [[b, law.midpoint[comp]], [e, law.midpoint[comp]]]; return piece; }
      const turning = { sinusoidal: [0, 0.5], triangular: [0, law.shape.alpha], rectangular: [0, law.shape.duty],
        trapezoidal: [0, law.shape.a, law.shape.a + law.shape.b, law.shape.a + law.shape.b + law.shape.c] }[law.type];
      const offset = law.phase[comp] / (2 * Math.PI);
      const times = [];
      for (let k = Math.floor(offset) - 1; times.length < 8; k += 1) {
        for (const u of turning) {
          // Turning points are located in the local coordinate of the stage and compared at the scale of the period (LH-R17, LH-F30),
          // never relative to the absolute time.
          const r = (k + u - offset) * T;
          const t = b + r;
          if (r > 0 && r < e - b && temporallyDistinct(r, 0, T) && temporallyDistinct(r, e - b, T)) times.push(t);
        }
        if (b + (k - offset) * T > e) break;
      }
      times.sort((x, y) => x - y);
      piece.points.push([b, at(b, "right")]);
      for (const t of times.slice(0, 8)) { piece.points.push([t, at(t, "left")]); piece.points.push([t, at(t, "right")]); }
      piece.points.push([e, at(e, "left")]);
      piece.points = piece.points.filter(([, v]) => isNumber(v));
      return piece;
    }
    case "tabulated": {
      // Executed tabulated domain [first, end]: supplied values at the coordinates before end, the left limit at end
      // (the value approached, under interpolation), and the terminal observation at end, which governs only when no
      // incoming stage, constituent or repetition begins there (LH-R05).
      const rows = s.points();
      const first = rows[0][0];
      const end = e !== undefined ? Math.min(e, rows[rows.length - 1][0]) : rows[rows.length - 1][0];
      piece.begin = first;
      piece.end = end;
      if (end > first) { piece.beginScale = minPositive(piece.beginScale, end - first) || end - first; piece.endScale = minPositive(piece.endScale, end - first) || end - first; }
      piece.points = rows.filter(([t]) => t < end).map(([t, v]) => [t, v[comp]]);
      if (end > first) { const left = at(end, "left"); if (isNumber(left)) piece.points.push([end, left]); }
      const terminal = s.terminal(end);
      if (terminal && isNumber(terminal[comp])) piece.terminalObservation = [end, terminal[comp]];
      piece.complete = law.interpolation !== undefined && end > first;
      if (s.pointDomain) {
        // A point domain (LH-R10.1 to LH-R10.3): zero duration, no sustained value; it covers its own coordinate only.
        piece.form = "point";
        piece.complete = true;
      } else if (end > first) {
        const levels = piece.points.map(([, v]) => v);
        const varies = levels.some((v, i) => i > 0 && !nearlyEqual(v, levels[i - 1], 0));
        piece.form = law.interpolation === "previous" ? "piecewise_constant" : law.interpolation === "linear" ? (varies ? "continuous" : "constant") : undefined;
      }
      return piece;
    }
    default: return unknown;
  }
}

/**
 * Evidence pieces of a repeated sequence over its executed domain (LH-R04, LH-R05). All complete repetitions are
 * translations of the reference sequence, so the first two repetitions and the final (complete or fractional)
 * repetition give every value pattern, internal repetition transition and terminal behaviour; they are placed as
 * consecutive repetitions. A partial final repetition executes only the corresponding initial fraction of the reference
 * sequence. At internal repetition boundaries the incoming repetition governs; at the terminal boundary the final
 * executed constituent's convention applies (including a single-point constituent at the closed reference end of a
 * complete final repetition). With an unknown extent only the initial evidence of the first constituent is established.
 */
function sequencePieces(s, mappingOf, comp) {
  if (!s.law || s.begin === undefined) return [{ unknown: true }];
  const T = s.law.period;
  const tb = s.begin;
  if (s.end === undefined) {
    const c = s.constituents[0];
    if (!c || c.begin === undefined || !nearlyEqual(c.begin, tb, T)) return [{ unknown: true }];
    return [stagePiece(c, mappingOf(c), c.begin, undefined, comp), { unknown: true }];
  }
  const total = (s.end - tb) / T;
  const started = Math.max(1, Math.ceil(total - BREAKPOINT_TOLERANCE));
  const finalFraction = Math.min(1, total - (started - 1));
  const shown = Math.min(started, 3);
  const pieces = [];
  for (let k = 0; k < shown; k += 1) {
    const final = k === shown - 1;
    const fraction = final ? finalFraction : 1;
    const closed = final && nearlyEqual(fraction, 1, 0);
    const limit = closed ? tb + T : tb + fraction * T;
    let cursor = tb;
    for (const c of s.constituents) {
      if (c.begin === undefined) { pieces.push({ unknown: true }); continue; }
      const point = c.pointDomain && nearlyEqual(c.begin - tb, limit - tb, T);
      // Executed constituents: those beginning before the truncation, and a single-point constituent located exactly at the
      // truncation, at the closed end of a complete repetition or at the terminal coordinate of a fractional final repetition
      // (it governs only at the terminal boundary; the incoming repetition governs internally). A constituent of positive
      // duration beginning at the truncation is not activated (LH-R09.4, LH-R09.8).
      if (!(c.begin < limit && !nearlyEqual(c.begin - tb, limit - tb, T)) && !point) continue;
      if (c.begin > cursor && !nearlyEqual(c.begin - tb, cursor - tb, T)) pieces.push({ unknown: true });
      const end = c.end === undefined ? undefined : Math.min(c.end, limit);
      const piece = stagePiece(c, mappingOf(c), c.begin, end, comp);
      if (!piece.unknown) {
        // Translation to repetition k in the local coordinate of the reference cycle, so that coincident local coordinates of
        // successive repetitions remain coincident at large absolute times (LH-R17.9, LH-R17.10).
        const shift = (x) => (k === 0 ? x : tb + ((x - tb) + k * T));
        piece.begin = shift(piece.begin);
        if (piece.end !== undefined) piece.end = shift(Math.min(piece.end, limit));
        piece.points = piece.points.map(([t, v]) => [shift(t), v]);
        if (piece.terminalObservation) {
          piece.terminalObservation = [shift(piece.terminalObservation[0]), piece.terminalObservation[1]];
          // The incoming repetition governs an internal repetition boundary, even where no constituent covers it.
          if (!final && nearlyEqual(piece.terminalObservation[0], tb + (k + 1) * T, T)) piece.excludeTerminal = true;
        }
      }
      pieces.push(piece);
      cursor = end ?? cursor;
    }
    if (cursor < limit && !nearlyEqual(cursor - tb, limit - tb, T)) pieces.push({ unknown: true });
  }
  return pieces;
}

// --------------------------------------------------------------------------------- sampling

/**
 * Display samples of a resolved stage over [tMin, tMax], for visualization only; the original values
 * are never modified. Returns { segments, points, openMarkers, band, openEnded, cycles, note, parts }:
 * - segments: polylines [[t, components], ...] that never cross a discontinuity or gap;
 * - points: discrete tabulated values (no interpolation unless specified);
 * - openMarkers: excluded endpoints at discontinuities, and supplied observations that do not govern the
 *   assembled history at an internal repetition boundary;
 * - band: {t0, t1, min, max} when only the range is established or the cycles are too many to draw;
 * - openEnded: the stage duration is not established (event-dependent or unknown end);
 * - parts: the same samples grouped by effective temporal quantity ({ temporal, constituent, segments,
 *   points, openMarkers, band }), so that a repeated sequence whose constituents change control is never
 *   drawn as one curve (LH-R08).
 * Conservative visualization (LH-R07a): a stage with termination criteria or without an established end
 * shows only its initial value, when established; no stage time or value is invented.
 */
export function sampleStage(resolved, options = {}) {
  const out = sampleStageCore(resolved, options);
  if (!out.parts) out.parts = [{ temporal: resolved.temporal, segments: out.segments, points: out.points, openMarkers: out.openMarkers, band: out.band }];
  return out;
}

function sampleStageCore(resolved, options = {}) {
  const maxCycles = options.maxCycles ?? 200;
  const perCycle = options.pointsPerCycle ?? 48;
  const maxPoints = options.maxPoints ?? 4000;
  const out = { segments: [], points: [], openMarkers: [], band: undefined, openEnded: false, cycles: undefined, note: undefined };
  const begin = resolved.begin;
  if (begin === undefined) { out.note = "Stage not placed on the time axis: beginning time unknown."; return out; }
  if (resolved.domainAmbiguous || resolved.reconstructionLimited) {
    out.note = "Redundant reported parameters disagree; the stage is not numerically reconstructed and no value is selected.";
    return out;
  }
  let end = resolved.end;
  if (resolved.eventDependent || end === undefined) {
    out.openEnded = true;
    const initial = resolved.evaluate(begin, "right", { openEnded: true });
    if (initial && (options.tMin === undefined || begin >= options.tMin) && (options.tMax === undefined || begin <= options.tMax)) out.points.push([begin, initial]);
    out.note = resolved.law
      ? "The prescribed law is available, but the actual stage duration is not established; only the initial value is shown."
      : "The actual stage duration is not established.";
    if (!initial) out.note += " The initial value is not established.";
    return out;
  }
  const openEnd = false;
  const t0 = Math.max(begin, options.tMin ?? begin);
  const t1 = end === undefined ? t0 : Math.min(end, options.tMax ?? end);
  const law = resolved.law;
  const ev = (t, side) => resolved.evaluate(t, side, { openEnded: openEnd });
  if (!law) {
    if (resolved.periodic && resolved.periodic.band) {
      out.band = { t0, t1, min: resolved.periodic.band.min, max: resolved.periodic.band.max };
      out.note = "Waveform position not established (phase or shape missing): only the range is shown.";
    } else out.note = "Insufficient information to evaluate the stage.";
    return out;
  }
  switch (law.kind) {
    case "constant": case "linear": {
      const a = ev(t0, "right"); const b = t1 > t0 ? ev(t1, "left") : undefined;
      if (a && b) out.segments.push([[t0, a], [t1, b]]); else if (a) out.points.push([t0, a]);
      return out;
    }
    case "constant_with_initial_ramp": {
      const tr = begin + law.rampDuration;
      const pts = [t0, Math.min(Math.max(tr, t0), t1), t1].filter((t, i, arr) => i === 0 || t > arr[i - 1]);
      const seg = pts.map((t, i) => [t, ev(t, i === pts.length - 1 && i > 0 ? "left" : "right")]).filter((x) => x[1]);
      if (seg.length > 1) out.segments.push(seg); else if (seg.length) out.points.push(seg[0]);
      return out;
    }
    case "periodic": {
      const T = law.period;
      const cycles = (t1 - t0) / T;
      out.cycles = cycles;
      if (cycles > maxCycles) {
        const min = law.midpoint.map((m, i) => m - law.amplitude[i]);
        const max = law.midpoint.map((m, i) => m + law.amplitude[i]);
        out.band = { t0, t1, min, max };
        out.note = `${Math.round(cycles * 100) / 100} cycles in view: drawn as their envelope; zoom in to resolve individual cycles.`;
        return out;
      }
      const shape = law.shape;
      const breaks = waveformBreakpoints(law.type, shape);
      const ts = new Set([t0, t1]);
      // Breakpoint times of the first component's phase (all components share period and shape).
      const offset = law.phase[0] / (2 * Math.PI);
      const kStart = Math.floor((t0 - begin) / T + offset) - 1;
      const kEnd = Math.ceil((t1 - begin) / T + offset) + 1;
      const jumps = [];
      for (let k = kStart; k <= kEnd; k += 1) {
        for (const bp of breaks) {
          const t = begin + (k + bp.u - offset) * T;
          if (t > t0 && t < t1) { ts.add(t); if (bp.jump) jumps.push(t); }
        }
        if (law.type === "sinusoidal" || law.components > 1 || law.phase.some((f) => f !== law.phase[0])) {
          for (let j = 1; j < perCycle; j += 1) {
            const t = begin + (k + j / perCycle - offset) * T;
            if (t > t0 && t < t1) ts.add(t);
          }
        }
      }
      // Component-specific phases: add their breakpoints too.
      if (law.phase.some((f) => f !== law.phase[0])) {
        law.phase.forEach((ph) => {
          const off = ph / (2 * Math.PI);
          for (let k = kStart; k <= kEnd; k += 1) for (const bp of breaks) {
            const t = begin + (k + bp.u - off) * T;
            if (t > t0 && t < t1) { ts.add(t); if (bp.jump) jumps.push(t); }
          }
        });
      }
      const times = [...ts].sort((a, b) => a - b);
      const jumpSet = new Set(jumps);
      let seg = [];
      times.forEach((t, idx) => {
        if (jumpSet.has(t)) {
          const left = ev(t, "left");
          if (left) seg.push([t, left]);
          if (seg.length) out.segments.push(seg);
          if (left) out.openMarkers.push([t, left]);
          seg = [];
        }
        const v = ev(t, idx === times.length - 1 && idx > 0 ? "left" : "right");
        if (v) seg.push([t, v]);
      });
      if (seg.length) out.segments.push(seg);
      return out;
    }
    case "tabulated": {
      const rows = resolved.points();
      const visible = rows.filter(([t]) => t >= t0 && t <= t1);
      const decimated = visible.length > maxPoints ? decimate(visible, maxPoints) : visible;
      if (law.interpolation === undefined) { out.points = decimated; return out; }
      if (law.interpolation === "linear") { out.segments.push(decimated); out.points = visible.length <= 200 ? visible : []; return out; }
      // previous: right-continuous steps with open markers at each jump.
      let seg = [];
      for (let i = 0; i < decimated.length; i += 1) {
        const [t, v] = decimated[i];
        if (i > 0) {
          const prev = decimated[i - 1][1];
          seg.push([t, prev]);
          out.segments.push(seg);
          if (prev.some((x, k) => x !== v[k])) out.openMarkers.push([t, prev]);
          seg = [];
        }
        seg.push([t, v]);
      }
      if (seg.length) out.segments.push(seg);
      return out;
    }
    case "repeated_sequence": {
      const T = law.period;
      const cycles = (t1 - t0) / T;
      out.cycles = cycles;
      const constituents = resolved.constituents;
      // One part per effective temporal quantity of the constituents (LH-R08).
      const parts = [];
      const partOf = (c, i) => {
        let part = parts.find((x) => comparable(x.temporal, c.temporal) || (!x.temporal && !c.temporal));
        if (!part) { part = { temporal: c.temporal, constituents: [], segments: [], points: [], openMarkers: [], band: undefined }; parts.push(part); }
        part.constituents.push(i);
        return part;
      };
      const partIndex = constituents.map((c, i) => partOf(c, i));
      out.parts = parts;
      if (cycles > maxCycles) {
        constituents.forEach((c, i) => {
          const s = sampleStage(c, { maxCycles, pointsPerCycle: 8 });
          const part = partIndex[i];
          for (const segment of [...s.segments, s.points]) for (const [, v] of segment) {
            part.band = part.band ? { t0, t1, min: part.band.min.map((m, k) => Math.min(m, v[k])), max: part.band.max.map((m, k) => Math.max(m, v[k])) } : { t0, t1, min: v.slice(), max: v.slice() };
          }
        });
        const bands = parts.map((x) => x.band).filter(Boolean);
        if (bands.length === 1) out.band = bands[0];
        out.note = `${Math.round(cycles * 100) / 100} repetitions in view: drawn as their envelope; zoom in to resolve individual repetitions.`;
        return out;
      }
      const kStart = Math.max(0, Math.floor((t0 - begin) / T));
      const kEnd = Math.ceil((t1 - begin) / T);
      const reference = constituents.map((c) => sampleStage(c, { maxCycles, pointsPerCycle: perCycle }));
      const internal = (t) => t > begin && t < end && cyclePosition(t - begin, T).boundary;
      const governs = (t, v) => { const g = ev(t, "right"); return g && g.every((x, k) => nearlyEqual(x, v[k], 0)); };
      for (let k = kStart; k <= kEnd; k += 1) {
        const shift = k * T;
        // The terminal boundary never starts an additional repetition (LH-R05).
        // Computational equivalence is assessed in the local coordinate of the final repetition (LH-R15.10, LH-R15.16).
        if (end !== undefined && k > 0 && (begin + shift > end || terminalEquivalent(resolved, begin + shift))) break;
        const clip = (pts) => pts.map(([t, v]) => [t + shift, v]).filter(([t]) => t >= t0 - 1e-12 && t <= t1 + 1e-12 && t <= end);
        reference.forEach((s, i) => {
          const part = partIndex[i];
          for (const sg of s.segments) {
            // Clipped at the end of the executed history: a segment truncated by a fractional final repetition ends
            // with its left limit at the terminal time (LH-R05, LH-F16), as the evaluator gives.
            const shifted = clipSegment(sg.map(([t, v]) => [t + shift, v]), t0, Math.min(t1, end ?? Infinity), (t) => ev(t, "right"), (t) => ev(t, "left"));
            if (!shifted.length) continue;
            // A supplied observation at an internal repetition boundary that does not govern the assembled
            // history (the incoming repetition does) is shown as an excluded endpoint (LH-R05).
            if (shifted.length === 1 && !governs(shifted[0][0], shifted[0][1])) {
              // At the terminal time, a zero-length piece of a constituent that is not executed is not drawn.
              if (internal(shifted[0][0])) part.openMarkers.push(shifted[0]);
              continue;
            }
            part.segments.push(shifted);
          }
          // A supplied point that does not govern the assembled stage, at an internal repetition boundary or at an
          // internal constituent boundary where the incoming constituent governs, is an excluded endpoint (LH-R05).
          for (const pt of clip(s.points)) (!governs(pt[0], pt[1]) ? part.openMarkers : part.points).push(pt);
          // An excluded endpoint of a constituent at an internal repetition boundary is not excluded from the
          // assembled history when the incoming repetition governs with the same value (LH-R05).
          part.openMarkers.push(...clip(s.openMarkers).filter((pt) => !(internal(pt[0]) && governs(pt[0], pt[1]))));
        });
      }
      for (const part of parts) { out.segments.push(...part.segments); out.points.push(...part.points); out.openMarkers.push(...part.openMarkers); }
      return out;
    }
    default: return out;
  }
}

function clipSegment(seg, t0, t1, evRight, evLeft) {
  const inside = seg.filter(([t]) => t >= t0 && t <= t1);
  if (!inside.length) {
    if (seg.length > 1 && seg[0][0] < t0 && seg[seg.length - 1][0] > t1) {
      const a = evRight(t0), b = evLeft(t1);
      return a && b ? [[t0, a], [t1, b]] : [];
    }
    return [];
  }
  if (seg[0][0] < t0 && inside[0][0] > t0) { const v = evRight(t0); if (v) inside.unshift([t0, v]); }
  if (seg[seg.length - 1][0] > t1 && inside[inside.length - 1][0] < t1) { const v = evLeft(t1); if (v) inside.push([t1, v]); }
  return inside;
}

/** Min-max decimation for display: keeps extrema per bucket; the source rows are unchanged. */
export function decimate(points, maxPoints) {
  if (points.length <= maxPoints) return points.slice();
  const buckets = Math.max(1, Math.floor(maxPoints / 2));
  const size = points.length / buckets;
  const out = [];
  for (let b = 0; b < buckets; b += 1) {
    const slice = points.slice(Math.floor(b * size), Math.floor((b + 1) * size));
    if (!slice.length) continue;
    let lo = slice[0], hi = slice[0];
    for (const pt of slice) { if (pt[1][0] < lo[1][0]) lo = pt; if (pt[1][0] > hi[1][0]) hi = pt; }
    if (lo === hi) out.push(lo); else if (lo[0] < hi[0]) out.push(lo, hi); else out.push(hi, lo);
  }
  return out;
}
