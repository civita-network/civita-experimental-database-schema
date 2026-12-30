// Regression tests of the Measurement Devices entity (CIVITA-ADR-EDB-0022, MD-T02). Every record below is synthetic test
// data, not experimental information. Cases MD-V01 to MD-V09 (valid) and MD-I10 to MD-I23 (invalid) are the minimum
// regression configurations of the Workstream 01.11 assignment, section 11.
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import test from "node:test";
import {
  APPROVED_MEASUREMENT_DEVICE_TYPES, APPROVED_PARAMETERS, CANONICAL_UNITS, COMMON_PROPERTIES, UNIT_VECTOR_TOLERANCE,
  buildMeasurementDevicesValidationSchema, checkMeasurementDevicesResources, createMeasurementDevicesValidator,
  loadAuthoritativeMeasurementDevicesResources, loadingHistoryMeasurementDeviceReferences, validateMeasurementDeviceReferences,
} from "../tools/validation/measurement_devices.mjs";

const commonSchemaDir = process.env.CIVITA_COMMON_SCHEMA_DIR;
const resources = loadAuthoritativeMeasurementDevicesResources();
const { validateMeasurementDeviceRecord, validationSchema, admissibleMeasurementDeviceTypes } = createMeasurementDevicesValidator();

const base = (extra = {}) => ({ measurement_device_id: "DEV0001", source_id: "SRC0001", test_id: "TST0001", measurement_device_type: "load_cell", ...extra });
const valid = (record) => {
  const result = validateMeasurementDeviceRecord(record);
  assert.deepEqual(result.errors, [], JSON.stringify(result.errors));
  assert.equal(result.valid, true);
  assert.deepEqual(result.warnings, []);
};
const invalid = (record, code, path) => {
  const result = validateMeasurementDeviceRecord(record);
  assert.equal(result.valid, false, `expected rejection of ${JSON.stringify(record)}`);
  if (code) assert.ok(result.errors.some((e) => e.code === code && (path === undefined || e.path === path)), JSON.stringify(result.errors));
  return result;
};
const PARAMETER_VALUES = { force_capacity: 100000, measurement_range: 10, gauge_length: 50, pressure_capacity: 2 };
const test1 = { test_id: "TST0001", source_id: "SRC0001" };
const test2 = { test_id: "TST0002", source_id: "SRC0001" };
const history = (devices, extra = {}) => ({
  loading_id: "LDG0001", source_id: "SRC0001", test_id: "TST0001", loading_category: "mechanical", loading_quantity: "force",
  value_type: "scalar", unit: "kN", control: { mode: "direct", measurement_device_ids: devices.control },
  temporal_evolution: [{ type: "linear", begin_time: 0, parameters: { initial_value: 0, rate: 0.5 },
    termination_criteria: [{ type: "specimen_failure", measurement_device_ids: devices.termination }] }],
  ...extra,
});

test("resources: vocabulary of the 18 approved MD-08 types, eight common properties, five parameter associations", () => {
  assert.deepEqual(checkMeasurementDevicesResources(resources), []);
  assert.deepEqual(admissibleMeasurementDeviceTypes, APPROVED_MEASUREMENT_DEVICE_TYPES);
  assert.equal(APPROVED_MEASUREMENT_DEVICE_TYPES.length, 18);
  assert.equal(COMMON_PROPERTIES.length, 8);
  assert.deepEqual(Object.keys(resources.schema.properties), COMMON_PROPERTIES);
  const associations = Object.entries(APPROVED_PARAMETERS).flatMap(([type, p]) => Object.keys(p).map((name) => `${type}.${name}`));
  assert.deepEqual(associations, ["load_cell.force_capacity", "displacement_transducer.measurement_range",
    "extensometer.gauge_length", "strain_gauge.gauge_length", "pressure_transducer.pressure_capacity"]);
  assert.deepEqual(resources.measurementDeviceTypes.entries.map((entry) => Object.keys(entry)), Array(18).fill(["term", "definition", "schema"]));
  assert.equal(resources.measurementDeviceTypes.metadata.version, "1.0.0");
  assert.equal(resources.schema.metadata.status, "draft");
  // The source fails closed; the generated schema admits exactly the vocabulary terms.
  assert.deepEqual(resources.schema.properties.measurement_device_type.not, {});
  assert.deepEqual(validationSchema.properties.measurement_device_type.enum, APPROVED_MEASUREMENT_DEVICE_TYPES);
});

test("resources: approved scientific definitions of MD-04 and MD-08 are carried verbatim", () => {
  const definitions = Object.fromEntries(resources.measurementDeviceTypes.entries.map(({ term, definition }) => [term, definition]));
  assert.equal(definitions.load_cell, "Instrument used to measure force.");
  assert.equal(definitions.humidity_sensor, "Instrument used to measure relative humidity in the specimen pore space or external environment.");
  assert.equal(definitions.adiabatic_calorimeter, "Instrument used to characterize heat evolution under nominally adiabatic conditions, typically through measurements of temperature evolution.");
  const parameter = (type, name) => resources.schema.$defs.measurement_device_types.$defs[type].properties.parameters.properties[name];
  assert.match(parameter("load_cell", "force_capacity").description, /^Rated maximum magnitude of force that the device is designed to measure\./);
  assert.match(parameter("displacement_transducer", "measurement_range").description, /^Total span of the rated displacement measurement interval\./);
  assert.match(parameter("extensometer", "gauge_length").description, /^Reference length over which relative displacement or strain is measured\./);
  assert.match(parameter("pressure_transducer", "pressure_capacity").description, /^Rated maximum magnitude of pressure that the device is designed to measure\./);
});

test("resources: units are canonical Units Library identifiers of the approved dimensions", { skip: !commonSchemaDir && "CIVITA_COMMON_SCHEMA_DIR not set" }, () => {
  const authoritative = loadAuthoritativeMeasurementDevicesResources({ commonSchemaDir });
  assert.equal(authoritative.unitsLibrarySource, "authoritative");
  assert.deepEqual(checkMeasurementDevicesResources(authoritative), []);
  const copy = readFileSync(new URL("../concrete-experimental-database-vocab/units_types.json", import.meta.url), "utf8");
  assert.equal(readFileSync(`${commonSchemaDir}/libraries/units/units_types.json`, "utf8"), copy);
  for (const unit of [...Object.values(CANONICAL_UNITS), "dimensionless"]) assert.ok(authoritative.unitsLibrary.entries.includes(unit), unit);
});

test("MD-V01 a Test without Measurement Devices is valid at dataset level", () => {
  assert.deepEqual(validateMeasurementDeviceReferences({ tests: [test1] }), { valid: true, errors: [] });
  assert.deepEqual(validateMeasurementDeviceReferences({ tests: [test1], loading_histories: [{ loading_id: "LDG0001", source_id: "SRC0001", test_id: "TST0001", loading_category: "mechanical" }] }),
    { valid: true, errors: [] });
});

test("MD-V02 a record with mandatory properties only is valid (MD-07, item 12)", () => valid(base()));

test("MD-V03 multiple devices of the same type within one Test", () => {
  const devices = ["DEV0001", "DEV0002", "DEV0003"].map((id) => base({ measurement_device_id: id, measurement_device_type: "displacement_transducer" }));
  devices.forEach(valid);
  assert.deepEqual(validateMeasurementDeviceReferences({ tests: [test1], measurement_devices: devices }), { valid: true, errors: [] });
});

test("MD-V04 each of the five approved device-parameter associations", () => {
  for (const [type, parameters] of Object.entries(APPROVED_PARAMETERS)) {
    for (const name of Object.keys(parameters)) valid(base({ measurement_device_type: type, parameters: { [name]: PARAMETER_VALUES[name] } }));
    valid(base({ measurement_device_type: type })); // parameters are optional
  }
  valid(base({ measurement_device_type: "strain_gauge", parameters: { gauge_length: 1e-3 } })); // any strictly positive value
});

test("MD-V05 one measurement point", () => valid(base({ measurement_device_type: "temperature_sensor", measurement_points: [[0, 0, 50]] })));

test("MD-V06 multiple ordered measurement points are preserved", () => {
  const record = base({ measurement_device_type: "extensometer", measurement_points: [[0, 0, 25], [0, 0, 75], [0, 0, 125]] });
  const before = structuredClone(record);
  valid(record);
  assert.deepEqual(record, before); // MD-07, item 13: never reordered, normalized or completed
});

test("MD-V07 a measurement point outside the specimen geometry", () => valid(base({ measurement_device_type: "humidity_sensor", measurement_points: [[-500, 1200, 3000.5]] })));

test("MD-V08 a valid unit measurement direction, including a non-axis direction within tolerance", () => {
  valid(base({ measurement_direction: [0, 0, -1] }));
  valid(base({ measurement_device_type: "displacement_transducer", measurement_direction: [0.7071067811865476, 0.7071067811865476, 0] }));
  valid(base({ measurement_direction: [0.6, 0.8, 1e-10] }));
  const record = base({ measurement_direction: [0.6, 0.8, 0] });
  valid(record);
  assert.deepEqual(record.measurement_direction, [0.6, 0.8, 0]);
});

test("MD-V09 a same-Test and same-source Loading History reference resolves", async () => {
  const devices = [base(), base({ measurement_device_id: "DEV0002", measurement_device_type: "displacement_transducer" })];
  const lh = history({ control: ["DEV0001"], termination: ["DEV0002"] });
  assert.deepEqual(loadingHistoryMeasurementDeviceReferences(lh).map(({ id, path }) => [id, path]), [
    ["DEV0001", "/control/measurement_device_ids/0"], ["DEV0002", "/temporal_evolution/0/termination_criteria/0/measurement_device_ids/0"]]);
  assert.deepEqual(validateMeasurementDeviceReferences({ tests: [test1], measurement_devices: devices, loading_histories: [lh] }), { valid: true, errors: [] });
  if (commonSchemaDir) {
    // The fixture is a genuine Loading History record under the accepted Loading Histories validator.
    const { createLoadingHistoriesValidator } = await import("../tools/validation/loading_histories.mjs");
    const result = createLoadingHistoriesValidator({ commonSchemaDir }).validateLoadingHistory(lh);
    assert.deepEqual(result.errors, []);
  }
});

test("all 18 canonical types are admissible; the 13 types without approved parameters reject parameters", () => {
  for (const type of APPROVED_MEASUREMENT_DEVICE_TYPES) {
    valid(base({ measurement_device_type: type, measurement_points: [[1, 2, 3]], measurement_direction: [1, 0, 0], notes: "Synthetic test record." }));
    if (!APPROVED_PARAMETERS[type]) invalid(base({ measurement_device_type: type, parameters: { gauge_length: 50 } }), "schema_false_schema", "/parameters");
  }
});

test("MD-I10 unknown device type", () => {
  for (const type of ["lvdt", "thermocouple", "high_speed_camera", "fiber_optic_sensor", "cmod_gauge", "ctod_gauge", "data_logger", "Load_Cell", "load cell"]) {
    invalid(base({ measurement_device_type: type }), "measurement_device_type_not_approved", "/measurement_device_type");
  }
});

test("MD-I11 unspecified, unknown and other are prohibited", () => {
  for (const type of ["unspecified", "unknown", "other"]) {
    invalid(base({ measurement_device_type: type }), "measurement_device_type_fallback_prohibited", "/measurement_device_type");
  }
});

test("MD-I12 duplicate identifier within the literature source", () => {
  const result = validateMeasurementDeviceReferences({ tests: [test1, test2], measurement_devices: [base(), base({ test_id: "TST0002", measurement_device_type: "camera" })] });
  assert.equal(result.valid, false);
  assert.deepEqual(result.errors.map((e) => [e.code, e.index]), [["measurement_device_id_duplicate", 1]]);
  // The same identifier in another literature source is a distinct record (IC-05).
  assert.equal(validateMeasurementDeviceReferences({ tests: [test1, { test_id: "TST0001", source_id: "SRC0002" }],
    measurement_devices: [base(), base({ source_id: "SRC0002" })] }).valid, true);
});

test("MD-I13 undefined type-specific parameter", () => {
  invalid(base({ parameters: { capacity: 1000 } }), "schema_additionalProperties", "/parameters");
  invalid(base({ measurement_device_type: "extensometer", parameters: { gauge_length: 50, resolution: 0.001 } }), "schema_additionalProperties", "/parameters");
  invalid(base({ parameters: {} }), "schema_minProperties", "/parameters");
});

test("MD-I14 parameter assigned to an inadmissible device type", () => {
  invalid(base({ parameters: { gauge_length: 50 } }), "schema_additionalProperties", "/parameters");
  invalid(base({ measurement_device_type: "displacement_transducer", parameters: { force_capacity: 1000 } }), "schema_additionalProperties");
  invalid(base({ measurement_device_type: "pressure_transducer", parameters: { measurement_range: 10 } }), "schema_additionalProperties");
  invalid(base({ measurement_device_type: "temperature_sensor", parameters: { pressure_capacity: 1 } }), "schema_false_schema", "/parameters");
});

test("MD-I15 incorrect physical dimension: unit-bearing values and schema definitions of another dimension", () => {
  invalid(base({ parameters: { force_capacity: { value: 100, unit: "mm" } } }), "schema_type", "/parameters/force_capacity");
  invalid(base({ parameters: { force_capacity: "100 kN" } }), "schema_type", "/parameters/force_capacity");
  const mutate = (fn) => { const copy = structuredClone(resources); fn(copy.schema.$defs.measurement_device_types.$defs); return checkMeasurementDevicesResources(copy); };
  const wrongUnit = mutate((d) => { d.load_cell.properties.parameters.properties.force_capacity["x-civita-unit"] = "mm"; });
  assert.ok(wrongUnit.some((i) => /not the canonical force unit N/.test(i.message)), JSON.stringify(wrongUnit));
  const wrongDimension = mutate((d) => { d.strain_gauge.properties.parameters.properties.gauge_length["x-civita-dimension"] = "force"; });
  assert.ok(wrongDimension.some((i) => /incorrect physical dimension/.test(i.message)), JSON.stringify(wrongDimension));
  const notAUnit = mutate((d) => {
    const p = d.pressure_transducer.properties.parameters.properties.pressure_capacity;
    p["x-civita-unit"] = "megapascal";
  });
  assert.ok(notAUnit.some((i) => /not a CIVITA-wide Units Library identifier/.test(i.message)), JSON.stringify(notAUnit));
  assert.throws(() => buildMeasurementDevicesValidationSchema({ ...resources, schema: (() => {
    const s = structuredClone(resources.schema); s.$defs.measurement_device_types.$defs.extensometer.properties.parameters.properties.gauge_length["x-civita-unit"] = "kN"; return s; })() }),
  { name: "MeasurementDevicesResourceError" });
});

test("MD-I16 zero or negative parameter values", () => {
  for (const value of [0, -0, -1, -1e-12]) {
    for (const [type, parameters] of Object.entries(APPROVED_PARAMETERS)) {
      const name = Object.keys(parameters)[0];
      invalid(base({ measurement_device_type: type, parameters: { [name]: value } }), "schema_exclusiveMinimum", `/parameters/${name}`);
    }
  }
  invalid(base({ parameters: { force_capacity: Number.POSITIVE_INFINITY } }), "nonfinite_number", "/parameters/force_capacity");
  invalid(base({ parameters: { force_capacity: Number.NaN } }), "nonfinite_number");
});

test("MD-I17 malformed measurement points", () => {
  for (const points of [[[0, 0]], [[0, 0, 0, 0]], [[0, "1", 2]], [[0, null, 2]], [{ x: 0, y: 0, z: 0 }], [0, 0, 0], "0,0,0", [[0, 0, 0], [1, 1]]]) {
    invalid(base({ measurement_points: points }));
  }
  invalid(base({ measurement_points: [[0, Number.NaN, 0]] }), "nonfinite_number", "/measurement_points/0/1");
  invalid(base({ measurement_points: [[0, 0, Number.NEGATIVE_INFINITY]] }), "nonfinite_number", "/measurement_points/0/2");
});

test("MD-I18 empty measurement point array", () => invalid(base({ measurement_points: [] }), "schema_minItems", "/measurement_points"));

test("MD-I19 malformed or nonunit measurement directions are rejected and never normalized", () => {
  for (const direction of [[1, 0], [1, 0, 0, 0], [1, "0", 0], { x: 1 }, "+z", []]) invalid(base({ measurement_direction: direction }));
  for (const direction of [[0, 0, 0], [0, 0, 2], [1, 1, 0], [0.707, 0.7, 0], [1 + 2e-3, 0, 0], [0.6, 0.8, 0.1]]) {
    const record = base({ measurement_direction: direction });
    invalid(record, "measurement_direction_not_unit", "/measurement_direction");
    assert.deepEqual(record.measurement_direction, direction);
  }
  assert.equal(UNIT_VECTOR_TOLERANCE, 1e-3);
  invalid(base({ measurement_direction: [1, 0, Number.NaN] }), "nonfinite_number");
});

test("MD-I20 cross-Test functional reference from a Loading History", () => {
  const devices = [base(), base({ measurement_device_id: "DEV0002", test_id: "TST0002" })];
  const result = validateMeasurementDeviceReferences({ tests: [test1, test2], measurement_devices: devices,
    loading_histories: [history({ control: ["DEV0001"], termination: ["DEV0002"] })] });
  assert.deepEqual(result.errors.map((e) => [e.code, e.path]), [["measurement_device_cross_test_reference", "/temporal_evolution/0/termination_criteria/0/measurement_device_ids/0"]]);
});

test("MD-I21 cross-source functional reference from a Loading History", () => {
  const devices = [base(), base({ measurement_device_id: "DEV0002", source_id: "SRC0002", test_id: "TST0003" })];
  const result = validateMeasurementDeviceReferences({ tests: [test1, { test_id: "TST0003", source_id: "SRC0002" }], measurement_devices: devices,
    loading_histories: [history({ control: ["DEV0002"], termination: ["DEV0001"] })] });
  assert.deepEqual(result.errors.map((e) => [e.code, e.path]), [["measurement_device_cross_source_reference", "/control/measurement_device_ids/0"]]);
  // A device whose own Test belongs to another source is rejected as well (MD-07, item 3).
  const mismatch = validateMeasurementDeviceReferences({ tests: [test1], measurement_devices: [base({ source_id: "SRC0002" })] });
  assert.deepEqual(mismatch.errors.map((e) => e.code), ["test_source_mismatch"]);
});

test("MD-I22 unresolved Measurement Device reference and unresolved parent Test", () => {
  const result = validateMeasurementDeviceReferences({ tests: [test1], measurement_devices: [base()],
    loading_histories: [history({ control: ["DEV0001"], termination: ["DEV0009"] })] });
  assert.deepEqual(result.errors.map((e) => e.code), ["measurement_device_unresolved"]);
  const noTest = validateMeasurementDeviceReferences({ tests: [], measurement_devices: [base()] });
  assert.deepEqual(noTest.errors.map((e) => e.code), ["test_unresolved"]);
});

test("MD-I23 undefined common properties and missing or malformed mandatory properties", () => {
  for (const extra of ["literature_source_id", "manufacturer", "model", "serial_number", "calibration", "accuracy", "resolution",
    "sampling_frequency", "count", "geometry_id", "specimen_id", "boundary_interface_id", "data_ids", "loading_ids", "sensing_technology", "group"]) {
    invalid(base({ [extra]: "x" }), "schema_additionalProperties", "");
  }
  for (const required of ["measurement_device_id", "source_id", "test_id", "measurement_device_type"]) {
    const record = base();
    delete record[required];
    invalid(record, "schema_required");
  }
  invalid(base({ measurement_device_id: "DEV1" }), "schema_pattern", "/measurement_device_id");
  invalid(base({ measurement_device_id: "BIN0001" }), "schema_pattern", "/measurement_device_id");
  invalid(base({ source_id: "SRC01" }), "schema_pattern", "/source_id");
  invalid(base({ test_id: "TST00001" }), "schema_pattern", "/test_id");
  invalid(base({ notes: "" }), "schema_minLength", "/notes");
  assert.equal(validateMeasurementDeviceRecord(null).valid, false);
  assert.equal(validateMeasurementDeviceRecord([base()]).valid, false);
});

test("validation never modifies the record (MD-07, item 13)", () => {
  const record = base({ measurement_device_type: "load_cell", parameters: { force_capacity: 250000 }, measurement_points: [[0, 0, 300]],
    measurement_direction: [0, 0, 1], notes: "Synthetic: strain-gauge based load cell." });
  const before = JSON.stringify(record);
  valid(record);
  invalid({ ...record, measurement_direction: [0, 0, 2] });
  assert.equal(JSON.stringify(record), before);
});

test("resources: integrity checks reject vocabulary drift, fallback types, aliases and unapproved parameters", () => {
  const withVocab = (fn) => { const copy = structuredClone(resources); fn(copy.measurementDeviceTypes); return checkMeasurementDevicesResources(copy); };
  assert.ok(withVocab((v) => v.entries.pop()).length > 0);
  assert.ok(withVocab((v) => v.entries.push({ term: "unspecified", definition: "x", schema: "measurement_devices.schema.json#/$defs/measurement_device_types/$defs/unspecified" }))
    .some((i) => /prohibited fallback/.test(i.message)));
  assert.ok(withVocab((v) => { v.entries[0].aliases = ["force transducer"]; }).some((i) => /exactly term, definition, schema/.test(i.message)));
  const withSchema = (fn) => { const copy = structuredClone(resources); fn(copy.schema); return checkMeasurementDevicesResources(copy); };
  assert.ok(withSchema((s) => { s.$defs.measurement_device_types.$defs.camera.properties.parameters = { type: "object" }; }).length > 0);
  assert.ok(withSchema((s) => { s.$defs.measurement_device_types.$defs.load_cell.properties.parameters.properties.resolution = { type: "number", exclusiveMinimum: 0 }; })
    .some((i) => /must define exactly force_capacity/.test(i.message)));
  assert.ok(withSchema((s) => { s.$defs.measurement_device_types.$defs.load_cell.properties.parameters.required = ["force_capacity"]; }).length > 0);
  assert.ok(withSchema((s) => { s.properties.manufacturer = { type: "string" }; }).length > 0);
  assert.ok(withSchema((s) => { s.properties.measurement_device_type.enum = ["load_cell"]; }).some((i) => /fail closed/.test(i.message)));
  assert.ok(withSchema((s) => { s.required.push("measurement_points"); }).length > 0);
});

test("legacy devices_and_supports_library.json is unchanged and not referenced (BI-F14)", () => {
  const legacy = readFileSync(new URL("../concrete-experimental-database-vocab/devices_and_supports_library.json", import.meta.url), "utf8");
  assert.ok(legacy.length > 0);
  assert.ok(!JSON.stringify(resources.schema).includes("devices_and_supports"));
  assert.ok(!JSON.stringify(resources.measurementDeviceTypes).includes("devices_and_supports"));
});

// MD-09 (approved 2026-12-30; supersedes IC-04): |‖d‖ − 1| ≤ 10⁻³, finite components, no normalization or rounding.
test("MD-09 measurement direction tolerance 1e-3: exact, rounded, boundary, zero, malformed and nonfinite vectors", () => {
  const accepted = [
    [1, 0, 0], [0, -1, 0], [0, 0, 1], [0.6, 0.8, 0], [0.7071067811865476, 0.7071067811865476, 0], // exact unit vectors
    [0.707, 0.707, 0], [0.7071, 0.7071, 0], [0.577, 0.577, 0.577], [0.5774, -0.5774, 0.5774], [0.866, 0.5, 0], // rounded, inside
    [0.6, 0.8, 1e-4], [1 + 1e-8, 0, 0], [1.0009, 0, 0], [0.9991, 0, 0], // inside the boundary
    [1.001, 0, 0], [0.999, 0, 0], [0, 0, -1.001], [0, -0.999, 0], // on the decimal boundary |n − 1| = 1e-3
  ];
  const rejected = [
    [0.7, 0.7, 0], [0.71, 0.71, 0], [0.57, 0.57, 0.57], [0.58, 0.58, 0.58], [0.87, 0.5, 0], // rounded, outside
    [1.0011, 0, 0], [0.9989, 0, 0], [0, 0, -1.0011], [1.00101, 0, 0], [0.99899, 0, 0], // immediately outside the boundary
    [0, 0, 0], [0, 0, -0], [1e-300, 0, 0], [2, 0, 0], [1e300, 1e300, 1e300], // zero, tiny and large vectors
  ];
  for (const direction of accepted) {
    const record = base({ measurement_direction: direction });
    const before = structuredClone(record);
    valid(record);
    assert.deepEqual(record, before, `components of ${JSON.stringify(direction)} must be preserved`);
  }
  for (const direction of rejected) {
    const record = base({ measurement_direction: direction });
    const before = structuredClone(record);
    const result = invalid(record, "measurement_direction_not_unit", "/measurement_direction");
    assert.match(result.errors.find((e) => e.code === "measurement_direction_not_unit").message, /1e-3|0\.001/);
    assert.deepEqual(record, before, `components of ${JSON.stringify(direction)} must be preserved`);
  }
  for (const direction of [[1, 0], [1, 0, 0, 0], [], [1, null, 0], [1, "0", 0], ["1", "0", "0"], [true, 0, 0], [[1], 0, 0], { x: 1, y: 0, z: 0 }, "+z", null, 1]) {
    invalid(base({ measurement_direction: direction }));
  }
  for (const nonfinite of [Number.NaN, Number.POSITIVE_INFINITY, Number.NEGATIVE_INFINITY]) {
    const record = base({ measurement_direction: [1, 0, nonfinite] });
    invalid(record, "nonfinite_number");
    assert.ok(Object.is(record.measurement_direction[2], nonfinite));
  }
  const schemaDescription = JSON.parse(readFileSync(new URL("../measurement_devices.schema.json", import.meta.url), "utf8"))
    .properties.measurement_direction.description;
  assert.match(schemaDescription, /1e-3 \(MD-09\)/);
  assert.doesNotMatch(schemaDescription, /1e-9/);
});
