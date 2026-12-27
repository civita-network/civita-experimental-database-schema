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

export const LIBRARY_VERSION = "1.0.0";
export const RELATIVE_TOLERANCE = 1e-9;
/** Snapping width for phase-cycle coordinates at waveform breakpoints (dimensionless). */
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
  return resolved;
}

/** A stage whose redundant parameters disagree is not numerically reconstructed (LH-R03): no law, no derived values. */
function limitReconstruction(resolved) {
  resolved.law = undefined;
  resolved.derived = {};
  resolved.evaluate = () => undefined;
  resolved.limitation = "Redundant reported parameters disagree; the stage is not numerically reconstructed and no value is selected.";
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
    if (resolved.begin !== undefined && resolved.end === undefined) { resolved.end = resolved.begin + known.D; resolved.endDerived = true; }
    else if (resolved.end !== undefined && resolved.begin === undefined) { resolved.begin = resolved.end - known.D; resolved.beginDerived = true; }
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

function snap(x, targets) {
  for (const target of targets) if (Math.abs(x - target) <= BREAKPOINT_TOLERANCE * Math.max(1, Math.abs(target))) return target;
  return x;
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
    if (resolved.begin !== undefined && resolved.end === undefined) { resolved.end = resolved.begin + known.D; resolved.endDerived = true; }
    else if (resolved.end !== undefined && resolved.begin === undefined) { resolved.begin = resolved.end - known.D; resolved.beginDerived = true; }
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
    return qm.map((m, i) => {
      let xi = (t - resolved.begin) / T + phase[i] / (2 * Math.PI);
      xi = snap(xi, [Math.round(xi)]);
      let u = xi - Math.floor(xi);
      u = snap(u, [...breakpoints, 1]);
      if (u === 1) u = 0;
      return m + A[i] * waveform(type, shape, u, s);
    });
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
  if (b !== undefined && !nearlyEqual(b, first, 0)) endpoint.push({ ...discrepancy("begin_time = first tabulated time", ["begin_time", "first_time"], { begin_time: b, first_time: first }, b - first, maxAbs(b, first)), path: "begin_time" });
  if (e !== undefined && !nearlyEqual(e, last, 0)) endpoint.push({ ...discrepancy("end_time = last tabulated time", ["end_time", "last_time"], { end_time: e, last_time: last }, e - last, maxAbs(e, last)), path: "end_time" });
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
    // Ownership spans the hull of both candidate domains; no value is evaluated there.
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
  const constituents = sequence.map((c, i) => {
    const components = Array.isArray(options.constituentComponents) ? options.constituentComponents[i] : options.components;
    return resolveStage(c, { path: `${path}/parameters/sequence/${i}`, components });
  });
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
    else if (!nearlyEqual(resolved.begin, firstBegin, 0)) {
      beginMismatch.push(discrepancy("begin_time = first constituent begin_time (complete reference extent)", ["begin_time", "first_constituent_begin_time"],
        { begin_time: resolved.begin, first_constituent_begin_time: firstBegin }, resolved.begin - firstBegin, maxAbs(resolved.begin, firstBegin)));
    }
  }
  if (complete && firstBegin !== undefined && lastEnd !== undefined) known.X = lastEnd - firstBegin;
  // Intrinsic duration only from explicitly supplied stage times; event-dependent termination never
  // establishes a prescribed period (LH-R04).
  if (resolved.begin !== undefined && resolved.end !== undefined && !resolved.endDerived && !resolved.beginDerived) known.D = resolved.end - resolved.begin;
  if (resolved.begin !== undefined && resolved.end !== undefined && !(resolved.end > resolved.begin)) {
    resolved.issues.push(issue("error", "stage_duration_nonpositive", `${path}/end_time`, "end_time must exceed begin_time."));
  }
  if (known.X !== undefined && !(known.X > 0)) {
    resolved.issues.push(issue("error", "sequence_reference_extent_nonpositive", `${path}/parameters/reference_extent_complete`,
      "A complete reference extent requires the last constituent end_time to exceed the first constituent begin_time."));
    delete known.X;
  }
  const eqs = [
    { id: "frequency * period = 1", vars: ["f", "T"], solve: { f: (k) => 1 / k.T, T: (k) => 1 / k.f }, residual: (k) => [k.f * k.T, 1, 1] },
    { id: "end_time - begin_time = number_of_cycles * period", vars: ["D", "N", "T"],
      solve: { D: (k) => k.N * k.T, N: (k) => k.D / k.T, T: (k) => k.D / k.N }, residual: (k) => [k.D, k.N * k.T, sum(k.D, k.N * k.T)] },
    { id: "period = last constituent end_time - first constituent begin_time (complete reference extent)", vars: ["X", "T"],
      solve: { T: (k) => k.X, X: () => undefined }, residual: (k) => [k.T, k.X, sum(k.T, k.X)] },
  ];
  const supplied = new Set(Object.keys(known));
  const { derived, violations } = propagate(known, eqs);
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
  if (known.D > 0 && !supplied.has("D") && resolved.begin !== undefined && resolved.end === undefined) { resolved.end = resolved.begin + known.D; resolved.endDerived = true; }
  resolved.derived = exportDerived(known, derived, 1, { T: "period", f: "frequency", N: "number_of_cycles", D: "duration" });
  const T = known.T;
  const tb = resolved.begin;
  resolved.period = T;
  resolved.cycles = known.N;
  // Constituent ordering, overlap and containment within the reference domain [t_b, t_b + T].
  let previous;
  constituents.forEach((c, i) => {
    const cPath = `${path}/parameters/sequence/${i}`;
    if (tb !== undefined && c.begin !== undefined && c.begin < tb && !nearlyEqual(c.begin, tb, 0)) {
      resolved.issues.push(issue("error", "sequence_constituent_outside_reference", `${cPath}/begin_time`,
        "Constituent domains must lie within the reference sequence domain."));
    }
    if (tb !== undefined && T !== undefined && c.end !== undefined && c.end > tb + T && !nearlyEqual(c.end, tb + T, T)) {
      resolved.issues.push(issue("error", "sequence_constituent_outside_reference", `${cPath}/end_time`,
        "Constituent domains must lie within the reference sequence domain [begin_time, begin_time + period]."));
    }
    if (previous && c.begin !== undefined) {
      if (previous.begin !== undefined && c.begin < previous.begin) {
        resolved.issues.push(issue("error", "sequence_order_violated", `${cPath}/begin_time`, "Constituents must be in chronological order."));
      } else if (previous.end !== undefined && c.begin < previous.end && !nearlyEqual(c.begin, previous.end, previous.end)) {
        resolved.issues.push(issue("error", "sequence_constituent_overlap", `${cPath}/begin_time`, "Known constituent interiors must not overlap."));
      }
    }
    if (c.begin !== undefined || c.end !== undefined) previous = c;
  });
  const lawKnown = T > 0 && tb !== undefined && constituents.length > 0;
  resolved.law = lawKnown ? { kind: "repeated_sequence", period: T, cycles: known.N } : undefined;
  // Reference coordinate of t: repetition k and tau in [t_b, t_b + T); x snapped at repetition boundaries.
  const reference = (t) => {
    let x = (t - tb) / T;
    x = snap(x, [Math.round(x)]);
    const k = Math.floor(x);
    return { x, k, tau: tb + (x - k) * T, boundary: x === k };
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
      const tauEnd = r.boundary ? tb + T : r.tau;
      return finalExecuted(constituents, tauEnd);
    }
    if (side === "left") {
      const tau = r.boundary ? tb + T : r.tau;
      return locateStage(constituents, tau, "left");
    }
    return locateStage(constituents, r.boundary ? tb : r.tau, "right");
  };
  resolved.evaluate = (t, side = "right", opts = {}) => {
    const located = resolved.locateDetailed(t, side, opts);
    return located ? located.value : undefined;
  };
  resolved.terminal = (t) => {
    if (!lawKnown || !isNumber(t) || t <= tb) return undefined;
    const r = reference(t);
    const located = finalExecuted(constituents, r.boundary ? tb + T : r.tau);
    return located ? located.value : undefined;
  };
}

/**
 * Terminal convention of a repeated sequence ending at reference time tauEnd (LH-R05): the final executed
 * constituent is the last constituent that began before tauEnd. At its own end it applies its terminal
 * convention (the final supplied value of a tabulated constituent); truncated within its domain it gives
 * the supplied value at a tabulated coordinate and otherwise its left limit. Within an undocumented
 * interval the value is unspecified.
 */
function finalExecuted(constituents, tauEnd) {
  for (let i = constituents.length - 1; i >= 0; i -= 1) {
    const c = constituents[i];
    if (c.begin === undefined || !(c.begin < tauEnd)) continue;
    if (c.end !== undefined && c.end < tauEnd && !nearlyEqual(c.end, tauEnd, 0)) return undefined; // undocumented interval
    if (c.end === undefined) return { index: i, value: undefined };
    return { index: i, value: c.terminal(c.end !== undefined && nearlyEqual(c.end, tauEnd, 0) ? c.end : tauEnd) };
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
  for (let i = resolvedStages.length - 1; i >= 0; i -= 1) {
    const s = resolvedStages[i];
    if (s.begin === undefined) continue;
    if (side === "left" ? !(s.begin < t) : s.begin > t) continue;
    const extent = evaluationExtent(s, options);
    const openEnded = Boolean(extent.openEnded);
    let value;
    let detail;
    if (side === "left") {
      if (extent.point || (extent.end !== undefined && t > extent.end)) return undefined;
      detail = s.locateDetailed ? s.locateDetailed(t, "left", { openEnded: true }) : undefined;
      value = detail ? detail.value : s.evaluate(t, "left", { openEnded: true });
    } else if (extent.point) {
      if (t !== extent.begin) return undefined;
      detail = s.locateDetailed ? s.locateDetailed(t, "right", { openEnded: true }) : undefined;
      value = detail ? detail.value : s.evaluate(t, "right", { openEnded: true });
    } else {
      if (extent.end !== undefined && t > extent.end) return undefined;
      if (extent.end !== undefined && t === extent.end && t > extent.begin) {
        value = s.terminal(t);
        detail = s.locateDetailed ? s.locateDetailed(t, "right", { openEnded: true }) : undefined;
      } else {
        detail = s.locateDetailed ? s.locateDetailed(t, "right", { openEnded: true }) : undefined;
        value = detail ? detail.value : s.evaluate(t, "right", { openEnded: true });
      }
    }
    const result = { index: i, value, openEnded: openEnded && t > s.begin };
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
  const stages = effective.map((entry) => resolveStage(entry.stage, optionsOf(entry)));
  // Explicit adjacency (LH-R06): a transition establishes one missing shared boundary from the other, never
  // across event-dependent termination and never from an ambiguous domain. The stage is then resolved with
  // the established boundary, which is reported as derived.
  for (let k = 1; k < stages.length; k += 1) {
    if (effective[k].stage.transition === undefined) continue;
    const prev = stages[k - 1];
    const s = stages[k];
    if (s.begin === undefined && prev.end !== undefined && !prev.eventDependent && !prev.domainAmbiguous && !prev.reconstructionLimited) {
      const again = resolveStage({ ...effective[k].stage, begin_time: prev.end }, optionsOf(effective[k]));
      again.beginDerived = true;
      again.adjacencyDerived = true;
      stages[k] = again;
    } else if (prev.end === undefined && s.begin !== undefined && !prev.eventDependent && prev.begin !== undefined && s.begin > prev.begin) {
      const again = resolveStage({ ...effective[k - 1].stage, end_time: s.begin }, optionsOf(effective[k - 1]));
      again.endDerived = true;
      again.adjacencyDerived = true;
      stages[k - 1] = again;
    }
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
 * { stageIndex, constituentIndex, value, temporal, openEnded }, with value undefined when the governing
 * stage is identified but its value is not established; undefined when no stage governs.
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
  return { value, stageIndex: located.index, constituentIndex: located.constituent, temporal, quantity: temporal.quantity, unit: temporal.unit,
    valueType: temporal.valueType, openEnded: Boolean(located.openEnded) };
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
 */
export function evolutionEvidence(resolvedStages, mappingOf, component = 0) {
  const pieces = [];
  for (const s of resolvedStages) {
    if (s.type === "repeated_sequence") pieces.push(...sequencePieces(s, mappingOf, component));
    else pieces.push(stagePiece(s, mappingOf(s), s.begin, s.end, component));
  }
  const directions = new Set();
  let changed = false;
  let complete = pieces.length > 0;
  const last = new Map();
  let previous;
  const step = (a, b) => { if (!nearlyEqual(a, b, 0)) directions.add(Math.sign(b - a)); };
  for (const piece of pieces) {
    if (!piece || piece.unknown) { complete = false; previous = undefined; continue; }
    const f = piece.mapping.kind === "numeric" ? piece.mapping.factor : piece.mapping.sign;
    const pts = piece.points.map(([t, v]) => [t, v * f]);
    for (const d of piece.directions) if (d) directions.add(Math.sign(d * f));
    if (piece.changed) changed = true;
    for (let i = 1; i < pts.length; i += 1) step(pts[i - 1][1], pts[i][1]);
    const before = last.get(piece.mapping.key);
    if (before && pts.length) step(before[1], pts[0][1]);
    if (!piece.complete) complete = false;
    if (previous) {
      const adjacent = previous.end !== undefined && piece.begin !== undefined && nearlyEqual(previous.end, piece.begin, 0);
      if (!adjacent || previous.mapping.key !== piece.mapping.key) complete = false;
    } else if (pieces[0] !== piece) complete = false;
    if (pts.length) last.set(piece.mapping.key, pts[pts.length - 1]);
    previous = piece;
  }
  return { directions, changed: changed || directions.size > 0, complete };
}

function stagePiece(s, mapping, b, e, comp, law = s.law) {
  const unknown = { unknown: true };
  if (!mapping || s.representationConflict || s.reconstructionLimited) return unknown;
  // Unplaced stages keep the chronology of the array order: their established values and directions are
  // evidence, but they never establish complete coverage.
  const placed = b !== undefined;
  const piece = { mapping, begin: b, end: e, points: [], directions: [], changed: false, complete: placed };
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
      piece.points = [[b, law.initial[comp]], [e !== undefined ? Math.min(tr, e) : tr, e !== undefined && e < tr ? law.initial[comp] + law.rate[comp] * (e - b) : law.constant[comp]]];
      if (e !== undefined && e > tr) piece.points.push([e, law.constant[comp]]);
      return piece;
    }
    case "periodic": {
      if (e === undefined) {
        piece.points = [[b, at(b, "right")]].filter(([, v]) => isNumber(v));
        if (law.amplitude[comp] > 0 && nonconstantEverywhere) piece.changed = true;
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
          const t = b + (k + u - offset) * T;
          if (t > b && t < e && !nearlyEqual(t, b, T) && !nearlyEqual(t, e, T)) times.push(t);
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
      piece.points = s.points().map(([t, v]) => [t, v[comp]]);
      piece.begin = piece.points[0][0];
      piece.end = piece.points[piece.points.length - 1][0];
      piece.complete = law.interpolation !== undefined && piece.points.length > 1;
      return piece;
    }
    default: return unknown;
  }
}

function sequencePieces(s, mappingOf, comp) {
  if (!s.law || s.begin === undefined) return [{ unknown: true }];
  const T = s.law.period;
  const tb = s.begin;
  if (s.end === undefined) return [{ unknown: true }];
  const total = (s.end - tb) / T;
  const repetitions = Math.min(Math.ceil(total - BREAKPOINT_TOLERANCE), 3);
  const pieces = [];
  for (let k = 0; k < repetitions; k += 1) {
    const limit = k === repetitions - 1 && repetitions === Math.ceil(total - BREAKPOINT_TOLERANCE) ? tb + (total - k) * T : tb + T;
    let cursor = tb;
    for (const c of s.constituents) {
      if (c.begin === undefined || c.begin >= limit) { if (c.begin === undefined) pieces.push({ unknown: true }); continue; }
      if (c.begin > cursor && !nearlyEqual(c.begin, cursor, T)) pieces.push({ unknown: true });
      const end = c.end === undefined ? undefined : Math.min(c.end, limit);
      const piece = stagePiece(c, mappingOf(c), c.begin, end, comp);
      if (!piece.unknown) {
        piece.begin += k * T;
        if (piece.end !== undefined) piece.end = Math.min(piece.end, limit) + k * T;
        if (c.law && c.law.kind === "tabulated") piece.points = piece.points.filter(([t]) => t <= limit);
        piece.points = piece.points.map(([t, v]) => [t + k * T, v]);
      }
      pieces.push(piece);
      cursor = end ?? cursor;
    }
    if (cursor < limit && !nearlyEqual(cursor, limit, T)) pieces.push({ unknown: true });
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
      const internal = (t) => t > begin && t < end && Math.abs((t - begin) / T - Math.round((t - begin) / T)) <= BREAKPOINT_TOLERANCE;
      const governs = (t, v) => { const g = ev(t, "right"); return g && g.every((x, k) => nearlyEqual(x, v[k], 0)); };
      for (let k = kStart; k <= kEnd; k += 1) {
        const shift = k * T;
        // The terminal boundary never starts an additional repetition (LH-R05).
        if (end !== undefined && k > 0 && (begin + shift > end || nearlyEqual(begin + shift, end, T))) break;
        const clip = (pts) => pts.map(([t, v]) => [t + shift, v]).filter(([t]) => t >= t0 - 1e-12 && t <= t1 + 1e-12 && t <= end);
        reference.forEach((s, i) => {
          const part = partIndex[i];
          for (const sg of s.segments) {
            const shifted = clipSegment(sg.map(([t, v]) => [t + shift, v]).filter(([t]) => t <= end + 1e-12), t0, Math.min(t1, end), (t) => ev(t, "right"), (t) => ev(t, "left"));
            if (!shifted.length) continue;
            // A supplied observation at an internal repetition boundary that does not govern the assembled
            // history (the incoming repetition does) is shown as an excluded endpoint (LH-R05).
            if (shifted.length === 1 && internal(shifted[0][0]) && !governs(shifted[0][0], shifted[0][1])) { part.openMarkers.push(shifted[0]); continue; }
            part.segments.push(shifted);
          }
          for (const pt of clip(s.points)) (internal(pt[0]) && !governs(pt[0], pt[1]) ? part.openMarkers : part.points).push(pt);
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
