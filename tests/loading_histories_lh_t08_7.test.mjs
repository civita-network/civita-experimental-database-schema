// Loading Histories LH-T08.7 regression tests: the 76 mandatory configurations of the approved corrective decisions LH-R12 to
// LH-R16 (LH-F24 to LH-F28; CIVITA-ADR-EDB-0021). Every record exercised here is synthetic and is not a published experimental
// measurement. Expected values, outcome codes, governing stages, classifications and equivalence results come from the independent
// Python reference in tests/reference/loading_histories_reference.py, not from the implementation under test.
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import test from "node:test";
import { createLoadingHistoriesValidator, loadAuthoritativeLoadingHistoriesResources } from "../tools/validation/loading_histories.mjs";
import {
  RELATIVE_TOLERANCE, assessChronology, crossHierarchyDuplicatePoints, evaluateHistory, evolutionEvidence, executedSequencePointAt,
  externalMapping, lawEquivalence, locateHistory, nearlyEqual, resolveHistory, sampleStage, terminalEquivalent, terminalScale,
} from "../tools/loading_histories/temporal.mjs";

const fixture = JSON.parse(readFileSync(new URL("fixtures/loading_histories_lh_t08_7_configurations.json", import.meta.url), "utf8"));
const resources = loadAuthoritativeLoadingHistoriesResources();
const { validateLoadingHistory, classifyLoadingHistoryQualifiers } = createLoadingHistoriesValidator({ resources });
const codes = (list) => [...new Set(list.map((e) => e.code))].sort();
const byId = Object.fromEntries(fixture.configurations.map((c) => [c.id, c]));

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

const mappingOf = (s) => externalMapping(s.temporal, s.control, {});

function checkEquivalence(q, label) {
  const a = structuredClone(q.a), b = structuredClone(q.b);
  const sa = resolveHistory(q.a)[q.a_stage], sb = resolveHistory(q.b)[q.b_stage];
  assert.equal(lawEquivalence(sa, sb, { mappingOf }), q.expected, `${label}: a against b`);
  assert.equal(lawEquivalence(sb, sa, { mappingOf }), q.expected, `${label}: b against a (symmetric)`);
  assert.deepEqual(q.a, a, `${label}: record a unchanged`);
  assert.deepEqual(q.b, b, `${label}: record b unchanged`);
}

test("the 76 mandatory LH-R12 to LH-R16 configurations are present once and traceable", () => {
  const expected = Object.entries(fixture.required).flatMap(([d, xs]) => [...xs].map((x) => `LH-${d}-${x}`)).sort();
  assert.equal(expected.length, 76);
  assert.deepEqual(fixture.configurations.map((c) => c.id).sort(), expected);
  for (const c of fixture.configurations) {
    assert.equal(c.synthetic, true, c.id);
    assert.ok(c.traces.includes(c.decision), c.id);
    assert.ok(c.traces.every((x) => /^LH-R(0[1-9]a?|1[0-6])$/.test(x)), c.id);
    assert.ok(c.cases.length + c.equivalence.length > 0, `${c.id}: verified by at least one record or comparison`);
  }
  assert.equal(fixture.metadata.synthetic, true);
});

for (const c of fixture.configurations) {
  test(`${c.id}: ${c.description.slice(0, 90)}`, () => {
    c.cases.forEach((x, i) => checkCase(x, `${c.id} case ${i}`));
    c.equivalence.forEach((q, i) => checkEquivalence(q, `${c.id} comparison ${i}`));
  });
}

// ----------------------------------------------------------------------------------- focused supplementary checks

test("LH-R12-L: executed point coordinates are identified in closed form for 10^12 repetitions", () => {
  const [s] = resolveHistory(byId["LH-R12-L"].cases[0].record);
  const started = Date.now();
  assert.equal(executedSequencePointAt(s, 1e12), 1e12);
  assert.equal(executedSequencePointAt(s, 1e12 + 1), undefined, "no point beyond the execution domain");
  assert.equal(executedSequencePointAt(s, 5e11), 5e11, "internal translated points are executed (compared only across the hierarchy)");
  assert.ok(Date.now() - started < 50, "no expansion of the repetitions");
});

test("LH-R12: cross-hierarchy duplicates reuse the LH-R10 code and conflict, never a new category", () => {
  const stages = resolveHistory(byId["LH-R12-A"].cases[0].record);
  assert.deepEqual(crossHierarchyDuplicatePoints(stages), [[0, 1, 3]]);
  const { issues, conflicts } = assessChronology(stages);
  assert.deepEqual(issues.map((x) => x.code), ["stage_point_domain_duplicate"]);
  assert.deepEqual(conflicts, [{ stages: [0, 1], from: 3, to: 3, point: true }]);
  assert.deepEqual(crossHierarchyDuplicatePoints(resolveHistory(byId["LH-R12-F"].cases[0].record)), [], "translated repetitions are admissible");
});

test("LH-R15: the terminal comparison is local and introduces no new tolerance", () => {
  const [a] = resolveHistory(byId["LH-R15-A"].cases[0].record);
  assert.equal(a.end, 0.7 * 3);
  assert.equal(terminalScale(a), a.law.period, "the final executed repetition, not the absolute time or the count");
  assert.ok(terminalEquivalent(a, 2.1) && terminalEquivalent(a, a.end));
  assert.ok(!terminalEquivalent(a, 2.1 + 1e-6));
  const [k] = resolveHistory(byId["LH-R15-K"].cases[0].record);
  assert.equal(terminalScale(k), 1, "10^12 repetitions do not enlarge the local scale (LH-R15.18)");
  assert.ok(!terminalEquivalent(k, 1e12 - 2 ** -10));
  const [j] = resolveHistory(byId["LH-R15-J"].cases[0].record);
  assert.ok(!terminalEquivalent(j, j.end - 2 ** -12), "a large absolute time does not merge distinct coordinates (LH-R15.16)");
});

test("LH-R15-Q: sampler and qualifier evidence agree with the evaluator at derived and explicit terminal coordinates", () => {
  for (const c of byId["LH-R15-Q"].cases) {
    const [s] = resolveHistory(c.record);
    const sample = sampleStage(s, { tMin: 0, tMax: 2.2 });
    const segments = sample.parts.flatMap((p) => p.segments);
    const last = segments[segments.length - 1];
    const [t, v] = last[last.length - 1];
    assert.ok(terminalEquivalent(s, t), "the last sample lies at the terminal coordinate");
    const evaluated = locateHistory(c.record, 2.1, "right").value;
    assert.ok(close(Array.isArray(evaluated) ? v : v[0], evaluated), "sampled terminal value equals the evaluated terminal value");
    assert.ok(!sample.parts.some((p) => p.segments.some((seg) => seg.some(([x]) => x > s.end && !terminalEquivalent(s, x)))), "no additional repetition is sampled");
    const evidence = evolutionEvidence([s], mappingOf, 0);
    assert.equal(evidence.complete, true);
  }
});

test("LH-R16-Q: equivalence verification never modifies records or resolved stages", () => {
  for (const id of ["LH-R16-A", "LH-R16-N", "LH-R16-P", "LH-R16-Q"]) {
    for (const q of byId[id].equivalence) {
      const sa = resolveHistory(q.a)[q.a_stage], sb = resolveHistory(q.b)[q.b_stage];
      const snapshot = JSON.stringify([sa, sb]);
      lawEquivalence(sa, sb, { mappingOf });
      assert.equal(JSON.stringify([sa, sb]), snapshot, id);
    }
  }
});
