// CIVITA Temporal Parametrization Library: numerical resolution and evaluation (CIVITA-ADR-EDB-0021,
// specification sections 14, 15 and 19).
//
// This module is the single implementation of the mathematical definitions of the nine canonical
// temporal parametrizations of Loading History stages. The scientific validator
// (tools/validation/loading_histories.mjs) and the CIVITA Browser visualization both execute it, so
// validation and visualization share one definition. It is a dependency-free ECMAScript module that
// runs unchanged in Node.js and in web browsers; it must not import anything.
//
// Conventions implemented here:
// - Common experimental test time t in seconds; no local stage or cycle time coordinates.
// - Values are numbers (scalar) or arrays of three numbers (vector). Internally every value is an
//   array of components.
// - Incomplete information: parameters are individually optional. Quantities are derived only from
//   sufficient independent information, returned separately and never written back. Nothing is
//   assumed: no zero initial value, zero phase, waveform symmetry, interpolation or extrapolation.
// - A stage occupies [t_b, t_e]. Inside a stage the right-continuous convention applies; the value at
//   the terminal boundary is the left limit. At shared stage boundaries the incoming stage governs.
// - Redundant parameters are compared with |a - b| <= tau_rel * max(|a|, |b|, s), where s is the
//   magnitude of the terms entering the comparison. tau_rel * s is a dimensionally consistent
//   absolute tolerance; tau_rel is a computational floating-point tolerance only.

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

/** Documented comparison of comparable numerical quantities. */
export function nearlyEqual(a, b, scale = 0, relative = RELATIVE_TOLERANCE) {
  const magnitude = Math.max(Math.abs(a), Math.abs(b), Math.abs(scale));
  return Math.abs(a - b) <= relative * magnitude;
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
export function stageRepresentation(stage, basePath = "") {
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
    if (s.type === "repeated_sequence" && Array.isArray(p.sequence)) {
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
    if (!nearlyEqual(lhs, rhs, scale)) violations.push({ relation: eq.id, vars: eq.vars, lhs, rhs });
  }
  return { known, derived, violations };
}

const sum = (...xs) => xs.reduce((a, b) => a + Math.abs(b), 0);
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
  const representation = stageRepresentation(stage, path);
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
  };
  const comp = (value, i) => (Array.isArray(value) ? value[i] : value);
  const C = n ?? 1;
  if ((options.components === undefined && representation.mixed) ||
      (options.components !== undefined && representation.valueType !== undefined && options.components !== (representation.valueType === "vector" ? 3 : 1))) {
    // Inconsistent value representation: reported by the validator; no numerical resolution.
    resolved.representationConflict = true;
    resolved.evaluate = () => undefined;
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
  // A zero rate with different initial and final values is a definite inconsistency for any duration.
  for (let i = 0; i < C; i += 1) {
    const qb = known[indexName("qb", i)], qe = known[indexName("qe", i)], r = known[indexName("r", i)];
    if (r === 0 && isNumber(qb) && isNumber(qe) && !nearlyEqual(qb, qe, 0)) {
      resolved.issues.push(issue("error", "linear_zero_rate_change", `${resolved.path}/parameters`,
        `Component ${i}: a zero rate requires equal initial and final values.`));
    }
  }
  const { derived, violations } = propagate(known, eqs);
  for (const v of violations) {
    resolved.issues.push(issue("error", "linear_relation_inconsistent", `${resolved.path}/parameters`,
      "Inconsistent linear parameters: final_value - initial_value must equal rate * (end_time - begin_time).", v));
  }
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
      resolved.issues.push(issue("error", "ramp_zero_rate_change", `${resolved.path}/parameters`,
        `Component ${i}: a zero ramp rate requires equal initial and constant values.`));
    }
  }
  const { derived, violations } = propagate(known, eqs);
  for (const v of violations) {
    resolved.issues.push(issue("error", "ramp_relation_inconsistent", `${resolved.path}/parameters`,
      "Inconsistent ramp parameters: constant_value must equal initial_value + ramp_rate * ramp_duration.", v));
  }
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
  const { derived, violations } = propagate(known, eqs);
  for (const v of violations) {
    const code = v.relation.startsWith("end_time") ? "periodic_duration_inconsistent" : "periodic_relation_inconsistent";
    resolved.issues.push(issue("error", code, `${resolved.path}/parameters`, `Inconsistent parameters: ${v.relation}.`, v));
  }
  if (ratioSupplied && C === 1 && known["qmax.0"] === 0) {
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
  if (b !== undefined && first < b) {
    resolved.issues.push(issue("error", "tabulated_endpoint_inconsistent", `${resolved.path}/begin_time`,
      "begin_time must not exceed the first tabulated time."));
  }
  if (e !== undefined && last > e) {
    resolved.issues.push(issue("error", "tabulated_endpoint_inconsistent", `${resolved.path}/end_time`,
      "end_time must not precede the last tabulated time."));
  }
  if (b !== undefined && e !== undefined) {
    if (e < b || (e === b && !resolved.pointDomain)) {
      resolved.issues.push(issue("error", "stage_duration_nonpositive", `${resolved.path}/end_time`,
        "end_time must exceed begin_time; only a single-row tabulated stage may have a point domain."));
    }
  }
  if (b === undefined) { resolved.begin = first; resolved.beginDerived = true; }
  if (e === undefined) { resolved.end = last; resolved.endDerived = true; }
  resolved.table = { first, last, rows: rows.length, width };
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
  resolved.points = () => rows.map((row) => [row[0], row.slice(1)]);
}

// --------------------------------------------------------------------------------- repeated sequence

function resolveRepeatedSequence(stage, p, resolved, options) {
  const path = resolved.path;
  const sequence = Array.isArray(p.sequence) ? p.sequence : [];
  const C = options.components ?? (stageRepresentation(stage).valueType === "vector" ? 3 : stageRepresentation(stage).valueType === "scalar" ? 1 : undefined);
  const constituents = sequence.map((c, i) => resolveStage(c, { path: `${path}/parameters/sequence/${i}`, components: C }));
  for (const c of constituents) resolved.issues.push(...c.issues);
  resolved.constituents = constituents;
  const known = {};
  if (isNumber(p.period)) known.T = p.period;
  if (isNumber(p.frequency)) known.f = p.frequency;
  if (isNumber(p.number_of_cycles)) known.N = p.number_of_cycles;
  // Reference sequence begins at the stage begin_time; without it, at the first known constituent begin.
  const firstConstituentBegin = constituents.length && constituents[0].begin !== undefined ? constituents[0].begin : undefined;
  if (resolved.begin === undefined && firstConstituentBegin !== undefined) { resolved.begin = firstConstituentBegin; resolved.beginDerived = true; }
  if (resolved.begin !== undefined && resolved.end !== undefined && !resolved.endDerived && !resolved.beginDerived) known.D = resolved.end - resolved.begin;
  if (resolved.begin !== undefined && resolved.end !== undefined && !(resolved.end > resolved.begin)) {
    resolved.issues.push(issue("error", "stage_duration_nonpositive", `${path}/end_time`, "end_time must exceed begin_time."));
  }
  const eqs = [
    { id: "frequency * period = 1", vars: ["f", "T"], solve: { f: (k) => 1 / k.T, T: (k) => 1 / k.f }, residual: (k) => [k.f * k.T, 1, 1] },
    { id: "end_time - begin_time = number_of_cycles * period", vars: ["D", "N", "T"],
      solve: { D: (k) => k.N * k.T, N: (k) => k.D / k.T, T: (k) => k.D / k.N }, residual: (k) => [k.D, k.N * k.T, sum(k.D, k.N * k.T)] },
  ];
  const supplied = new Set(Object.keys(known));
  const { derived, violations } = propagate(known, eqs);
  for (const v of violations) {
    resolved.issues.push(issue("error", v.relation.startsWith("end_time") ? "sequence_duration_inconsistent" : "sequence_relation_inconsistent",
      `${path}/parameters`, `Inconsistent repeated-sequence parameters: ${v.relation}.`, v));
  }
  if (known.D > 0 && !supplied.has("D") && resolved.begin !== undefined && resolved.end === undefined) { resolved.end = resolved.begin + known.D; resolved.endDerived = true; }
  resolved.derived = exportDerived(known, derived, 1, { T: "period", f: "frequency", N: "number_of_cycles", D: "duration" });
  const T = known.T;
  const tb = resolved.begin;
  // Constituent ordering, overlap and containment within the reference domain [t_b, t_b + T].
  let previous;
  constituents.forEach((c, i) => {
    const cPath = `${path}/parameters/sequence/${i}`;
    if (tb !== undefined && c.begin !== undefined && c.begin < tb) {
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
  resolved.evaluate = (t, side = "right", opts = {}) => {
    if (!lawKnown || !isNumber(t) || t < tb || (resolved.end !== undefined && t > resolved.end)) return undefined;
    // Without a known end (unknown number of repetitions or event-based termination) only the
    // beginning is established, unless the open-ended prescribed law is requested explicitly.
    if (resolved.end === undefined && !opts.openEnded && !(t === tb && side !== "left")) return undefined;
    if (side === "left" && t === tb) return undefined;
    let s = side;
    if (resolved.end !== undefined && t === resolved.end) s = "left"; // terminal boundary: no additional repetition
    let x = (t - tb) / T;
    x = snap(x, [Math.round(x)]);
    let k = Math.floor(x);
    let tau = tb + (x - k) * T;
    if (s === "left" && x === k && k > 0) { k -= 1; tau = tb + T; }
    if (x === k) tau = s === "left" ? tb + T : tb;
    return evaluateStages(constituents, tau, s);
  };
}

// --------------------------------------------------------------------------------- assembly

/**
 * Evaluates an ordered list of resolved stages at time t with the right-continuous convention at
 * shared boundaries (the incoming stage governs) and the left-limit terminal convention. Returns the
 * component array, or undefined in undocumented gaps and outside every established domain.
 */
export function evaluateStages(resolvedStages, t, side = "right", options = {}) {
  const located = locateStage(resolvedStages, t, side, options);
  return located ? located.value : undefined;
}

/**
 * Locates the stage governing time t. Tabulated stages return their final observation at the last
 * tabulated time (the row is part of the documented domain); every other stage returns the left
 * limit at its terminal boundary. With options.openEnded, a prescribed law whose end is unknown
 * (event-based termination) is evaluated beyond its beginning; otherwise only its beginning is
 * established.
 */
export function locateStage(resolvedStages, t, side = "right", options = {}) {
  if (side === "right") {
    for (let i = resolvedStages.length - 1; i >= 0; i -= 1) {
      const s = resolvedStages[i];
      if (s.begin !== undefined && s.begin === t) {
        const value = s.evaluate(t, "right");
        if (value !== undefined) return { index: i, value };
      }
    }
    for (let i = resolvedStages.length - 1; i >= 0; i -= 1) {
      const s = resolvedStages[i];
      if (s.begin !== undefined && s.end !== undefined && t > s.begin && t < s.end) {
        const value = s.evaluate(t, "right");
        if (value !== undefined) return { index: i, value };
      }
    }
    for (let i = resolvedStages.length - 1; i >= 0; i -= 1) {
      const s = resolvedStages[i];
      if (s.end !== undefined && s.end === t) {
        const value = s.evaluate(t, s.type === "tabulated" ? "right" : "left");
        if (value !== undefined) return { index: i, value };
      }
    }
    if (options.openEnded) {
      for (let i = resolvedStages.length - 1; i >= 0; i -= 1) {
        const s = resolvedStages[i];
        if (s.begin !== undefined && s.end === undefined && t > s.begin) {
          const value = s.evaluate(t, "right", { openEnded: true });
          if (value !== undefined) return { index: i, value, openEnded: true };
          return undefined;
        }
      }
    }
    return undefined;
  }
  for (let i = resolvedStages.length - 1; i >= 0; i -= 1) {
    const s = resolvedStages[i];
    if (s.begin !== undefined && s.end !== undefined && t > s.begin && t <= s.end) {
      const value = s.evaluate(t, "left");
      if (value !== undefined) return { index: i, value };
    }
  }
  if (options.openEnded) {
    for (let i = resolvedStages.length - 1; i >= 0; i -= 1) {
      const s = resolvedStages[i];
      if (s.begin !== undefined && s.end === undefined && t > s.begin) {
        const value = s.evaluate(t, "left", { openEnded: true });
        return value !== undefined ? { index: i, value, openEnded: true } : undefined;
      }
    }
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

/** Effective control configuration and temporal quantity of every stage (specification section 14 inheritance). */
export function effectiveStages(record) {
  const stages = Array.isArray(record.temporal_evolution) ? record.temporal_evolution : [];
  const temporalOf = (control) => {
    if (!control || control.mode === "direct") {
      return { role: "loading_quantity", mode: control ? control.mode : undefined, quantity: record.loading_quantity, unit: record.unit, valueType: record.value_type };
    }
    return { role: "control_target", mode: control.mode, quantity: control.target_quantity, unit: control.target_unit, valueType: control.target_value_type };
  };
  return stages.map((stage, index) => {
    const control = stage.control !== undefined ? stage.control : record.control; // complete replacement, never merged
    const entry = { index, stage, control, temporal: temporalOf(control) };
    if (stage.type === "repeated_sequence" && stage.parameters && Array.isArray(stage.parameters.sequence)) {
      entry.constituents = stage.parameters.sequence.map((c, j) => {
        const cc = c.control !== undefined ? c.control : control;
        return { index: j, stage: c, control: cc, temporal: temporalOf(cc) };
      });
    }
    return entry;
  });
}

/** Scientific comparability of two effective temporal quantities (specification sections 10 and 14). */
export function comparable(a, b) {
  if (!a || !b) return false;
  if (a.role === "loading_quantity" && b.role === "loading_quantity") return true; // same quantity, same unit field
  if (a.role !== b.role) return false;
  return a.quantity !== undefined && a.quantity === b.quantity && a.unit !== undefined && a.unit === b.unit;
}

/** Resolves every stage of a record with its effective temporal quantity. */
export function resolveHistory(record) {
  const effective = effectiveStages(record);
  return effective.map((entry) => {
    const declared = entry.temporal.valueType;
    const components = declared === "vector" ? 3 : declared === "scalar" ? 1 : undefined;
    const rep = stageRepresentation(entry.stage);
    const use = components ?? (rep.valueType === "vector" ? 3 : rep.valueType === "scalar" ? 1 : undefined);
    const resolved = resolveStage(entry.stage, { path: `/temporal_evolution/${entry.index}`, components: rep.mixed ? undefined : use });
    resolved.temporal = entry.temporal;
    resolved.control = entry.control;
    resolved.terminationCriteria = Array.isArray(entry.stage.termination_criteria) ? entry.stage.termination_criteria : [];
    resolved.transition = entry.stage.transition;
    return resolved;
  });
}

/**
 * Evaluates a complete Loading History at time t: the governing stage and its value, or undefined
 * in undocumented intervals. The returned quantity identifies the effective temporal quantity, so
 * values of incomparable quantities are never joined.
 */
export function evaluateHistory(record, t, side = "right", options = {}) {
  const stages = resolveHistory(record);
  const located = locateStage(stages, t, side, options);
  if (!located) return undefined;
  const s = stages[located.index];
  return { value: s.components === 1 ? located.value[0] : located.value, stageIndex: located.index, temporal: s.temporal, openEnded: Boolean(located.openEnded) };
}

// --------------------------------------------------------------------------------- sampling

/**
 * Display samples of a resolved stage over [tMin, tMax], for visualization only; the original values
 * are never modified. Returns { segments, points, openMarkers, band, openEnded, cycles, note }:
 * - segments: polylines [[t, components], ...] that never cross a discontinuity or gap;
 * - points: discrete tabulated values (no interpolation unless specified);
 * - openMarkers: excluded endpoints at discontinuities;
 * - band: {t0, t1, min, max} when only the range is established or the cycles are too many to draw;
 * - openEnded: prescribed law continuing to an unknown (event-based) termination.
 */
export function sampleStage(resolved, options = {}) {
  const maxCycles = options.maxCycles ?? 200;
  const perCycle = options.pointsPerCycle ?? 48;
  const maxPoints = options.maxPoints ?? 4000;
  const out = { segments: [], points: [], openMarkers: [], band: undefined, openEnded: false, cycles: undefined, note: undefined };
  const begin = resolved.begin;
  if (begin === undefined) { out.note = "Stage not placed on the time axis: beginning time unknown."; return out; }
  let end = resolved.end;
  const openEnd = end === undefined;
  if (openEnd) {
    end = options.openEndedExtent !== undefined ? begin + options.openEndedExtent : undefined;
    out.openEnded = true;
  }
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
      if (cycles > maxCycles) {
        let min, max;
        for (const c of resolved.constituents) {
          const s = sampleStage(c, { maxCycles, pointsPerCycle: 8 });
          for (const seg of [...s.segments, s.points]) for (const [, v] of seg) {
            min = min ? min.map((m, i) => Math.min(m, v[i])) : v.slice();
            max = max ? max.map((m, i) => Math.max(m, v[i])) : v.slice();
          }
        }
        if (min) out.band = { t0, t1, min, max };
        out.note = `${Math.round(cycles * 100) / 100} repetitions in view: drawn as their envelope; zoom in to resolve individual repetitions.`;
        return out;
      }
      const kStart = Math.floor((t0 - begin) / T);
      const kEnd = Math.ceil((t1 - begin) / T);
      const reference = resolved.constituents.map((c) => sampleStage(c, { maxCycles, pointsPerCycle: perCycle }));
      for (let k = kStart; k <= kEnd; k += 1) {
        const shift = k * T;
        const clip = (pts) => pts.map(([t, v]) => [t + shift, v]).filter(([t]) => t >= t0 - 1e-12 && t <= t1 + 1e-12);
        reference.forEach((s) => {
          for (const seg of s.segments) {
            const shifted = clipSegment(seg.map(([t, v]) => [t + shift, v]), t0, t1, (t) => ev(t, "right"), (t) => ev(t, "left"));
            if (shifted.length) out.segments.push(shifted);
          }
          out.points.push(...clip(s.points));
          out.openMarkers.push(...clip(s.openMarkers));
        });
      }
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
