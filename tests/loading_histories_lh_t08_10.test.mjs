// Loading Histories LH-T08.10 regression tests: the 64 mandatory configurations of the approved decisions LH-R17 (Option A),
// LH-R18 (Option B2) and LH-R19 (Option A), and the narrow LH-F33 regressions of repeated-sequence point-domain ownership, left
// limits and sampled point markers (CIVITA-ADR-EDB-0021). Every record exercised here is synthetic and is not a published
// experimental measurement. Expected values, outcome codes, governing stages and classifications of the configurations come from the
// independent Python reference in tests/reference/loading_histories_reference.py, not from the implementation under test; the LH-F33
// expectations follow from the approved ownership conventions (LH-R09, LH-R10, LH-R12, LH-R15, LH-R17): at an internal translated
// constituent boundary carrying a point constituent, the incoming interval governs (right value) and the outgoing interval gives the
// left limit; a point constituent governs only where no incoming interval begins (a terminal point domain).
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import test from "node:test";
import { createLoadingHistoriesValidator, loadAuthoritativeLoadingHistoriesResources } from "../tools/validation/loading_histories.mjs";
import {
  RELATIVE_TOLERANCE, compareTemporal, evaluateHistory, localCoordinate, locateHistory, nearlyEqual, resolveHistory, sampleStage,
} from "../tools/loading_histories/temporal.mjs";

const fixture = JSON.parse(readFileSync(new URL("fixtures/loading_histories_lh_t08_10_configurations.json", import.meta.url), "utf8"));
const resources = loadAuthoritativeLoadingHistoriesResources();
const { validateLoadingHistory, classifyLoadingHistoryQualifiers } = createLoadingHistoriesValidator({ resources });
const codes = (list) => [...new Set(list.map((e) => e.code))].sort();

function close(actual, expected) {
  if (expected === null) return actual === undefined;
  if (actual === undefined) return false;
  const near = (a, b) => nearlyEqual(a, b, 0, RELATIVE_TOLERANCE) || Math.abs(a - b) < 1e-12;
  if (Array.isArray(expected)) return Array.isArray(actual) && actual.length === expected.length && actual.every((a, i) => near(a, expected[i]));
  return typeof actual === "number" && near(actual, expected);
}

function checkCase(c, label) {
  const before = structuredClone(c.record);
  const result = validateLoadingHistory(c.record);
  assert.deepEqual(codes(result.errors), c.expected.error_codes, `${label}: errors ${JSON.stringify(result.errors.map((e) => e.message))}`);
  assert.deepEqual(codes(result.warnings), c.expected.warning_codes, `${label}: warnings`);
  assert.equal(result.valid, c.expected.valid, label);
  if (c.expected.qualifier_classification) assert.deepEqual(classifyLoadingHistoryQualifiers(c.record), c.expected.qualifier_classification, `${label}: qualifiers`);
  for (const e of c.evaluations) {
    const at = `${label} t=${e.t} ${e.side}`;
    const located = locateHistory(c.record, e.t, e.side, { openEnded: e.open_ended });
    assert.ok(close(located?.value, e.expected), `${at}: got ${JSON.stringify(located?.value)}, expected ${JSON.stringify(e.expected)}`);
    if ("governing" in e) {
      if (e.governing === null) assert.equal(located, undefined, `${at}: no stage governs`);
      else {
        assert.ok(located, `${at}: a governing stage is expected`);
        assert.deepEqual([located.stageIndex, located.constituentIndex ?? null], e.governing, at);
        assert.equal(located.ownership, "established", at);
      }
    }
    assert.ok(close(evaluateHistory(c.record, e.t, e.side, { openEnded: e.open_ended })?.value, e.expected), `${at}: evaluateHistory`);
  }
  assert.deepEqual(c.record, before, `${label}: the original record is never modified`);
}

test("the 64 mandatory LH-R17 to LH-R19 configurations are present once and traceable", () => {
  const expected = Object.entries(fixture.required).flatMap(([d, xs]) => [...xs].map((x) => `LH-${d}-${x}`)).sort();
  assert.equal(expected.length, 64);
  assert.deepEqual(fixture.configurations.map((c) => c.id).sort(), expected);
  for (const c of fixture.configurations) {
    assert.equal(c.synthetic, true, c.id);
    assert.ok(c.traces.includes(c.decision), c.id);
    assert.ok(c.traces.every((x) => /^LH-R(0[1-9]a?|1[0-9])$/.test(x)), c.id);
    assert.ok(["verified", "conditional"].includes(c.status), c.id);
    assert.ok(c.cases.length + c.equivalence.length > 0, `${c.id}: verified by at least one record or comparison`);
  }
  // A conditional configuration is never reported as an unconditional pass (LH-T08.10).
  assert.deepEqual(fixture.configurations.filter((c) => c.status === "conditional").map((c) => c.id), ["LH-R18-F"]);
  assert.equal(fixture.metadata.synthetic, true);
});

for (const c of fixture.configurations) {
  test(`${c.id}${c.status === "conditional" ? " [conditional]" : ""}: ${c.description.slice(0, 80)}`, () => {
    c.cases.forEach((x, i) => checkCase(x, `${c.id} case ${i}`));
  });
}

// ----------------------------------------------------------------------------------- LH-R17 local comparison

test("LH-R17: compareTemporal is local, distinguishes unresolved comparisons and introduces no tolerance", () => {
  assert.equal(compareTemporal(1e9 + 1, 1e9 + 1.001, 1), "distinct", "a resolvable millisecond at 10^9 s (LH-R17.9)");
  assert.equal(compareTemporal(0.3, 0.1 + 0.2, 0.3), "equivalent", "computed and explicit representations (LH-R17.10)");
  assert.equal(compareTemporal(1e6 + 5e-4, 1e6, 5e-4), "distinct", "a short domain is not absorbed by the absolute time (LH-R17.6)");
  assert.equal(compareTemporal(2 ** 40 + 0.0625 - 2 ** -12, 2 ** 40 + 0.0625, 0.0625), "distinct", "exact coordinates one step apart remain distinct (R15-J)");
  const u = 2 ** -23; // binary64 spacing at 10^9 s
  assert.equal(compareTemporal(1e9 + u, 1e9, 0.1, { uncertainty: u }), "unresolved", "an inexactly derived coordinate (LH-R17.17)");
  assert.equal(compareTemporal(1, 1 + 1e-12, 0), "distinct", "without a local scale only identical coordinates are equivalent");
  const { k, u: r, residual } = localCoordinate(1e9 + 0.007, 1e9, 0.001);
  assert.ok(k >= 6 && k <= 7 && Number.isFinite(r) && Number.isFinite(residual));
});

// ----------------------------------------------------------------------------------- LH-F33 boundary checks (576)

const point = (t, v) => ({ type: "tabulated", parameters: { values: [[t, v]] } });
const level = (b, e, v, extra = {}) => ({ type: "constant", begin_time: b, end_time: e, parameters: { value: v }, ...extra });
const record = (stages, extra = {}) => ({ loading_id: "LDG0201", source_id: "SRC0001", test_id: "TST0201", loading_category: "mechanical",
  loading_quantity: "force", unit: "kN", value_type: "scalar", notes: "Synthetic record for CIVITA regression testing; not a published experimental measurement.",
  temporal_evolution: stages, ...extra });
const sequence = (begin, constituents, period, cycles) => ({ type: "repeated_sequence", begin_time: begin, parameters: { period, number_of_cycles: cycles, sequence: constituents } });

const first = (v) => (v === undefined ? undefined : [].concat(v)[0]);

// The original LH-T08.8 sweep: periods P, point offsets o = P f, six repetitions; each internal translated coordinate as computed
// (k P + o) and as a 12-digit decimal, right value and left limit: 288 checks with the point constituent and 288 controls without.
function f33Sweep() {
  const out = { withPoint: { n: 0, bad: [] }, noPoint: { n: 0, bad: [] } };
  for (const P of [0.1, 0.3, 0.7, 1, 1.1, 2.5]) for (const f of [0.25, 0.35, 0.5, 0.9995]) {
    const o = +(P * f).toPrecision(12);
    for (const kind of ["withPoint", "noPoint"]) {
      const cs = kind === "withPoint" ? [level(0, o, 1), point(o, 2), level(o, P, 3)] : [level(0, o, 1), level(o, P, 3)];
      const r = record([sequence(0, cs, P, 6)]);
      const incoming = kind === "withPoint" ? 2 : 1;
      for (let k = 0; k < 6; k += 1) for (const t of [k * P + o, +(k * P + o).toPrecision(12)]) {
        const right = locateHistory(r, t, "right"), left = locateHistory(r, t, "left");
        out[kind].n += 1;
        if (first(right?.value) !== 3 || right?.constituentIndex !== incoming || first(left?.value) !== 1 || first(evaluateHistory(r, t, "right")?.value) !== 3) {
          out[kind].bad.push({ P, o, k, t, right: right?.value, left: left?.value });
        }
      }
    }
  }
  return out;
}

test("LH-F33: all 576 original boundary checks are correct (288 with point constituents, 288 controls)", () => {
  const s = f33Sweep();
  assert.equal(s.withPoint.n, 288);
  assert.equal(s.noPoint.n, 288);
  assert.deepEqual(s.withPoint.bad, [], "point-constituent checks: incoming interval governs, outgoing interval gives the left limit");
  assert.deepEqual(s.noPoint.bad, [], "controls without point constituents are preserved");
});

// ----------------------------------------------------------------------------------- LH-F33 narrow regressions

const F33 = (b, P, o, N, extra = {}) => record([sequence(b, [level(b, b + o, 1), point(b + o, 2), level(b + o, b + P, 3)], P, N)], extra);
const value = (r, t, side = "right") => first(locateHistory(r, t, side)?.value);

test("LH-F33: first, intermediate and final repetitions, at internal constituent and repetition boundaries", () => {
  const r = F33(0, 0.1, 0.025, 4);
  for (const k of [0, 1, 2, 3]) {
    const t = k * 0.1 + 0.025;
    assert.equal(value(r, t), 3, `repetition ${k}: incoming interval`);
    assert.equal(value(r, t, "left"), 1, `repetition ${k}: left limit`);
    assert.equal(locateHistory(r, t, "right").constituentIndex, 2);
  }
  for (const k of [1, 2, 3]) {
    assert.equal(value(r, k * 0.1), 1, `repetition boundary ${k}: incoming repetition`);
    assert.equal(value(r, k * 0.1, "left"), 3, `repetition boundary ${k}: completed repetition`);
  }
  assert.equal(value(r, 0.4), 3, "terminal coordinate: final executed constituent");
});

test("LH-F33: decimal and computed coordinates, large origins and large repetition counts", () => {
  const r = F33(0, 0.3, 0.105, 6);
  for (const t of [0.405, 0.3 + 0.105, 4 * 0.3 + 0.105, 1.305]) {
    assert.equal(value(r, t), 3, `t = ${t}`);
    assert.equal(value(r, t, "left"), 1, `t = ${t} left`);
  }
  const big = F33(1e9, 0.25, 0.125, 4);
  for (const k of [0, 1, 2, 3]) {
    assert.equal(value(big, 1e9 + k * 0.25 + 0.125), 3, `origin 10^9 s, repetition ${k}`);
    assert.equal(value(big, 1e9 + k * 0.25 + 0.125, "left"), 1);
  }
  const many = F33(0, 1, 0.5, 1e9);
  for (const k of [0, 1e3, 1e6, 1e8, 1e9 - 1]) {
    assert.equal(value(many, k + 0.5), 3, `repetition ${k} of 10^9`);
    assert.equal(value(many, k + 0.5, "left"), 1);
  }
});

test("LH-F33: fractional execution and terminal point domains, left limits and governing point values", () => {
  const r = F33(0, 1, 0.5, 2.5);
  assert.equal(value(r, 2.5), 2, "the point at the truncation governs the terminal coordinate (LH-R09.8)");
  assert.equal(locateHistory(r, 2.5, "right").constituentIndex, 1);
  assert.equal(value(r, 2.5, "left"), 1);
  assert.equal(value(r, 1.5), 3, "internally the incoming interval governs");
  // A point constituent followed by an undocumented interval governs its coordinate.
  const gap = record([sequence(0, [level(0, 0.025, 1), point(0.025, 2)], 0.1, 3)]);
  for (const k of [0, 1, 2]) {
    const t = k * 0.1 + 0.025;
    assert.equal(value(gap, t), 2, `point followed by an undocumented interval, repetition ${k}`);
    assert.equal(value(gap, t, "left"), 1);
    assert.equal(value(gap, t + 0.01), undefined, "undocumented interval");
  }
});

test("LH-F33: effective-control metadata follows the governing constituent", () => {
  const CMOD = { mode: "feedback_loop", target_quantity: "crack_mouth_opening_displacement", target_unit: "mm", target_value_type: "scalar" };
  const r = record([sequence(0, [level(0, 0.025, 1), point(0.025, 2), level(0.025, 0.1, 0.05, { control: CMOD })], 0.1, 4)]);
  for (const k of [0, 1, 3]) {
    const t = k * 0.1 + 0.025;
    const right = locateHistory(r, t, "right"), left = locateHistory(r, t, "left");
    assert.equal(right.constituentIndex, 2);
    assert.equal(right.quantity, "crack_mouth_opening_displacement", `repetition ${k}: incoming constituent metadata`);
    assert.equal(left.quantity, "force", `repetition ${k}: left-limit metadata of the outgoing constituent`);
  }
});

test("LH-F33: overridden points and sampled point markers (Browser marker ownership)", () => {
  const r = F33(0, 0.1, 0.025, 4);
  const [s] = resolveHistory(r);
  const markers = sampleStage(s, { tMin: 0, tMax: 0.4 }).parts.flatMap((p) => p.points ?? []);
  assert.ok(!markers.some(([t]) => [0.025, 0.125, 0.225, 0.325].some((x) => Math.abs(t - x) < 1e-9)), "overridden internal points carry no governing marker");
  const term = F33(0, 1, 0.5, 2.5);
  const [st] = resolveHistory(term);
  const tm = sampleStage(st, { tMin: 0, tMax: 2.5 }).parts.flatMap((p) => p.points ?? []);
  assert.ok(tm.some(([t, v]) => Math.abs(t - 2.5) < 1e-9 && first(v) === 2), "the governing terminal point carries its marker");
  const gap = record([sequence(0, [level(0, 0.025, 1), point(0.025, 2)], 0.1, 3)]);
  const [sg] = resolveHistory(gap);
  const gm = sampleStage(sg, { tMin: 0, tMax: 0.3 }).parts.flatMap((p) => p.points ?? []);
  for (const x of [0.025, 0.125, 0.225]) assert.ok(gm.some(([t, v]) => Math.abs(t - x) < 1e-9 && first(v) === 2), `governing point marker at ${x}`);
});
