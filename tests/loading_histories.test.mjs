// Loading Histories regression tests (CIVITA-ADR-EDB-0021, LH-D01 to LH-D21).
// Every record exercised here is synthetic and is not a published experimental measurement.
// Expected numerical values come from the independent Python reference in
// tests/reference/loading_histories_reference.py, not from the implementation under test.
import assert from "node:assert/strict";
import { execFileSync } from "node:child_process";
import { readFileSync } from "node:fs";
import test from "node:test";
import {
  ADDITIONAL_CONTROL_QUANTITY_COUNT, FUNDAMENTAL_QUANTITY_COUNT, LoadingHistoriesDependencyError, LoadingHistoriesResourceError,
  VOCABULARIES, buildLoadingHistoriesValidationSchema, checkLoadingHistoriesResources, createLoadingHistoriesAjv,
  createLoadingHistoriesValidator, loadAuthoritativeLoadingHistoriesResources,
} from "../tools/validation/loading_histories.mjs";
import {
  BREAKPOINT_TOLERANCE, RELATIVE_TOLERANCE, TEMPORAL_PARAMETRIZATIONS, assessChronology, cyclePosition, decimate, evaluateHistory,
  evaluationExtent, evolutionEvidence, locateHistory, nearlyEqual, residualConsistent, resolveHistory, resolveStage, sampleStage,
  stageDomain, waveform,
} from "../tools/loading_histories/temporal.mjs";

const root = new URL("../", import.meta.url);
const read = (file) => JSON.parse(readFileSync(new URL(file, root), "utf8"));
const source = read("loading_histories.schema.json");
const scenarios = read("tests/fixtures/loading_histories_reference_scenarios.json");
const numerical = read("tests/fixtures/loading_histories_numerical_references.json");
const cases = read("tests/fixtures/loading_histories_validation_cases.json");
const regression = read("tests/fixtures/loading_histories_regression_cases.json");
const resources = loadAuthoritativeLoadingHistoriesResources();
const { validateLoadingHistory, classifyLoadingHistoryQualifiers, schema } = createLoadingHistoriesValidator({ resources });

const codes = (list) => [...new Set(list.map((e) => e.code))].sort();
const base = (extra = {}) => ({ loading_id: "LDG0001", source_id: "SRC0001", test_id: "TST0001", loading_category: "mechanical", ...extra });

function close(actual, expected) {
  if (expected === null) return actual === undefined;
  if (actual === undefined) return false;
  const near = (a, b) => nearlyEqual(a, b, 0, RELATIVE_TOLERANCE) || Math.abs(a - b) < 1e-12;
  if (Array.isArray(expected)) return Array.isArray(actual) && actual.length === expected.length && actual.every((a, i) => near(a, expected[i]));
  return typeof actual === "number" && near(actual, expected);
}

// ------------------------------------------------------------------------------------------- resources

test("authoritative resources pass the resource consistency checks", () => {
  assert.deepEqual(checkLoadingHistoriesResources(resources), []);
});

test("approved vocabulary sizes (specification sections 7 to 16)", () => {
  for (const [key, spec] of Object.entries(VOCABULARIES)) {
    const vocab = read(`concrete-experimental-database-vocab/${spec.file}`);
    assert.equal(vocab.entries.length, spec.count, `${spec.file}`);
    assert.equal(vocab.metadata.version, "1.0.0", key);
    assert.equal(vocab.metadata.status, "draft", key);
  }
  const quantities = read("concrete-experimental-database-vocab/loading_quantities.json").entries;
  assert.equal(quantities.filter((q) => q.quantity_class === "fundamental_external").length, FUNDAMENTAL_QUANTITY_COUNT);
  assert.equal(quantities.filter((q) => q.quantity_class === "additional_control").length, ADDITIONAL_CONTROL_QUANTITY_COUNT);
  assert.equal(quantities.length, 61);
});

test("loading categories use the approved identifiers (fluid_transport, not hydraulic)", () => {
  const ids = read("concrete-experimental-database-vocab/loading_categories.json").entries.map((t) => t.term);
  assert.deepEqual(ids.slice().sort(), ["chemical", "electrical", "fluid_transport", "hygral", "magnetic", "mechanical", "radiative", "thermal"]);
});

test("the nine approved temporal parametrizations are defined in schema, vocabulary and module", () => {
  const vocab = read("concrete-experimental-database-vocab/temporal_parametrizations.json").entries.map((t) => t.term).sort();
  assert.deepEqual(vocab, [...TEMPORAL_PARAMETRIZATIONS].sort());
  assert.deepEqual(Object.keys(source.$defs.temporal_parametrizations.$defs).sort(), vocab);
  assert.equal(vocab.length, 9);
});

test("additional control quantities are not admissible loading quantities", () => {
  const additional = read("concrete-experimental-database-vocab/loading_quantities.json").entries.filter((q) => q.quantity_class === "additional_control");
  for (const q of additional) {
    const r = validateLoadingHistory(base({ loading_quantity: q.term }));
    assert.equal(r.valid, false, q.term);
  }
});

test("units missing from the Units Library are recorded as dependencies, not invented", () => {
  const quantities = read("concrete-experimental-database-vocab/loading_quantities.json").entries;
  const missing = quantities.filter((q) => q.si_reference_unit && q.si_reference_unit.units_library_term === null).map((q) => q.term).sort();
  assert.deepEqual(missing, ["angular_acceleration", "body_force_density", "chemical_potential", "curvature", "electric_field", "magnetic_field_strength",
    "molar_flux", "particle_fluence", "particle_flux", "volumetric_heat_source"]);
  const units = new Set(resources.unitsLibrary.entries);
  for (const q of quantities) if (q.si_reference_unit && q.si_reference_unit.units_library_term) assert.ok(units.has(q.si_reference_unit.units_library_term), q.term);
});

test("the source schema fails closed and the builder resolves every vocabulary and unit", () => {
  assert.deepEqual(source.properties.loading_category.not, {});
  assert.deepEqual(source.properties.unit.not, {});
  const built = buildLoadingHistoriesValidationSchema(resources);
  assert.ok(Array.isArray(built.properties.loading_category.enum));
  assert.equal(built.properties.loading_category.enum.length, 8);
  assert.equal(built.properties.loading_quantity.enum.length, FUNDAMENTAL_QUANTITY_COUNT);
  const ajv = createLoadingHistoriesAjv();
  assert.doesNotThrow(() => ajv.compile(built));
  const printed = JSON.parse(execFileSync(process.execPath, ["build_loading_histories_schema.mjs"], { cwd: root }));
  assert.deepEqual(printed, schema);
});

test("the Ajv strict-mode source schema has the approved top-level properties", () => {
  assert.deepEqual(source.required, ["loading_id", "source_id", "test_id", "loading_category"]);
  assert.equal(source.additionalProperties, false);
  assert.deepEqual(Object.keys(source.properties).sort(), ["application_parameters", "boundary_interface_associations", "condition_basis", "control",
    "loading_category", "loading_id", "loading_quantity", "notes", "qualifiers", "source_id", "temporal_evolution", "test_id", "unit", "value_type"].sort());
  assert.equal(source.metadata.version, "1.0.0");
  assert.equal(source.metadata.status, "draft");
});

test("a missing common Units Library is a dependency error", () => {
  assert.throws(() => loadAuthoritativeLoadingHistoriesResources({ commonSchemaDir: "/nonexistent-civita-schema" }), LoadingHistoriesDependencyError);
});

test("damaged resources are rejected", () => {
  const damaged = structuredClone(resources);
  damaged.loadingCategories.entries.pop();
  assert.ok(checkLoadingHistoriesResources(damaged).length > 0);
  assert.throws(() => createLoadingHistoriesValidator({ resources: damaged }), LoadingHistoriesResourceError);
});

// ------------------------------------------------------------------------------------- reference scenarios

test("28 synthetic reference scenarios LH-EX01 to LH-EX28", () => {
  assert.equal(scenarios.scenarios.length, 28);
  assert.deepEqual(scenarios.scenarios.map((s) => s.id), Array.from({ length: 28 }, (_, i) => `LH-EX${String(i + 1).padStart(2, "0")}`));
  assert.equal(scenarios.metadata.synthetic, true);
  for (const s of scenarios.scenarios) assert.equal(s.synthetic, true, s.id);
});

for (const s of scenarios.scenarios) {
  test(`${s.id}: ${s.title}`, () => {
    const byId = Object.fromEntries(s.records.map((r) => [r.loading_id, r]));
    for (const record of s.records) {
      const before = structuredClone(record);
      const result = validateLoadingHistory(record);
      const expected = s.expected[record.loading_id];
      assert.equal(result.valid, expected.valid, `${record.loading_id}: ${JSON.stringify(result.errors)}`);
      assert.deepEqual(codes(result.errors), expected.error_codes);
      assert.deepEqual(codes(result.warnings), expected.warning_codes);
      assert.deepEqual(record, before, "records are never modified");
    }
    for (const e of s.evaluations) {
      const got = evaluateHistory(byId[e.loading_id], e.t, e.side, { openEnded: e.open_ended });
      assert.ok(close(got?.value, e.expected), `${e.loading_id} t=${e.t} ${e.side}: got ${JSON.stringify(got?.value)}, expected ${JSON.stringify(e.expected)}`);
    }
  });
}

test("LH-EX28 introduces no repetition-reference field", () => {
  const ex28 = scenarios.scenarios.find((s) => s.id === "LH-EX28");
  for (const r of ex28.records) {
    assert.ok(!Object.keys(r).some((k) => /repeat|repetition/.test(k)));
    assert.equal(r.test_id, "TST0029");
  }
  assert.ok(!Object.keys(source.properties).some((k) => /repeat|repetition/.test(k)));
});

// ------------------------------------------------------------------------------------ numerical references

for (const c of numerical.cases) {
  test(`numerical reference ${c.id}`, () => {
    const record = base({ loading_id: "LDG0900", loading_quantity: "force", temporal_evolution: [c.stage] });
    const result = validateLoadingHistory(record);
    assert.equal(result.valid, true, JSON.stringify(result.errors));
    for (const e of c.evaluations) {
      const got = evaluateHistory(record, e.t, e.side, { openEnded: c.open_ended });
      assert.ok(close(got?.value, e.expected), `t=${e.t} ${e.side}: got ${JSON.stringify(got?.value)}, expected ${JSON.stringify(e.expected)}`);
    }
  });
}

// --------------------------------------------------------------------------------------- validation cases

test("focused validation cases cover positive, structural, semantic and warning outcomes", () => {
  const prefixes = new Set(cases.cases.map((c) => c.id.split("-")[0]));
  assert.deepEqual([...prefixes].sort(), ["POS", "SEM", "STR", "WRN"]);
  assert.ok(cases.cases.length >= 200);
});

for (const c of cases.cases) {
  test(`validation case ${c.id}`, () => {
    const result = validateLoadingHistory(c.record);
    const errors = codes(result.errors);
    if (c.id.startsWith("STR")) {
      assert.equal(result.valid, false);
      assert.ok(errors.every((e) => e.startsWith("schema_")), JSON.stringify(errors));
      assert.ok(c.expected.error_codes.some((e) => errors.includes(e)), `${JSON.stringify(errors)} lacks ${JSON.stringify(c.expected.error_codes)}`);
      return;
    }
    assert.equal(result.valid, c.expected.valid, JSON.stringify(result.errors));
    assert.deepEqual(errors, c.expected.error_codes);
    assert.deepEqual(codes(result.warnings), c.expected.warning_codes);
  });
}

test("every semantic error and warning code is exercised by at least one case", () => {
  const exercised = new Set([...cases.cases, ...regression.cases].flatMap((c) => [...c.expected.error_codes, ...c.expected.warning_codes]));
  const sourceText = readFileSync(new URL("tools/validation/loading_histories.mjs", root), "utf8") + readFileSync(new URL("tools/loading_histories/temporal.mjs", root), "utf8");
  const declared = new Set([...sourceText.matchAll(/(?:err|issue)\((?:"(?:error|warning)", )?"([a-z_]+)"/g)].map((m) => m[1]));
  // Defensive codes not reachable through schema-valid records are exercised directly below.
  const defensive = new Set(["error", "warning", "tabulated_row_length_inconsistent"]);
  const missing = [...declared].filter((code) => !exercised.has(code) && !defensive.has(code));
  assert.deepEqual(missing, []);
});

test("defensive check: inconsistent tabulated row lengths in a directly resolved stage", () => {
  const stage = resolveStage({ type: "tabulated", parameters: { values: [[0, 1], [1, 1, 2, 3]] } }, { components: 1 });
  assert.ok(stage.issues.some((i) => i.code === "tabulated_row_length_inconsistent"));
  assert.equal(stage.evaluate(0), undefined);
});

// ------------------------------------------------------------------------------------- incomplete information

test("the minimal record has no diagnostics and no assumed values", () => {
  const result = validateLoadingHistory(base());
  assert.deepEqual(result, { valid: true, errors: [], warnings: [], unverified: [], limitations: [], derived: result.derived });
  assert.deepEqual(result.derived, []);
});

test("incomplete information is admissible and never completed by defaults", () => {
  const record = base({ loading_quantity: "force", temporal_evolution: [{ type: "sinusoidal", parameters: { frequency: 2 } }] });
  const result = validateLoadingHistory(record);
  assert.equal(result.valid, true);
  assert.deepEqual(result.warnings, []);
  assert.equal(evaluateHistory(record, 0), undefined);
  const stage = resolveStage(record.temporal_evolution[0]);
  assert.equal(stage.derived.period, 0.5);
  assert.equal(stage.law, undefined, "no phase, midpoint or amplitude is assumed");
});

test("unit dimensions are reported as unverified, not verified", () => {
  const result = validateLoadingHistory(base({ loading_quantity: "force", unit: "kN" }));
  assert.equal(result.valid, true);
  assert.deepEqual(codes(result.unverified), ["unit_dimension_unverified"]);
});

// --------------------------------------------------------------------------------------- temporal behaviour

test("periodic waveforms: phase convention, right continuity and left limits", () => {
  assert.equal(waveform("sinusoidal", {}, 0), -1);
  assert.ok(Math.abs(waveform("sinusoidal", {}, 0.25)) < 1e-15);
  assert.equal(waveform("rectangular", { duty: 0.4 }, 0.4, "right"), -1);
  assert.equal(waveform("rectangular", { duty: 0.4 }, 0.4, "left"), 1);
  assert.equal(waveform("rectangular", { duty: 0.4 }, 0, "right"), 1);
});

test("fractional cycles and terminal boundaries do not start an additional cycle", () => {
  const record = base({ loading_quantity: "force", temporal_evolution: [{ type: "rectangular", begin_time: 0,
    parameters: { minimum_value: 0, maximum_value: 1, period: 1, duty_cycle: 0.5, phase: 0, number_of_cycles: 2 } }] });
  assert.equal(evaluateHistory(record, 2).value, 0, "terminal value is the left limit (lower level), not a new upper cycle");
  assert.equal(evaluateHistory(record, 2.0000001), undefined);
  const half = structuredClone(record);
  half.temporal_evolution[0].parameters.number_of_cycles = 1.25;
  assert.equal(evaluateHistory(half, 1.25).value, 1);
});

test("shared boundaries: the incoming stage governs; the outgoing stage gives the left limit", () => {
  const record = base({ loading_quantity: "force", temporal_evolution: [
    { type: "constant", begin_time: 0, end_time: 1, parameters: { value: 1 } },
    { type: "constant", begin_time: 1, end_time: 2, transition: "discontinuous", parameters: { value: 2 } }] });
  assert.equal(evaluateHistory(record, 1).value, 2);
  assert.equal(evaluateHistory(record, 1, "left").value, 1);
});

test("no interpolation, extrapolation or gap filling", () => {
  const record = base({ loading_quantity: "force", temporal_evolution: [
    { type: "tabulated", parameters: { values: [[0, 1], [2, 3]] } },
    { type: "constant", begin_time: 5, end_time: 6, parameters: { value: 0 } }] });
  assert.equal(evaluateHistory(record, 1), undefined);
  assert.equal(evaluateHistory(record, 3), undefined);
  assert.equal(evaluateHistory(record, -0.5), undefined);
  assert.equal(evaluateHistory(record, 2).value, 3);
});

test("stage control completely replaces the inherited control; incomparable quantities are not joined", () => {
  const record = scenarios.scenarios.find((s) => s.id === "LH-EX08").records[0];
  const [first, second] = resolveHistory(record);
  assert.equal(first.temporal.role, "loading_quantity");
  assert.equal(second.temporal.role, "control_target");
  assert.equal(second.temporal.quantity, "crack_mouth_opening_displacement");
  assert.equal(second.control.measurement_device_ids[0], "DEV0001");
  assert.equal(second.control.target_unit, "mm");
});

test("numerical tolerance is computational and symmetric", () => {
  assert.equal(RELATIVE_TOLERANCE, 1e-9);
  assert.ok(BREAKPOINT_TOLERANCE <= 1e-12);
  assert.ok(nearlyEqual(0.1 + 0.2, 0.3));
  assert.ok(!nearlyEqual(1, 1 + 1e-6));
  assert.ok(nearlyEqual(1e12, 1e12 * (1 + 5e-10)));
  assert.ok(!nearlyEqual(1e-15, 2e-15));
  assert.ok(nearlyEqual(0, 1e-20, 1e-9), "an explicit scale bounds the near-zero comparison");
});

// ------------------------------------------------------------------------------------------- sampling

test("large-cycle histories are sampled as an envelope band for display", () => {
  const record = structuredClone(scenarios.scenarios.find((s) => s.id === "LH-EX05").records[0]);
  delete record.temporal_evolution[0].termination_criteria; // an established intrinsic duration (LH-R07a)
  const [stage] = resolveHistory(record);
  const sample = sampleStage(stage, { tMin: 0, tMax: 400000 });
  assert.ok(sample.band, "two million cycles are displayed as a band");
  assert.equal(sample.band.min[0], -400);
  assert.equal(sample.band.max[0], -40);
});

test("rectangular samples never draw a line across a discontinuity", () => {
  const record = scenarios.scenarios.find((s) => s.id === "LH-EX12").records[0];
  const [stage] = resolveHistory(record);
  const sample = sampleStage(stage, { tMin: 0, tMax: 345600 });
  for (const segment of sample.segments) {
    for (let i = 1; i < segment.length; i += 1) assert.ok(!(segment[i][0] === segment[i - 1][0] && segment[i][1][0] !== segment[i - 1][1][0]));
    const values = new Set(segment.map((p) => p[1][0]));
    assert.equal(values.size, 1, "each rectangular segment is a single level");
  }
  assert.ok(sample.openMarkers.length > 0);
});

test("tabulated samples are discrete markers without implied interpolation", () => {
  const record = scenarios.scenarios.find((s) => s.id === "LH-EX11").records[0];
  const [stage] = resolveHistory(record);
  const sample = sampleStage(stage, {});
  assert.equal(sample.points.length, 4);
  assert.equal(sample.segments.length, 0);
});

test("decimation keeps the extrema of every bucket", () => {
  const points = Array.from({ length: 10000 }, (_, i) => [i, [Math.sin(i / 7) + (i === 5000 ? 10 : 0)]]);
  const reduced = decimate(points, 500);
  assert.ok(reduced.length <= 1000);
  assert.ok(reduced.some((p) => p[1][0] > 9));
});

// ------------------------------------------------------------------------- corrective regression cases (LH-T08.1d)

test("corrective regression lists A to P are present and traceable", () => {
  const lists = new Set(regression.cases.map((c) => c.id.split("-")[1][0]));
  assert.deepEqual([...lists].sort(), ["A", "B", "C", "D", "E", "F", "G", "H", "I", "J", "K", "L", "M", "N", "P"]);
  for (const c of regression.cases) {
    assert.ok(c.traces.length > 0 && c.traces.every((x) => /^LH-(R0[1-9]a?|R1[0-9]|F[0-2][0-9]|II[0-3][0-9]|AC[01][0-9])$/.test(x)), c.id);
    assert.equal(c.synthetic, true, c.id);
  }
  assert.equal(regression.metadata.synthetic, true);
});

for (const c of regression.cases) {
  test(`regression ${c.id}: ${c.description.slice(0, 70)}`, () => {
    const before = structuredClone(c.record);
    const result = validateLoadingHistory(c.record);
    const errors = codes(result.errors);
    if (c.expected.error_codes.some((e) => e.startsWith("schema_"))) {
      assert.equal(result.valid, false);
      assert.ok(c.expected.error_codes.every((e) => errors.includes(e)), `${JSON.stringify(errors)} lacks ${JSON.stringify(c.expected.error_codes)}`);
    } else {
      assert.equal(result.valid, c.expected.valid, JSON.stringify(result.errors));
      assert.deepEqual(errors, c.expected.error_codes);
      assert.deepEqual(codes(result.warnings), c.expected.warning_codes);
    }
    if (c.expected.qualifier_classification) assert.deepEqual(classifyLoadingHistoryQualifiers(c.record), c.expected.qualifier_classification);
    for (const e of c.evaluations) {
      const label = `t=${e.t} ${e.side}${e.open_ended ? " openEnded" : ""}`;
      const located = locateHistory(c.record, e.t, e.side, { openEnded: e.open_ended });
      assert.ok(close(located?.value, e.expected), `${label}: got ${JSON.stringify(located?.value)}, expected ${JSON.stringify(e.expected)}`);
      if ("governing" in e) {
        if (e.governing === null) assert.equal(located, undefined, `${label}: no stage governs`);
        else {
          assert.ok(located, `${label}: a governing stage is expected`);
          assert.deepEqual([located.stageIndex, located.constituentIndex ?? null], e.governing, label);
          assert.equal(located.ownership, "established", `${label}: established ownership`);
          assert.equal(located.conditional, false, `${label}: not conditional`);
        }
      }
      if ("conditional_stage" in e) {
        // LH-R07a / LH-F21: a conditional open-ended value never identifies an established governing stage.
        assert.ok(located, `${label}: a conditional value is expected`);
        assert.equal(located.stageIndex, undefined, `${label}: no established governing stage`);
        assert.equal(located.conditionalStageIndex, e.conditional_stage, label);
        assert.equal(located.conditional, true, label);
        assert.equal(located.ownership, "conditional", label);
      }
      for (const [key, prop] of [["quantity", "quantity"], ["unit", "unit"], ["value_type", "valueType"]]) {
        if (key in e) assert.equal(located?.[prop] ?? null, e[key], `${label}: ${key}`);
      }
      const evaluated = evaluateHistory(c.record, e.t, e.side, { openEnded: e.open_ended });
      assert.ok(close(evaluated?.value, e.expected), `${label}: evaluateHistory`);
    }
    assert.deepEqual(c.record, before, "records are never modified");
  });
}

test("LH-R01: value types and SI reference units of the 20 additional control quantities", () => {
  const quantities = Object.fromEntries(read("concrete-experimental-database-vocab/loading_quantities.json").entries.map((q) => [q.term, q]));
  const expected = regression.additional_control_quantities;
  assert.equal(Object.keys(expected).length, ADDITIONAL_CONTROL_QUANTITY_COUNT);
  for (const [term, [valueTypes, symbol]] of Object.entries(expected)) {
    assert.equal(quantities[term].quantity_class, "additional_control", term);
    assert.deepEqual(quantities[term].value_types, valueTypes, term);
    assert.equal(quantities[term].si_reference_unit.symbol, symbol, term);
  }
  for (const q of Object.values(quantities)) {
    assert.ok(Array.isArray(q.value_types) && q.value_types.length > 0, `${q.term}: value types`);
    assert.ok(q.si_reference_unit && typeof q.si_reference_unit.symbol === "string", `${q.term}: SI reference unit`);
  }
  assert.equal(quantities.curvature.si_reference_unit.units_library_term, null, "m⁻¹ is absent from the Units Library: a recorded dependency");
});

test("LH-R03: residuals are compared with the largest participating magnitude", () => {
  assert.ok(residualConsistent(1e-10, 1));
  assert.ok(!residualConsistent(1e-8, 1));
  assert.ok(residualConsistent(0.4, 1e9));
  assert.ok(residualConsistent(0, 0));
});

test("LH-R07a: evaluation extent of event-dependent and unknown-duration stages", () => {
  const [event] = resolveHistory(base({ loading_quantity: "force", temporal_evolution: [{ type: "linear", begin_time: 0, end_time: 10, parameters: { initial_value: 0, rate: 1 }, termination_criteria: [{ type: "specimen_failure" }] }] }));
  assert.deepEqual(evaluationExtent(event), { begin: 0, end: 0, point: true, restricted: true });
  assert.equal(evaluationExtent(event, { openEnded: true }).end, 10);
  assert.equal(evaluationExtent(event, { openEnded: true }).point, false);
  const [unknownBegin] = resolveHistory(base({ loading_quantity: "force", temporal_evolution: [{ type: "constant", parameters: { value: 1 } }] }));
  assert.equal(evaluationExtent(unknownBegin), undefined);
});

test("LH-R07a: sampling of an event-dependent stage shows the initial point only, with an explanatory note", () => {
  const record = scenarios.scenarios.find((s) => s.id === "LH-EX05").records[0];
  const [stage] = resolveHistory(record);
  const sample = sampleStage(stage, { tMin: 0, tMax: 400000 });
  assert.equal(sample.band, undefined);
  assert.equal(sample.points.length, 1);
  assert.equal(sample.points[0][1][0], -400);
  assert.match(sample.note, /actual stage duration is not established/);
});

test("LH-R05: repeated-sequence samples are split by constituent effective quantity", () => {
  const c = regression.cases.find((x) => x.id === "REG-D02");
  const [stage] = resolveHistory(c.record);
  const sample = sampleStage(stage, { tMin: 0, tMax: 20 });
  assert.ok(Array.isArray(sample.parts) && sample.parts.length === 2);
  const quantities = sample.parts.map((p) => p.temporal.quantity).sort();
  assert.deepEqual(quantities, ["crack_mouth_opening_displacement", "force"]);
});

test("LH-R05: repetition-boundary markers of a previous-interpolated tabulated reference sequence", () => {
  const c = regression.cases.find((x) => x.id === "REG-C01");
  const [stage] = resolveHistory(c.record);
  const sample = sampleStage(stage, { tMin: 0, tMax: 4 });
  const key = (points) => points.map(([t, v]) => `${t}:${v[0]}`).sort();
  assert.deepEqual(key(sample.openMarkers), ["2:8", "4:0"], "excluded: the non-governing observation at 2 s and the left limit at 4 s");
  assert.ok(key(sample.segments.flat()).includes("4:8"), "the final observation at 4 s belongs to the history");
  assert.equal(sample.segments.filter((segment) => segment.length === 1 && segment[0][0] === 4 && segment[0][1][0] === 0).length, 0,
    "the terminal boundary starts no additional repetition");
});

test("LH-R08: established values 1, 3, 2 across gaps demonstrate a reversal; 1, 2, 3 do not establish monotonicity", () => {
  const evidence = (values) => evolutionEvidence(resolveHistory(base({ loading_quantity: "force", temporal_evolution: values.map((v, i) => ({ type: "constant", begin_time: 2 * i, end_time: 2 * i + 1, parameters: { value: v } })) })),
    () => ({ kind: "numeric", factor: 1, key: "external" }));
  const a = evidence([1, 3, 2]);
  assert.deepEqual([...a.directions].sort(), [-1, 1]);
  const b = evidence([1, 2, 3]);
  assert.deepEqual([...b.directions], [1]);
  assert.equal(b.complete, false);
});

// ------------------------------------------------------------------------- LH-T08.3 diagnostics and invariants

const regressionCase = (id) => regression.cases.find((x) => x.id === id);

test("LH-F17: a definitive overlap identifies the stages, the derived beginning and the overlap", () => {
  const { record } = regressionCase("REG-J11");
  const overlap = validateLoadingHistory(record).errors.find((e) => e.code === "stage_overlap");
  assert.ok(overlap);
  assert.equal(overlap.details.stage, 1);
  assert.equal(overlap.details.preceding_stage, 0);
  assert.equal(overlap.details.begin_source, "derived");
  assert.ok(nearlyEqual(overlap.details.begin, 2));
  assert.ok(nearlyEqual(overlap.details.preceding_end, 5));
  assert.match(overlap.message, /derived/);
  const { conflicts } = assessChronology(resolveHistory(record));
  assert.ok(conflicts.length === 1 && nearlyEqual(conflicts[0].from, 2) && nearlyEqual(conflicts[0].to, 5));
});

test("LH-F19: an unresolved domain is reported as a limitation with its candidate boundaries, not as an overlap", () => {
  const { record } = regressionCase("REG-J13");
  const result = validateLoadingHistory(record);
  assert.equal(result.valid, true);
  const limitation = result.limitations.find((l) => l.details?.unresolved_domain);
  assert.ok(limitation, JSON.stringify(result.limitations));
  const domain = limitation.details.unresolved_domain;
  assert.deepEqual([...domain.candidate_begin_times].sort(), [0.5, 1]);
  assert.deepEqual(domain.established, [1, 2]);
  const stage = resolveHistory(record)[1];
  const d = stageDomain(stage);
  assert.equal(d.status, "unresolved");
  assert.deepEqual([d.certainBegin, d.certainEnd, d.envelopeBegin, d.envelopeEnd], [1, 2, 0.5, 2]);
});

test("LH-F22: cyclePosition reduces large times to a local phase without boundary snapping of interior positions", () => {
  const near = (a, b) => Math.abs(a - b) < 1e-12;
  for (const [tau, T, k, r] of [[1e12 + 0.25, 1, 1e12, 0.25], [1e12 + 0.5, 1, 1e12, 0.5], [1e12, 1, 1e12, 0], [7.5, 2.5, 3, 0], [2.5, 2.5, 1, 0]]) {
    const p = cyclePosition(tau, T);
    assert.equal(p.k, k, `k at ${tau}`);
    assert.ok(near(p.r, r), `r at ${tau}: ${p.r}`);
    assert.ok(p.r >= 0 && p.r < T);
  }
  assert.equal(cyclePosition(1e12 + 0.25, 1).boundary, false);
  assert.equal(cyclePosition(1e12, 1).boundary, true);
});

// Invariants over every regression record (LH-T08.3 Part III): stated once, checked on the whole corpus.
const probeTimes = (record) => {
  const times = new Set();
  for (const s of resolveHistory(record)) {
    for (const t of [s.begin, s.end, ...(s.constituents ?? []).flatMap((c) => [c.begin, c.end])]) if (Number.isFinite(t)) times.add(t);
  }
  const sorted = [...times].sort((a, b) => a - b).filter((t) => Math.abs(t) < 1e6);
  const probes = new Set(sorted);
  for (let i = 0; i + 1 < sorted.length; i += 1) for (const f of [0.25, 0.5, 0.75]) probes.add(sorted[i] + f * (sorted[i + 1] - sorted[i]));
  return [...probes].sort((a, b) => a - b);
};

test("invariant: no established governing stage inside a definitive chronology conflict", () => {
  for (const c of regression.cases) {
    if (c.expected.error_codes.some((e) => e.startsWith("schema_"))) continue;
    const { conflicts } = assessChronology(resolveHistory(c.record));
    for (const { from, to } of conflicts) {
      const mid = (from + to) / 2;
      assert.equal(locateHistory(c.record, mid), undefined, `${c.id} at ${mid}`);
      assert.equal(locateHistory(c.record, mid, "right", { openEnded: true })?.stageIndex, undefined, `${c.id} at ${mid} openEnded`);
    }
  }
});

test("invariant: conditional values never carry an established governing stage, and default evaluation is never conditional", () => {
  for (const c of regression.cases) {
    if (c.expected.error_codes.some((e) => e.startsWith("schema_"))) continue;
    for (const t of probeTimes(c.record)) {
      const located = locateHistory(c.record, t);
      if (located) assert.equal(located.conditional, false, `${c.id} at ${t}`);
      const open = locateHistory(c.record, t, "right", { openEnded: true });
      if (open?.conditional) {
        assert.equal(open.stageIndex, undefined, `${c.id} at ${t}`);
        assert.equal(open.ownership, "conditional");
      }
    }
  }
});

test("invariant: no value is evaluated outside the established domain of an unresolved stage", () => {
  for (const c of regression.cases) {
    if (c.expected.error_codes.some((e) => e.startsWith("schema_"))) continue;
    const stages = resolveHistory(c.record);
    stages.forEach((s, i) => {
      const d = stageDomain(s);
      if (d.status !== "unresolved") return;
      for (const t of probeTimes(c.record)) {
        const outside = (d.certainBegin === undefined || t < d.certainBegin) || (d.certainEnd !== undefined && t > d.certainEnd);
        if (outside && t >= d.envelopeBegin && (d.envelopeEnd === undefined || t <= d.envelopeEnd)) {
          assert.notEqual(locateHistory(c.record, t)?.stageIndex, i, `${c.id} stage ${i} at ${t}`);
        }
      }
    });
  }
});

test("invariant: histories classified monotonic-consistent are monotonic on a dense evaluation grid", () => {
  let checked = 0;
  for (const c of regression.cases) {
    if (c.expected.qualifier_classification?.monotonic !== "consistent") continue;
    const values = [];
    for (const t of probeTimes(c.record)) {
      for (const side of ["left", "right"]) {
        const v = evaluateHistory(c.record, t, side)?.value;
        const x = Array.isArray(v) ? v[0] : v;
        if (Number.isFinite(x)) values.push(x);
      }
    }
    const diffs = values.slice(1).map((v, i) => v - values[i]).filter((d) => Math.abs(d) > 1e-9);
    assert.ok(diffs.every((d) => d > 0) || diffs.every((d) => d < 0), `${c.id}: ${JSON.stringify(values)}`);
    checked += 1;
  }
  assert.ok(checked >= 8, `${checked} monotonic-consistent cases checked`);
});

test("LH-F16 / LH-R05: the Browser samples of a fractional final repetition end at the executed terminal time", () => {
  const end = (id) => {
    const [stage] = resolveHistory(regressionCase(id).record);
    const sample = sampleStage(stage, { tMin: stage.begin, tMax: stage.end });
    return sample.segments.map((segment) => segment.at(-1)).sort((a, b) => a[0] - b[0]).at(-1);
  };
  assert.deepEqual(end("REG-J01"), [1, [4]], "half of the 0 -> 8 ramp ends at 4 N at 1 s");
  assert.deepEqual(end("REG-J18"), [3, [1]], "the truncated constant constituent is drawn to 3 s");
  assert.deepEqual(end("REG-K02"), [3, [4]]);
});

test("invariant: every sampled point lies within its stage domain and equals the stage law (right value or left limit)", () => {
  let checked = 0;
  for (const c of regression.cases) {
    if (c.expected.error_codes.some((e) => e.startsWith("schema_"))) continue;
    const stages = resolveHistory(c.record);
    // The Browser draws nothing for a record with stage errors.
    if (stages.some((stage) => (stage.issues ?? []).some((issue) => issue.severity === "error"))) continue;
    for (const stage of stages) {
      if (stage.begin === undefined || stage.end === undefined || stage.end - stage.begin > 1e6) continue;
      const sample = sampleStage(stage, { tMin: stage.begin, tMax: stage.end, maxCycles: 200, maxPoints: 4000 });
      for (const part of sample.parts ?? [sample]) {
        for (const [t, v] of [...part.segments.flat(), ...part.points]) {
          assert.ok(t >= stage.begin - 1e-9 && t <= stage.end + 1e-9, `${c.id}: sample at ${t} outside [${stage.begin}, ${stage.end}]`);
          const same = (side) => { const w = stage.evaluate(t, side, { openEnded: true }); return w && w.every((x, k) => nearlyEqual(x, v[k], 0) || Math.abs(x - v[k]) < 1e-9); };
          assert.ok(same("right") || same("left"), `${c.id}: sample ${JSON.stringify([t, v])}`);
          checked += 1;
        }
      }
    }
  }
  assert.ok(checked > 500, `${checked} samples checked`);
});

// ------------------------------------------------------------- LH-T08.3a: LH-R09, LH-R10 and LH-R11

test("LH-R09: the mandatory example governs 10 N at the fractional terminal boundary without activating B", () => {
  const { record } = regressionCase("REG-L01");
  const [stage] = resolveHistory(record);
  assert.ok(nearlyEqual(stage.end, 6));
  assert.deepEqual(stage.evaluate(6, "right"), [10]);
  assert.deepEqual(stage.evaluate(6, "left"), [10]);
  assert.deepEqual(evaluateHistory(record, 6)?.value, 10);
  assert.equal(evaluateHistory(record, 6.5), undefined, "no further constituent or repetition");
  const sample = sampleStage(stage, { tMin: 0, tMax: 6 });
  assert.ok(!sample.segments.flat().some(([t, v]) => t === 6 && v[0] === 20), "B is not drawn at 6 s");
});

test("LH-R09 / LH-R10: an explicitly included single point at the fractional terminal coordinate governs it", () => {
  const { record } = regressionCase("REG-L11");
  const [stage] = resolveHistory(record);
  assert.deepEqual(stage.evaluate(2, "right"), [20], "the incoming constituent B governs the internal boundary");
  assert.deepEqual(stage.evaluate(6, "right"), [30], "the terminal point governs the terminal boundary");
  assert.deepEqual(stage.evaluate(6, "left"), [10], "the left limit is that of the final executed interval");
  const sample = sampleStage(stage, { tMin: 0, tMax: 6 });
  const key = (points) => points.map(([t, v]) => `${t}:${v[0]}`).sort();
  assert.deepEqual(key(sample.points), ["6:30"]);
  assert.deepEqual(key(sample.openMarkers), ["2:30"], "the excluded point at the internal boundary is preserved as an open marker");
});

test("LH-R09: the individual sequence keeps its own terminal value; the assembled history uses the incoming stage", () => {
  const { record } = regressionCase("REG-L12");
  const [sequence, next] = resolveHistory(record);
  assert.deepEqual(sequence.evaluate(6, "right"), [10], "terminal value of the individual repeated sequence");
  assert.deepEqual(next.evaluate(6, "right"), [50]);
  assert.deepEqual(evaluateHistory(record, 6)?.value, 50);
  assert.equal(locateHistory(record, 6)?.stageIndex, 1);
  assert.deepEqual(evaluateHistory(record, 6, "left")?.value, 10);
});

test("LH-R10: duplicate point domains select no governing value and identify both stages", () => {
  for (const id of ["REG-M01", "REG-M03", "REG-M05", "REG-M18"]) {
    const { record } = regressionCase(id);
    const result = validateLoadingHistory(record);
    const duplicate = result.errors.find((e) => e.code === "stage_point_domain_duplicate");
    assert.ok(duplicate, `${id}: ${JSON.stringify(result.errors)}`);
    assert.ok(nearlyEqual(duplicate.details.time, 2));
    assert.notEqual(duplicate.details.stage, duplicate.details.preceding_stage);
    assert.equal(evaluateHistory(record, 2), undefined, `${id}: no value is selected at 2 s`);
    assert.equal(locateHistory(record, 2, "right", { openEnded: true })?.stageIndex, undefined, id);
  }
  const { record } = regressionCase("REG-M02");
  const sequence = validateLoadingHistory(record).errors.find((e) => e.code === "sequence_point_domain_duplicate");
  assert.ok(sequence && nearlyEqual(sequence.details.time, 2));
  assert.equal(evaluateHistory(record, 2), undefined);
});

test("LH-R10: independent loading histories may report point observations at the same time", () => {
  const point = (id, value) => base({ loading_id: id, loading_quantity: "force", temporal_evolution: [{ type: "tabulated", parameters: { values: [[2, value]] } }] });
  const a = point("LDG0001", 10);
  const b = point("LDG0002", 20);
  assert.equal(validateLoadingHistory(a).valid, true);
  assert.equal(validateLoadingHistory(b).valid, true);
  assert.deepEqual(evaluateHistory(a, 2)?.value, 10);
  assert.deepEqual(evaluateHistory(b, 2)?.value, 20);
});

test("LH-R10: translated reference points at internal repetition boundaries are not duplicates", () => {
  const { record } = regressionCase("REG-M13");
  assert.equal(validateLoadingHistory(record).valid, true);
  assert.deepEqual([2, 4].map((t) => evaluateHistory(record, t)?.value), [5, 5], "the initial point of the incoming repetition governs");
  assert.deepEqual(evaluateHistory(record, 6)?.value, 9, "the terminal point governs the final boundary");
});

test("LH-R10: points are preserved; validation neither deletes, merges, reorders nor perturbs them", () => {
  for (const id of ["REG-M01", "REG-M02", "REG-M10", "REG-M13", "REG-M15"]) {
    const { record } = regressionCase(id);
    const copy = structuredClone(record);
    validateLoadingHistory(record);
    classifyLoadingHistoryQualifiers(record);
    resolveHistory(record);
    assert.deepEqual(record, copy, id);
  }
});

test("invariant: no governing value at a coordinate shared by duplicate point domains", () => {
  let checked = 0;
  for (const c of regression.cases) {
    if (c.expected.error_codes.some((e) => e.startsWith("schema_"))) continue;
    const { conflicts } = assessChronology(resolveHistory(c.record));
    for (const conflict of conflicts.filter((x) => x.point)) {
      assert.equal(evaluateHistory(c.record, conflict.from), undefined, `${c.id} at ${conflict.from}`);
      checked += 1;
    }
  }
  assert.ok(checked >= 4, `${checked} duplicate point coordinates checked`);
});

test("LH-R11: periodic, cyclic and stepwise contradictions are errors; undetermined classifications add no diagnostic", () => {
  const qualifierCodes = new Set(["qualifier_periodic_violated", "qualifier_cyclic_violated", "qualifier_stepwise_violated"]);
  let undetermined = 0;
  for (const c of regression.cases.filter((x) => x.id.startsWith("REG-N"))) {
    const classes = classifyLoadingHistoryQualifiers(c.record);
    const errors = validateLoadingHistory(c.record).errors.map((e) => e.code).filter((code) => qualifierCodes.has(code));
    for (const q of ["periodic", "cyclic", "stepwise"]) {
      if (!(q in classes)) continue;
      assert.equal(errors.includes(`qualifier_${q}_violated`), classes[q] === "contradicted", `${c.id} ${q}: ${classes[q]}`);
      if (classes[q] === "undetermined") undetermined += 1;
    }
    assert.deepEqual(c.record.qualifiers, regressionCase(c.id).record.qualifiers, `${c.id}: qualifiers are never assigned or removed`);
  }
  assert.ok(undetermined >= 5, `${undetermined} undetermined classifications`);
});

test("committed fixtures match the independent Python reference", { skip: !hasPython() && "python3 is unavailable" }, () => {
  execFileSync("python3", ["tests/reference/loading_histories_reference.py", "--check"], { cwd: root, stdio: "pipe" });
});

function hasPython() {
  try { execFileSync("python3", ["--version"], { stdio: "ignore" }); return true; } catch { return false; }
}
