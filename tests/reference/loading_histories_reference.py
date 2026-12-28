#!/usr/bin/env python3
"""Independent reference for the Loading Histories regression fixtures (CIVITA-ADR-EDB-0021, LH-D20).

This script is an independent Python implementation of the approved temporal formulas. It writes:

- tests/fixtures/loading_histories_reference_scenarios.json: the 28 approved reference scenarios
  LH-EX01 to LH-EX28 (all synthetic), each with its records, expected validation outcome and
  numerical evaluations;
- tests/fixtures/loading_histories_numerical_references.json: focused numerical evaluations of the
  nine parametrizations (scalar and vector, discontinuities, fractional cycles, terminal boundaries);
- tests/fixtures/loading_histories_validation_cases.json: focused positive, negative, boundary-case
  and incomplete-information validation cases with their expected outcome codes.

Expected numerical values are computed here from the closed-form definitions with explicitly stated
canonical parameters; they are not produced by the JavaScript implementation under test. Expected
validation outcomes are specified from the approved requirements. Every record is synthetic and is
not a published experimental measurement.

Usage: python3 tests/reference/loading_histories_reference.py [--check]
--check regenerates in memory and fails if a committed fixture differs.
"""
import copy
import json
import math
from fractions import Fraction
import pathlib
import sys

ROOT = pathlib.Path(__file__).resolve().parents[2]
FIX = ROOT / "tests" / "fixtures"
SYNTHETIC = "Synthetic record for CIVITA regression testing; not a published experimental measurement."

# ----------------------------------------------------------------------------- reference formulas


def lin(qb, r, tb, t):
    return qb + r * (t - tb)


def ramp(qb, rr, tr, qc, tb, t):
    return qb + rr * (t - tb) if t - tb < tr else qc


def g_sin(u, side):
    return -math.cos(2 * math.pi * u)


def g_tri(alpha):
    def g(u, side):
        if side == "left" and u == 0:
            u = 1.0
        rising = u <= alpha if side == "left" else u < alpha
        return -1 + 2 * u / alpha if rising else 1 - 2 * (u - alpha) / (1 - alpha)
    return g


def g_rect(d):
    def g(u, side):
        if side == "left":
            if u == 0:
                return -1.0
            return 1.0 if u <= d else -1.0
        return 1.0 if u < d else -1.0
    return g


def g_trap(tr, tu, tf, tl):
    T = tr + tu + tf + tl
    a, b, c = tr / T, tu / T, tf / T

    def g(u, side):
        if side == "left" and u == 0:
            u = 1.0
        le = (lambda x, y: x <= y) if side == "left" else (lambda x, y: x < y)
        if le(u, a):
            return -1 + 2 * u / a
        if le(u, a + b):
            return 1.0
        if le(u, a + b + c):
            return 1 - 2 * (u - a - b) / c
        return -1.0
    return g


def cycle_fraction(t, tb, T):
    """Exact local cycle fraction r/T in [0, 1) of the binary floating-point inputs, by rational arithmetic (LH-F22).

    The cycle index is removed exactly, so no precision is lost for large repetition counts; only the final fraction is
    rounded to a float. Fractions within 1e-12 of a cycle boundary are identified with it (the computational breakpoint
    width of the local phase), independently of the cycle index.
    """
    x = (Fraction(t) - Fraction(tb)) / Fraction(T)
    r = float(x - math.floor(x))
    return 0.0 if r <= 1e-12 or 1 - r <= 1e-12 else r


def periodic(g, qm, A, T, phi, tb, t, side="right", end=None):
    """q = qm + A g(u), u = frac((t - tb)/T + phi/(2 pi)); terminal boundary uses the left limit."""
    if end is not None and t == end:
        side = "left"
    offset = phi / (2 * math.pi)
    u = cycle_fraction(t, tb, T) + (offset - math.floor(offset))
    if u >= 1:
        u -= 1
    if u <= 1e-12 or 1 - u <= 1e-12:
        u = 0.0
    return qm + A * g(u, side)


def tab(rows, interp, t, side="right"):
    times = [r[0] for r in rows]
    if t < times[0] or t > times[-1]:
        return None
    i = max(k for k, x in enumerate(times) if x <= t)
    vals = [r[1:] for r in rows]
    if interp is None:
        return vals[i] if (side == "right" and times[i] == t) else None
    if interp == "previous":
        if side == "left":
            if t == times[0]:
                return None
            return vals[i - 1] if times[i] == t else vals[i]
        return vals[i]
    if side == "left" and t == times[0]:
        return None
    if times[i] == t:
        return vals[i]
    w = (t - times[i]) / (times[i + 1] - times[i])
    return [v + (vals[i + 1][k] - v) * w for k, v in enumerate(vals[i])]


def scalarize(v):
    if v is None:
        return None
    if isinstance(v, list):
        return v[0] if len(v) == 1 else v
    return v


# ----------------------------------------------------------------------------- record helpers

def rec(n, category, **kw):
    r = {"loading_id": f"LDG{n:04d}", "source_id": "SRC0001", "test_id": kw.pop("test_id", f"TST{n:04d}"), "loading_category": category}
    r.update(kw)
    r.setdefault("notes", SYNTHETIC)
    return r


def ev(loading_id, t, expected, side="right", open_ended=False):
    """open_ended: the stage terminates on an event; the prescribed law is evaluated beyond its beginning on request."""
    return {"loading_id": loading_id, "t": t, "side": side, "open_ended": open_ended, "expected": scalarize(expected)}


# ----------------------------------------------------------------------------- reference scenarios

S = []


def scenario(sid, title, description, records, evaluations=(), expected=None):
    S.append({"id": sid, "title": title, "synthetic": True, "description": description, "records": records,
              "expected": expected or {r["loading_id"]: {"valid": True, "error_codes": [], "warning_codes": []} for r in records},
              "evaluations": list(evaluations)})


r = rec(1, "mechanical", loading_quantity="displacement", value_type="scalar", unit="mm", qualifiers=["monotonic"],
        boundary_interface_associations=[{"boundary_interface_id": "BIN0001", "role": "application"}, {"boundary_interface_id": "BIN0002", "role": "reference"}],
        control={"mode": "direct"},
        temporal_evolution=[{"type": "linear", "begin_time": 0, "parameters": {"initial_value": 0, "rate": 0.005}, "termination_criteria": [{"type": "specimen_failure"}]}])
scenario("LH-EX01", "Unconfined compression at constant displacement rate",
         "Direct control of the actuator displacement at 0.005 mm/s from zero until specimen failure, applied through one interface and referenced to another.",
         [r], [ev("LDG0001", 0, lin(0, 0.005, 0, 0)), ev("LDG0001", 100, lin(0, 0.005, 0, 100), open_ended=True), ev("LDG0001", 100, None)])

r = rec(2, "mechanical", loading_quantity="force", value_type="scalar", unit="kN",
        control={"mode": "derived", "target_quantity": "nominal_stress", "target_unit": "MPa", "target_value_type": "scalar",
                 "transformation": "nominal_stress_to_force", "reference_parameters": {"reference_area": {"value": 7854, "unit": "mm2"}}},
        temporal_evolution=[{"type": "linear", "begin_time": 0, "parameters": {"initial_value": 0, "rate": 0.25}, "termination_criteria": [{"type": "specimen_failure"}]}])
scenario("LH-EX02", "Compression at constant nominal stress rate",
         "Derived control: the prescribed nominal stress rises at 0.25 MPa/s; the force follows through F = A0 σn with the reference area of the actual prescription. Temporal values describe the nominal stress target.",
         [r], [ev("LDG0002", 40, lin(0, 0.25, 0, 40), open_ended=True)])

r = rec(3, "mechanical", loading_quantity="displacement", value_type="scalar",
        control={"mode": "feedback_loop", "target_quantity": "crack_mouth_opening_displacement", "target_unit": "mm", "measurement_device_ids": ["DEV0001"]},
        temporal_evolution=[{"type": "linear", "begin_time": 0, "parameters": {"initial_value": 0, "rate": 0.0002},
                             "termination_criteria": [{"type": "quantity_threshold", "quantity": "crack_mouth_opening_displacement", "operator": "greater_than_or_equal", "value": 2, "unit": "mm", "evaluation_basis": "measured", "measurement_device_ids": ["DEV0001"]}]}])
scenario("LH-EX03", "CMOD-controlled fracture experiment",
         "Feedback-loop control: the actuator displacement is regulated so that the measured CMOD follows the prescribed linear target; the temporal evolution represents the CMOD target, not the actuator displacement.",
         [r], [ev("LDG0003", 1000, lin(0, 0.0002, 0, 1000), open_ended=True)])

r = rec(4, "mechanical", loading_quantity="force", value_type="scalar", unit="kN", control={"mode": "direct"}, qualifiers=["monotonic"],
        temporal_evolution=[{"type": "constant_with_initial_ramp", "begin_time": 0, "end_time": 7776000, "parameters": {"initial_value": 0, "constant_value": 300, "ramp_rate": 5}}])
scenario("LH-EX04", "Sustained mechanical loading for creep testing",
         "A 5 kN/s ramp to a sustained 300 kN force held for 90 days; the 60 s ramp duration is derived, not stored.",
         [r], [ev("LDG0004", 30, ramp(0, 5, 60, 300, 0, 30)), ev("LDG0004", 60, ramp(0, 5, 60, 300, 0, 60)), ev("LDG0004", 1e6, ramp(0, 5, 60, 300, 0, 1e6))])

g = g_sin
r = rec(5, "mechanical", loading_quantity="force", value_type="scalar", unit="kN", control={"mode": "direct"}, qualifiers=["cyclic", "periodic"],
        temporal_evolution=[{"type": "sinusoidal", "begin_time": 0, "parameters": {"minimum_value": -400, "maximum_value": -40, "frequency": 5, "phase": 0, "number_of_cycles": 2000000, "load_ratio": 10},
                             "termination_criteria": [{"type": "specimen_failure"}]}])
E5 = 2000000 / 5
scenario("LH-EX05", "Sinusoidal compressive fatigue",
         "Two million sinusoidal cycles at 5 Hz between -400 kN and -40 kN (R = q_min/q_max = 10 with the signed values), zero phase, terminated by failure if earlier.",
         [r], [ev("LDG0005", 0, periodic(g, -220, 180, 0.2, 0, 0, 0, end=E5))]
         + [ev("LDG0005", t, periodic(g, -220, 180, 0.2, 0, 0, t, end=E5), open_ended=True) for t in (0, 0.05, 0.1, 0.15, 123456.789)]
         + [ev("LDG0005", E5, periodic(g, -220, 180, 0.2, 0, 0, E5, end=E5), open_ended=True)]
         # LH-R07a: a stage with a termination criterion is evaluated at its beginning only by default.
         + [ev("LDG0005", t, None) for t in (0.05, 123456.789, E5)])


def ex06(t, side="right"):
    # Reference sequence: 0->100 kN over [0, 50), 100->0 kN over [50, 100]; period 100 s; 10 repetitions.
    end = 1000.0
    if t == end:
        side = "left"
    x = t / 100.0
    k = math.floor(x)
    if side == "left" and x == k:
        k -= 1
    tau = t - 100 * k
    if tau < 50 or (side == "left" and tau == 50):
        return lin(0, 2, 0, tau)
    return lin(100, -2, 50, tau)


r = rec(6, "mechanical", loading_quantity="force", value_type="scalar", unit="kN", control={"mode": "direct"}, qualifiers=["cyclic", "periodic", "nonmonotonic"],
        temporal_evolution=[{"type": "repeated_sequence", "begin_time": 0, "parameters": {"period": 100, "number_of_cycles": 10, "cycle_transition": "continuous", "sequence": [
            {"type": "linear", "begin_time": 0, "end_time": 50, "parameters": {"initial_value": 0, "final_value": 100, "rate": 2}},
            {"type": "linear", "begin_time": 50, "end_time": 100, "transition": "continuous", "parameters": {"initial_value": 100, "final_value": 0, "rate": -2}}]}}])
scenario("LH-EX06", "Repeated loading and unloading",
         "Ten repetitions of a linear loading to 100 kN and unloading to zero, stored once as a reference sequence and generated by temporal translation.",
         [r], [ev("LDG0006", t, ex06(t)) for t in (25, 75, 125, 150, 999)] + [ev("LDG0006", 1000, ex06(1000))])

r = rec(7, "mechanical", loading_quantity="displacement", value_type="scalar", unit="mm", control={"mode": "direct"},
        temporal_evolution=[{"type": "linear", "begin_time": 0, "end_time": 0.002, "parameters": {"initial_value": 0, "final_value": 2, "rate": 1000}}])
scenario("LH-EX07", "High-rate mechanical loading",
         "A displacement imposed at 1000 mm/s for 2 ms; the redundant final value is consistent with the rate and duration.",
         [r], [ev("LDG0007", 0.001, lin(0, 1000, 0, 0.001)), ev("LDG0007", 0.002, lin(0, 1000, 0, 0.002))])

r = rec(8, "mechanical", loading_quantity="displacement", value_type="scalar", unit="mm", control={"mode": "direct"},
        temporal_evolution=[
            {"type": "linear", "begin_time": 0, "parameters": {"initial_value": 0, "rate": 0.001},
             "termination_criteria": [{"type": "quantity_threshold", "quantity": "force", "operator": "greater_than_or_equal", "value": 20, "unit": "kN", "evaluation_basis": "measured"}]},
            {"type": "linear", "parameters": {"rate": 0.0005},
             "control": {"mode": "feedback_loop", "target_quantity": "crack_mouth_opening_displacement", "target_unit": "mm", "measurement_device_ids": ["DEV0001"]},
             "termination_criteria": [{"type": "specimen_failure"}]}])
scenario("LH-EX08", "Transition from direct to feedback control",
         "Direct displacement control until a measured force threshold, then CMOD feedback control; the stage control object completely replaces the inherited direct configuration.",
         [r], [ev("LDG0008", 0, [0]), ev("LDG0008", 100, lin(0, 0.001, 0, 100), open_ended=True)])

r = rec(9, "thermal", loading_quantity="temperature", value_type="scalar", unit="degC", condition_basis="reported_condition", qualifiers=["constant"],
        application_parameters={"environmental_medium": "air"},
        temporal_evolution=[{"type": "constant", "begin_time": 0, "end_time": 3600, "parameters": {"value": 20}}])
scenario("LH-EX09", "Constant laboratory temperature",
         "A nominally reported laboratory air temperature of 20 degC during the test; a reported condition does not establish exact constancy.",
         [r], [ev("LDG0009", 1800, [20])])

R10 = 1 / 12
r = rec(10, "thermal", loading_quantity="temperature", value_type="scalar", unit="degC", condition_basis="prescribed", application_parameters={"environmental_medium": "air"},
        temporal_evolution=[
            {"type": "linear", "begin_time": 0, "end_time": 3360, "parameters": {"initial_value": 20, "final_value": 300, "rate": R10}},
            {"type": "constant", "begin_time": 3360, "end_time": 10560, "transition": "continuous", "parameters": {"value": 300}}])
scenario("LH-EX10", "Controlled heating followed by sustained temperature",
         "Heating at 5 degC/min (1/12 degC/s) from 20 to 300 degC, then 2 h at 300 degC; the continuous transition is verified.",
         [r], [ev("LDG0010", 1680, lin(20, R10, 0, 1680)), ev("LDG0010", 3360, [300]), ev("LDG0010", 3360, lin(20, R10, 0, 3360), "left"), ev("LDG0010", 10560, [300])])

ROWS11 = [[0, 22.1], [3600, 22.8], [7200, 23.2], [10800, 22.9]]
r = rec(11, "thermal", loading_quantity="temperature", value_type="scalar", unit="degC", condition_basis="measured", application_parameters={"environmental_medium": "air"},
        temporal_evolution=[{"type": "tabulated", "parameters": {"values": ROWS11}}])
scenario("LH-EX11", "Measured laboratory temperature history",
         "Measured laboratory air temperature at hourly observation times; without interpolation only the observations are established.",
         [r], [ev("LDG0011", 3600, tab(ROWS11, None, 3600)), ev("LDG0011", 1800, tab(ROWS11, None, 1800))])

gr = g_rect(0.5)
r = rec(12, "hygral", loading_quantity="relative_humidity", value_type="scalar", unit="%", condition_basis="prescribed", qualifiers=["cyclic", "periodic", "stepwise"],
        application_parameters={"environmental_medium": "air"},
        temporal_evolution=[{"type": "rectangular", "begin_time": 0, "parameters": {"minimum_value": 50, "maximum_value": 95, "period": 172800, "duty_cycle": 0.5, "phase": 0, "number_of_cycles": 10}}])
E12 = 1728000
scenario("LH-EX12", "Cyclic wetting and drying",
         "Ten two-day cycles alternating between 95 % and 50 % relative humidity (rectangular, duty cycle 0.5, beginning at the upper level).",
         [r], [ev("LDG0012", 0, periodic(gr, 72.5, 22.5, 172800, 0, 0, 0, end=E12)), ev("LDG0012", 86400, periodic(gr, 72.5, 22.5, 172800, 0, 0, 86400, end=E12)),
               ev("LDG0012", 86400, periodic(gr, 72.5, 22.5, 172800, 0, 0, 86400, "left", end=E12), "left"), ev("LDG0012", 172800, periodic(gr, 72.5, 22.5, 172800, 0, 0, 172800, end=E12)),
               ev("LDG0012", E12, periodic(gr, 72.5, 22.5, 172800, 0, 0, E12, end=E12))])

r = rec(13, "chemical", loading_quantity="molar_concentration", value_type="scalar", unit="mol_L", condition_basis="prescribed",
        application_parameters={"environmental_medium": "aqueous_solution", "environmental_medium_description": "Sodium chloride solution", "chemical_species": "chloride_ion"},
        temporal_evolution=[{"type": "constant", "begin_time": 0, "end_time": 2592000, "parameters": {"value": 0.5}}])
scenario("LH-EX13", "External chloride exposure",
         "Exposure to a solution with a prescribed chloride ion concentration of 0.5 mol/L during a 30-day test; the reported chloride identity is preserved and not converted from a salt concentration.",
         [r], [ev("LDG0013", 10, [0.5])])

r = rec(14, "fluid_transport", loading_quantity="pressure", value_type="scalar", unit="MPa", condition_basis="prescribed", qualifiers=["stepwise", "monotonic"],
        application_parameters={"environmental_medium": "water", "pressure_reference": "gauge"}, boundary_interface_associations=[{"boundary_interface_id": "BIN0003", "role": "application"}],
        temporal_evolution=[
            {"type": "constant", "begin_time": 0, "end_time": 86400, "parameters": {"value": 0.5}},
            {"type": "constant", "begin_time": 86400, "end_time": 172800, "transition": "discontinuous", "parameters": {"value": 1.0}},
            {"type": "constant", "begin_time": 172800, "end_time": 259200, "transition": "discontinuous", "parameters": {"value": 1.5}}])
scenario("LH-EX14", "Hydraulic pressure history",
         "Stepwise gauge water pressure of 0.5, 1.0 and 1.5 MPa, one day each, driving fluid transport; at shared boundaries the incoming stage governs.",
         [r], [ev("LDG0014", 100000, [1.0]), ev("LDG0014", 86400, [1.0]), ev("LDG0014", 86400, [0.5], "left"), ev("LDG0014", 259200, [1.5])])

ra = rec(15, "mechanical", test_id="TST0015", loading_quantity="force", value_type="scalar", unit="kN", control={"mode": "direct"},
         temporal_evolution=[{"type": "constant_with_initial_ramp", "begin_time": 0, "end_time": 7260, "parameters": {"initial_value": 0, "ramp_duration": 60, "constant_value": 200}}],
         notes=SYNTHETIC + " Heating (LDG0016) starts when the sustained force is reached.")
rb = rec(16, "thermal", test_id="TST0015", loading_quantity="temperature", value_type="scalar", unit="degC", condition_basis="prescribed", application_parameters={"environmental_medium": "air"},
         temporal_evolution=[{"type": "linear", "begin_time": 60, "end_time": 3660, "parameters": {"initial_value": 20, "final_value": 620, "rate": 1 / 6}}])
scenario("LH-EX15", "Simultaneous mechanical loading and heating",
         "Two overlapping Loading Histories of one Test: a sustained force and a heating ramp; their coupling is described in notes, without a dependency graph.",
         [ra, rb], [ev("LDG0015", 30, ramp(0, 200 / 60, 60, 200, 0, 30)), ev("LDG0016", 1860, lin(20, 1 / 6, 60, 1860))])

r = rec(17, "electrical", loading_quantity="electric_potential_difference", value_type="scalar", unit="V",
        boundary_interface_associations=[{"boundary_interface_id": "BIN0001", "role": "positive_terminal"}, {"boundary_interface_id": "BIN0002", "role": "negative_terminal"}],
        control={"mode": "direct"}, temporal_evolution=[{"type": "constant", "begin_time": 0, "end_time": 21600, "parameters": {"value": 60}}])
scenario("LH-EX16", "Electric potential difference", "A constant 60 V potential difference between two terminal interfaces for 6 h.",
         [r], [ev("LDG0017", 100, [60])])

r = rec(18, "magnetic", loading_quantity="magnetic_flux_density", value_type="vector", unit="mT",
        temporal_evolution=[{"type": "sinusoidal", "begin_time": 0, "parameters": {"midpoint_value": [0, 0, 0], "amplitude": [0, 10, 50], "frequency": 50, "phase": [0, 0, math.pi / 2], "number_of_cycles": 100}}])
scenario("LH-EX17", "Magnetic field history",
         "A 50 Hz alternating magnetic flux density with component-specific amplitudes and phases, common period and waveform.",
         [r], [ev("LDG0018", t, [periodic(g_sin, 0, A, 0.02, ph, 0, t, end=2.0) for A, ph in ((0, 0), (10, 0), (50, math.pi / 2))]) for t in (0, 0.005, 0.0123)])

g18 = g_trap(21600, 21600, 21600, 21600)
r = rec(19, "radiative", loading_quantity="irradiance", value_type="scalar", unit="W_m2", condition_basis="prescribed", qualifiers=["cyclic", "periodic"],
        application_parameters={"environmental_medium": "air", "radiation_type": "Ultraviolet-A radiation"},
        temporal_evolution=[{"type": "trapezoidal", "begin_time": 0, "parameters": {"minimum_value": 0, "maximum_value": 800, "period": 86400, "rise_duration": 21600,
                                                                                    "upper_dwell_duration": 21600, "fall_duration": 21600, "lower_dwell_duration": 21600, "phase": 0, "number_of_cycles": 7}}])
scenario("LH-EX18", "Incident radiation history", "Seven daily trapezoidal irradiance cycles between 0 and 800 W/m2 with six-hour rise, dwell, fall and dark periods.",
         [r], [ev("LDG0019", t, periodic(g18, 400, 400, 86400, 0, 0, t, end=604800)) for t in (10800, 32400, 54000, 75600, 604800)])

ROWS19 = [[0, 0, 0, 0], [0.01, 2.0, -1.0, 9.81], [0.02, 4.0, -3.0, 9.81], [0.03, 0, 0, 0]]
r = rec(20, "mechanical", loading_quantity="acceleration", value_type="vector", unit="m_s2", boundary_interface_associations=[{"boundary_interface_id": "BIN0001", "role": "application"}],
        temporal_evolution=[{"type": "tabulated", "parameters": {"values": ROWS19, "interpolation": "linear"}}])
scenario("LH-EX19", "Three-component acceleration history", "A prescribed base acceleration with three Cartesian components, tabulated with linear interpolation.",
         [r], [ev("LDG0020", 0.015, tab(ROWS19, "linear", 0.015)), ev("LDG0020", 0.03, tab(ROWS19, "linear", 0.03))])

r = rec(21, "fluid_transport", loading_quantity="pressure", value_type="scalar", unit="kPa", condition_basis="prescribed",
        application_parameters={"environmental_medium": "water", "pressure_reference": "differential"},
        boundary_interface_associations=[{"boundary_interface_id": "BIN0001", "role": "positive_reference"}, {"boundary_interface_id": "BIN0002", "role": "positive_reference"},
                                         {"boundary_interface_id": "BIN0003", "role": "negative_reference"}],
        temporal_evolution=[{"type": "constant", "begin_time": 0, "end_time": 604800, "parameters": {"value": 200}}])
scenario("LH-EX20", "Differential pressure with multiple Boundary Interface associations",
         "A 200 kPa differential water pressure with two interfaces sharing the positive reference role and one negative reference.",
         [r], [ev("LDG0021", 10, [200])])

r = {"loading_id": "LDG0022", "source_id": "SRC0001", "test_id": "TST0022", "loading_category": "mechanical"}
scenario("LH-EX21", "Minimal legacy Loading History", "The minimal admissible record: only the four universally required properties.", [r])

r = rec(23, "mechanical", loading_quantity="force", unit="kN", temporal_evolution=[{"type": "linear", "parameters": {"rate": 0.5}}],
        notes=SYNTHETIC + " Only the loading rate (0.5 kN/s) is reported; control, initial value and times are unknown.")
scenario("LH-EX22", "Incomplete loading-rate information",
         "Only a loading rate is reported. The record is admissible; no initial value, time, control mode or value type is assumed, and no value can be evaluated.",
         [r], [ev("LDG0023", 10, None)])

r = rec(24, "thermal", loading_quantity="temperature", value_type="scalar", unit="degC", condition_basis="prescribed",
        temporal_evolution=[{"type": "constant", "begin_time": 0, "end_time": 3600, "parameters": {"value": 20}},
                            {"type": "constant", "begin_time": 7200, "end_time": 10800, "parameters": {"value": 40}}])
scenario("LH-EX23", "Undocumented interval between stages",
         "Two documented stages separated by an undocumented interval, which is neither interpolated nor assumed to be at zero.",
         [r], [ev("LDG0024", 5000, None), ev("LDG0024", 3600, [20]), ev("LDG0024", 7200, [40])])

r = rec(25, "hygral", loading_quantity="relative_humidity", value_type="scalar", unit="%", condition_basis="measured",
        temporal_evolution=[{"type": "tabulated", "begin_time": 0, "end_time": 0, "parameters": {"values": [[0, 65]]}}])
scenario("LH-EX24", "Single-row tabulated point-domain representation", "One measured relative humidity observation at the beginning of the test: a point domain, not an interval.",
         [r], [ev("LDG0025", 0, [65]), ev("LDG0025", 1, None)])

r = rec(26, "mechanical", loading_quantity="force", value_type="scalar", unit="kN", control={"mode": "direct"},
        temporal_evolution=[
            {"type": "linear", "begin_time": 0, "parameters": {"initial_value": 0, "rate": 0.5},
             "termination_criteria": [{"type": "quantity_threshold", "quantity": "force", "operator": "greater_than_or_equal", "value": 100, "unit": "kN", "evaluation_basis": "measured"}]},
            {"type": "constant", "transition": "continuous", "parameters": {"value": 100}, "termination_criteria": [{"type": "operator_intervention"}]}])
scenario("LH-EX25", "Event-dependent transition with unknown numerical transition time",
         "The hold stage begins when the measured force threshold terminates the loading stage; no numerical beginning time is invented.",
         [r], [ev("LDG0026", 100, lin(0, 0.5, 0, 100), open_ended=True), ev("LDG0026", 300, None)])

r = rec(27, "mechanical", loading_quantity="displacement", value_type="scalar", unit="mm", control={"mode": "direct"},
        temporal_evolution=[{"type": "linear", "begin_time": 0, "end_time": 2000, "parameters": {"initial_value": 0, "rate": 0.01},
                             "termination_criteria": [
                                 {"type": "specimen_failure", "description": "Loss of load-carrying capacity"},
                                 {"type": "other", "description": "Force reduced to 20 % of the peak force after the peak"},
                                 {"type": "quantity_threshold", "quantity": "deflection", "operator": "greater_than", "value": 10, "unit": "mm", "evaluation_basis": "measured"},
                                 {"type": "operator_intervention"}]}])
scenario("LH-EX26", "Multiple alternative termination criteria",
         "Four alternative criteria with implicit OR semantics; the prescribed intrinsic end at 2000 s applies if no event occurs earlier.",
         [r], [ev("LDG0027", 0, lin(0, 0.01, 0, 0)), ev("LDG0027", 50, lin(0, 0.01, 0, 50), open_ended=True), ev("LDG0027", 2000, lin(0, 0.01, 0, 2000), open_ended=True),
               ev("LDG0027", 50, None), ev("LDG0027", 2000, None), ev("LDG0027", 2001, None, open_ended=True)])


def ex27(t, side="right"):
    # Reference: linear 0->50 on [0,10], constant 50 on [10,20], linear 50->0 on [20,30], gap (30,40); T = 40; N = 2.5; end 100.
    end = 100.0
    if t == end:
        side = "left"
    x = t / 40.0
    k = math.floor(x)
    if side == "left" and x == k and k > 0:
        k -= 1
    tau = t - 40 * k
    if side == "right":
        if 0 <= tau < 10:
            return lin(0, 5, 0, tau)
        if 10 <= tau < 20:
            return 50.0
        if 20 <= tau < 30:
            return lin(50, -5, 20, tau)
        if tau == 30:
            return 0.0
        return None
    if 0 < tau <= 10:
        return lin(0, 5, 0, tau)
    if 10 < tau <= 20:
        return 50.0
    if 20 < tau <= 30:
        return lin(50, -5, 20, tau)
    return None


r = rec(28, "mechanical", loading_quantity="force", value_type="scalar", unit="kN", control={"mode": "direct"},
        temporal_evolution=[{"type": "repeated_sequence", "begin_time": 0, "parameters": {"period": 40, "number_of_cycles": 2.5, "sequence": [
            {"type": "linear", "begin_time": 0, "end_time": 10, "parameters": {"initial_value": 0, "rate": 5}},
            {"type": "constant", "begin_time": 10, "end_time": 20, "transition": "continuous", "parameters": {"value": 50}},
            {"type": "linear", "begin_time": 20, "end_time": 30, "transition": "continuous", "parameters": {"initial_value": 50, "final_value": 0, "rate": -5}}]}}])
scenario("LH-EX27", "Partial final repetition of a repeated sequence",
         "2.5 repetitions of a 40 s reference sequence with an undocumented 10 s interval; the final half repetition executes the initial 20 s of the reference, and its terminal value is the left limit of the hold constituent.",
         [r], [ev("LDG0028", t, ex27(t)) for t in (35, 45, 85, 95, 100)])

recs = []
for k, rows in enumerate(([[0, 21.8], [1800, 22.0], [3600, 22.3]], [[0, 23.1], [1800, 23.4], [3600, 23.0]], [[0, 20.9], [1800, 21.2], [3600, 21.6]])):
    recs.append(rec(29 + k, "thermal", test_id="TST0029", loading_quantity="temperature", value_type="scalar", unit="degC", condition_basis="measured",
                    application_parameters={"environmental_medium": "air"}, temporal_evolution=[{"type": "tabulated", "parameters": {"values": rows}}],
                    notes=SYNTHETIC + f" Measured laboratory temperature during repetition {k + 1} of the nominal Test, identified in notes only."))
scenario("LH-EX28", "Multiple measured environmental histories associated with a nominal Test",
         "Three measured laboratory temperature histories of one nominal Test, one per repetition; no repetition-reference field is introduced.",
         recs, [ev(x["loading_id"], 1800, tab(x["temporal_evolution"][0]["parameters"]["values"], None, 1800)) for x in recs])
assert len(S) == 28

# ----------------------------------------------------------------------------- numerical references

N = []


def num(cid, description, stage, evaluations, value_type="scalar", open_ended=False):
    N.append({"id": cid, "description": description, "value_type": value_type, "stage": stage, "open_ended": open_ended,
              "evaluations": [{"t": t, "side": side, "expected": scalarize(v)} for t, side, v in evaluations]})


num("NUM-CONST-01", "Constant scalar over [10, 20]; undefined before, terminal value at end, open beyond.",
    {"type": "constant", "begin_time": 10, "end_time": 20, "parameters": {"value": -3.5}},
    [(10, "right", -3.5), (15, "right", -3.5), (20, "right", -3.5), (9.999, "right", None), (20.001, "right", None), (10, "left", None)])
num("NUM-CONST-02", "Constant vector.", {"type": "constant", "begin_time": 0, "end_time": 1, "parameters": {"value": [1, -2, 3]}}, [(0.5, "right", [1, -2, 3])], "vector")
num("NUM-CONST-03", "Constant without end time: only the beginning is established (no indefinite extension).",
    {"type": "constant", "begin_time": 5, "parameters": {"value": 7}}, [(5, "right", 7), (6, "right", None)])
num("NUM-LIN-01", "Linear from initial value and rate, with end time.", {"type": "linear", "begin_time": 2, "end_time": 12, "parameters": {"initial_value": 1, "rate": -0.25}},
    [(t, "right", lin(1, -0.25, 2, t)) for t in (2, 4.5, 12)])
num("NUM-LIN-02", "Linear from initial and final values with both times (rate derived).", {"type": "linear", "begin_time": 0, "end_time": 8, "parameters": {"initial_value": 10, "final_value": -6}},
    [(t, "right", lin(10, -2, 0, t)) for t in (0, 3, 8)])
num("NUM-LIN-03", "Linear end derived from initial, final and rate.", {"type": "linear", "begin_time": 100, "parameters": {"initial_value": 0, "final_value": 3, "rate": 0.5}},
    [(106, "right", 3.0), (106.5, "right", None), (101, "right", 0.5)])
num("NUM-LIN-04", "Vector linear with a zero-rate component and a common derived duration.",
    {"type": "linear", "begin_time": 0, "parameters": {"initial_value": [0, 5, 1], "final_value": [10, 5, -1], "rate": [2, 0, -0.4]}},
    [(t, "right", [lin(0, 2, 0, t), 5, lin(1, -0.4, 0, t)]) for t in (0, 2.5, 5)], "vector")
num("NUM-LIN-05", "Large values (1e12) keep relative accuracy.", {"type": "linear", "begin_time": 0, "end_time": 1e6, "parameters": {"initial_value": 1e12, "rate": 3e6}},
    [(5e5, "right", lin(1e12, 3e6, 0, 5e5))])
num("NUM-LIN-06", "Near-zero values.", {"type": "linear", "begin_time": 0, "end_time": 1, "parameters": {"initial_value": 1e-15, "rate": -2e-15}},
    [(0.5, "right", lin(1e-15, -2e-15, 0, 0.5))])
num("NUM-RAMP-01", "Ramp duration derived from the other three parameters; continuous at the ramp end.",
    {"type": "constant_with_initial_ramp", "begin_time": 10, "end_time": 100, "parameters": {"initial_value": 2, "constant_value": 12, "ramp_rate": 0.5}},
    [(t, "right", ramp(2, 0.5, 20, 12, 10, t)) for t in (10, 20, 29.999, 30, 50, 100)] + [(30, "left", 12.0)])
num("NUM-RAMP-02", "Decreasing ramp, vector.", {"type": "constant_with_initial_ramp", "begin_time": 0, "end_time": 10, "parameters": {"initial_value": [5, 0, 1], "ramp_duration": 2, "ramp_rate": [-1, 0, 1]}},
    [(1, "right", [4, 0, 2]), (5, "right", [3, 0, 3]), (10, "right", [3, 0, 3])], "vector")
num("NUM-RAMP-03", "Ramp rate derived from initial and constant values and ramp duration.",
    {"type": "constant_with_initial_ramp", "begin_time": 0, "end_time": 10, "parameters": {"initial_value": 0, "constant_value": 4, "ramp_duration": 2}},
    [(1, "right", 2.0), (2, "right", 4.0), (7, "right", 4.0)])
for ph, expect_desc in ((0, "minimum"), (math.pi / 2, "midpoint increasing"), (math.pi, "maximum")):
    num(f"NUM-SIN-PHASE-{round(ph, 4)}", f"Sinusoidal phase convention: phase {ph:.4f} begins at the {expect_desc}.",
        {"type": "sinusoidal", "begin_time": 0, "parameters": {"midpoint_value": 0, "amplitude": 1, "period": 1, "phase": ph, "number_of_cycles": 3}},
        [(t, "right", periodic(g_sin, 0, 1, 1, ph, 0, t, end=3)) for t in (0, 0.01, 0.25, 0.5, 0.75)])
num("NUM-SIN-01", "Sinusoidal from minimum, maximum and frequency with a nonzero beginning time and fractional cycles.",
    {"type": "sinusoidal", "begin_time": 30, "parameters": {"minimum_value": 2, "maximum_value": 10, "frequency": 0.5, "phase": 0.3, "number_of_cycles": 2.75}},
    [(t, "right", periodic(g_sin, 6, 4, 2, 0.3, 30, t, end=35.5)) for t in (30, 31.2, 33.9, 35.5)] + [(35.6, "right", None)])
num("NUM-SIN-02", "Zero amplitude: admissible degenerate parametrization.",
    {"type": "sinusoidal", "begin_time": 0, "parameters": {"midpoint_value": 4, "amplitude": 0, "period": 2, "phase": 0, "number_of_cycles": 1}}, [(0.7, "right", 4.0)])
for alpha in (0.2, 0.75):
    gt = g_tri(alpha)
    num(f"NUM-TRI-{alpha}", f"Asymmetric triangular waveform, rise fraction {alpha}; rise fraction is never assumed 0.5.",
        {"type": "triangular", "begin_time": 0, "parameters": {"minimum_value": -1, "maximum_value": 3, "period": 10, "rise_fraction": alpha, "phase": 0, "number_of_cycles": 2}},
        [(t, "right", periodic(gt, 1, 2, 10, 0, 0, t, end=20)) for t in (0, 1, alpha * 10, 5, 9.99, 10, 13, 20)])
gt = g_tri(0.25)
num("NUM-TRI-RATES", "Triangular from rise and fall rates, amplitude and period (rise fraction derived).",
    {"type": "triangular", "begin_time": 0, "parameters": {"midpoint_value": 0, "amplitude": 2, "period": 8, "rise_rate": 2, "fall_rate": -2 / 3, "phase": 0, "number_of_cycles": 1}},
    [(t, "right", periodic(gt, 0, 2, 8, 0, 0, t, end=8)) for t in (0, 1, 2, 5, 8)])
for d in (0.3,):
    grr = g_rect(d)
    num("NUM-RECT-01", "Rectangular discontinuities: right-continuous values and left limits at the jumps; terminal left limit.",
        {"type": "rectangular", "begin_time": 0, "parameters": {"minimum_value": 0, "maximum_value": 1, "period": 10, "duty_cycle": d, "phase": 0, "number_of_cycles": 2}},
        [(t, side, periodic(grr, 0.5, 0.5, 10, 0, 0, t, side, end=20)) for t, side in ((0, "right"), (2.9, "right"), (3, "right"), (3, "left"), (9.99, "right"), (10, "right"), (10, "left"), (20, "right"))])
    num("NUM-RECT-02", "Rectangular from upper and lower durations (duty cycle and period derived).",
        {"type": "rectangular", "begin_time": 0, "parameters": {"minimum_value": 0, "maximum_value": 1, "upper_duration": 3, "lower_duration": 7, "phase": 0, "number_of_cycles": 1}},
        [(t, "right", periodic(grr, 0.5, 0.5, 10, 0, 0, t, end=10)) for t in (1, 3, 9, 10)])
gtp = g_trap(2, 3, 1, 4)
num("NUM-TRAP-01", "Trapezoidal dwell intervals: rise 2 s, upper dwell 3 s, fall 1 s, lower dwell 4 s.",
    {"type": "trapezoidal", "begin_time": 0, "parameters": {"minimum_value": 0, "maximum_value": 10, "rise_duration": 2, "upper_dwell_duration": 3, "fall_duration": 1, "lower_dwell_duration": 4, "phase": 0, "number_of_cycles": 2}},
    [(t, "right", periodic(gtp, 5, 5, 10, 0, 0, t, end=20)) for t in (0, 1, 2, 4, 5, 5.5, 6, 8, 10, 20)])
gtp2 = g_trap(2, 0, 3, 0)
num("NUM-TRAP-02", "Trapezoidal with both dwell durations zero: admissible degenerate triangular waveform (period derived from the durations).",
    {"type": "trapezoidal", "begin_time": 0, "parameters": {"minimum_value": 0, "maximum_value": 10, "rise_duration": 2, "upper_dwell_duration": 0, "fall_duration": 3, "lower_dwell_duration": 0, "phase": 0, "number_of_cycles": 1}},
    [(t, "right", periodic(gtp2, 5, 5, 5, 0, 0, t, end=5)) for t in (1, 2, 3.5, 5)])
ROWS = [[0, 1.0], [2, 3.0], [5, 0.0]]
for interp in (None, "linear", "previous"):
    num(f"NUM-TAB-{interp}", f"Tabulated with interpolation {interp}: no implicit interpolation or extrapolation.",
        {"type": "tabulated", "parameters": dict({"values": ROWS}, **({"interpolation": interp} if interp else {}))},
        [(t, side, tab(ROWS, interp, t, side)) for t, side in ((0, "right"), (1, "right"), (2, "right"), (2, "left"), (3.5, "right"), (5, "right"), (5.5, "right"), (-1, "right"))])
num("NUM-TAB-VEC", "Tabulated vector rows with previous interpolation.",
    {"type": "tabulated", "parameters": {"values": [[0, 1, 2, 3], [1, 4, 5, 6]], "interpolation": "previous"}},
    [(0.5, "right", [1, 2, 3]), (1, "right", [4, 5, 6]), (1, "left", [1, 2, 3])], "vector")
num("NUM-TAB-POINT", "Single-row tabulated point domain.", {"type": "tabulated", "parameters": {"values": [[4, 9.5]], "interpolation": "linear"}},
    [(4, "right", 9.5), (4, "left", None), (4.1, "right", None)])
num("NUM-SEQ-01", "Repeated sequence of a sinusoidal and a constant constituent with a nonzero beginning time; terminal boundary does not start a new repetition.",
    {"type": "repeated_sequence", "begin_time": 100, "parameters": {"frequency": 0.1, "number_of_cycles": 3, "sequence": [
        {"type": "sinusoidal", "begin_time": 100, "end_time": 105, "parameters": {"midpoint_value": 0, "amplitude": 1, "period": 5, "phase": 0, "number_of_cycles": 1}},
        {"type": "constant", "begin_time": 105, "end_time": 110, "parameters": {"value": 2}}]}},
    [(100, "right", -1.0), (101.25, "right", periodic(g_sin, 0, 1, 5, 0, 100, 101.25)), (105, "right", 2.0), (105, "left", periodic(g_sin, 0, 1, 5, 0, 100, 105, "left", end=105)),
     (110, "right", -1.0), (110, "left", 2.0), (122.5, "right", periodic(g_sin, 0, 1, 5, 0, 100, 102.5)), (130, "right", 2.0), (130.1, "right", None)])
num("NUM-SEQ-02", "Repeated sequence without a known number of cycles or end: only the first repetition is established.",
    {"type": "repeated_sequence", "begin_time": 0, "parameters": {"period": 10, "sequence": [{"type": "constant", "begin_time": 0, "end_time": 10, "parameters": {"value": 1}}]}},
    [(0, "right", 1.0), (5, "right", None)])
num("NUM-SEQ-03", "Open-ended evaluation of a repeated sequence with unknown number of repetitions (explicitly requested prescribed law).",
    {"type": "repeated_sequence", "begin_time": 0, "parameters": {"period": 10, "sequence": [{"type": "linear", "begin_time": 0, "end_time": 10, "parameters": {"initial_value": 0, "rate": 1}}]}},
    [(5, "right", 5.0), (25, "right", 5.0), (30, "right", 0.0)], open_ended=True)

# ----------------------------------------------------------------------------- validation cases

C = []


def base(**kw):
    r = {"loading_id": "LDG0101", "source_id": "SRC0001", "test_id": "TST0101", "loading_category": "mechanical"}
    r.update(kw)
    return r


def mech(**kw):
    return base(loading_quantity="force", unit="kN", **kw)


def case(cid, description, record, valid, errors=(), warnings=()):
    C.append({"id": cid, "description": description, "record": record, "expected": {"valid": valid, "error_codes": sorted(set(errors)), "warning_codes": sorted(set(warnings))}})


def st(type_, **kw):
    s = {"type": type_}
    s.update(kw)
    return s


def per(type_, **params):
    return st(type_, begin_time=0, parameters=params)


# Positive and incomplete-information cases: no error and no warning.
OK = [
    ("POS-MIN", "Minimal record.", base()),
    ("POS-CAT-ALL", "Every category with no quantity.", base(loading_category="radiative")),
    ("POS-PRESSURE-FT", "Pressure in fluid_transport.", base(loading_category="fluid_transport", loading_quantity="pressure", unit="Pa")),
    ("POS-MASSFLUX-CHEM", "Mass flux admissible in chemical.", base(loading_category="chemical", loading_quantity="mass_flux", application_parameters={"chemical_species": "sodium_chloride"})),
    ("POS-VECTOR-FORCE", "Vector force with vector values.", mech(value_type="vector", temporal_evolution=[st("constant", begin_time=0, end_time=1, parameters={"value": [1, 0, 0]})])),
    ("POS-SCALAR-DIRECTIONAL", "Scalar directional force.", mech(value_type="scalar", temporal_evolution=[st("constant", parameters={"value": 5})])),
    ("POS-UNIT-ONLY", "Unit without quantity.", base(unit="kN")),
    ("POS-QUALIFIERS", "Compatible qualifiers stepwise and monotonic.", mech(qualifiers=["stepwise", "monotonic"])),
    ("POS-PERIODIC-CYCLIC", "periodic without cyclic is admissible (no automatic addition).", mech(qualifiers=["periodic"])),
    ("POS-CONTROL-DIRECT-DEVICES", "Direct control with measurement devices.", mech(control={"mode": "direct", "measurement_device_ids": ["DEV0001"], "notes": "Closed-loop load cell control."})),
    ("POS-CONTROL-DERIVED-MODE-ONLY", "Derived control with only the mode.", mech(control={"mode": "derived"})),
    ("POS-CONTROL-FEEDBACK-MODE-ONLY", "Feedback-loop control with only the mode.", mech(control={"mode": "feedback_loop"})),
    ("POS-CONTROL-STRAIN", "Derived nominal strain to displacement with reference length.", base(loading_quantity="displacement", unit="mm", control={"mode": "derived", "target_quantity": "nominal_strain", "target_unit": "microstrain", "transformation": "nominal_strain_to_displacement", "reference_parameters": {"reference_length": {"value": 100, "unit": "mm"}}})),
    ("POS-CONTROL-FLEX-MOMENT", "Nominal flexural stress to moment.", base(loading_quantity="moment", unit="kN_m", control={"mode": "derived", "target_quantity": "nominal_flexural_stress", "transformation": "nominal_flexural_stress_to_moment", "reference_parameters": {"reference_section_modulus": {"value": 1.25e5, "unit": "mm3"}}})),
    ("POS-CONTROL-FLEX-FORCE", "Nominal flexural stress to force.", mech(control={"mode": "derived", "target_quantity": "nominal_flexural_stress", "transformation": "nominal_flexural_stress_to_force", "reference_parameters": {"flexural_conversion_coefficient": {"value": 6667, "unit": "mm2"}}})),
    ("POS-CONTROL-CURV", "Curvature to rotation.", base(loading_quantity="rotation", unit="rad", control={"mode": "derived", "target_quantity": "curvature", "transformation": "curvature_to_rotation", "reference_parameters": {"reference_length": {"value": 0.3, "unit": "m"}}})),
    ("POS-FEEDBACK-STRAIN-REF", "Feedback on nominal strain with a reference length.", base(loading_quantity="displacement", control={"mode": "feedback_loop", "target_quantity": "nominal_strain", "reference_parameters": {"reference_length": {"value": 50}}})),
    ("POS-FEEDBACK-TARGET-VECTOR-UNKNOWN", "Vector target for a quantity without established representation (no check).", base(loading_quantity="displacement", control={"mode": "feedback_loop", "target_quantity": "specimen_displacement", "target_value_type": "vector"})),
    ("POS-UNSPECIFIED-QUANTITY-DERIVED", "Derived control without loading quantity.", base(control={"mode": "derived", "target_quantity": "nominal_stress", "transformation": "nominal_stress_to_force"})),
    ("POS-BI-NOROLE", "Boundary Interface association without role.", mech(boundary_interface_associations=[{"boundary_interface_id": "BIN0001"}])),
    ("POS-BI-SHARED-ROLE", "Multiple interfaces sharing a role; incomplete pair.", base(loading_category="fluid_transport", loading_quantity="volumetric_flow_rate", boundary_interface_associations=[{"boundary_interface_id": "BIN0001", "role": "inlet"}, {"boundary_interface_id": "BIN0002", "role": "inlet"}])),
    ("POS-BI-POSREF-NO-PRESSREF", "Positive reference without reported pressure reference.", base(loading_category="fluid_transport", loading_quantity="pressure", boundary_interface_associations=[{"boundary_interface_id": "BIN0001", "role": "positive_reference"}])),
    ("POS-SPECIES-OTHER", "Other species with name and formula.", base(loading_category="chemical", loading_quantity="molar_concentration", application_parameters={"chemical_species": "other", "chemical_species_name": "Ammonium nitrate", "chemical_formula": "NH4NO3"})),
    ("POS-MEDIUM-OTHER", "Other medium with description.", base(loading_category="thermal", loading_quantity="temperature", application_parameters={"environmental_medium": "other", "environmental_medium_description": "Silica sand bath"})),
    ("POS-MEDIUM-DESC", "Description with a canonical medium.", base(loading_category="chemical", loading_quantity="ph", application_parameters={"environmental_medium": "aqueous_solution", "environmental_medium_description": "Saturated lime solution"})),
    ("POS-APP-NO-QUANTITY", "Application parameters without quantity are not checked.", base(loading_category="radiative", application_parameters={"particle_type": "neutrons"})),
    ("POS-REFERENCE-DESCRIPTIVE", "Descriptive references.", base(loading_category="electrical", loading_quantity="electric_potential", application_parameters={"reference_potential": "Saturated calomel electrode"})),
    ("POS-RAD", "Particle flux with radiation and particle types.", base(loading_category="radiative", loading_quantity="particle_flux", application_parameters={"radiation_type": "neutron radiation", "particle_type": "fast neutrons"})),
    ("POS-CONDITION-MEASURED-NOCTRL", "Measured environmental history without control.", base(loading_category="thermal", loading_quantity="temperature", condition_basis="measured")),
    ("POS-LIN-RATE-ONLY", "Linear with rate only.", mech(temporal_evolution=[st("linear", parameters={"rate": 1})])),
    ("POS-LIN-NO-PARAMS", "Linear stage without parameters.", mech(temporal_evolution=[st("linear")])),
    ("POS-LIN-ZERO-RATE", "Zero rate with equal values.", mech(temporal_evolution=[st("linear", begin_time=0, end_time=5, parameters={"initial_value": 2, "final_value": 2, "rate": 0})])),
    ("POS-LIN-NEG", "Negative rate consistent.", mech(temporal_evolution=[st("linear", begin_time=0, end_time=4, parameters={"initial_value": 2, "final_value": -6, "rate": -2})])),
    ("POS-LIN-TOL", "Redundant values consistent within the computational tolerance (0.1 + 0.2 vs 0.3).", mech(temporal_evolution=[st("linear", begin_time=0, end_time=1, parameters={"initial_value": 0.1, "final_value": 0.3, "rate": 0.2})])),
    ("POS-LIN-LARGE", "Large consistent values.", mech(temporal_evolution=[st("linear", begin_time=0, end_time=1e6, parameters={"initial_value": 1e12, "final_value": 1e12 + 3e12, "rate": 3e6})])),
    ("POS-RAMP-PARTIAL", "Ramp with two parameters.", mech(temporal_evolution=[st("constant_with_initial_ramp", parameters={"constant_value": 5, "ramp_duration": 10})])),
    ("POS-SIN-FREQ-ONLY", "Sinusoidal with frequency only.", mech(temporal_evolution=[st("sinusoidal", parameters={"frequency": 1})])),
    ("POS-SIN-NOPHASE", "Sinusoidal without phase (no zero phase assumed).", mech(temporal_evolution=[per("sinusoidal", minimum_value=1, maximum_value=3, period=2)])),
    ("POS-SIN-FULL", "Fully specified sinusoidal, consistent redundancy.", mech(temporal_evolution=[st("sinusoidal", begin_time=0, end_time=10, parameters={"minimum_value": 1, "maximum_value": 3, "midpoint_value": 2, "amplitude": 1, "period": 2, "frequency": 0.5, "phase": 0, "number_of_cycles": 5, "load_ratio": 1 / 3})])),
    ("POS-SIN-ZERO-AMP", "Zero amplitude degenerate.", mech(temporal_evolution=[per("sinusoidal", midpoint_value=1, amplitude=0, period=1, phase=0)])),
    ("POS-SIN-VECTOR", "Vector sinusoid with component phases.", mech(value_type="vector", temporal_evolution=[per("sinusoidal", midpoint_value=[0, 0, 0], amplitude=[1, 2, 0], period=1, phase=[0, 1, 2])])),
    ("POS-SIN-VECTOR-SCALAR-PHASE", "Vector sinusoid with a common scalar phase.", mech(value_type="vector", temporal_evolution=[per("sinusoidal", midpoint_value=[0, 0, 0], amplitude=[1, 2, 0], period=1, phase=0.5)])),
    ("POS-SIN-FRACTIONAL", "Fractional number of cycles.", mech(temporal_evolution=[st("sinusoidal", begin_time=0, end_time=2.5, parameters={"period": 1, "number_of_cycles": 2.5})])),
    ("POS-TRI-FULL", "Triangular with consistent durations and rates.", mech(temporal_evolution=[per("triangular", minimum_value=0, maximum_value=4, period=10, rise_fraction=0.2, rise_duration=2, fall_duration=8, rise_rate=2, fall_rate=-0.5)])),
    ("POS-RECT-FULL", "Rectangular with consistent durations.", mech(temporal_evolution=[per("rectangular", minimum_value=0, maximum_value=1, period=10, duty_cycle=0.3, upper_duration=3, lower_duration=7)])),
    ("POS-TRAP-DEGEN", "Trapezoidal with zero dwells.", mech(temporal_evolution=[per("trapezoidal", rise_duration=2, upper_dwell_duration=0, fall_duration=3, lower_dwell_duration=0, period=5)])),
    ("POS-TRAP-RATES", "Trapezoidal rates consistent.", mech(temporal_evolution=[per("trapezoidal", minimum_value=0, maximum_value=10, rise_duration=2, fall_duration=5, rise_rate=5, fall_rate=-2)])),
    ("POS-TAB-NOINTERP", "Tabulated without interpolation.", mech(temporal_evolution=[st("tabulated", parameters={"values": [[0, 1], [0.5, 1.5], [3, 1.2]]})])),
    ("POS-TAB-POINT", "Single-row point domain with equal endpoints.", mech(temporal_evolution=[st("tabulated", begin_time=4, end_time=4, parameters={"values": [[4, 1]]})])),
    ("POS-TAB-OMITTED", "Tabulated stage without values (omission admissible).", mech(temporal_evolution=[st("tabulated", begin_time=0)])),
    ("POS-TAB-IRREGULAR", "Irregular sampling does not establish gaps.", mech(temporal_evolution=[st("tabulated", parameters={"values": [[0, 1], [0.001, 1.1], [100, 3]], "interpolation": "linear"})])),
    ("POS-SEQ-MIN", "Repeated sequence with one constituent and nothing else.", mech(temporal_evolution=[st("repeated_sequence", parameters={"sequence": [st("constant", parameters={"value": 1})]})])),
    ("POS-SEQ-GAP", "Reference sequence with an undocumented interval.", mech(temporal_evolution=[st("repeated_sequence", begin_time=0, parameters={"period": 10, "sequence": [st("constant", begin_time=0, end_time=3, parameters={"value": 1}), st("constant", begin_time=6, end_time=9, parameters={"value": 2})]})])),
    ("POS-SEQ-CONTROL-OVERRIDE", "Constituent control override.", base(loading_quantity="displacement", control={"mode": "direct"}, temporal_evolution=[st("repeated_sequence", parameters={"sequence": [st("linear", parameters={"rate": 1}), st("linear", parameters={"rate": 1}, control={"mode": "feedback_loop", "target_quantity": "deflection"})]}, termination_criteria=[{"type": "specimen_failure"}])])),
    ("POS-MULTI-GAP", "Undocumented interval between stages.", mech(temporal_evolution=[st("constant", begin_time=0, end_time=1, parameters={"value": 1}), st("constant", begin_time=5, end_time=6, parameters={"value": 3})])),
    ("POS-MULTI-NO-TIMES", "Stages without times keep array order.", mech(temporal_evolution=[st("linear", parameters={"rate": 1}), st("constant", parameters={"value": 2}), st("sinusoidal", parameters={"frequency": 3})])),
    ("POS-OVERLAP-EVENT", "Apparent nominal overlap explained by event-dependent termination.", mech(temporal_evolution=[st("linear", begin_time=0, end_time=100, parameters={"initial_value": 0, "rate": 1}, termination_criteria=[{"type": "specimen_failure"}]), st("constant", begin_time=50, end_time=200, parameters={"value": 10})])),
    ("POS-CONTINUOUS-OK", "Continuous transition with matching values.", mech(temporal_evolution=[st("linear", begin_time=0, end_time=10, parameters={"initial_value": 0, "rate": 1}), st("constant", begin_time=10, end_time=20, transition="continuous", parameters={"value": 10})])),
    ("POS-DISCONTINUOUS-JUMP", "Discontinuous transition with a jump.", mech(temporal_evolution=[st("constant", begin_time=0, end_time=10, parameters={"value": 1}), st("constant", begin_time=10, end_time=20, transition="discontinuous", parameters={"value": 5})])),
    ("POS-CONTINUOUS-INCOMPARABLE", "Continuity not validated across incomparable quantities after a control change.", base(loading_quantity="displacement", unit="mm", temporal_evolution=[st("constant", begin_time=0, end_time=10, parameters={"value": 1}), st("constant", begin_time=10, end_time=20, transition="continuous", parameters={"value": 5}, control={"mode": "feedback_loop", "target_quantity": "crack_mouth_opening_displacement", "target_unit": "mm"})])),
    ("POS-CONTINUOUS-EVENT", "Continuity not validated after event-based termination.", mech(temporal_evolution=[st("linear", begin_time=0, end_time=10, parameters={"initial_value": 0, "rate": 1}, termination_criteria=[{"type": "specimen_failure"}]), st("constant", begin_time=10, end_time=20, transition="continuous", parameters={"value": 3})])),
    ("POS-THRESHOLD-MIN", "Threshold without unit, component or basis.", mech(temporal_evolution=[st("linear", parameters={"rate": 1}, termination_criteria=[{"type": "quantity_threshold", "quantity": "force", "operator": "less_than", "value": 3}])])),
    ("POS-THRESHOLD-MAG", "Magnitude component of a vector-admissible quantity.", mech(temporal_evolution=[st("linear", parameters={"rate": 1}, termination_criteria=[{"type": "quantity_threshold", "quantity": "force", "operator": "greater_than", "value": 3, "component": "magnitude"}])])),
    ("POS-THRESHOLD-RESPONSE", "Specimen response threshold quantity.", mech(temporal_evolution=[st("linear", parameters={"rate": 1}, termination_criteria=[{"type": "quantity_threshold", "quantity": "specimen_mass", "operator": "less_than_or_equal", "value": 3.2, "unit": "kg", "evaluation_basis": "measured", "measurement_device_ids": ["DEV0002"]}])])),
    ("POS-TERM-ALL", "All four criterion types together.", mech(temporal_evolution=[st("constant", parameters={"value": 1}, termination_criteria=[{"type": "specimen_failure", "measurement_device_ids": ["DEV0001"]}, {"type": "operator_intervention", "description": "Manual stop"}, {"type": "other", "description": "Mass stabilization"}, {"type": "quantity_threshold", "quantity": "slip", "operator": "greater_than", "value": 1}])])),
    ("POS-CONSTANT-QUAL", "Constant qualifier with equal constant stages.", mech(qualifiers=["constant"], temporal_evolution=[st("constant", begin_time=0, end_time=1, parameters={"value": 2}), st("constant", begin_time=1, end_time=2, parameters={"value": 2})])),
    ("POS-MONO-QUAL", "Monotonic with consistent rates and plateau.", mech(qualifiers=["monotonic"], temporal_evolution=[st("linear", parameters={"rate": 1}), st("constant", parameters={"value": 5}), st("linear", parameters={"rate": 2})])),
    ("POS-MONO-INCOMPARABLE", "Qualifier checks skipped across incomparable quantities.", base(loading_quantity="displacement", qualifiers=["constant"], temporal_evolution=[st("constant", parameters={"value": 1}), st("linear", parameters={"rate": 1}, control={"mode": "feedback_loop", "target_quantity": "deflection"})])),
    ("POS-AFFINE-TEMP", "degC history: amplitude and rates are differences; no affine conversion is applied.", base(loading_category="thermal", loading_quantity="temperature", unit="degC", temporal_evolution=[per("sinusoidal", midpoint_value=20, amplitude=5, period=86400, phase=0, number_of_cycles=2)])),
    ("POS-UNIT-FAHRENHEIT", "Reported non-SI units are preserved.", base(loading_category="thermal", loading_quantity="temperature", unit="F")),
    ("POS-HOLD-EVENT-STAGE", "Event-dependent stage without numerical begin time.", mech(temporal_evolution=[st("linear", begin_time=0, parameters={"initial_value": 0, "rate": 1}, termination_criteria=[{"type": "specimen_failure"}]), st("constant", parameters={"value": 0})])),
        ("POS-QUAL-MONO-SIN", "monotonic with a sinusoid without established extent: undetermined, the identifier alone establishes no reversal (LH-R08; formerly SEM-QUAL-MONO-SIN).", mech(qualifiers=["monotonic"], temporal_evolution=[st("sinusoidal", parameters={"minimum_value": 1, "maximum_value": 2})])),
]
for cid, d, rr in OK:
    case(cid, d, rr, True)

# Structural (schema) errors.
STRUCT = [
    ("STR-NO-ID", "Missing loading_id.", {k: v for k, v in base().items() if k != "loading_id"}, ["schema_required"]),
    ("STR-ID", "Malformed identifier.", base(loading_id="LDG01"), ["schema_pattern"]),
    ("STR-CATEGORY", "Unknown category (hydraulic is not the approved identifier).", base(loading_category="hydraulic"), ["schema_enum"]),
    ("STR-QUANTITY", "Unknown quantity.", base(loading_quantity="stress"), ["schema_enum"]),
    ("STR-CONTROL-QUANTITY-AS-LOADING", "Additional control quantity as loading quantity.", base(loading_quantity="nominal_stress"), ["schema_enum"]),
    ("STR-EXTRA", "Unknown property.", base(device_id="DEV0001"), ["schema_additionalProperties"]),
    ("STR-UNIT", "Unit not in the Units Library.", base(unit="kilonewton"), ["schema_enum"]),
    ("STR-NULL", "Null value.", base(unit=None), ["schema_type", "schema_enum"]),
    ("STR-EMPTY-EVOL", "Empty temporal evolution.", base(temporal_evolution=[]), ["schema_minItems"]),
    ("STR-QUAL-DUP", "Duplicate qualifier.", base(qualifiers=["cyclic", "cyclic"]), ["schema_uniqueItems"]),
    ("STR-QUAL-STAGE", "Stage-level qualifiers are not admissible.", mech(temporal_evolution=[st("constant", qualifiers=["constant"])]), ["schema_additionalProperties"]),
    ("STR-NOTES-EMPTY", "Empty notes.", base(notes=""), ["schema_minLength"]),
    ("STR-DIRECT-TARGET", "Direct control with a stale target.", mech(control={"mode": "direct", "target_quantity": "nominal_stress"}), ["schema_false schema"]),
    ("STR-DIRECT-TRANSFORM", "Direct control with a transformation.", mech(control={"mode": "direct", "transformation": "nominal_stress_to_force"}), ["schema_false schema"]),
    ("STR-FEEDBACK-TRANSFORM", "Feedback-loop control with a transformation.", mech(control={"mode": "feedback_loop", "transformation": "nominal_stress_to_force"}), ["schema_false schema"]),
    ("STR-CONTROL-TEMPORAL", "Control objects contain no temporal evolution.", mech(control={"mode": "direct", "temporal_evolution": []}), ["schema_additionalProperties"]),
    ("STR-CONTROL-MODE", "Unknown control mode.", mech(control={"mode": "closed_loop"}), ["schema_enum"]),
    ("STR-TRANSFORM-UNKNOWN", "Unapproved transformation.", mech(control={"mode": "derived", "transformation": "strain_to_force"}), ["schema_enum"]),
    ("STR-REFPARAM-ZERO", "Nonpositive reference parameter.", mech(control={"mode": "derived", "reference_parameters": {"reference_area": {"value": 0}}}), ["schema_exclusiveMinimum"]),
    ("STR-REFPARAM-UNKNOWN", "Unknown reference parameter.", mech(control={"mode": "derived", "reference_parameters": {"gauge_area": {"value": 1}}}), ["schema_additionalProperties"]),
    ("STR-DEVICE-ID", "Malformed device identifier.", mech(control={"mode": "direct", "measurement_device_ids": ["D1"]}), ["schema_pattern"]),
    ("STR-TERM-OTHER-NODESC", "Other criterion without description.", mech(temporal_evolution=[st("constant", termination_criteria=[{"type": "other"}])]), ["schema_required"]),
    ("STR-TERM-FAILURE-QTY", "Specimen failure with a threshold field.", mech(temporal_evolution=[st("constant", termination_criteria=[{"type": "specimen_failure", "value": 3}])]), ["schema_false schema"]),
    ("STR-TERM-OPERATOR-DEVICES", "Operator intervention with devices.", mech(temporal_evolution=[st("constant", termination_criteria=[{"type": "operator_intervention", "measurement_device_ids": ["DEV0001"]}])]), ["schema_false schema"]),
    ("STR-THRESH-NOOP", "Threshold without operator.", mech(temporal_evolution=[st("constant", termination_criteria=[{"type": "quantity_threshold", "quantity": "force", "value": 1}])]), ["schema_required"]),
    ("STR-THRESH-EQUAL", "Exact equality is not supported.", mech(temporal_evolution=[st("constant", termination_criteria=[{"type": "quantity_threshold", "quantity": "force", "operator": "equal", "value": 1}])]), ["schema_enum"]),
    ("STR-THRESH-COMPONENT", "Unknown component.", mech(temporal_evolution=[st("constant", termination_criteria=[{"type": "quantity_threshold", "quantity": "force", "operator": "less_than", "value": 1, "component": "w"}])]), ["schema_enum"]),
    ("STR-THRESH-QTY", "Unknown threshold quantity.", mech(temporal_evolution=[st("constant", termination_criteria=[{"type": "quantity_threshold", "quantity": "peak_force_fraction", "operator": "less_than", "value": 1}])]), ["schema_enum"]),
    ("STR-TERM-TYPE", "Unknown criterion type.", mech(temporal_evolution=[st("constant", termination_criteria=[{"type": "time_limit"}])]), ["schema_enum"]),
    ("STR-TERM-EMPTY", "Empty criteria array.", mech(temporal_evolution=[st("constant", termination_criteria=[])]), ["schema_minItems"]),
    ("STR-STAGE-TYPE", "Unknown parametrization.", mech(temporal_evolution=[st("exponential")]), ["schema_enum"]),
    ("STR-TRANSITION-SUPERSEDED", "The superseded control_change transition.", mech(temporal_evolution=[st("constant"), st("constant", transition="control_change")]), ["schema_enum"]),
    ("STR-PARAM-UNKNOWN", "Unknown parameter of a closed parametrization.", mech(temporal_evolution=[st("linear", parameters={"duration": 3})]), ["schema_additionalProperties"]),
    ("STR-PARAM-WRONG-TYPE", "Parameter of another parametrization.", mech(temporal_evolution=[st("constant", parameters={"rate": 3})]), ["schema_additionalProperties"]),
    ("STR-MEAN-VALUE", "mean_value is not used.", mech(temporal_evolution=[st("sinusoidal", parameters={"mean_value": 3})]), ["schema_additionalProperties"]),
    ("STR-VECTOR-2", "Vector with two components.", mech(temporal_evolution=[st("constant", parameters={"value": [1, 2]})]), ["schema_anyOf", "schema_type", "schema_minItems"]),
    ("STR-AMP-NEG", "Negative amplitude.", mech(temporal_evolution=[st("sinusoidal", parameters={"amplitude": -1})]), ["schema_anyOf", "schema_minimum", "schema_type"]),
    ("STR-PERIOD-ZERO", "Zero period.", mech(temporal_evolution=[st("sinusoidal", parameters={"period": 0})]), ["schema_exclusiveMinimum"]),
    ("STR-FREQ-NEG", "Negative frequency.", mech(temporal_evolution=[st("triangular", parameters={"frequency": -1})]), ["schema_exclusiveMinimum"]),
    ("STR-CYCLES-ZERO", "Zero number of cycles.", mech(temporal_evolution=[st("rectangular", parameters={"number_of_cycles": 0})]), ["schema_exclusiveMinimum"]),
    ("STR-ALPHA-1", "Rise fraction of 1.", mech(temporal_evolution=[st("triangular", parameters={"rise_fraction": 1})]), ["schema_exclusiveMaximum"]),
    ("STR-ALPHA-0", "Rise fraction of 0.", mech(temporal_evolution=[st("triangular", parameters={"rise_fraction": 0})]), ["schema_exclusiveMinimum"]),
    ("STR-DUTY-0", "Duty cycle of 0.", mech(temporal_evolution=[st("rectangular", parameters={"duty_cycle": 0})]), ["schema_exclusiveMinimum"]),
    ("STR-RAMP-ZERO", "Zero ramp duration.", mech(temporal_evolution=[st("constant_with_initial_ramp", parameters={"ramp_duration": 0})]), ["schema_exclusiveMinimum"]),
    ("STR-TRAP-RISE-ZERO", "Zero rise duration is prohibited.", mech(temporal_evolution=[st("trapezoidal", parameters={"rise_duration": 0})]), ["schema_exclusiveMinimum"]),
    ("STR-TRAP-DWELL-NEG", "Negative dwell duration.", mech(temporal_evolution=[st("trapezoidal", parameters={"lower_dwell_duration": -1})]), ["schema_minimum"]),
    ("STR-TRI-RISE-RATE-NEG", "Negative rise rate (signed convention).", mech(temporal_evolution=[st("triangular", parameters={"rise_rate": -1})]), ["schema_anyOf", "schema_minimum", "schema_type"]),
    ("STR-TRI-FALL-RATE-POS", "Positive fall rate (signed convention).", mech(temporal_evolution=[st("triangular", parameters={"fall_rate": 1})]), ["schema_anyOf", "schema_maximum", "schema_type"]),
    ("STR-TIME-NEG", "Negative experimental time.", mech(temporal_evolution=[st("constant", begin_time=-1)]), ["schema_minimum"]),
    ("STR-TAB-EMPTY", "Empty values array.", mech(temporal_evolution=[st("tabulated", parameters={"values": []})]), ["schema_minItems"]),
    ("STR-TAB-ROW3", "Row with three entries.", mech(temporal_evolution=[st("tabulated", parameters={"values": [[0, 1, 2]]})]), ["schema_not"]),
    ("STR-TAB-ROW1", "Row with only a time.", mech(temporal_evolution=[st("tabulated", parameters={"values": [[0]]})]), ["schema_minItems"]),
    ("STR-TAB-MISSING", "Missing numerical entry.", mech(temporal_evolution=[st("tabulated", parameters={"values": [[0, None]]})]), ["schema_type"]),
    ("STR-TAB-TIME-NEG", "Negative tabulated time is rejected semantically? No: rows are numbers; see SEM case.", mech(temporal_evolution=[st("tabulated", parameters={"values": [[0, 1]], "file": "history.csv"})]), ["schema_additionalProperties"]),
    ("STR-TAB-INTERP", "Unapproved interpolation.", mech(temporal_evolution=[st("tabulated", parameters={"values": [[0, 1]], "interpolation": "spline"})]), ["schema_enum"]),
    ("STR-SEQ-RECURSIVE", "Recursive repeated sequence.", mech(temporal_evolution=[st("repeated_sequence", parameters={"sequence": [st("repeated_sequence", parameters={"sequence": [st("constant")]})]})]), ["schema_not"]),
    ("STR-SEQ-TERM", "Termination criteria within a constituent.", mech(temporal_evolution=[st("repeated_sequence", parameters={"sequence": [st("constant", termination_criteria=[{"type": "specimen_failure"}])]})]), ["schema_additionalProperties"]),
    ("STR-SEQ-PHASE", "No phase parameter for repeated sequences.", mech(temporal_evolution=[st("repeated_sequence", parameters={"phase": 1, "sequence": [st("constant")]})]), ["schema_additionalProperties"]),
    ("STR-SEQ-EMPTY", "Empty reference sequence.", mech(temporal_evolution=[st("repeated_sequence", parameters={"sequence": []})]), ["schema_minItems"]),
    ("STR-SPECIES-NAME", "Species name with a canonical species.", base(loading_category="chemical", application_parameters={"chemical_species": "chloride_ion", "chemical_species_name": "Chloride"}), ["schema_false schema"]),
    ("STR-SPECIES-OTHER-NONAME", "Other species without name.", base(loading_category="chemical", application_parameters={"chemical_species": "other"}), ["schema_required"]),
    ("STR-SPECIES-UNKNOWN", "Unknown species.", base(loading_category="chemical", application_parameters={"chemical_species": "chlorine"}), ["schema_enum"]),
    ("STR-MEDIUM-OTHER-NODESC", "Other medium without description.", base(loading_category="thermal", application_parameters={"environmental_medium": "other"}), ["schema_required"]),
    ("STR-MEDIUM-DESC-ALONE", "Medium description without medium.", base(loading_category="thermal", application_parameters={"environmental_medium_description": "Oil bath"}), ["schema_dependentRequired"]),
    ("STR-APP-EMPTY", "Empty application parameters.", base(application_parameters={}), ["schema_minProperties"]),
    ("STR-PRESSREF", "Unknown pressure reference.", base(application_parameters={"pressure_reference": "vacuum"}), ["schema_enum"]),
    ("STR-BI-NOID", "Association without identifier.", base(boundary_interface_associations=[{"role": "application"}]), ["schema_required"]),
    ("STR-BI-ID", "Malformed interface identifier.", base(boundary_interface_associations=[{"boundary_interface_id": "BI0001"}]), ["schema_pattern"]),
    ("STR-BI-ROLE", "Unknown role.", base(boundary_interface_associations=[{"boundary_interface_id": "BIN0001", "role": "support"}]), ["schema_enum"]),
    ("STR-CONDITION", "Unknown condition basis.", base(condition_basis="nominal"), ["schema_enum"]),
    ("STR-VALUE-TYPE", "Tensor value type.", base(value_type="tensor"), ["schema_enum"]),
]
for cid, d, rr, codes in STRUCT:
    case(cid, d, rr, False, codes)

# Semantic errors and warnings.
SEM = [
    ("SEM-CATEGORY", "Force in the thermal category.", base(loading_category="thermal", loading_quantity="force"), ["category_quantity_mismatch"]),
    ("SEM-CATEGORY-PRESSURE-CHEM", "Pressure in the chemical category.", base(loading_category="chemical", loading_quantity="pressure"), ["category_quantity_mismatch"]),
    ("SEM-VT-TEMP", "Vector temperature.", base(loading_category="thermal", loading_quantity="temperature", value_type="vector"), ["value_type_not_admissible"]),
    ("SEM-VT-INFERRED", "Vector values for a scalar-only quantity.", base(loading_category="fluid_transport", loading_quantity="pressure", temporal_evolution=[st("constant", parameters={"value": [1, 2, 3]})]), ["value_type_not_admissible"]),
    ("SEM-VT-TARGET", "Vector target for a scalar-only fundamental quantity.", base(loading_quantity="displacement", control={"mode": "feedback_loop", "target_quantity": "temperature", "target_value_type": "vector"}), ["value_type_not_admissible"]),
    ("SEM-APP-PARTICLE-FORCE", "particle_type is not applicable to force.", mech(application_parameters={"particle_type": "neutrons"}), ["application_parameter_not_applicable"]),
    ("SEM-APP-PRESSREF-TEMP", "pressure_reference is not applicable to temperature.", base(loading_category="thermal", loading_quantity="temperature", application_parameters={"pressure_reference": "gauge"}), ["application_parameter_not_applicable"]),
    ("SEM-APP-SPECIES-RH", "Relative humidity intrinsically refers to water.", base(loading_category="hygral", loading_quantity="relative_humidity", application_parameters={"chemical_species": "water"}), ["application_parameter_not_applicable"]),
    ("SEM-APP-MEDIUM-ELEC", "Environmental medium not applicable to electric current.", base(loading_category="electrical", loading_quantity="electric_current", application_parameters={"environmental_medium": "water"}), ["application_parameter_not_applicable"]),
    ("SEM-BI-DUP", "Duplicate interface.", mech(boundary_interface_associations=[{"boundary_interface_id": "BIN0001", "role": "application"}, {"boundary_interface_id": "BIN0001"}]), ["boundary_interface_duplicate"]),
    ("SEM-BI-INLET-FORCE", "Inlet role for force.", mech(boundary_interface_associations=[{"boundary_interface_id": "BIN0001", "role": "inlet"}]), ["boundary_interface_role_not_admissible"]),
    ("SEM-BI-REF-FORCE", "Reference role for force.", mech(boundary_interface_associations=[{"boundary_interface_id": "BIN0001", "role": "reference"}]), ["boundary_interface_role_not_admissible"]),
    ("SEM-BI-TERMINAL-TEMP", "Terminal role for temperature.", base(loading_category="thermal", loading_quantity="temperature", boundary_interface_associations=[{"boundary_interface_id": "BIN0001", "role": "positive_terminal"}]), ["boundary_interface_role_not_admissible"]),
    ("SEM-BI-POSREF-GAUGE", "Positive reference with gauge pressure.", base(loading_category="fluid_transport", loading_quantity="pressure", application_parameters={"pressure_reference": "gauge"}, boundary_interface_associations=[{"boundary_interface_id": "BIN0001", "role": "positive_reference"}]), ["boundary_interface_role_pressure_reference"]),
    ("SEM-QUAL-EXCL", "constant with monotonic.", mech(qualifiers=["constant", "monotonic"]), ["qualifiers_mutually_exclusive"]),
    ("SEM-QUAL-EXCL2", "monotonic with nonmonotonic.", mech(qualifiers=["monotonic", "nonmonotonic"]), ["qualifiers_mutually_exclusive"]),
    ("SEM-QUAL-VECTOR", "monotonic vector history.", mech(value_type="vector", qualifiers=["monotonic"]), ["qualifier_vector_monotonicity"]),
    ("SEM-QUAL-CONST-LIN", "constant with a varying linear stage.", mech(qualifiers=["constant"], temporal_evolution=[st("linear", parameters={"rate": 1})]), ["qualifier_constant_violated"]),
    ("SEM-QUAL-CONST-LEVELS", "constant with different levels.", mech(qualifiers=["constant"], temporal_evolution=[st("constant", parameters={"value": 1}), st("constant", parameters={"value": 2})]), ["qualifier_constant_violated"]),
    ("SEM-QUAL-CONST-SIN", "constant with a periodic range.", mech(qualifiers=["constant"], temporal_evolution=[st("sinusoidal", parameters={"minimum_value": 1, "maximum_value": 2})]), ["qualifier_constant_violated"]),
    ("SEM-QUAL-MONO-RATES", "monotonic with opposite rates.", mech(qualifiers=["monotonic"], temporal_evolution=[st("linear", parameters={"rate": 1}), st("linear", parameters={"rate": -1})]), ["qualifier_monotonic_violated"]),
    ("SEM-CONTROL-MEASURED", "Measured environmental history with control.", base(loading_category="thermal", loading_quantity="temperature", condition_basis="measured", control={"mode": "direct"}), ["measured_condition_with_control"]),
    ("SEM-CONTROL-MEASURED-STAGE", "Measured environmental history with stage control.", base(loading_category="thermal", loading_quantity="temperature", condition_basis="measured", temporal_evolution=[st("constant", control={"mode": "direct"})]), ["measured_condition_with_control"]),
    ("SEM-FEEDBACK-SAME", "Feedback target equal to the loading quantity.", mech(control={"mode": "feedback_loop", "target_quantity": "force"}), ["control_target_equals_loading_quantity"]),
    ("SEM-DERIVED-SAME", "Derived target equal to the loading quantity.", mech(control={"mode": "derived", "target_quantity": "force"}), ["control_target_equals_loading_quantity", "control_derived_target_not_transformable"]),
    ("SEM-DERIVED-NOTRANSFORM", "Derived target without approved transformation.", base(loading_quantity="displacement", control={"mode": "derived", "target_quantity": "crack_mouth_opening_displacement"}), ["control_derived_target_not_transformable"]),
    ("SEM-TRANSFORM-TARGET", "Transformation target mismatch.", mech(control={"mode": "derived", "target_quantity": "nominal_strain", "transformation": "nominal_stress_to_force"}), ["control_transformation_target_mismatch"]),
    ("SEM-TRANSFORM-LOADING", "Transformation loading quantity mismatch.", base(loading_quantity="displacement", control={"mode": "derived", "target_quantity": "nominal_stress", "transformation": "nominal_stress_to_force"}), ["control_transformation_loading_quantity_mismatch"]),
    ("SEM-TRANSFORM-REFPARAM", "Reference parameter of another transformation.", mech(control={"mode": "derived", "transformation": "nominal_stress_to_force", "reference_parameters": {"reference_length": {"value": 1}}}), ["control_reference_parameter_not_applicable"]),
    ("SEM-FEEDBACK-REFPARAM", "Reference parameter not related to the feedback target.", base(loading_quantity="displacement", control={"mode": "feedback_loop", "target_quantity": "crack_mouth_opening_displacement", "reference_parameters": {"reference_length": {"value": 1}}}), ["control_reference_parameter_not_applicable"]),
    ("SEM-STAGE-CONTROL-STALE", "A stage control override is validated on its own (no merging).", mech(control={"mode": "derived", "target_quantity": "nominal_stress", "transformation": "nominal_stress_to_force"}, temporal_evolution=[st("linear", control={"mode": "feedback_loop", "target_quantity": "force"})]), ["control_target_equals_loading_quantity"]),
    ("SEM-THRESH-COMPONENT", "Component of a scalar-only quantity.", mech(temporal_evolution=[st("constant", termination_criteria=[{"type": "quantity_threshold", "quantity": "temperature", "operator": "greater_than", "value": 1, "component": "x"}])]), ["threshold_component_not_admissible"]),
    ("SEM-LOADRATIO-THERMAL", "Load ratio for a thermal history.", base(loading_category="thermal", loading_quantity="temperature", temporal_evolution=[st("sinusoidal", parameters={"load_ratio": 0.1})]), ["load_ratio_not_applicable"]),
    ("SEM-LOADRATIO-VECTOR", "Load ratio for a vector history.", mech(value_type="vector", temporal_evolution=[st("sinusoidal", parameters={"amplitude": [1, 1, 1], "load_ratio": 0.1})]), ["load_ratio_not_scalar"]),
    ("SEM-LOADRATIO-ZERO", "Load ratio with zero maximum.", mech(temporal_evolution=[st("sinusoidal", parameters={"maximum_value": 0, "load_ratio": 0.1})]), ["load_ratio_undefined"]),
    ("SEM-LOADRATIO-INCONS", "Load ratio inconsistent with the extrema.", mech(temporal_evolution=[st("sinusoidal", parameters={"minimum_value": 1, "maximum_value": 10, "load_ratio": 0.2})]), ["periodic_relation_inconsistent"]),
    ("SEM-REP-MIXED", "Scalar and vector values mixed.", mech(temporal_evolution=[st("linear", parameters={"initial_value": 0, "rate": [1, 0, 0]})]), ["value_representation_mixed"]),
    ("SEM-REP-MISMATCH", "Vector values with value_type scalar.", mech(value_type="scalar", temporal_evolution=[st("constant", parameters={"value": [1, 0, 0]})]), ["value_representation_mismatch"]),
    ("SEM-REP-TARGET-MISMATCH", "Scalar values with a vector control target.", base(loading_quantity="displacement", control={"mode": "feedback_loop", "target_quantity": "specimen_displacement", "target_value_type": "vector"}, temporal_evolution=[st("linear", parameters={"rate": 1})]), ["value_representation_mismatch"]),
    ("SEM-REP-TAB-MIXED", "Tabulated rows of different widths.", mech(temporal_evolution=[st("tabulated", parameters={"values": [[0, 1], [1, 1, 2, 3]]})]), ["value_representation_mixed"]),
    ("SEM-LIN-INCONS", "Linear relation violated.", mech(temporal_evolution=[st("linear", begin_time=0, end_time=10, parameters={"initial_value": 0, "final_value": 10, "rate": 2})]), ["linear_relation_inconsistent"]),
    ("SEM-LIN-INCONS-SMALL", "A relative deviation of 1e-6 exceeds the computational tolerance.", mech(temporal_evolution=[st("linear", begin_time=0, end_time=1, parameters={"initial_value": 0, "final_value": 1.000001, "rate": 1})]), ["linear_relation_inconsistent"]),
    ("SEM-LIN-NEGDUR", "Linear parameters implying a negative duration.", mech(temporal_evolution=[st("linear", parameters={"initial_value": 0, "final_value": 10, "rate": -1})]), ["linear_duration_nonpositive"]),
    ("SEM-LIN-ZERODUR", "Linear parameters implying a zero duration.", mech(temporal_evolution=[st("linear", parameters={"initial_value": 3, "final_value": 3, "rate": 2})]), ["linear_duration_nonpositive"]),
    ("SEM-LIN-ZERORATE", "Zero rate with different values.", mech(temporal_evolution=[st("linear", parameters={"initial_value": 0, "final_value": 1, "rate": 0})]), ["linear_zero_rate_change"]),
    ("SEM-LIN-VEC-DUR", "Vector rates implying different durations.", mech(value_type="vector", temporal_evolution=[st("linear", parameters={"initial_value": [0, 0, 0], "final_value": [10, 10, 0], "rate": [1, 2, 0]})]), ["linear_relation_inconsistent"]),
    ("SEM-LIN-VEC-ZERO", "Vector zero-rate component with unequal values.", mech(value_type="vector", temporal_evolution=[st("linear", parameters={"initial_value": [0, 0, 0], "final_value": [10, 0, 1], "rate": [1, 0, 0]})]), ["linear_zero_rate_change", "linear_relation_inconsistent"]),
    ("SEM-STAGE-DUR", "end_time equal to begin_time.", mech(temporal_evolution=[st("linear", begin_time=5, end_time=5)]), ["stage_duration_nonpositive"]),
    ("SEM-STAGE-DUR-NEG", "end_time before begin_time.", mech(temporal_evolution=[st("constant", begin_time=5, end_time=4)]), ["stage_duration_nonpositive"]),
    ("SEM-RAMP-INCONS", "Ramp relation violated.", mech(temporal_evolution=[st("constant_with_initial_ramp", parameters={"initial_value": 0, "constant_value": 10, "ramp_rate": 1, "ramp_duration": 5})]), ["ramp_relation_inconsistent"]),
    ("SEM-RAMP-EXCEEDS", "Ramp duration not shorter than the stage.", mech(temporal_evolution=[st("constant_with_initial_ramp", begin_time=0, end_time=10, parameters={"ramp_duration": 10})]), ["ramp_duration_exceeds_stage"]),
    ("SEM-RAMP-NEGDUR", "Ramp parameters implying a negative ramp duration.", mech(temporal_evolution=[st("constant_with_initial_ramp", parameters={"initial_value": 0, "constant_value": 10, "ramp_rate": -1})]), ["ramp_duration_nonpositive"]),
    ("SEM-RAMP-ZERORATE", "Zero ramp rate with different values.", mech(temporal_evolution=[st("constant_with_initial_ramp", parameters={"initial_value": 0, "constant_value": 10, "ramp_rate": 0})]), ["ramp_zero_rate_change"]),
    ("SEM-PER-MID", "Midpoint inconsistent with the extrema.", mech(temporal_evolution=[st("sinusoidal", parameters={"minimum_value": 0, "maximum_value": 10, "midpoint_value": 4})]), ["periodic_relation_inconsistent"]),
    ("SEM-PER-AMP", "Amplitude inconsistent with the extrema.", mech(temporal_evolution=[st("triangular", parameters={"minimum_value": 0, "maximum_value": 10, "amplitude": 4})]), ["periodic_relation_inconsistent"]),
    ("SEM-PER-FT", "Frequency inconsistent with the period.", mech(temporal_evolution=[st("rectangular", parameters={"frequency": 2, "period": 1})]), ["periodic_relation_inconsistent"]),
    ("SEM-PER-MINMAX", "Maximum below minimum.", mech(temporal_evolution=[st("sinusoidal", parameters={"minimum_value": 10, "maximum_value": 0})]), ["periodic_derived_value_inadmissible"]),
    ("SEM-PER-DUR", "N times T inconsistent with the stage times.", mech(temporal_evolution=[st("sinusoidal", begin_time=0, end_time=10, parameters={"period": 2, "number_of_cycles": 4})]), ["periodic_duration_inconsistent"]),
    ("SEM-PER-VEC-AMP", "Vector extrema implying a negative amplitude component.", mech(value_type="vector", temporal_evolution=[st("sinusoidal", parameters={"minimum_value": [0, 5, 0], "maximum_value": [1, 1, 1]})]), ["periodic_derived_value_inadmissible"]),
    ("SEM-TRI-DUR", "Triangular rise duration inconsistent with the rise fraction.", mech(temporal_evolution=[st("triangular", parameters={"period": 10, "rise_fraction": 0.5, "rise_duration": 3})]), ["periodic_relation_inconsistent"]),
    ("SEM-TRI-RATE", "Triangular rise rate inconsistent.", mech(temporal_evolution=[st("triangular", parameters={"amplitude": 1, "period": 10, "rise_fraction": 0.5, "rise_rate": 1})]), ["periodic_relation_inconsistent"]),
    ("SEM-TRI-ALPHA-DERIVED", "Durations implying a rise fraction outside (0, 1).", mech(temporal_evolution=[st("triangular", parameters={"period": 10, "rise_duration": 12})]), ["periodic_derived_value_inadmissible"]),
    ("SEM-RECT-DUR", "Rectangular durations inconsistent with the duty cycle.", mech(temporal_evolution=[st("rectangular", parameters={"period": 10, "duty_cycle": 0.3, "upper_duration": 4})]), ["periodic_relation_inconsistent"]),
    ("SEM-TRAP-SUM", "Trapezoidal durations not summing to the period.", mech(temporal_evolution=[st("trapezoidal", parameters={"period": 10, "rise_duration": 2, "upper_dwell_duration": 3, "fall_duration": 2, "lower_dwell_duration": 2})]), ["periodic_relation_inconsistent"]),
    ("SEM-TRAP-DERIVED-NEG", "Trapezoidal durations implying a negative dwell.", mech(temporal_evolution=[st("trapezoidal", parameters={"period": 5, "rise_duration": 2, "upper_dwell_duration": 3, "fall_duration": 2})]), ["periodic_derived_value_inadmissible"]),
    ("SEM-TRAP-RATE", "Trapezoidal fall rate inconsistent.", mech(temporal_evolution=[st("trapezoidal", parameters={"amplitude": 5, "fall_duration": 5, "fall_rate": -1})]), ["periodic_relation_inconsistent"]),
    ("SEM-TAB-DUP", "Duplicate tabulated times.", mech(temporal_evolution=[st("tabulated", parameters={"values": [[0, 1], [1, 2], [1, 3]]})]), ["tabulated_times_not_increasing"]),
    ("SEM-TAB-DEC", "Decreasing tabulated times are never sorted.", mech(temporal_evolution=[st("tabulated", parameters={"values": [[2, 1], [1, 2]]})]), ["tabulated_times_not_increasing"]),
    ("SEM-TAB-TOL", "Strict ordering is not relaxed by tolerance.", mech(temporal_evolution=[st("tabulated", parameters={"values": [[1, 1], [1.0000000000000002, 2], [1.0000000000000002, 3]]})]), ["tabulated_times_not_increasing"]),
    ("SEM-TAB-BEGIN", "begin_time after the first row.", mech(temporal_evolution=[st("tabulated", begin_time=2, parameters={"values": [[1, 1], [3, 2]]})]), ["tabulated_endpoint_inconsistent"]),
    ("SEM-TAB-END", "end_time before the last row.", mech(temporal_evolution=[st("tabulated", end_time=2, parameters={"values": [[1, 1], [3, 2]]})]), ["tabulated_endpoint_inconsistent"]),
    ("SEM-TAB-POINT-INTERVAL", "Equal endpoints with several rows.", mech(temporal_evolution=[st("tabulated", begin_time=1, end_time=1, parameters={"values": [[1, 1], [2, 2]]})]), ["tabulated_endpoint_inconsistent", "stage_duration_nonpositive"]),
    ("SEM-ORDER", "Stage beginning before its predecessor.", mech(temporal_evolution=[st("constant", begin_time=10, end_time=20), st("constant", begin_time=5, end_time=8)]), ["stage_order_violated"]),
    ("SEM-OVERLAP", "Overlapping known interiors.", mech(temporal_evolution=[st("constant", begin_time=0, end_time=20), st("constant", begin_time=10, end_time=30)]), ["stage_overlap"]),
    ("SEM-OVERLAP-DERIVED", "Overlap with a derived intrinsic end.", mech(temporal_evolution=[st("linear", begin_time=0, parameters={"initial_value": 0, "final_value": 10, "rate": 1}), st("constant", begin_time=5)]), ["stage_overlap"]),
    ("SEM-TRANSITION-FIRST", "Transition on the first stage.", mech(temporal_evolution=[st("constant", transition="continuous")]), ["transition_without_preceding_stage"]),
    ("SEM-CONTINUITY", "Continuous transition with a jump.", mech(temporal_evolution=[st("linear", begin_time=0, end_time=10, parameters={"initial_value": 0, "rate": 1}), st("constant", begin_time=10, end_time=20, transition="continuous", parameters={"value": 5})]), ["transition_continuity_violated"]),
    ("SEM-CONTINUITY-PERIODIC", "Continuous transition from a rectangular stage ending on its lower level.", mech(temporal_evolution=[st("rectangular", begin_time=0, parameters={"minimum_value": 0, "maximum_value": 1, "period": 2, "duty_cycle": 0.5, "phase": 0, "number_of_cycles": 1}), st("constant", begin_time=2, end_time=3, transition="continuous", parameters={"value": 1})]), ["transition_continuity_violated"]),
    ("SEM-SEQ-OVERLAP", "Overlapping constituents.", mech(temporal_evolution=[st("repeated_sequence", begin_time=0, parameters={"period": 10, "sequence": [st("constant", begin_time=0, end_time=6), st("constant", begin_time=4, end_time=8)]})]), ["sequence_constituent_overlap"]),
    ("SEM-SEQ-OUTSIDE", "Constituent beyond the reference domain.", mech(temporal_evolution=[st("repeated_sequence", begin_time=0, parameters={"period": 10, "sequence": [st("constant", begin_time=0, end_time=12)]})]), ["sequence_constituent_outside_reference"]),
    ("SEM-SEQ-BEFORE", "Constituent before the sequence begin time.", mech(temporal_evolution=[st("repeated_sequence", begin_time=5, parameters={"period": 10, "sequence": [st("constant", begin_time=0, end_time=6)]})]), ["sequence_constituent_outside_reference"]),
    ("SEM-SEQ-DUR", "Repetition count inconsistent with the stage times.", mech(temporal_evolution=[st("repeated_sequence", begin_time=0, end_time=25, parameters={"period": 10, "number_of_cycles": 2, "sequence": [st("constant")]})]), ["sequence_duration_inconsistent"]),
    ("SEM-SEQ-FT", "Repetition frequency inconsistent with the period.", mech(temporal_evolution=[st("repeated_sequence", parameters={"period": 10, "frequency": 1, "sequence": [st("constant")]})]), ["sequence_relation_inconsistent"]),
    ("SEM-SEQ-ORDER", "Constituents out of order.", mech(temporal_evolution=[st("repeated_sequence", begin_time=0, parameters={"period": 10, "sequence": [st("constant", begin_time=5, end_time=6), st("constant", begin_time=1, end_time=2)]})]), ["sequence_order_violated"]),
    ("SEM-SEQ-CONTINUITY", "Continuous constituent transition with a jump.", mech(temporal_evolution=[st("repeated_sequence", begin_time=0, parameters={"period": 10, "sequence": [st("constant", begin_time=0, end_time=5, parameters={"value": 1}), st("constant", begin_time=5, end_time=10, transition="continuous", parameters={"value": 2})]})]), ["transition_continuity_violated"]),
    ("SEM-SEQ-LIN", "Inconsistent linear constituent.", mech(temporal_evolution=[st("repeated_sequence", parameters={"sequence": [st("linear", begin_time=0, end_time=1, parameters={"initial_value": 0, "final_value": 5, "rate": 1})]})]), ["linear_relation_inconsistent"]),
    ("SEM-SEQ-LOADRATIO", "Load ratio in a constituent of a thermal history.", base(loading_category="thermal", loading_quantity="temperature", temporal_evolution=[st("repeated_sequence", parameters={"sequence": [st("sinusoidal", parameters={"load_ratio": 0.5})]})]), ["load_ratio_not_applicable"]),
        ("SEM-BI-ROLE-NO-QUANTITY", "Without a quantity, a role incompatible with every quantity of the category is an error (LH-F12; formerly POS-BI-ROLE-NO-QUANTITY).", base(boundary_interface_associations=[{"boundary_interface_id": "BIN0001", "role": "outlet"}]), ["boundary_interface_role_not_admissible"]),
]
# LH-R03 and LH-R06: redundant numerical discrepancies and continuity discrepancies are warnings with the
# discrepancy quantified; a semantic case whose only expected codes become warnings is reported under WRN-.
REDUNDANCY_WARNINGS = {"linear_zero_rate_change", "linear_relation_inconsistent", "ramp_zero_rate_change", "ramp_relation_inconsistent",
                       "periodic_duration_inconsistent", "periodic_relation_inconsistent", "tabulated_endpoint_inconsistent",
                       "sequence_duration_inconsistent", "sequence_relation_inconsistent", "transition_continuity_discrepancy"}
RENAMED = {"transition_continuity_violated": "transition_continuity_discrepancy"}
for cid, d, rr, codes in SEM:
    codes = [RENAMED.get(x, x) for x in codes]
    errs = [x for x in codes if x not in REDUNDANCY_WARNINGS]
    warns = [x for x in codes if x in REDUNDANCY_WARNINGS]
    if not errs:
        d = f"{d} Redundancy or continuity discrepancy reported as a warning (LH-R03, LH-R06; formerly {cid})."
        cid = "WRN-" + cid[4:]
    case(cid, d, rr, not errs, errs, warns)

WARN = [
    ("WRN-GAP-TRANSITION", "Transition stated across a documented interval.", mech(temporal_evolution=[st("constant", begin_time=0, end_time=1, parameters={"value": 1}), st("constant", begin_time=3, end_time=4, transition="discontinuous", parameters={"value": 2})]), ["transition_across_gap"]),
    ("WRN-MONO-TAB", "Monotonic history with tabulated reversals.", mech(qualifiers=["monotonic"], temporal_evolution=[st("tabulated", parameters={"values": [[0, 1], [1, 2], [2, 1.9], [3, 3]]})]), ["qualifier_monotonic_tabulated_reversal"]),
        ("WRN-TAB-BOUNDS", "Explicit endpoints differing from the first and last coordinates: quantified warning (LH-R05; formerly POS-TAB-BOUNDS).", mech(temporal_evolution=[st("tabulated", begin_time=0, end_time=10, parameters={"values": [[1, 1], [9, 2]], "interpolation": "linear"})]), ["tabulated_endpoint_inconsistent"]),
]
# LH-R06 and LH-R08: a transition across a known interval and an established reversal under a monotonic
# declaration are definite contradictions, reported as errors under SEM-.
DEFINITE_ERRORS = {"transition_across_gap", "qualifier_monotonic_violated"}
RENAMED_W = {"qualifier_monotonic_tabulated_reversal": "qualifier_monotonic_violated"}
for cid, d, rr, codes in WARN:
    codes = [RENAMED_W.get(x, x) for x in codes]
    errs = [x for x in codes if x in DEFINITE_ERRORS]
    warns = [x for x in codes if x not in DEFINITE_ERRORS]
    if errs:
        d = f"{d} Definite contradiction reported as an error (LH-R06, LH-R08; formerly {cid})."
        cid = "SEM-" + cid[4:]
    case(cid, d, rr, not errs, errs, warns)

# ----------------------------------------------------------------------------- corrective regression cases (LH-T08.1d)
#
# Regression lists A to I of the LH-T08.1 corrective specification. Every expected value below is derived
# analytically from the approved conventions (LH-R01 to LH-R08, LH-R07a) with the independent helpers of this
# file; none is obtained by executing the JavaScript implementation under test. "governing" gives the
# expected governing stage index and repeated-sequence constituent index ([stage, constituent or None]), or
# None when no stage governs; quantity, unit and value_type give the expected effective metadata of the value.

G = []
NOT_GIVEN = object()


def reg(rid, traces, description, record, evaluations=(), valid=True, errors=(), warnings=(), qualifier=None):
    item = {"id": rid, "traces": list(traces), "synthetic": True, "description": description, "record": record,
            "expected": {"valid": valid, "error_codes": sorted(set(errors)), "warning_codes": sorted(set(warnings))},
            "evaluations": list(evaluations)}
    if qualifier is not None:
        item["expected"]["qualifier_classification"] = qualifier
    G.append(item)


def at(t, expected, side="right", open_ended=False, governing=NOT_GIVEN, quantity=NOT_GIVEN, unit=NOT_GIVEN, value_type=NOT_GIVEN, conditional=NOT_GIVEN):
    """conditional: index of the stage whose prescribed law is inspected under the explicit conditional assumption of
    open-ended evaluation (LH-R07a, LH-F21); no governing stage of the assembled history is then established."""
    e = {"t": t, "side": side, "open_ended": open_ended, "expected": scalarize(expected)}
    if governing is not NOT_GIVEN:
        e["governing"] = governing
    if conditional is not NOT_GIVEN:
        e["conditional_stage"] = conditional
    for key, value in (("quantity", quantity), ("unit", unit), ("value_type", value_type)):
        if value is not NOT_GIVEN:
            e[key] = value
    return e


def hrec(**kw):
    r = {"loading_id": "LDG0201", "source_id": "SRC0001", "test_id": "TST0201", "loading_category": "mechanical",
         "loading_quantity": "force", "unit": "kN", "value_type": "scalar", "notes": SYNTHETIC}
    r.update(kw)
    return {k: v for k, v in r.items() if v is not None}


def cst(b, e, v, **kw):
    s = {"type": "constant", "parameters": {"value": v} if v is not None else {}}
    if b is not None:
        s["begin_time"] = b
    if e is not None:
        s["end_time"] = e
    s.update(kw)
    return s


FAIL = [{"type": "specimen_failure"}]

# A. Boundary ownership (LH-R05, LH-R06; LH-F01, LH-F03, LH-F10)
reg("REG-A01", ["LH-R05", "LH-F01", "LH-F10"], "Known outgoing value and unknown incoming value at a shared boundary: the incoming stage governs and its unknown value is not replaced by the outgoing value.",
    hrec(temporal_evolution=[cst(0, 1, 1), {"type": "linear", "begin_time": 1, "end_time": 2, "parameters": {"rate": 1}}]),
    [at(1, None, governing=[1, None]), at(1, 1, "left", governing=[0, None]), at(1.5, None, governing=[1, None]), at(0.5, 1, governing=[0, None])])
reg("REG-A02", ["LH-R05", "LH-F01"], "Unknown incoming value with established ownership: an incomplete sinusoidal stage owns its domain although no value is established.",
    hrec(temporal_evolution=[cst(0, 1, 1), {"type": "sinusoidal", "begin_time": 1, "end_time": 3, "parameters": {"period": 1}}]),
    [at(2, None, governing=[1, None]), at(3, None, governing=[1, None]), at(1, None, governing=[1, None])])
reg("REG-A03", ["LH-R05", "LH-R06"], "Known incoming value at a discontinuity: right value from the incoming stage, left limit from the outgoing stage.",
    hrec(temporal_evolution=[cst(0, 1, 1), cst(1, 2, 2, transition="discontinuous")]),
    [at(1, 2, governing=[1, None]), at(1, 1, "left", governing=[0, None]), at(2, 2, governing=[1, None])])
reg("REG-A04", ["LH-R05"], "Shared boundary with a single-row tabulated point domain as incoming stage.",
    hrec(temporal_evolution=[cst(0, 1, 1), {"type": "tabulated", "parameters": {"values": [[1, 4]]}}]),
    [at(1, 4, governing=[1, None]), at(1, 1, "left", governing=[0, None]), at(1.1, None, governing=None)])
reg("REG-A05", ["LH-R05"], "A single-row tabulated point domain as outgoing stage: the incoming stage governs the shared coordinate.",
    hrec(temporal_evolution=[{"type": "tabulated", "parameters": {"values": [[0, 2]]}}, {"type": "linear", "begin_time": 0, "end_time": 1, "parameters": {"initial_value": 5, "rate": 1}}]),
    [at(0, 5, governing=[1, None]), at(0.5, lin(5, 1, 0, 0.5), governing=[1, None])])
reg("REG-A06", ["LH-R05", "LH-R07a", "LH-F01"], "No fallback to an outgoing stage: a stage without established end is evaluated at its beginning only (its ownership beyond is not established); the next stage with an unknown value governs from its beginning.",
    hrec(temporal_evolution=[cst(0, None, 1), cst(1, 2, None)]),
    [at(0, 1, governing=[0, None]), at(0.5, None, governing=None), at(1, None, governing=[1, None]), at(1.5, None, governing=[1, None])])
reg("REG-A07", ["LH-R06"], "No evaluation within an undocumented interval between stages.",
    hrec(temporal_evolution=[cst(0, 1, 1), cst(3, 4, 2)]),
    [at(1, 1, governing=[0, None]), at(2, None, governing=None), at(3, 2, governing=[1, None]), at(2, None, "left", governing=None)])

# B. Event-dependent termination (LH-R07, LH-R07a; LH-F02)
LB = {"type": "linear", "begin_time": 0, "end_time": 10, "parameters": {"initial_value": 0, "rate": 1}, "termination_criteria": FAIL}
reg("REG-B01", ["LH-R07", "LH-R07a", "LH-F02"], "Known intrinsic duration with a specimen-failure criterion: conservative default evaluation at the initial point only (the actual duration, hence ownership of interior and terminal nominal times, is not established); explicit open-ended evaluation within the intrinsic domain.",
    hrec(temporal_evolution=[LB]),
    [at(0, 0, governing=[0, None], quantity="force", unit="kN", value_type="scalar"), at(5, None, governing=None), at(10, None, governing=None),
     at(5, lin(0, 1, 0, 5), open_ended=True, conditional=0), at(10, lin(0, 1, 0, 10), open_ended=True, conditional=0),
     at(10.5, None, open_ended=True, governing=None)])
reg("REG-B02", ["LH-R07", "LH-R07a"], "Unknown intrinsic duration: the initial point by default; open-ended evaluation within the mathematical domain of the law.",
    hrec(temporal_evolution=[{"type": "linear", "begin_time": 0, "parameters": {"initial_value": 2, "rate": 0.5}, "termination_criteria": FAIL}]),
    [at(0, 2, governing=[0, None]), at(4, None, governing=None), at(4, lin(2, 0.5, 0, 4), open_ended=True, conditional=0), at(1000, lin(2, 0.5, 0, 1000), open_ended=True, conditional=0)])
reg("REG-B03", ["LH-R07a"], "Unknown initial value: no value is established, the stage still governs its beginning.",
    hrec(temporal_evolution=[{"type": "linear", "begin_time": 0, "parameters": {"rate": 1}, "termination_criteria": FAIL}]),
    [at(0, None, governing=[0, None]), at(3, None, open_ended=True, conditional=0)])
reg("REG-B04", ["LH-R07a", "LH-R06"], "A subsequent stage with an unknown event-dependent beginning time is never evaluated in absolute time.",
    hrec(temporal_evolution=[{"type": "linear", "begin_time": 0, "parameters": {"initial_value": 0, "rate": 1}, "termination_criteria": FAIL}, cst(None, None, 3)]),
    [at(0, 0, governing=[0, None]), at(5, lin(0, 1, 0, 5), open_ended=True, conditional=0), at(5, None, governing=None)])
reg("REG-B05", ["LH-R06", "LH-R07a"], "Nominal overlap compatible with event-dependent termination: the later stage governs from its documented beginning.",
    hrec(temporal_evolution=[LB, cst(5, 20, 3)]),
    [at(0, 0, governing=[0, None]), at(4, None, governing=None), at(4, 4, open_ended=True, conditional=0), at(5, 3, governing=[1, None]), at(6, 3, governing=[1, None])])
reg("REG-B06", ["LH-R06"], "Definite chronological contradiction: overlap of a stage with a known intrinsic end and no termination criterion.",
    hrec(temporal_evolution=[cst(0, 10, 1), cst(5, 20, 3)]), valid=False, errors=["stage_overlap"])
reg("REG-B07", ["LH-R06", "LH-R07a"], "Definite chronological contradiction: an event-dependent stage cannot be followed by a stage beginning before it.",
    hrec(temporal_evolution=[dict(LB, begin_time=5, end_time=15), cst(2, 20, 3)]), valid=False, errors=["stage_order_violated"])

# C. Repeated sequences (LH-R04, LH-R05; LH-F09, LH-F10)
TAB2 = {"type": "tabulated", "begin_time": 0, "end_time": 2, "parameters": {"values": [[0, 0], [2, 8]], "interpolation": "previous"}}
reg("REG-C01", ["LH-R05", "LH-F10", "LH-F15"], "Reference rows [0,0] and [2,8] with previous interpolation, period 2 s, two cycles: the internal repetition boundary at 2 s belongs to the incoming repetition (0); the terminal value at 4 s is the final supplied observation (8).",
    hrec(temporal_evolution=[{"type": "repeated_sequence", "begin_time": 0, "parameters": {"period": 2, "number_of_cycles": 2, "sequence": [TAB2]}}]),
    [at(1, tab([[0, 0], [2, 8]], "previous", 1)), at(2, 0, governing=[0, 0]), at(2, 0, "left"), at(3, 0), at(4, 8, governing=[0, 0]), at(4, 0, "left"), at(4.1, None, governing=None)])
TAB3 = {"type": "tabulated", "begin_time": 0, "end_time": 2, "parameters": {"values": [[0, 0], [1, 4], [2, 8]], "interpolation": "linear"}}
reg("REG-C02", ["LH-R05"], "Fractional final repetition terminating at a tabulated coordinate (1.5 repetitions end at reference coordinate 1).",
    hrec(temporal_evolution=[{"type": "repeated_sequence", "begin_time": 0, "parameters": {"period": 2, "number_of_cycles": 1.5, "sequence": [TAB3]}}]),
    [at(3, tab([[0, 0], [1, 4], [2, 8]], "linear", 1)), at(2.5, tab([[0, 0], [1, 4], [2, 8]], "linear", 0.5)), at(3.1, None)])
reg("REG-C03", ["LH-R05"], "Fractional final repetition terminating between tabulated coordinates: the left limit of the truncated constituent.",
    hrec(temporal_evolution=[{"type": "repeated_sequence", "begin_time": 0, "parameters": {"period": 2, "number_of_cycles": 1.25, "sequence": [TAB3]}}]),
    [at(2.5, tab([[0, 0], [1, 4], [2, 8]], "linear", 0.5, "left")), at(2.25, tab([[0, 0], [1, 4], [2, 8]], "linear", 0.25))])
reg("REG-C04", ["LH-R04", "LH-R05"], "Nonzero reference beginning time with previous-interpolated tabulated constituent.",
    hrec(temporal_evolution=[{"type": "repeated_sequence", "begin_time": 100, "parameters": {"period": 2, "number_of_cycles": 3, "sequence": [
        {"type": "tabulated", "begin_time": 100, "end_time": 102, "parameters": {"values": [[100, 1], [101, 5], [102, 9]], "interpolation": "previous"}}]}}]),
    [at(100, 1), at(103, 5), at(104, 1), at(106, 9), at(106, 5, "left"), at(99, None, governing=None)])
SEQ_GAP = [cst(0, 1, 1), cst(2, 3, 2)]
reg("REG-C05", ["LH-R05", "LH-R06"], "Internal undocumented interval between constituents: the repeated sequence owns the interval but no constituent governs and no value is established; the terminal boundary within the interval is unspecified.",
    hrec(temporal_evolution=[{"type": "repeated_sequence", "begin_time": 0, "parameters": {"period": 4, "number_of_cycles": 1.375, "sequence": SEQ_GAP}}]),
    [at(0.5, 1), at(1.5, None, governing=[0, None]), at(2.5, 2), at(4.5, 1), at(5.5, None, governing=[0, None]), at(5.6, None, governing=None)])
reg("REG-C06", ["LH-R05"], "Missing boundary constituent coverage: the repetition boundary at 4 s is not covered by any constituent beginning at the reference beginning.",
    hrec(temporal_evolution=[{"type": "repeated_sequence", "begin_time": 0, "parameters": {"period": 4, "number_of_cycles": 2, "sequence": [cst(1, 4, 3)]}}]),
    [at(4, None), at(5, 3), at(4, 3, "left"), at(8, 3)])
reg("REG-C07", ["LH-R04", "LH-F09"], "Complete reference extent with derived period: T = 3 - 0 from the constituent boundaries when reference_extent_complete is true.",
    hrec(temporal_evolution=[{"type": "repeated_sequence", "begin_time": 0, "parameters": {"number_of_cycles": 2, "reference_extent_complete": True, "sequence": [cst(0, 1, 1), cst(1, 3, 2)]}}]),
    [at(3, 1), at(4.5, 2), at(6, 2), at(6.5, None, governing=None)])
reg("REG-C08", ["LH-R04", "LH-F09"], "Incomplete reference extent: without completeness the constituent boundaries never establish the period; only the first repetition's beginning is evaluated.",
    hrec(temporal_evolution=[{"type": "repeated_sequence", "begin_time": 0, "parameters": {"number_of_cycles": 2, "sequence": [cst(0, 1, 1), cst(1, 3, 2)]}}]),
    [at(0, None), at(3, None)])
reg("REG-C09", ["LH-R04", "LH-F09"], "Explicit false completeness: identical to omitted completeness.",
    hrec(temporal_evolution=[{"type": "repeated_sequence", "begin_time": 0, "parameters": {"number_of_cycles": 2, "reference_extent_complete": False, "sequence": [cst(0, 1, 1), cst(1, 3, 2)]}}]),
    [at(0, None), at(3, None)])
reg("REG-C10", ["LH-R04"], "Period derived from the frequency.",
    hrec(temporal_evolution=[{"type": "repeated_sequence", "begin_time": 0, "parameters": {"frequency": 0.25, "number_of_cycles": 2, "sequence": [cst(0, 4, 7)]}}]),
    [at(4, 7), at(8, 7), at(8.1, None)])
reg("REG-C11", ["LH-R04"], "Period derived from the intrinsic stage duration and the number of repetitions.",
    hrec(temporal_evolution=[{"type": "repeated_sequence", "begin_time": 0, "end_time": 12, "parameters": {"number_of_cycles": 3, "sequence": [cst(0, 2, 1), cst(2, 4, 2)]}}]),
    [at(4, 1), at(6, 2), at(12, 2), at(11.5, 2)])
reg("REG-C12", ["LH-R03", "LH-R04"], "Inconsistent redundant period specifications: a quantified warning and no reconstruction (no silent selection).",
    hrec(temporal_evolution=[{"type": "repeated_sequence", "begin_time": 0, "parameters": {"period": 3, "number_of_cycles": 2, "reference_extent_complete": True, "sequence": [cst(0, 1, 1), cst(1, 4, 2)]}}]),
    [at(0, None), at(2, None)], warnings=["sequence_reference_extent_inconsistent"])
reg("REG-C13", ["LH-R03", "LH-R04"], "Stage beginning inconsistent with the first constituent of a complete reference extent: warning.",
    hrec(temporal_evolution=[{"type": "repeated_sequence", "begin_time": 1, "parameters": {"number_of_cycles": 2, "reference_extent_complete": True, "sequence": [cst(0, 1, 1), cst(1, 3, 2)]}}]),
    warnings=["sequence_reference_begin_inconsistent"])
reg("REG-C14", ["LH-R04"], "A complete reference extent requires a positive extent.",
    hrec(temporal_evolution=[{"type": "repeated_sequence", "parameters": {"reference_extent_complete": True, "sequence": [{"type": "tabulated", "parameters": {"values": [[3, 1]]}}]}}]),
    valid=False, errors=["sequence_reference_extent_nonpositive"])
reg("REG-C15", ["LH-R04", "LH-R05"], "Large repetition counts without expansion: ten million repetitions evaluated directly at interior, internal-boundary and terminal times.",
    hrec(temporal_evolution=[{"type": "repeated_sequence", "begin_time": 0, "parameters": {"period": 2, "number_of_cycles": 10000000, "sequence": [TAB2]}}]),
    [at(19999999, 0), at(19999998, 0), at(20000000, 8), at(20000000, 0, "left")])

# D. Effective control metadata (LH-R08; LH-F04, LH-F05)
CMOD = {"mode": "feedback_loop", "target_quantity": "crack_mouth_opening_displacement", "target_unit": "mm", "target_value_type": "scalar"}
reg("REG-D01", ["LH-R08", "LH-F04"], "Direct force 8 N followed by CMOD feedback control 0.2 mm: each value carries its own quantity, unit and representation.",
    hrec(unit="N", control={"mode": "direct"}, temporal_evolution=[cst(0, 10, 8), cst(10, 20, 0.2, control=CMOD)]),
    [at(5, 8, governing=[0, None], quantity="force", unit="N", value_type="scalar"), at(10, 0.2, governing=[1, None], quantity="crack_mouth_opening_displacement", unit="mm", value_type="scalar"),
     at(10, 8, "left", quantity="force", unit="N"), at(15, 0.2, quantity="crack_mouth_opening_displacement", unit="mm"), at(20, 0.2, quantity="crack_mouth_opening_displacement")])
reg("REG-D02", ["LH-R08", "LH-F04"], "Mixed-control repeated-sequence constituents: direct force constituent followed by a CMOD feedback constituent.",
    hrec(unit="N", control={"mode": "direct"}, temporal_evolution=[{"type": "repeated_sequence", "begin_time": 0, "parameters": {"period": 10, "number_of_cycles": 2, "sequence": [cst(0, 5, 8), cst(5, 10, 0.2, control=CMOD)]}}]),
    [at(12, 8, governing=[0, 0], quantity="force", unit="N", value_type="scalar"), at(17, 0.2, governing=[0, 1], quantity="crack_mouth_opening_displacement", unit="mm"),
     at(10, 8, governing=[0, 0], quantity="force"), at(10, 0.2, "left", quantity="crack_mouth_opening_displacement"), at(20, 0.2, governing=[0, 1], quantity="crack_mouth_opening_displacement", unit="mm")])
reg("REG-D03", ["LH-R08", "LH-F04"], "Complete control replacement: a stage feedback control without target unit does not inherit the history-level target unit.",
    hrec(control={"mode": "derived", "target_quantity": "nominal_stress", "target_unit": "MPa", "transformation": "nominal_stress_to_force", "reference_parameters": {"reference_area": {"value": 7854, "unit": "mm2"}}},
         temporal_evolution=[cst(0, 1, 2), cst(1, 2, 0.1, control={"mode": "feedback_loop", "target_quantity": "crack_mouth_opening_displacement"}), cst(2, 3, 50, control={"mode": "direct"})]),
    [at(0.5, 2, quantity="nominal_stress", unit="MPa"), at(1.5, 0.1, quantity="crack_mouth_opening_displacement", unit=None), at(2.5, 50, quantity="force", unit="kN")])
reg("REG-D04", ["LH-R08"], "Unknown control metadata: values describe the record quantity; absence of control does not imply direct control.",
    hrec(temporal_evolution=[cst(0, 1, 3)]), [at(0.5, 3, quantity="force", unit="kN", value_type="scalar")])
reg("REG-D05", ["LH-R08", "LH-R06"], "Comparable direct and derived quantities through an established transformation with SI-coherent units: continuity verified (0.5 MPa x 0.01 m2 = 5000 N).",
    hrec(unit="N", temporal_evolution=[cst(0, 1, 5000, control={"mode": "direct"}),
                                       cst(1, 2, 0.6e6, transition="continuous", control={"mode": "derived", "target_quantity": "nominal_stress", "target_unit": "Pa", "transformation": "nominal_stress_to_force", "reference_parameters": {"reference_area": {"value": 0.01, "unit": "m2"}}})]),
    [at(1, 0.6e6, quantity="nominal_stress", unit="Pa")], warnings=["transition_continuity_discrepancy"])
reg("REG-D06", ["LH-R08", "LH-R06"], "Comparable direct and derived quantities in continuity (0.5 MPa x 0.01 m2 = 5000 N): no diagnostic.",
    hrec(unit="N", temporal_evolution=[cst(0, 1, 5000, control={"mode": "direct"}),
                                       cst(1, 2, 0.5e6, transition="continuous", control={"mode": "derived", "target_quantity": "nominal_stress", "target_unit": "Pa", "transformation": "nominal_stress_to_force", "reference_parameters": {"reference_area": {"value": 0.01, "unit": "m2"}}})]))
reg("REG-D07", ["LH-R08", "LH-R06"], "Incomparable direct and feedback quantities: continuity is not verifiable, no diagnostic, no joined values.",
    hrec(unit="N", temporal_evolution=[cst(0, 10, 8, control={"mode": "direct"}), cst(10, 20, 0.2, transition="continuous", control=CMOD)]),
    [at(10, 0.2, quantity="crack_mouth_opening_displacement"), at(10, 8, "left", quantity="force")])
reg("REG-D08", ["LH-F05", "LH-R08"], "Derived control with an omitted transformation and no approved transformation for the (target, external) combination: force with nominal_strain.",
    hrec(control={"mode": "derived", "target_quantity": "nominal_strain"}), valid=False, errors=["control_derived_combination_not_approved"])
reg("REG-D09", ["LH-F05", "LH-R08"], "Derived control with an omitted transformation and an approved combination (displacement with nominal_strain): admissible.",
    hrec(loading_quantity="displacement", unit="mm", control={"mode": "derived", "target_quantity": "nominal_strain"}))

# E. Qualifier verification (LH-R08; LH-F06)
def q(rid, description, qualifiers, stages, classification, errors=(), warnings=(), traces=("LH-R08", "LH-F06"), **kw):
    reg(rid, list(traces), description, hrec(qualifiers=qualifiers, temporal_evolution=stages, **kw), valid=not errors, errors=errors, warnings=warnings,
        qualifier=classification)


def lin_st(b, e, q0, r, **kw):
    s = {"type": "linear", "parameters": {"initial_value": q0, "rate": r}}
    if b is not None:
        s["begin_time"] = b
    if e is not None:
        s["end_time"] = e
    s.update(kw)
    return s


def sin_st(b, e, phase, n=None, lo=0, hi=2, T=4):
    p = {"minimum_value": lo, "maximum_value": hi, "period": T, "phase": phase}
    if n is not None:
        p["number_of_cycles"] = n
    s = {"type": "sinusoidal", "begin_time": b, "parameters": p}
    if e is not None:
        s["end_time"] = e
    return s


q("REG-E01", "Increasing linear history declared monotonic.", ["monotonic"], [lin_st(0, 10, 0, 1)], {"monotonic": "consistent"})
q("REG-E02", "Decreasing linear history declared monotonic.", ["monotonic"], [lin_st(0, 10, 10, -1)], {"monotonic": "consistent"})
q("REG-E03", "Plateau within a monotonic history.", ["monotonic"], [lin_st(0, 5, 0, 1), cst(5, 10, 5), lin_st(10, 15, 5, 1)], {"monotonic": "consistent"})
# REG-E04 expectation changed under LH-T08.3a: stepwise was "undetermined" because stepwise was not verified; LH-R11.28 and
# LH-R11.30 establish that complete adjacent constant levels with discrete changes are stepwise ("consistent").
q("REG-E04", "Monotonic stepwise history (stepwise consistent under LH-R11.28 and LH-R11.30).", ["monotonic", "stepwise"], [cst(0, 1, 1), cst(1, 2, 2), cst(2, 3, 4)], {"monotonic": "consistent", "stepwise": "consistent"},
  traces=("LH-R08", "LH-F06", "LH-R11"))
q("REG-E05", "Constant history declared monotonic: no change, contradiction.", ["monotonic"], [cst(0, 10, 3)], {"monotonic": "contradicted"}, ["qualifier_monotonic_violated"])
q("REG-E06", "Increasing quarter-cycle sinusoid (phase 0, quarter period): monotonic.", ["monotonic"], [sin_st(0, None, 0, 0.25)], {"monotonic": "consistent"})
q("REG-E07", "Decreasing partial sinusoid (phase pi, half period from the maximum): monotonic.", ["monotonic"], [sin_st(0, None, math.pi, 0.5)], {"monotonic": "consistent"})
q("REG-E08", "Phase-dependent partial-cycle reversal: phase pi/2 for half a period passes the maximum.", ["monotonic"], [sin_st(0, None, math.pi / 2, 0.5)], {"monotonic": "contradicted"}, ["qualifier_monotonic_violated"])
q("REG-E09", "Complete nonzero-amplitude sinusoidal cycle declared monotonic: contradiction.", ["monotonic"], [sin_st(0, None, 0, 1)], {"monotonic": "contradicted"}, ["qualifier_monotonic_violated"])
q("REG-E10", "Complete sinusoidal cycle declared nonmonotonic: consistent.", ["nonmonotonic"], [sin_st(0, None, 0, 1)], {"nonmonotonic": "consistent"})
q("REG-E11", "Triangular partial cycle within the rise (rise fraction 0.5, 0.4 period): monotonic.", ["monotonic"],
  [{"type": "triangular", "begin_time": 0, "parameters": {"minimum_value": 0, "maximum_value": 2, "period": 10, "rise_fraction": 0.5, "phase": 0, "number_of_cycles": 0.4}}], {"monotonic": "consistent"})
q("REG-E12", "Triangular partial cycle past the peak (0.7 period): reversal.", ["monotonic"],
  [{"type": "triangular", "begin_time": 0, "parameters": {"minimum_value": 0, "maximum_value": 2, "period": 10, "rise_fraction": 0.5, "phase": 0, "number_of_cycles": 0.7}}], {"monotonic": "contradicted"}, ["qualifier_monotonic_violated"])
q("REG-E13", "Rectangular discontinuities over 1.5 cycles from the upper level: downward jump at 1 s, upward jump at 2 s.", ["monotonic"],
  [{"type": "rectangular", "begin_time": 0, "parameters": {"minimum_value": 0, "maximum_value": 1, "period": 2, "duty_cycle": 0.5, "phase": 0, "number_of_cycles": 1.5}}], {"monotonic": "contradicted"}, ["qualifier_monotonic_violated"])
q("REG-E14", "Trapezoidal partial cycle ending in the upper dwell: rise and plateau, monotonic.", ["monotonic"],
  [{"type": "trapezoidal", "begin_time": 0, "parameters": {"minimum_value": 0, "maximum_value": 1, "rise_duration": 1, "upper_dwell_duration": 2, "fall_duration": 1, "lower_dwell_duration": 2, "phase": 0, "number_of_cycles": 0.5}}], {"monotonic": "consistent"})
q("REG-E15", "Trapezoidal partial cycle ending in the fall: reversal.", ["monotonic"],
  [{"type": "trapezoidal", "begin_time": 0, "parameters": {"minimum_value": 0, "maximum_value": 1, "rise_duration": 1, "upper_dwell_duration": 2, "fall_duration": 1, "lower_dwell_duration": 2, "phase": 0, "number_of_cycles": 0.6}}], {"monotonic": "contradicted"}, ["qualifier_monotonic_violated"])
q("REG-E16", "Repeated-sequence cycle reversal: an increasing ramp repeated twice drops at the internal repetition boundary.", ["monotonic"],
  [{"type": "repeated_sequence", "begin_time": 0, "parameters": {"period": 2, "number_of_cycles": 2, "sequence": [lin_st(0, 2, 0, 1)]}}], {"monotonic": "contradicted"}, ["qualifier_monotonic_violated"])
q("REG-E17", "Repeated-sequence constituent reversal within a single repetition.", ["monotonic"],
  [{"type": "repeated_sequence", "begin_time": 0, "parameters": {"period": 4, "number_of_cycles": 1, "sequence": [lin_st(0, 2, 0, 1), lin_st(2, 4, 2, -1)]}}], {"monotonic": "contradicted"}, ["qualifier_monotonic_violated"])
q("REG-E18", "Individually constant adjacent stages with values 1, 3, 2: reversal.", ["monotonic"], [cst(0, 1, 1), cst(1, 2, 3), cst(2, 3, 2)], {"monotonic": "contradicted"}, ["qualifier_monotonic_violated"])
q("REG-E19", "Established values 1, 3, 2 separated by undocumented intervals: the established values demonstrate a reversal.", ["monotonic"], [cst(0, 1, 1), cst(2, 3, 3), cst(4, 5, 2)], {"monotonic": "contradicted"}, ["qualifier_monotonic_violated"])
q("REG-E20", "Established values 1, 2, 3 separated by undocumented intervals: monotonicity undetermined (the intervals may contain reversals).", ["monotonic"], [cst(0, 1, 1), cst(2, 3, 2), cst(4, 5, 3)], {"monotonic": "undetermined"})
q("REG-E21", "Established values 1, 2, 3 separated by undocumented intervals declared nonmonotonic: undetermined, not contradicted.", ["nonmonotonic"], [cst(0, 1, 1), cst(2, 3, 2), cst(4, 5, 3)], {"nonmonotonic": "undetermined"})
q("REG-E22", "Adjacent increasing stages declared nonmonotonic: contradiction.", ["nonmonotonic"], [lin_st(0, 1, 0, 1), lin_st(1, 2, 1, 2)], {"nonmonotonic": "contradicted"}, ["qualifier_nonmonotonic_violated"])
q("REG-E23", "Single-point observation declared monotonic: undetermined.", ["monotonic"], [{"type": "tabulated", "parameters": {"values": [[0, 1]]}}], {"monotonic": "undetermined"})
q("REG-E24", "Vector history with a scalar-only qualifier.", ["monotonic"], [cst(0, 1, [1, 0, 0])], None, ["qualifier_vector_monotonicity"], value_type="vector")
q("REG-E25", "Zero-amplitude periodic parametrization over complete cycles declared constant: consistent.", ["constant"],
  [{"type": "sinusoidal", "begin_time": 0, "parameters": {"midpoint_value": 3, "amplitude": 0, "period": 1, "phase": 0, "number_of_cycles": 2}}], {"constant": "consistent"})
q("REG-E26", "Zero-amplitude periodic parametrization declared monotonic: no change, contradiction.", ["monotonic"],
  [{"type": "sinusoidal", "begin_time": 0, "parameters": {"midpoint_value": 3, "amplitude": 0, "period": 1, "phase": 0, "number_of_cycles": 2}}], {"monotonic": "contradicted"}, ["qualifier_monotonic_violated"])
q("REG-E27", "External-quantity qualifier during feedback control: the external evolution is not established, undetermined.", ["monotonic"],
  [cst(0, 1, 1, control=CMOD), cst(1, 2, 0.5, control=CMOD)], {"monotonic": "undetermined"})
q("REG-E28", "Derived control with a positive reference area: a decreasing target is a decreasing force; the declared monotonic qualifier is consistent.", ["monotonic"],
  [lin_st(0, 10, 10, -1)], {"monotonic": "consistent"},
  control={"mode": "derived", "target_quantity": "nominal_stress", "transformation": "nominal_stress_to_force", "reference_parameters": {"reference_area": {"value": 100, "unit": "mm2"}}})
q("REG-E29", "Signed flexural conversion coefficient: a negative coefficient reverses the direction of the force; the external force is monotonic.", ["monotonic"],
  [lin_st(0, 10, 0, 1)], {"monotonic": "consistent"},
  control={"mode": "derived", "target_quantity": "nominal_flexural_stress", "transformation": "nominal_flexural_stress_to_force", "reference_parameters": {"flexural_conversion_coefficient": {"value": -6667, "unit": "mm2"}}})
q("REG-E30", "Derived-control direction across stages with different scales: a direct increasing force followed by a derived decreasing target (positive area) is a reversal.", ["monotonic"],
  [lin_st(0, 1, 0, 1, control={"mode": "direct"}),
   lin_st(1, 2, 5, -1, control={"mode": "derived", "target_quantity": "nominal_stress", "transformation": "nominal_stress_to_force", "reference_parameters": {"reference_area": {"value": 100, "unit": "mm2"}}})],
  {"monotonic": "contradicted"}, ["qualifier_monotonic_violated"])
q("REG-E31", "Sinusoid without established extent declared monotonic: the identifier alone does not establish a reversal.", ["monotonic"],
  [{"type": "sinusoidal", "parameters": {"minimum_value": 1, "maximum_value": 2}}], {"monotonic": "undetermined"})
q("REG-E32", "Sinusoid with positive amplitude declared constant: a nonconstant law on every interval, contradiction.", ["constant"],
  [{"type": "sinusoidal", "parameters": {"minimum_value": 1, "maximum_value": 2}}], {"constant": "contradicted"}, ["qualifier_constant_violated"])

# F. Mathematical representations (LH-R08; LH-F07)
reg("REG-F01", ["LH-R08", "LH-F07"], "Scalar-to-vector inconsistency with an explicit root value type.",
    hrec(temporal_evolution=[cst(0, 1, 1), cst(1, 2, [1, 0, 0])]), valid=False, errors=["value_representation_mismatch"])
reg("REG-F02", ["LH-R08", "LH-F07"], "Scalar-to-vector inconsistency with an omitted root value type.",
    hrec(value_type=None, temporal_evolution=[cst(0, 1, 1), cst(1, 2, [1, 0, 0])]), valid=False, errors=["value_representation_inconsistent"])
reg("REG-F03", ["LH-R08", "LH-F07"], "Consistent inferred scalar representation.",
    hrec(value_type=None, temporal_evolution=[cst(0, 1, 1), cst(1, 2, 2)]), [at(1.5, 2, value_type="scalar")])
reg("REG-F04", ["LH-R08", "LH-F07"], "Consistent inferred vector representation.",
    hrec(value_type=None, temporal_evolution=[cst(0, 1, [1, 0, 0]), cst(1, 2, [2, 0, 0])]), [at(1.5, [2, 0, 0], value_type="vector")])
reg("REG-F05", ["LH-R08", "LH-F07"], "Vector external quantity with a scalar feedback target.",
    hrec(value_type="vector", control={"mode": "feedback_loop", "target_quantity": "crack_mouth_opening_displacement", "target_unit": "mm", "target_value_type": "scalar"},
         temporal_evolution=[lin_st(0, 10, 0, 0.01)]), [at(5, 0.05, value_type="scalar", quantity="crack_mouth_opening_displacement")])
reg("REG-F06", ["LH-R08", "LH-F07"], "Incompatible derived-control representation: a vector external quantity with a scalar approved transformation.",
    hrec(value_type="vector", control={"mode": "derived", "target_quantity": "nominal_stress", "transformation": "nominal_stress_to_force"}),
    valid=False, errors=["control_transformation_representation_incompatible"])
reg("REG-F07", ["LH-R08", "LH-F07"], "No automatic scalar-to-vector conversion: scalar values of a feedback target declared vector.",
    hrec(control={"mode": "feedback_loop", "target_quantity": "slip", "target_value_type": "vector"}, temporal_evolution=[cst(0, 1, 0.1)]),
    valid=False, errors=["value_representation_mismatch"])
reg("REG-F08", ["LH-R08", "LH-F07"], "Feedback target with omitted target value type and both scalar and vector values: one representation applies to the target.",
    hrec(control={"mode": "feedback_loop", "target_quantity": "slip"}, temporal_evolution=[cst(0, 1, 0.1), cst(1, 2, [0.1, 0, 0])]),
    valid=False, errors=["control_target_representation_inconsistent"])
reg("REG-F09", ["LH-R08", "LH-F07"], "A target quantity admitting only scalar values with a vector target value type.",
    hrec(control={"mode": "feedback_loop", "target_quantity": "crack_mouth_opening_displacement", "target_value_type": "vector"}, temporal_evolution=[cst(0, 1, [0.1, 0, 0])]),
    valid=False, errors=["value_type_not_admissible"])

# G. Numerical consistency (LH-R03)
reg("REG-G01", ["LH-R03"], "Independently reported rounded linear rate and final value within the computational tolerance: no diagnostic.",
    hrec(temporal_evolution=[{"type": "linear", "begin_time": 0, "end_time": 3, "parameters": {"initial_value": 0, "final_value": 1.0, "rate": 0.3333333333333333}}]), [at(3, 1.0)])
reg("REG-G02", ["LH-R03"], "Rounded values beyond the computational tolerance (rate 0.333 for 1/3): quantified warning, no reconstruction.",
    hrec(temporal_evolution=[{"type": "linear", "begin_time": 0, "end_time": 3, "parameters": {"initial_value": 0, "final_value": 1, "rate": 0.333}}]),
    [at(1, None, governing=[0, None])], warnings=["linear_relation_inconsistent"])
reg("REG-G03", ["LH-R03"], "Inconsistent frequency and period.",
    hrec(temporal_evolution=[{"type": "sinusoidal", "begin_time": 0, "parameters": {"minimum_value": 0, "maximum_value": 1, "frequency": 2, "period": 1, "phase": 0, "number_of_cycles": 1}}]),
    [at(0.1, None)], warnings=["periodic_relation_inconsistent"])
reg("REG-G04", ["LH-R03"], "Inconsistent extrema and amplitude.",
    hrec(temporal_evolution=[{"type": "sinusoidal", "parameters": {"minimum_value": 0, "maximum_value": 10, "amplitude": 4}}]), warnings=["periodic_relation_inconsistent"])
reg("REG-G05", ["LH-R03", "LH-II06"], "Inconsistent load ratio: warning.",
    hrec(temporal_evolution=[{"type": "sinusoidal", "parameters": {"minimum_value": 1, "maximum_value": 10, "load_ratio": 0.2}}]), warnings=["periodic_relation_inconsistent"])
reg("REG-G06", ["LH-R03"], "Near-zero quantities: relative tolerance with the largest participating magnitude as scale.",
    hrec(temporal_evolution=[{"type": "linear", "begin_time": 0, "end_time": 1, "parameters": {"initial_value": 1e-15, "final_value": 3e-15, "rate": 2e-15}}]), [at(0.5, 2e-15)])
reg("REG-G07", ["LH-R03"], "Near-zero quantities with a definite relative discrepancy.",
    hrec(temporal_evolution=[{"type": "linear", "begin_time": 0, "end_time": 1, "parameters": {"initial_value": 1e-15, "final_value": 3e-15, "rate": 3e-15}}]), warnings=["linear_relation_inconsistent"])
reg("REG-G08", ["LH-R03"], "Cancellation-sensitive residual: large equal initial and final values with a tiny rate (|R| <= tau S with S the largest magnitude).",
    hrec(temporal_evolution=[{"type": "linear", "begin_time": 0, "end_time": 1, "parameters": {"initial_value": 1e9, "final_value": 1e9 + 0.5, "rate": 0.5}}]), [at(1, 1e9 + 0.5)])
reg("REG-G09", ["LH-R03"], "Large numerical values with a relative deviation of 1e-6: warning.",
    hrec(temporal_evolution=[{"type": "linear", "begin_time": 0, "end_time": 1e6, "parameters": {"initial_value": 1e12, "final_value": 1e12 + 3e12 * (1 + 1e-6), "rate": 3e6}}]), warnings=["linear_relation_inconsistent"])
reg("REG-G10", ["LH-R03"], "Missing redundant parameters: no diagnostic and no assumed values.",
    hrec(temporal_evolution=[{"type": "linear", "begin_time": 0, "parameters": {"rate": 1}}]), [at(0, None)])
reg("REG-G11", ["LH-R03"], "No silent parameter reconciliation: inconsistent ramp parameters are not averaged or chosen.",
    hrec(temporal_evolution=[{"type": "constant_with_initial_ramp", "begin_time": 0, "end_time": 10, "parameters": {"initial_value": 0, "constant_value": 10, "ramp_rate": 1, "ramp_duration": 5}}]),
    [at(2, None, governing=[0, None]), at(8, None)], warnings=["ramp_relation_inconsistent"])
reg("REG-G12", ["LH-R03", "LH-R05"], "Strict tabulated time ordering: a repeated coordinate is an error.",
    hrec(temporal_evolution=[{"type": "tabulated", "parameters": {"values": [[0, 1], [0, 2]]}}]), valid=False, errors=["tabulated_times_not_increasing"])
reg("REG-G13", ["LH-R03"], "Strict mathematical domain violation: a negative ramp rate toward a larger constant value implies a negative ramp duration.",
    hrec(temporal_evolution=[{"type": "constant_with_initial_ramp", "parameters": {"initial_value": 0, "constant_value": 1, "ramp_rate": -1}}]), valid=False, errors=["ramp_duration_nonpositive"])
reg("REG-G14", ["LH-R03"], "Strict mathematical domain violation: a negative rate toward a larger final value implies a negative duration.",
    hrec(temporal_evolution=[{"type": "linear", "parameters": {"initial_value": 0, "final_value": 1, "rate": -1}}]), valid=False, errors=["linear_duration_nonpositive"])
reg("REG-G15", ["LH-R03"], "Strict mathematical domain violation: zero ramp duration is a structural error.",
    hrec(temporal_evolution=[{"type": "constant_with_initial_ramp", "parameters": {"initial_value": 0, "constant_value": 1, "ramp_duration": 0}}]), valid=False, errors=["schema_exclusiveMinimum"])

# H. Tabulated domains and transitions (LH-R05, LH-R06; LH-F10, LH-F11)
ROWS3 = [[1, 1.0], [3, 2.0], [5, 4.0]]
reg("REG-H01", ["LH-R05"], "Matching explicit endpoints.", hrec(temporal_evolution=[{"type": "tabulated", "begin_time": 1, "end_time": 5, "parameters": {"values": ROWS3, "interpolation": "linear"}}]),
    [at(2, tab(ROWS3, "linear", 2)), at(5, 4)])
reg("REG-H02", ["LH-R05"], "Endpoints derived from the first and last coordinates.", hrec(temporal_evolution=[{"type": "tabulated", "parameters": {"values": ROWS3, "interpolation": "linear"}}]),
    [at(1, 1), at(4, tab(ROWS3, "linear", 4)), at(5.5, None, governing=None)])
reg("REG-H03", ["LH-R05"], "Explicit endpoints of a tabulated stage without numerical values are not admissible structurally; omitted endpoints are derived (see REG-H02). A stage with times but without rows is evaluated nowhere.",
    hrec(temporal_evolution=[{"type": "tabulated", "begin_time": 0, "end_time": 2}]), [at(1, None, governing=[0, None])])
reg("REG-H04", ["LH-R05", "LH-R03"], "Inconsistent explicit endpoint and coordinates: quantified warning without silent selection; the stage is not evaluated.",
    hrec(temporal_evolution=[{"type": "tabulated", "begin_time": 0, "end_time": 5, "parameters": {"values": ROWS3, "interpolation": "linear"}}]),
    [at(2, None)], warnings=["tabulated_endpoint_inconsistent"])
reg("REG-H05", ["LH-R05"], "Single-row point domain.", hrec(temporal_evolution=[{"type": "tabulated", "begin_time": 4, "end_time": 4, "parameters": {"values": [[4, 9.5]]}}]),
    [at(4, 9.5), at(4, None, "left"), at(4.1, None, governing=None)])
reg("REG-H06", ["LH-R05", "LH-F15"], "Final tabulated value differing from its left limit under previous interpolation.",
    hrec(temporal_evolution=[{"type": "tabulated", "parameters": {"values": [[0, 0], [2, 8]], "interpolation": "previous"}}]),
    [at(2, 8), at(2, 0, "left"), at(1.999, 0)])
reg("REG-H07", ["LH-R06"], "Continuous transition at an established shared boundary with equal values: no diagnostic.",
    hrec(temporal_evolution=[lin_st(0, 10, 0, 1), cst(10, 20, 10, transition="continuous")]), [at(10, 10), at(10, 10, "left")])
reg("REG-H08", ["LH-R06", "LH-R03"], "Continuous transition at an established shared boundary with a jump: quantified warning.",
    hrec(temporal_evolution=[lin_st(0, 10, 0, 1), cst(10, 20, 5, transition="continuous")]), [at(10, 5), at(10, 10, "left")], warnings=["transition_continuity_discrepancy"])
reg("REG-H09", ["LH-R06"], "Discontinuous transition at an established shared boundary.",
    hrec(temporal_evolution=[lin_st(0, 10, 0, 1), cst(10, 20, 5, transition="discontinuous")]), [at(10, 5), at(10, 10, "left")])
reg("REG-H10", ["LH-R06", "LH-F11"], "Continuous transition across a known gap: error.",
    hrec(temporal_evolution=[cst(0, 1, 1), cst(3, 4, 1, transition="continuous")]), valid=False, errors=["transition_across_gap"])
reg("REG-H11", ["LH-R06", "LH-F11"], "Discontinuous transition across a known gap: error.",
    hrec(temporal_evolution=[cst(0, 1, 1), cst(3, 4, 2, transition="discontinuous")]), valid=False, errors=["transition_across_gap"])
reg("REG-H12", ["LH-R06", "LH-F11"], "Unknown numerical transition time with explicit adjacency: the transition establishes the missing beginning (t = 10).",
    hrec(temporal_evolution=[lin_st(0, 10, 0, 1), {"type": "constant", "end_time": 20, "transition": "continuous", "parameters": {"value": 10}}]), [at(10, 10, governing=[1, None]), at(15, 10)])
reg("REG-H13", ["LH-R06", "LH-R07a"], "Event-dependent transition: the following stage begins at the unknown event time; no absolute-time evaluation and no continuity verdict.",
    hrec(temporal_evolution=[{"type": "linear", "begin_time": 0, "parameters": {"initial_value": 0, "rate": 1}, "termination_criteria": FAIL}, cst(None, None, 3, transition="continuous")]),
    [at(0, 0), at(5, None, governing=None)])
reg("REG-H14", ["LH-R06", "LH-R08"], "Incomparable transition quantities: continuity not verifiable.",
    hrec(unit="N", temporal_evolution=[cst(0, 1, 8, control={"mode": "direct"}), cst(1, 2, 0.2, transition="continuous", control=CMOD)]))
reg("REG-H15", ["LH-R06"], "Cycle transition with missing boundary values: no verdict.",
    hrec(temporal_evolution=[{"type": "repeated_sequence", "begin_time": 0, "parameters": {"period": 2, "number_of_cycles": 2, "cycle_transition": "continuous", "sequence": [{"type": "linear", "begin_time": 0, "end_time": 2, "parameters": {"rate": 1}}]}}]))
reg("REG-H16", ["LH-R06", "LH-R03"], "Cycle transition declared continuous with established differing boundary values: quantified warning.",
    hrec(temporal_evolution=[{"type": "repeated_sequence", "begin_time": 0, "parameters": {"period": 2, "number_of_cycles": 2, "cycle_transition": "continuous", "sequence": [lin_st(0, 2, 0, 1)]}}]),
    warnings=["transition_continuity_discrepancy"])
reg("REG-H17", ["LH-R06"], "A transition on the first stage is an error.", hrec(temporal_evolution=[cst(0, 1, 1, transition="continuous")]), valid=False, errors=["transition_without_preceding_stage"])

# I. Vocabulary and applicability (LH-R01, LH-R02; LH-F08, LH-F12)
FLEX = lambda v: {"mode": "derived", "target_quantity": "nominal_flexural_stress", "transformation": "nominal_flexural_stress_to_force",
                  **({} if v is None else {"reference_parameters": {"flexural_conversion_coefficient": {"value": v, "unit": "mm2"}}})}
reg("REG-I01", ["LH-R02"], "Positive flexural conversion coefficient.", hrec(control=FLEX(6667)))
reg("REG-I02", ["LH-R02"], "Negative flexural conversion coefficient: admissible, no absolute value.", hrec(control=FLEX(-6667)))
reg("REG-I03", ["LH-R02"], "Zero flexural conversion coefficient: structural error.", hrec(control=FLEX(0)), valid=False, errors=["schema_not"])
reg("REG-I04", ["LH-R02"], "Missing flexural conversion coefficient: admissible.", hrec(control=FLEX(None)))
for name, quantity, tq, tr in (("reference_area", "force", "nominal_stress", "nominal_stress_to_force"), ("reference_length", "displacement", "nominal_strain", "nominal_strain_to_displacement"),
                               ("reference_section_modulus", "moment", "nominal_flexural_stress", "nominal_flexural_stress_to_moment")):
    for label, v in (("POS", 2.5), ("NEG", -2.5), ("ZERO", 0)):
        c = {"mode": "derived", "target_quantity": tq, "transformation": tr, "reference_parameters": {name: {"value": v}}}
        reg(f"REG-I-{name.upper()}-{label}", ["LH-R02"], f"{name} {label.lower()}: strictly positive.", hrec(loading_quantity=quantity, unit=None, control=c),
            valid=v > 0, errors=() if v > 0 else ["schema_exclusiveMinimum"])
    reg(f"REG-I-{name.upper()}-MISSING", ["LH-R02"], f"{name} missing: admissible.", hrec(loading_quantity=quantity, unit=None, control={"mode": "derived", "target_quantity": tq, "transformation": tr}))
reg("REG-I05", ["LH-F12", "LH-II01"], "Thermal category without quantity and the positive_terminal role, incompatible with every thermal quantity.",
    hrec(loading_category="thermal", loading_quantity=None, unit=None, value_type=None, boundary_interface_associations=[{"boundary_interface_id": "BIN0001", "role": "positive_terminal"}]),
    valid=False, errors=["boundary_interface_role_not_admissible"])
reg("REG-I06", ["LH-F12", "LH-II01"], "Thermal category without quantity and an application parameter compatible with no thermal quantity.",
    hrec(loading_category="thermal", loading_quantity=None, unit=None, value_type=None, application_parameters={"chemical_species": "sodium_chloride"}),
    valid=False, errors=["application_parameter_not_applicable"])
reg("REG-I07", ["LH-F12", "LH-II01"], "Electrical category without quantity and the positive_terminal role: admissible.",
    hrec(loading_category="electrical", loading_quantity=None, unit=None, value_type=None, boundary_interface_associations=[{"boundary_interface_id": "BIN0001", "role": "positive_terminal"}]))

# J. LH-T08.3 mandatory reproduction cases (LH-F16 to LH-F22 and the terminal single-point constituent).
#
# Every expected value is an explicit piecewise or closed-form definition evaluated here, independently of the
# JavaScript evaluator; every expected outcome restates an approved convention. The assembled histories are written out
# as explicit piecewise functions so that the expected ownership does not depend on the module under test.
N_REC = dict(unit="N")
TAB_LIN = {"type": "tabulated", "begin_time": 0, "end_time": 2, "parameters": {"values": [[0, 0], [2, 8]], "interpolation": "linear"}}
TAB_PREV = {"type": "tabulated", "begin_time": 0, "end_time": 2, "parameters": {"values": [[0, 0], [2, 8]], "interpolation": "previous"}}


def seq(begin, sequence, **params):
    st_ = {"type": "repeated_sequence", "parameters": dict(params, sequence=sequence)}
    if begin is not None:
        st_["begin_time"] = begin
    return st_


# Case A: q(t) = 4 t on [0, 1] (half of the reference ramp 0 -> 8 over 2 s); nothing is executed after 1 s.
def hist_a(t):
    return 4 * t if 0 <= t <= 1 else None


reg("REG-J01", ["LH-F16", "LH-R05", "LH-R08", "LH-F06", "LH-II19"], "Fractional linear repetition (0.5 of a 2 s reference ramp 0 -> 8 N): the executed history rises from 0 to 4 N; the unexecuted reference portion contributes no qualifier evidence; monotonic is consistent.",
    hrec(qualifiers=["monotonic"], temporal_evolution=[seq(0, [TAB_LIN], period=2, number_of_cycles=0.5)], **N_REC),
    [at(t, hist_a(t), governing=[0, 0]) for t in (0, 0.5, 1)] + [at(1, hist_a(0.999999) if False else 4, "left"), at(1.5, None, governing=None), at(2, None, governing=None)],
    qualifier={"monotonic": "consistent"})


# Case B: q(t) = 0 on [0, 4), q(4) = 8 (incoming repetition owns 2 s; final observation owns 4 s).
def hist_b(t):
    return 0 if 0 <= t < 4 else 8 if t == 4 else None


reg("REG-J02", ["LH-F16", "LH-R05", "LH-R08", "LH-F06", "LH-II19"], "Repeated previous interpolation, two repetitions of rows [0,0] and [2,8]: 0 N on [0, 4), the incoming repetition (0 N) at 2 s, the final observation 8 N at 4 s; the excluded 8 N at 2 s creates no reversal; monotonic is consistent.",
    hrec(qualifiers=["monotonic"], temporal_evolution=[seq(0, [TAB_PREV], period=2, number_of_cycles=2)], **N_REC),
    [at(t, hist_b(t), governing=[0, 0]) for t in (0, 1, 2, 3, 3.999, 4)] + [at(2, 0, "left"), at(4, 0, "left")],
    qualifier={"monotonic": "consistent"})


# Case C: q(t) = 0 on [0, 2), q(t) = 2 on [2, 3].
reg("REG-J03", ["LH-F16", "LH-R05", "LH-R06", "LH-R08", "LH-II19"], "Ordinary shared stage boundary: previous-interpolated rows [0,0] and [2,8] followed by a constant 2 N stage from 2 s; the incoming stage governs at 2 s, the reported terminal observation 8 N is preserved in the record but excluded from the assembled history, and monotonic is consistent.",
    hrec(qualifiers=["monotonic"], temporal_evolution=[TAB_PREV, cst(2, 3, 2)], **N_REC),
    [at(1, 0, governing=[0, None]), at(2, 2, governing=[1, None]), at(2, 0, "left", governing=[0, None]), at(3, 2, governing=[1, None])],
    qualifier={"monotonic": "consistent"})

ZERO = {"midpoint_value": 3, "amplitude": 0, "phase": 0}
reg("REG-J04", ["LH-F16", "LH-R08"], "Single zero-amplitude sinusoidal stage declared periodic: the parametrization is admissible, but the assembled history is definitively constant, which contradicts periodic.",
    hrec(qualifiers=["periodic"], temporal_evolution=[{"type": "sinusoidal", "begin_time": 0, "parameters": dict(ZERO, period=1, number_of_cycles=3)}]),
    [at(0.25, 3), at(3, 3)], valid=False, errors=["qualifier_periodic_violated"], qualifier={"periodic": "contradicted"})
# REG-J05 expectation changed under LH-T08.3a: cyclic was "undetermined" because cyclic was not verified; LH-R11.23 establishes
# that a definitively constant complete history contradicts cyclic.
reg("REG-J05", ["LH-F16", "LH-R08", "LH-R11"], "Zero-amplitude triangular stage declared periodic and cyclic: the history is definitively constant, so periodic and cyclic are both contradicted (cyclic under LH-R11.23).",
    hrec(qualifiers=["cyclic", "periodic"], temporal_evolution=[{"type": "triangular", "begin_time": 0, "parameters": dict(ZERO, period=2, rise_fraction=0.5, number_of_cycles=2)}]),
    valid=False, errors=["qualifier_cyclic_violated", "qualifier_periodic_violated"], qualifier={"periodic": "contradicted", "cyclic": "contradicted"})
reg("REG-J06", ["LH-F16", "LH-R08"], "Zero-amplitude rectangular stage declared periodic: contradicted.",
    hrec(qualifiers=["periodic"], temporal_evolution=[{"type": "rectangular", "begin_time": 0, "parameters": dict(ZERO, period=2, duty_cycle=0.5, number_of_cycles=2)}]),
    valid=False, errors=["qualifier_periodic_violated"], qualifier={"periodic": "contradicted"})
reg("REG-J07", ["LH-F16", "LH-R08"], "Zero-amplitude trapezoidal stage declared periodic: contradicted.",
    hrec(qualifiers=["periodic"], temporal_evolution=[{"type": "trapezoidal", "begin_time": 0, "parameters": dict(ZERO, rise_duration=1, upper_dwell_duration=1, fall_duration=1, lower_dwell_duration=1, number_of_cycles=2)}]),
    valid=False, errors=["qualifier_periodic_violated"], qualifier={"periodic": "contradicted"})
reg("REG-J08", ["LH-F16", "LH-R08"], "Repeated sequence containing only constant values (3 N, 3 N) declared periodic: definitively constant, contradicted.",
    hrec(qualifiers=["periodic"], temporal_evolution=[seq(0, [cst(0, 1, 3), cst(1, 2, 3, transition="continuous")], period=2, number_of_cycles=3)]),
    valid=False, errors=["qualifier_periodic_violated"], qualifier={"periodic": "contradicted"})
reg("REG-J09", ["LH-F16", "LH-R08"], "Constant stage followed by a genuinely periodic sinusoidal stage declared periodic: nonconstant, so not contradicted; regular repetition is not verified (undetermined).",
    hrec(qualifiers=["periodic"], temporal_evolution=[cst(0, 10, 1), {"type": "sinusoidal", "begin_time": 10, "parameters": {"minimum_value": 1, "maximum_value": 3, "period": 2, "phase": 0, "number_of_cycles": 5}}]),
    qualifier={"periodic": "undetermined"})
reg("REG-J10", ["LH-F16", "LH-R08", "LH-R03"], "Incomplete record: a zero-amplitude sinusoid of unknown extent declared periodic; nonconstant behaviour can be neither established nor excluded (undetermined, no diagnostic).",
    hrec(qualifiers=["periodic"], temporal_evolution=[{"type": "sinusoidal", "begin_time": 0, "parameters": dict(ZERO, period=1)}]),
    qualifier={"periodic": "undetermined"})

SIN46 = {"minimum_value": 0, "maximum_value": 2, "period": 4, "number_of_cycles": 1, "phase": 0}


def sin46(t):  # 1 - cos(2 pi (t - 2) / 4) on [2, 6], the stage with derived beginning 2 s
    return 1 - math.cos(2 * math.pi * (t - 2) / 4)


reg("REG-J11", ["LH-F17", "LH-R06", "LH-F11"], "Derived beginning in chronology: constant [0, 5] followed by a sinusoid ending at 6 s with period 4 s and one cycle, whose beginning 2 s is unambiguously derived; the established interiors overlap on [2, 5], a definitive contradiction, and no governing stage is selected there.",
    hrec(temporal_evolution=[cst(0, 5, 1), {"type": "sinusoidal", "end_time": 6, "parameters": SIN46}]),
    [at(1, 1, governing=[0, None]), at(2, None, governing=None), at(3, None, governing=None), at(4.9, None, governing=None), at(5, sin46(5), governing=[1, None]), at(5.5, sin46(5.5), governing=[1, None])],
    valid=False, errors=["stage_overlap"])
reg("REG-J12", ["LH-F18", "LH-R03", "LH-R04", "LH-F09", "LH-II22"], "Redundant repeated-sequence duration with a derived beginning: complete reference extent [0, 2] (period 2 s), two repetitions, explicit end 6 s against the derived end 4 s; quantified warning, all values preserved, reconstruction limited, and no third repetition is evaluated.",
    hrec(temporal_evolution=[seq(None, [cst(0, 1, 1), cst(1, 2, 2)], number_of_cycles=2, reference_extent_complete=True) | {"end_time": 6}]),
    [at(0.5, None), at(3, None), at(5, None, governing=None), at(5.5, None, governing=None), at(6, None, governing=None)],
    warnings=["sequence_duration_inconsistent"])
reg("REG-J13", ["LH-F19", "LH-R03", "LH-R05", "LH-F10"], "Unresolved tabulated domain: a stage ending at 1 s followed by a tabulated stage with explicit beginning 0.5 s and coordinates 1 s to 2 s; the discrepancy is a warning, the domain is unresolved, the possible overlap on [0.5, 1) is not a definitive stage_overlap, and no stage governs where the candidate domains disagree.",
    hrec(temporal_evolution=[cst(0, 1, 1), {"type": "tabulated", "begin_time": 0.5, "parameters": {"values": [[1, 1], [2, 3]], "interpolation": "linear"}}]),
    [at(0.25, 1, governing=[0, None]), at(0.5, None, governing=None), at(0.75, None, governing=None), at(1.5, None, governing=[1, None]), at(2, None, governing=[1, None])],
    warnings=["tabulated_endpoint_inconsistent"])
reg("REG-J14", ["LH-F20", "LH-R06", "LH-F11", "LH-II24"], "Adjacency within a repeated sequence: constituent 1 [0, 1] at 4 N, constituent 2 with unspecified beginning, end 2 s and a discontinuous transition at 5 N; the transition establishes the beginning 1 s, constituent 2 governs at 1 s and returns 5 N at 1.5 s.",
    hrec(temporal_evolution=[seq(0, [cst(0, 1, 4), cst(None, 2, 5, transition="discontinuous")], period=2, number_of_cycles=1)], **N_REC),
    [at(0.5, 4, governing=[0, 0]), at(1, 5, governing=[0, 1]), at(1, 4, "left", governing=[0, 0]), at(1.5, 5, governing=[0, 1]), at(2, 5, governing=[0, 1])])
reg("REG-J15", ["LH-F21", "LH-R07", "LH-R07a", "LH-F02"], "Open-ended evaluation with unresolved assembled ownership: an event-dependent linear stage [0, 10] followed by a constant stage of unknown beginning; at 5 s no governing stage is assigned by default or open-ended; open-ended inspection returns the conditional value of the individual linear law, labelled conditional.",
    hrec(temporal_evolution=[dict(LB), cst(None, None, 3)]),
    [at(0, 0, governing=[0, None]), at(5, None, governing=None), at(5, lin(0, 1, 0, 5), open_ended=True, conditional=0), at(10, lin(0, 1, 0, 10), open_ended=True, conditional=0), at(11, None, open_ended=True, governing=None)])


def sin_exact(qm, A, T, phi, tb, t):
    """q = qm - A cos(2 pi u + ...) evaluated from the exact rational local fraction of the floating-point inputs."""
    offset = Fraction(phi) / Fraction(2 * math.pi) if phi else Fraction(0)
    x = (Fraction(t) - Fraction(tb)) / Fraction(T) + offset
    u = float(x - math.floor(x))
    return qm - A * math.cos(2 * math.pi * u)


T12 = 10 ** 12
reg("REG-J16", ["LH-F22", "LH-R03"], "Numerical phase at large times: q(t) = 5 - 2 cos(2 pi t), period 1 s, zero phase; at 1e12 + 0.25 s the quarter-cycle value is 5 (not the boundary value 3); half-cycle 7; boundary 3; points immediately before and after a cycle boundary.",
    hrec(temporal_evolution=[{"type": "sinusoidal", "begin_time": 0, "end_time": 2 * T12, "parameters": {"midpoint_value": 5, "amplitude": 2, "period": 1, "phase": 0}}], **N_REC),
    [at(T12 + 0.25, 5), at(T12 + 0.5, 7), at(T12 + 0.75, 5), at(T12, 3)]
    + [at(t, sin_exact(5, 2, 1, 0, 0, t)) for t in (T12 - 2 ** -12, T12 + 2 ** -12, 1e9 + 0.125)])
SPT = {"type": "tabulated", "parameters": {"values": [[2, 9]]}}
reg("REG-J17", ["LH-R05", "LH-F03"], "Single-point tabulated constituent at the final reference boundary of a complete final repetition: it is the final executed constituent and governs the terminal boundary (9 N); at the internal repetition boundary the incoming repetition governs (1 N).",
    hrec(temporal_evolution=[seq(0, [cst(0, 2, 1), dict(SPT)], period=2, number_of_cycles=2)], **N_REC),
    [at(1, 1, governing=[0, 0]), at(2, 1, governing=[0, 0]), at(3, 1), at(4, 9, governing=[0, 1]), at(4, 1, "left")])
reg("REG-J18", ["LH-R05", "LH-F03"], "Single-point constituent at the reference end with a fractional final repetition (1.5): the point is not executed; the terminal value is the left limit of the truncated constant constituent.",
    hrec(temporal_evolution=[seq(0, [cst(0, 2, 1), dict(SPT)], period=2, number_of_cycles=1.5)], **N_REC),
    [at(3, 1, governing=[0, 0]), at(2, 1, governing=[0, 0]), at(3.5, None, governing=None)])
reg("REG-J19", ["LH-R05", "LH-F03"], "Single-point constituent at the beginning of the reference sequence followed by an undocumented interval: it governs at 0 s and, through the incoming repetition, at the internal boundary 2 s.",
    hrec(temporal_evolution=[seq(0, [{"type": "tabulated", "parameters": {"values": [[0, 9]]}}, cst(1, 2, 1)], period=2, number_of_cycles=2)], **N_REC),
    [at(0, 9, governing=[0, 0]), at(0.5, None, governing=[0, None]), at(2, 9, governing=[0, 0]), at(3, 1, governing=[0, 1]), at(4, 1, governing=[0, 1])])
reg("REG-J20", ["LH-R05", "LH-R06"], "Single-point constituent at an internal constituent boundary: the incoming constituent governs the shared time.",
    hrec(temporal_evolution=[seq(0, [cst(0, 1, 1), {"type": "tabulated", "parameters": {"values": [[1, 9]]}}, cst(1, 2, 2)], period=2, number_of_cycles=1)], **N_REC),
    [at(1, 2, governing=[0, 2]), at(1, 1, "left", governing=[0, 0]), at(0.5, 1)])
reg("REG-J21", ["LH-R05"], "Incoming-stage ownership after a sequence ending with a single-point constituent: the incoming stage governs the shared time.",
    hrec(temporal_evolution=[seq(0, [cst(0, 2, 1), dict(SPT)], period=2, number_of_cycles=1), cst(2, 3, 7)], **N_REC),
    [at(2, 7, governing=[1, None]), at(2, 1, "left", governing=[0, 0])])
reg("REG-J22", ["LH-R05", "LH-R06"], "A single-point constituent inside a positive-duration constituent listed before it: incompatible overlapping domains, an error.",
    hrec(temporal_evolution=[seq(0, [cst(0, 2, 1), {"type": "tabulated", "parameters": {"values": [[1, 9]]}}], period=2, number_of_cycles=1)]),
    valid=False, errors=["sequence_constituent_overlap"])

# K. LH-T08.3 cross-feature verification matrix (interactions of individually implemented conventions).
DIR = {"mode": "direct"}
reg("REG-K01", ["LH-F16", "LH-R05", "LH-R08"], "Decreasing repeated previous interpolation (rows [0,8], [2,0], two repetitions): 8 N on [0, 4) and 0 N at 4 s; monotonic (decreasing) is consistent.",
    hrec(qualifiers=["monotonic"], temporal_evolution=[seq(0, [{"type": "tabulated", "begin_time": 0, "end_time": 2, "parameters": {"values": [[0, 8], [2, 0]], "interpolation": "previous"}}], period=2, number_of_cycles=2)]),
    [at(2, 8), at(3.5, 8), at(4, 0)], qualifier={"monotonic": "consistent"})
reg("REG-K02", ["LH-F16", "LH-R05", "LH-R08"], "Fractional repetition of a linear tabulated ramp (1.5 of 0 -> 8): the history returns from the approached 8 N to 0 N at the internal boundary, a genuine reversal; monotonic contradicted.",
    hrec(qualifiers=["monotonic"], temporal_evolution=[seq(0, [TAB_LIN], period=2, number_of_cycles=1.5)]),
    [at(2, 0), at(2, 8, "left"), at(3, 4)], valid=False, errors=["qualifier_monotonic_violated"], qualifier={"monotonic": "contradicted"})
reg("REG-K03", ["LH-F16", "LH-R06", "LH-R08"], "Partial sinusoidal cycle (quarter, from the minimum) continued by an increasing linear stage: monotonic consistent.",
    hrec(qualifiers=["monotonic"], temporal_evolution=[sin_st(0, None, 0, 0.25), lin_st(1, 2, 1, 1, transition="continuous")]), qualifier={"monotonic": "consistent"})
reg("REG-K04", ["LH-F16", "LH-R05", "LH-R06", "LH-R08"], "Terminal observation followed by a known gap: rows [0,1], [2,9] (previous) then 3 N after an undocumented interval; the final observation 9 N governs (no incoming stage at 2 s), so the established values 1, 9, 3 show a reversal.",
    hrec(qualifiers=["monotonic"], temporal_evolution=[{"type": "tabulated", "parameters": {"values": [[0, 1], [2, 9]], "interpolation": "previous"}}, cst(4, 5, 3)]),
    [at(2, 9, governing=[0, None]), at(3, None, governing=None)], valid=False, errors=["qualifier_monotonic_violated"], qualifier={"monotonic": "contradicted"})
reg("REG-K05", ["LH-F16", "LH-R05", "LH-R08"], "The same observation excluded by an adjacent incoming stage: rows [0,1], [2,9] (previous) then 3 N from 2 s; the assembled values 1, 3 are monotonic.",
    hrec(qualifiers=["monotonic"], temporal_evolution=[{"type": "tabulated", "parameters": {"values": [[0, 1], [2, 9]], "interpolation": "previous"}}, cst(2, 3, 3)]),
    [at(2, 3, governing=[1, None])], qualifier={"monotonic": "consistent"})
reg("REG-K06", ["LH-R07a", "LH-R08"], "Event-dependent stage: the qualifier describes the prescribed protocol over its intrinsic domain (0 -> 10), followed after an undocumented interval by 3 N; the established values show a reversal.",
    hrec(qualifiers=["monotonic"], temporal_evolution=[dict(LB), cst(12, 13, 3)]), valid=False, errors=["qualifier_monotonic_violated"], qualifier={"monotonic": "contradicted"})
TAB_AMB = {"type": "tabulated", "begin_time": 1.5, "parameters": {"values": [[2, 1], [3, 2]], "interpolation": "linear"}}
reg("REG-K07", ["LH-F16", "LH-F19", "LH-R03", "LH-R08", "LH-II21"], "Established evidence is kept beside an unresolved portion: 3 N, an unresolved tabulated stage (not reconstructed under LH-R03, so its rows are not evidence), then 1 N and 2 N; the established values 3, 1, 2 show a reversal.",
    hrec(qualifiers=["monotonic"], temporal_evolution=[cst(0, 1, 3), TAB_AMB, cst(5, 6, 1), cst(6, 7, 2)]), valid=False, errors=["qualifier_monotonic_violated"], warnings=["tabulated_endpoint_inconsistent"],
    qualifier={"monotonic": "contradicted"})
reg("REG-K08", ["LH-F16", "LH-F19", "LH-R08"], "Established values 1 and 3 beside an unresolved portion (whose tabulated rows are not reconstructed): no reversal is inferred, monotonicity undetermined.",
    hrec(qualifiers=["monotonic"], temporal_evolution=[cst(0, 1, 1), TAB_AMB, cst(5, 6, 3)]), warnings=["tabulated_endpoint_inconsistent"], qualifier={"monotonic": "undetermined"})
reg("REG-K09", ["LH-F16", "LH-R08"], "Incomparable quantities: direct force rising to 1 N, a CMOD feedback stage, then direct force 0.5 N; the force values 1 and 0.5 are established on one scale and show a reversal.",
    hrec(unit="N", qualifiers=["monotonic"], temporal_evolution=[lin_st(0, 1, 0, 1, control=DIR), cst(1, 2, 0.2, control=CMOD), cst(2, 3, 0.5, control=DIR)]),
    valid=False, errors=["qualifier_monotonic_violated"], qualifier={"monotonic": "contradicted"})
reg("REG-K10", ["LH-F16", "LH-R08"], "Incomparable quantities are never compared: direct force 1 N, CMOD 0.05 mm, direct force 2 N; no reversal is inferred from the CMOD value (undetermined).",
    hrec(unit="N", qualifiers=["monotonic"], temporal_evolution=[cst(0, 1, 1, control=DIR), cst(1, 2, 0.05, control=CMOD), cst(2, 3, 2, control=DIR)]), qualifier={"monotonic": "undetermined"})
reg("REG-K11", ["LH-F16", "LH-R08"], "Vector history with zero amplitude in every component declared periodic: definitively constant, contradicted.",
    hrec(value_type="vector", qualifiers=["periodic"], temporal_evolution=[{"type": "sinusoidal", "begin_time": 0, "parameters": {"midpoint_value": [1, 2, 3], "amplitude": [0, 0, 0], "period": 1, "phase": 0, "number_of_cycles": 2}}]),
    valid=False, errors=["qualifier_periodic_violated"], qualifier={"periodic": "contradicted"})
# REG-K12 expectation changed under LH-T08.3a: periodic was "undetermined" because regular repetition was not verified;
# LH-R11.12 establishes that a nonzero-amplitude canonical periodic waveform is periodic ("consistent").
reg("REG-K12", ["LH-F16", "LH-R08", "LH-R11"], "Vector history with one nonzero component amplitude declared periodic: a nonzero-amplitude canonical periodic law (consistent under LH-R11.12).",
    hrec(value_type="vector", qualifiers=["periodic"], temporal_evolution=[{"type": "sinusoidal", "begin_time": 0, "parameters": {"midpoint_value": [1, 2, 3], "amplitude": [0, 1, 0], "period": 1, "phase": 0, "number_of_cycles": 2}}]),
    qualifier={"periodic": "consistent"})
reg("REG-K13", ["LH-F16", "LH-F22", "LH-R05", "LH-R08"], "Large repetition count with excluded internal observations: rows [0,0], [2,8] (previous) repeated ten million times; monotonic consistent.",
    hrec(qualifiers=["monotonic"], temporal_evolution=[seq(0, [TAB_PREV], period=2, number_of_cycles=10000000)]),
    [at(19999998, 0), at(20000000, 8)], qualifier={"monotonic": "consistent"})
reg("REG-K14", ["LH-F16", "LH-R05", "LH-R08"], "Internal repetition boundary without constituent coverage: rows [1,0], [4,8] (previous) in a 4 s reference repeated twice; the observation 8 N at the internal boundary is excluded (the incoming repetition owns 4 s, value unspecified), so no reversal is created (undetermined, because of the undocumented intervals).",
    hrec(qualifiers=["monotonic"], temporal_evolution=[seq(0, [{"type": "tabulated", "parameters": {"values": [[1, 0], [4, 8]], "interpolation": "previous"}}], period=4, number_of_cycles=2)]),
    [at(4, None, governing=[0, None]), at(8, 8, governing=[0, 0])], qualifier={"monotonic": "undetermined"})
# Numerical phase across parametrizations at large cycle indices (LH-F22): exact rational oracles.
BIG = 10 ** 7
reg("REG-K15", ["LH-F22"], "Sinusoid with period 0.5 s over twenty million cycles: quarter-, half- and three-quarter-cycle positions near the end, and the terminal left limit.",
    hrec(temporal_evolution=[{"type": "sinusoidal", "begin_time": 0, "parameters": {"midpoint_value": 0, "amplitude": 1, "period": 0.5, "phase": 0, "number_of_cycles": 2 * BIG}}]),
    [at(BIG - 0.375, periodic(g_sin, 0, 1, 0.5, 0, 0, BIG - 0.375)), at(BIG - 0.25, periodic(g_sin, 0, 1, 0.5, 0, 0, BIG - 0.25)), at(BIG - 0.125, periodic(g_sin, 0, 1, 0.5, 0, 0, BIG - 0.125)), at(BIG, -1)])
reg("REG-K16", ["LH-F22"], "Triangular waveform (rise fraction 0.25, period 2 s) five million cycles from its origin: peak at the quarter cycle.",
    hrec(temporal_evolution=[{"type": "triangular", "begin_time": 0, "parameters": {"minimum_value": 0, "maximum_value": 2, "period": 2, "rise_fraction": 0.25, "phase": 0, "number_of_cycles": 5 * 10 ** 6}}]),
    [at(BIG - 1.5, periodic(g_tri(0.25), 1, 1, 2, 0, 0, BIG - 1.5)), at(BIG - 1, periodic(g_tri(0.25), 1, 1, 2, 0, 0, BIG - 1)), at(BIG - 2, periodic(g_tri(0.25), 1, 1, 2, 0, 0, BIG - 2))])
reg("REG-K17", ["LH-F22", "LH-R05"], "Rectangular discontinuity at a large cycle index: right value (lower) and left limit (upper) at the half cycle; terminal left limit.",
    hrec(temporal_evolution=[{"type": "rectangular", "begin_time": 0, "parameters": {"minimum_value": 0, "maximum_value": 1, "period": 2, "duty_cycle": 0.5, "phase": 0, "number_of_cycles": 5 * 10 ** 6}}]),
    [at(BIG - 1, periodic(g_rect(0.5), 0.5, 0.5, 2, 0, 0, BIG - 1)), at(BIG - 1, periodic(g_rect(0.5), 0.5, 0.5, 2, 0, 0, BIG - 1, "left"), "left"), at(BIG, periodic(g_rect(0.5), 0.5, 0.5, 2, 0, 0, BIG, end=BIG))])
reg("REG-K18", ["LH-F22"], "Trapezoidal waveform with nonzero origin and nonzero phase at a large cycle index.",
    hrec(temporal_evolution=[{"type": "trapezoidal", "begin_time": 1000, "parameters": {"minimum_value": 0, "maximum_value": 4, "rise_duration": 1, "upper_dwell_duration": 1, "fall_duration": 1, "lower_dwell_duration": 1, "phase": math.pi / 2}}]),
    [at(t, periodic(g_trap(1, 1, 1, 1), 2, 2, 4, math.pi / 2, 1000, t), open_ended=True, conditional=0) for t in (1000 + 4e9 + 0.5, 1000 + 4e9 + 1.5, 1000 + 4e9 + 2.5)])
reg("REG-K19", ["LH-F22", "LH-R05"], "Sinusoid with nonzero origin and phase pi/2 at 1e9 cycles: the quarter-cycle position gives the maximum.",
    hrec(temporal_evolution=[{"type": "sinusoidal", "begin_time": 1000, "end_time": 1000 + 2e9, "parameters": {"midpoint_value": 0, "amplitude": 1, "period": 1, "phase": math.pi / 2}}]),
    [at(1000 + 1e9 + 0.25, periodic(g_sin, 0, 1, 1, math.pi / 2, 1000, 1000 + 1e9 + 0.25)), at(1000 + 1e9, periodic(g_sin, 0, 1, 1, math.pi / 2, 1000, 1000 + 1e9))])
RECT_C = {"type": "rectangular", "begin_time": 0, "end_time": 2, "parameters": {"minimum_value": 0, "maximum_value": 1, "period": 2, "duty_cycle": 0.5, "phase": 0, "number_of_cycles": 1}}
reg("REG-K20", ["LH-F22", "LH-R05"], "Repeated sequence of a rectangular constituent repeated a million times: waveform discontinuity, internal repetition boundary and terminal value at large indices.",
    hrec(temporal_evolution=[seq(0, [RECT_C], period=2, number_of_cycles=10 ** 6)]),
    [at(2 * 999999 + 1, 0), at(2 * 999999 + 1, 1, "left"), at(2 * 999999, 1), at(2 * 10 ** 6, 0), at(2 * 999999 + 0.5, 1)])
reg("REG-K21", ["LH-F22", "LH-R05"], "Fractional terminal repetition of a sinusoid (2.25 cycles of period 4 s): the terminal value is the left limit at the quarter cycle.",
    hrec(temporal_evolution=[{"type": "sinusoidal", "begin_time": 0, "parameters": {"minimum_value": 0, "maximum_value": 2, "period": 4, "phase": 0, "number_of_cycles": 2.25}}]),
    [at(9, periodic(g_sin, 1, 1, 4, 0, 0, 9, end=9)), at(9.1, None, governing=None)])
# Adjacency, chronology and duration relations with derived boundaries (LH-F17, LH-F18, LH-F20).
reg("REG-K22", ["LH-F20", "LH-R06", "LH-R03"], "Continuous constituent transition establishing the beginning, with a value discrepancy: quantified warning against the derived boundary.",
    hrec(temporal_evolution=[seq(0, [cst(0, 1, 4), cst(None, 2, 5, transition="continuous")], period=2, number_of_cycles=1)]), [at(1.5, 5)], warnings=["transition_continuity_discrepancy"])
reg("REG-K23", ["LH-F20", "LH-R06"], "An explicit constituent transition does not override a definitively established positive gap.",
    hrec(temporal_evolution=[seq(0, [cst(0, 1, 4), cst(1.5, 2, 5, transition="discontinuous")], period=2, number_of_cycles=1)]), valid=False, errors=["transition_across_gap"])
reg("REG-K24", ["LH-F20", "LH-R06"], "Constituent adjacency establishing a missing outgoing end from the incoming beginning.",
    hrec(temporal_evolution=[seq(0, [cst(0, None, 4), cst(1, 2, 5, transition="discontinuous")], period=2, number_of_cycles=1)]), [at(0.5, 4, governing=[0, 0]), at(1, 5, governing=[0, 1])])
reg("REG-K25", ["LH-F20", "LH-R06"], "Constituent adjacency without evidence: no transition, so the missing beginning is not inferred and no constituent governs after 1 s.",
    hrec(temporal_evolution=[seq(0, [cst(0, 1, 4), cst(None, 2, 5)], period=2, number_of_cycles=1)]), [at(0.5, 4), at(1.5, None, governing=[0, None])])
reg("REG-K26", ["LH-F20", "LH-F19", "LH-R06", "LH-II24"], "Adjacency is not derived from an unresolved domain: the stage following an unresolved tabulated stage keeps an unknown beginning.",
    hrec(temporal_evolution=[TAB_AMB, cst(None, 5, 3, transition="continuous")]), [at(4, None, governing=None)], warnings=["tabulated_endpoint_inconsistent"])
reg("REG-K27", ["LH-F17", "LH-R06"], "Derived beginning from frequency and number of cycles overlapping an established stage: definitive overlap.",
    hrec(temporal_evolution=[cst(0, 5, 1), {"type": "sinusoidal", "end_time": 6, "parameters": {"minimum_value": 0, "maximum_value": 2, "frequency": 0.25, "number_of_cycles": 1, "phase": 0}}]),
    valid=False, errors=["stage_overlap"])
reg("REG-K28", ["LH-F17", "LH-R06", "LH-R05"], "Derived beginning from tabulated coordinates overlapping an established stage: definitive overlap.",
    hrec(temporal_evolution=[cst(0, 5, 1), {"type": "tabulated", "parameters": {"values": [[3, 1], [6, 2]], "interpolation": "linear"}}]), valid=False, errors=["stage_overlap"])
reg("REG-K29", ["LH-F17", "LH-R06"], "Derived beginning from the linear relation (end 6 s, rise 4 N at 1 N/s) overlapping an established stage: definitive overlap.",
    hrec(temporal_evolution=[cst(0, 5, 1), {"type": "linear", "end_time": 6, "parameters": {"initial_value": 0, "final_value": 4, "rate": 1}}]), valid=False, errors=["stage_overlap"])
reg("REG-K30", ["LH-F17", "LH-R04", "LH-R06"], "Derived beginning of a repeated sequence from a complete reference extent overlapping an established stage: definitive overlap.",
    hrec(temporal_evolution=[cst(0, 5, 1), seq(None, [cst(3, 4, 2)], number_of_cycles=1, reference_extent_complete=True)]), valid=False, errors=["stage_overlap"])
reg("REG-K31", ["LH-F17", "LH-R06"], "Consistent derived beginning adjoining an established stage: no diagnostic; the derived stage governs from 2 s.",
    hrec(temporal_evolution=[cst(0, 2, 1), {"type": "sinusoidal", "end_time": 6, "parameters": SIN46}]), [at(2, sin46(2), governing=[1, None]), at(4, sin46(4), governing=[1, None])])
reg("REG-K32", ["LH-F17", "LH-R06", "LH-R07a"], "Derived beginning after an event-dependent stage with a later intrinsic end: nominal overlap compatible with event termination, admissible; the later stage governs from its derived beginning.",
    hrec(temporal_evolution=[dict(LB), {"type": "sinusoidal", "end_time": 12, "parameters": SIN46}]), [at(9, 1 - math.cos(2 * math.pi * (9 - 8) / 4), governing=[1, None]), at(7, None, governing=None)])
reg("REG-K33", ["LH-F18", "LH-R04"], "Consistent repeated-sequence duration with a derived beginning: complete extent [0, 2], two repetitions, explicit end 4 s.",
    hrec(temporal_evolution=[seq(None, [cst(0, 1, 1), cst(1, 2, 2)], number_of_cycles=2, reference_extent_complete=True) | {"end_time": 4}]), [at(2.5, 1), at(3, 2), at(4, 2), at(4.5, None, governing=None)])
reg("REG-K34", ["LH-F18", "LH-R04"], "Fractional repetition count consistent with the intrinsic duration (1.5 repetitions of a complete 2 s extent ending at 3 s).",
    hrec(temporal_evolution=[seq(0, [cst(0, 1, 1), cst(1, 2, 2)], number_of_cycles=1.5, reference_extent_complete=True) | {"end_time": 3}]), [at(2.5, 1), at(3.5, None, governing=None)])
reg("REG-K35", ["LH-F18", "LH-R04"], "Explicit frequency, explicit beginning and end inconsistent with the repetition count: quantified warning, no evaluation of an unintended repetition.",
    hrec(temporal_evolution=[seq(0, [cst(0, 2, 1)], frequency=0.5, number_of_cycles=2) | {"end_time": 6}]), [at(5, None, governing=None)], warnings=["sequence_duration_inconsistent"])
reg("REG-K36", ["LH-F18", "LH-R04", "LH-R06"], "Beginning derived from the explicit end, period and repetition count places reference constituents outside the reference domain: a definite contradiction.",
    hrec(temporal_evolution=[seq(None, [cst(0, 2, 1)], period=2, number_of_cycles=2) | {"end_time": 6}]), valid=False, errors=["sequence_constituent_outside_reference"])
reg("REG-K37", ["LH-F18", "LH-R04"], "Completeness is not inferred from the first and last reported constituents: without reference_extent_complete, no period, beginning or duration is derived and no diagnostic arises.",
    hrec(temporal_evolution=[seq(None, [cst(0, 1, 1), cst(1, 2, 2)], number_of_cycles=2) | {"end_time": 6}]), [at(5, None)])
reg("REG-K38", ["LH-F21", "LH-R07a", "LH-R04"], "Event-dependent repeated sequence: default evaluation at its beginning only; open-ended inspection within the intrinsic domain is conditional.",
    hrec(temporal_evolution=[seq(0, [cst(0, 1, 1), cst(1, 2, 2)], period=2, number_of_cycles=2) | {"termination_criteria": FAIL}]),
    [at(0, 1, governing=[0, 0]), at(3, None, governing=None), at(3, 2, open_ended=True, conditional=0), at(4.5, None, open_ended=True, governing=None)])

# ----------------------------------------------------------------------------- LH-T08.3a (LH-R09, LH-R10, LH-R11)
#
# Lists L (LH-R09, terminal ownership at fractional repetition boundaries), M (LH-R10, point-domain uniqueness and temporal
# compatibility), N (LH-R11, conservative verification of periodic, cyclic and stepwise) and P (LH-T08.3a cross-feature
# matrix). As for lists J and K, every expected value is an explicit piecewise definition written here and every expected
# classification restates an approved governing principle (cited as LH-R09.n, LH-R10.n, LH-R11.n in the description); none is
# obtained by executing the JavaScript implementation under test.
def pt(t, v, **kw):
    """Single-row tabulated stage or constituent: a point domain (LH-R10.1 to LH-R10.3)."""
    s = {"type": "tabulated", "parameters": {"values": [[t] + (v if isinstance(v, list) else [v])]}}
    s.update(kw)
    return s


L_A = cst(0, 2, 10)
L_B = cst(2, 4, 20)


def hist_l01(t, side="right"):
    """LH-R09 mandatory reference example: 10 N on [0, 2), 20 N on [2, 4), 10 N on [4, 6]; unspecified elsewhere."""
    if t < 0 or t > 6 or (side == "left" and t == 0):
        return None
    if side == "left":
        return 10 if (0 < t <= 2 or 4 < t <= 6) else 20
    return 10 if (0 <= t < 2 or 4 <= t <= 6) else 20


reg("REG-L01", ["LH-R09", "LH-R05"], "LH-R09 mandatory reference example: constituents A (10 N, [0, 2]) and B (20 N, [2, 4]), period 4 s, 1.5 repetitions ending at 6 s. B governs at 2 s, A of the incoming repetition at 4 s, A of the final executed repetition at 6 s; B of the fractional final repetition is not activated, so the terminal value is 10 N, not 20 N (LH-R09.1 to LH-R09.6).",
    hrec(temporal_evolution=[seq(0, [L_A, L_B], period=4, number_of_cycles=1.5)], **N_REC),
    [at(t, hist_l01(t), governing=[0, 0 if hist_l01(t) == 10 else 1]) for t in (0, 1, 2, 3, 4, 5, 5.999, 6)]
    + [at(t, hist_l01(t, "left"), "left") for t in (2, 4, 6)] + [at(6.5, None, governing=None), at(-1, None, governing=None)])
reg("REG-L02", ["LH-R09"], "Fractional repetition terminating strictly inside constituent B (1.75 repetitions, end 7 s at reference time 3 s): B is the final executed constituent and gives 20 N at 7 s.",
    hrec(temporal_evolution=[seq(0, [L_A, L_B], period=4, number_of_cycles=1.75)], **N_REC),
    [at(7, 20, governing=[0, 1]), at(6, 20, governing=[0, 1]), at(5, 10, governing=[0, 0]), at(7.5, None, governing=None)])
reg("REG-L03", ["LH-R09", "LH-R05"], "Fractional repetition terminating exactly at an internal constituent boundary with a linear outgoing constituent (0 -> 2 N on [0, 2], then 20 N): the terminal value at 6 s is the left limit 2 N of the final executed linear constituent (LH-R09.6), never the 20 N of the excluded incoming constituent.",
    hrec(temporal_evolution=[seq(0, [lin_st(0, 2, 0, 1), L_B], period=4, number_of_cycles=1.5)], **N_REC),
    [at(6, lin(0, 1, 0, 2), governing=[0, 0]), at(5, lin(0, 1, 0, 1), governing=[0, 0]), at(2, 20, governing=[0, 1]), at(4, 0, governing=[0, 0])])
reg("REG-L04", ["LH-R09", "LH-R05"], "Complete final repetition terminating at the reference-cycle boundary (two repetitions, end 8 s): constituent B is the final executed constituent and governs the terminal boundary (20 N); the incoming repetition governs the internal boundary 4 s (10 N).",
    hrec(temporal_evolution=[seq(0, [L_A, L_B], period=4, number_of_cycles=2)], **N_REC),
    [at(8, 20, governing=[0, 1]), at(4, 10, governing=[0, 0]), at(4, 20, "left"), at(6, 20, governing=[0, 1])])
reg("REG-L05", ["LH-R09", "LH-R06"], "Fractional repetition terminating within an undocumented interval that ends where constituent B begins (A 10 N on [0, 1], B 20 N on [2, 4], 1.5 repetitions, end 6 s): B is not activated (LH-R09.4) and the terminal value is unspecified (LH-R09.9); no value of B is substituted (LH-R09.10).",
    hrec(temporal_evolution=[seq(0, [cst(0, 1, 10), L_B], period=4, number_of_cycles=1.5)], **N_REC),
    [at(6, None, governing=[0, None]), at(5.5, None, governing=[0, None]), at(4.5, 10, governing=[0, 0]), at(2, 20, governing=[0, 1])])
reg("REG-L06", ["LH-R09"], "Final executed constituent with an unknown value (A has no value; B 20 N; 1.5 repetitions): A governs the terminal boundary with an unknown value; the value of B is never substituted (LH-R09.10).",
    hrec(temporal_evolution=[seq(0, [cst(0, 2, None), L_B], period=4, number_of_cycles=1.5)], **N_REC),
    [at(6, None, governing=[0, 0]), at(5, None, governing=[0, 0]), at(3, 20, governing=[0, 1])])
reg("REG-L07", ["LH-R09", "LH-R08"], "Terminal constituent with a different effective control configuration from the excluded incoming constituent: A is CMOD feedback (0.2 mm), B direct force (20 N); at the terminal time 6 s the value and metadata are those of A (LH-R09.11).",
    hrec(temporal_evolution=[seq(0, [cst(0, 2, 0.2, control=CMOD), cst(2, 4, 20, control={"mode": "direct"})], period=4, number_of_cycles=1.5)], **N_REC),
    [at(6, 0.2, governing=[0, 0], quantity="crack_mouth_opening_displacement", unit="mm", value_type="scalar"),
     at(2, 20, governing=[0, 1], quantity="force", unit="N", value_type="scalar"), at(4, 0.2, governing=[0, 0], quantity="crack_mouth_opening_displacement")])
L_TL = [[0, 0], [1, 4], [2, 6]]
reg("REG-L08", ["LH-R09", "LH-R05"], "Linear tabulated constituent (rows [0,0], [1,4], [2,6]) terminating at its final reported coordinate in a fractional final repetition (1.5 repetitions, end 6 s): the terminal value is the final reported value 6 N (LH-R09.7).",
    hrec(temporal_evolution=[seq(0, [{"type": "tabulated", "parameters": {"values": L_TL, "interpolation": "linear"}}, L_B], period=4, number_of_cycles=1.5)], **N_REC),
    [at(6, 6, governing=[0, 0]), at(5.5, tab(L_TL, "linear", 1.5), governing=[0, 0]), at(5, 4), at(2, 20, governing=[0, 1])])
reg("REG-L09", ["LH-R09", "LH-R05"], "Previous-interpolated tabulated constituent (rows [0,0], [2,8]) terminating at its final reported coordinate in a fractional final repetition: the final reported value 8 N governs at 6 s while the left limit is 0 N; at the internal constituent boundary 2 s the incoming constituent B governs (20 N).",
    hrec(temporal_evolution=[seq(0, [TAB_PREV, L_B], period=4, number_of_cycles=1.5)], **N_REC),
    [at(6, 8, governing=[0, 0]), at(6, 0, "left"), at(5, 0), at(2, 20, governing=[0, 1]), at(2, 0, "left")])
reg("REG-L10", ["LH-R09", "LH-R05"], "Tabulated constituent without interpolation (only the reported observations are established) ending at a fractional terminal boundary: the explicitly reported final observation 8 N governs at 6 s; between observations no value is established.",
    hrec(temporal_evolution=[seq(0, [{"type": "tabulated", "parameters": {"values": [[0, 0], [2, 8]]}}, L_B], period=4, number_of_cycles=1.5)], **N_REC),
    [at(6, 8, governing=[0, 0]), at(5, None, governing=[0, 0]), at(4, 0, governing=[0, 0])])
reg("REG-L11", ["LH-R09", "LH-R10"], "Terminal single-point constituent at the fractional terminal coordinate: A (10 N, [0, 2]), a point 30 N at 2 s, B (20 N, [2, 4]); 1.5 repetitions end at 6 s. B governs the internal boundary 2 s (LH-R10.11); at 6 s B is not activated and the explicitly included point governs the terminal boundary (LH-R09.8, LH-R10.12).",
    hrec(temporal_evolution=[seq(0, [L_A, pt(2, 30), L_B], period=4, number_of_cycles=1.5)], **N_REC),
    [at(6, 30, governing=[0, 1]), at(6, 10, "left"), at(2, 20, governing=[0, 2]), at(4, 10, governing=[0, 0]), at(5, 10, governing=[0, 0])])
reg("REG-L12", ["LH-R09", "LH-R05"], "Subsequent top-level stage beginning at the repeated-sequence terminal boundary: the sequence of the mandatory example (ending at 6 s with its own terminal value 10 N) followed by 50 N from 6 s; in the assembled history the incoming stage governs 6 s.",
    hrec(temporal_evolution=[seq(0, [L_A, L_B], period=4, number_of_cycles=1.5), cst(6, 8, 50)], **N_REC),
    [at(6, 50, governing=[1, None]), at(6, 10, "left", governing=[0, 0]), at(5.5, 10, governing=[0, 0]), at(7, 50, governing=[1, None])])
reg("REG-L13", ["LH-R09", "LH-R08", "LH-II19"], "Terminal ownership and monotonicity: an increasing ramp (0 -> 2 N on [0, 2]) followed by a 0 N constituent, half a repetition (end 2 s); the excluded incoming constituent creates no reversal and monotonic is consistent.",
    hrec(qualifiers=["monotonic"], temporal_evolution=[seq(0, [lin_st(0, 2, 0, 1), cst(2, 4, 0)], period=4, number_of_cycles=0.5)], **N_REC),
    [at(2, 2, governing=[0, 0]), at(1, 1, governing=[0, 0]), at(2.5, None, governing=None)], qualifier={"monotonic": "consistent"})

# M. LH-R10: point-domain uniqueness and temporal compatibility.
reg("REG-M01", ["LH-R10"], "Configuration A (stages): two single-point stages at 2 s with different values (10 N and 20 N) after a stage ending at 2 s: a structural chronology error; no value is selected at 2 s (LH-R10.4, LH-R10.5).",
    hrec(temporal_evolution=[cst(0, 2, 1), pt(2, 10), pt(2, 20)], **N_REC),
    [at(1, 1, governing=[0, None]), at(2, None, governing=None), at(2, 1, "left")], valid=False, errors=["stage_point_domain_duplicate"])
reg("REG-M02", ["LH-R10"], "Configuration A (reference sequence): two single-point constituents at 2 s with different values: a structural chronology error, verified within the reference sequence; no constituent value is selected at 2 s.",
    hrec(temporal_evolution=[seq(0, [cst(0, 2, 1), pt(2, 10), pt(2, 20), cst(2, 4, 1)], period=4, number_of_cycles=1)], **N_REC),
    [at(1, 1, governing=[0, 0]), at(2, None)], valid=False, errors=["sequence_point_domain_duplicate"])
reg("REG-M03", ["LH-R10"], "Configuration B (stages): two single-point stages at 2 s both reporting 10 N: numerical equality does not remove the duplication; error.",
    hrec(temporal_evolution=[pt(2, 10), pt(2, 10)], **N_REC), [at(2, None, governing=None)], valid=False, errors=["stage_point_domain_duplicate"])
reg("REG-M04", ["LH-R10"], "Configuration B (reference sequence): two single-point constituents at 2 s both reporting 10 N: error.",
    hrec(temporal_evolution=[seq(0, [cst(0, 2, 1), pt(2, 10), pt(2, 10)], period=2, number_of_cycles=1)], **N_REC), valid=False, errors=["sequence_point_domain_duplicate"])
reg("REG-M05", ["LH-R10", "LH-R08"], "Configuration C: two point stages at 2 s with different effective control configurations (direct force 10 N, CMOD feedback 0.2 mm): different control does not authorize simultaneous point domains; error (LH-R10.6).",
    hrec(temporal_evolution=[pt(2, 10, control={"mode": "direct"}), pt(2, 0.2, control=CMOD)], **N_REC), valid=False, errors=["stage_point_domain_duplicate"])
reg("REG-M06", ["LH-R10", "LH-R06"], "Configuration D (stages): a point at 2 s inside the established interior of a stage on [0, 4]: structural chronology error (LH-R10.8).",
    hrec(temporal_evolution=[cst(0, 4, 10), pt(2, 5)], **N_REC), valid=False, errors=["stage_overlap"])
reg("REG-M07", ["LH-R10"], "Configuration D (reference sequence): a point constituent at 2 s inside a constituent on [0, 4]: error.",
    hrec(temporal_evolution=[seq(0, [cst(0, 4, 10), pt(2, 5)], period=4, number_of_cycles=1)], **N_REC), valid=False, errors=["sequence_constituent_overlap"])
reg("REG-M08", ["LH-R10", "LH-R06"], "Configuration D with the point listed first: a point at 2 s followed by a stage on [0, 4] is out of chronological order and inside its interior: error.",
    hrec(temporal_evolution=[pt(2, 5), cst(0, 4, 10)], **N_REC), valid=False, errors=["stage_order_violated"])
reg("REG-M09", ["LH-R10", "LH-R09"], "Configuration E: a stage of 10 N on [0, 4] followed by a single point of 20 N at 4 s: admissible; the terminal point governs 4 s, the interval keeps its outgoing left limit 10 N, and the point establishes no sustained value after 4 s (LH-R10.3, LH-R10.9, LH-R10.12).",
    hrec(temporal_evolution=[cst(0, 4, 10), pt(4, 20)], **N_REC),
    [at(4, 20, governing=[1, None]), at(4, 10, "left", governing=[0, None]), at(3, 10, governing=[0, None]), at(4.5, None, governing=None), at(4.000001, None, governing=None)])
reg("REG-M10", ["LH-R10", "LH-R05", "LH-R08"], "Configuration F (stages): a point of 30 N at 2 s followed by a stage beginning at 2 s: the incoming stage governs 2 s, the excluded point is preserved in the record and manufactures no reversal; monotonic consistent (LH-R10.10, LH-R10.11, LH-R10.13).",
    hrec(qualifiers=["monotonic"], temporal_evolution=[cst(0, 2, 1), pt(2, 30), cst(2, 4, 2)], **N_REC),
    [at(2, 2, governing=[2, None]), at(2, 1, "left", governing=[0, None]), at(3, 2, governing=[2, None])], qualifier={"monotonic": "consistent"})
reg("REG-M11", ["LH-R10", "LH-R05", "LH-R08"], "Configuration F (reference sequence): a point of 30 N at the internal constituent boundary 1 s followed by an incoming constituent: the incoming constituent governs; the excluded point creates no reversal; monotonic consistent.",
    hrec(qualifiers=["monotonic"], temporal_evolution=[seq(0, [cst(0, 1, 1), pt(1, 30), cst(1, 2, 2)], period=2, number_of_cycles=1)], **N_REC),
    [at(1, 2, governing=[0, 2]), at(2, 2, governing=[0, 2])], qualifier={"monotonic": "consistent"})
reg("REG-M12", ["LH-R10", "LH-R08"], "Configuration F with a continuous transition and the constant qualifier: 1 N on [0, 2], a point 30 N at 2 s, 1 N on [2, 4]: the governing history is 1 N throughout; the excluded point manufactures neither a discontinuity nor a change (constant consistent).",
    hrec(qualifiers=["constant"], temporal_evolution=[cst(0, 2, 1), pt(2, 30), cst(2, 4, 1, transition="continuous")], **N_REC),
    [at(2, 1, governing=[2, None])], qualifier={"constant": "consistent"})
reg("REG-M13", ["LH-R10", "LH-R05"], "Configuration G: a reference sequence with an initial point (5 N at 0 s), a linear constituent (5 -> 7 N on [0, 2]) and a terminal point (9 N at 2 s), three repetitions: the translated points coincide at the internal repetition boundaries without a duplicate-point error (LH-R10.15); the incoming repetition governs there (LH-R10.16) and the terminal point governs the final boundary (LH-R10.17).",
    hrec(temporal_evolution=[seq(0, [pt(0, 5), lin_st(0, 2, 5, 1), pt(2, 9)], period=2, number_of_cycles=3)], **N_REC),
    [at(0, 5, governing=[0, 1]), at(1, 6, governing=[0, 1]), at(2, 5, governing=[0, 1]), at(2, 7, "left"), at(4, 5, governing=[0, 1]), at(6, 9, governing=[0, 2]), at(6, 7, "left")])
reg("REG-M14", ["LH-R10", "LH-R05"], "Configuration G with point constituents only (5 N at 0 s and 9 N at 2 s, two repetitions): no duplicate-point error from the translation; the initial point of the incoming repetition governs 2 s, the terminal point governs 4 s, and nothing is established between the points.",
    hrec(temporal_evolution=[seq(0, [pt(0, 5), pt(2, 9)], period=2, number_of_cycles=2)], **N_REC),
    [at(2, 5, governing=[0, 0]), at(4, 9, governing=[0, 1]), at(1, None, governing=[0, None]), at(0, 5, governing=[0, 0])])
reg("REG-M15", ["LH-R10", "LH-R03", "LH-R05"], "Configuration H (duplicate): a point at 2 s and a point whose explicit beginning 2 s disagrees with its tabulated coordinate 2.5 s: the potential duplicate arises only from the unresolved discrepancy; a warning, no structural error, and no value is selected at 2 s (LH-R10.18).",
    hrec(temporal_evolution=[pt(2, 10), pt(2.5, 20, begin_time=2)], **N_REC),
    [at(2, None, governing=None)], warnings=["tabulated_endpoint_inconsistent"])
reg("REG-M16", ["LH-R10", "LH-R03", "LH-R05"], "Configuration H (interior): a tabulated stage whose explicit end 3 s disagrees with its last coordinate 2 s, followed by a point at 2.5 s: the point lies inside one candidate domain only; a warning and no definitive chronology error.",
    hrec(temporal_evolution=[{"type": "tabulated", "begin_time": 0, "end_time": 3, "parameters": {"values": [[0, 0], [2, 4]], "interpolation": "linear"}}, pt(2.5, 7)], **N_REC),
    warnings=["tabulated_endpoint_inconsistent"])
reg("REG-M17", ["LH-R10", "LH-R06"], "Derived coordinates: a point at 2 s inside a linear stage whose end 4 s is derived from its initial value, final value and rate: the derived boundary participates in the point-interior check (error).",
    hrec(temporal_evolution=[{"type": "linear", "begin_time": 0, "parameters": {"initial_value": 0, "final_value": 4, "rate": 1}}, pt(2, 9)], **N_REC),
    valid=False, errors=["stage_overlap"])
reg("REG-M18", ["LH-R10"], "Derived coordinates: a single-point stage with explicit beginning 2 s and a single-point stage whose coordinate 2 s is derived from its row: duplicate point domains (error).",
    hrec(temporal_evolution=[pt(2, 10, begin_time=2, end_time=2), pt(2, 20)], **N_REC), valid=False, errors=["stage_point_domain_duplicate"])
reg("REG-M19", ["LH-R10", "LH-R06"], "Derived coordinates in a reference sequence: a point constituent at 1 s inside a linear constituent whose end 2 s is derived (0 -> 2 N at 1 N/s): error.",
    hrec(temporal_evolution=[seq(0, [{"type": "linear", "begin_time": 0, "parameters": {"initial_value": 0, "final_value": 2, "rate": 1}}, pt(1, 5)], period=2, number_of_cycles=1)], **N_REC),
    valid=False, errors=["sequence_constituent_overlap"])
reg("REG-M20", ["LH-R10", "LH-R07a"], "A point inside the nominal domain of an event-dependent stage: the earlier stage may have terminated before the point (LH-R06, LH-R07a); no definitive incompatibility.",
    hrec(temporal_evolution=[dict(LB), pt(4, 3)]), [at(4, 3, governing=[1, None])])

# N. LH-R11: conservative verification of periodic, cyclic and stepwise.
QCODE = {"periodic": "qualifier_periodic_violated", "cyclic": "qualifier_cyclic_violated", "stepwise": "qualifier_stepwise_violated"}


def qn(rid, traces, description, stages, classification, warnings=(), extra_errors=(), evaluations=(), **kw):
    errors = sorted({QCODE[k] for k, v in classification.items() if v == "contradicted" and k in QCODE} | set(extra_errors))
    reg(rid, ["LH-R11"] + list(traces), description, hrec(qualifiers=sorted(classification), temporal_evolution=stages, **kw), evaluations,
        valid=not errors, errors=errors, warnings=warnings, qualifier=classification)


def pcs(p, c, s):
    return {"periodic": p, "cyclic": c, "stepwise": s}


CO, CN, UN = "consistent", "contradicted", "undetermined"
REVISED = " Expectation revised under LH-T08.10 (LH-R18, Option B2; LH-II42): "


def sinA(b, e, A, T=1, qm=0, phase=0, **kw):
    s = {"type": "sinusoidal", "begin_time": b, "end_time": e, "parameters": {"midpoint_value": qm, "amplitude": A, "period": T, "phase": phase}}
    s.update(kw)
    return s


TRI = {"type": "triangular", "begin_time": 0, "parameters": {"minimum_value": 0, "maximum_value": 2, "period": 2, "rise_fraction": 0.5, "phase": 0, "number_of_cycles": 1}}
TRAP = {"type": "trapezoidal", "begin_time": 0, "parameters": {"minimum_value": 0, "maximum_value": 1, "rise_duration": 1, "upper_dwell_duration": 1, "fall_duration": 1, "lower_dwell_duration": 1, "phase": 0, "number_of_cycles": 2}}
RECT2 = {"type": "rectangular", "begin_time": 0, "parameters": {"minimum_value": 0, "maximum_value": 1, "period": 2, "duty_cycle": 0.5, "phase": 0, "number_of_cycles": 2}}
UPDOWN = [lin_st(0, 1, 0, 2), lin_st(1, 2, 2, -2, transition="continuous")]

# Reference matrix of LH-R11 section 8.1.
qn("REG-N01", ["LH-R08"], "Matrix: definitively constant complete history (3 kN on [0, 10]): periodic, cyclic and stepwise contradicted (LH-R11.11, LH-R11.23, LH-R11.29).", [cst(0, 10, 3)], pcs(CN, CN, CN))
# REG-N02, REG-N03, REG-N14, REG-N34, REG-N42, REG-N48, REG-P03 and REG-P04: cyclic expectations revised under LH-T08.10 (LH-R18, Option B2,
# superseding LH-R11.21 and LH-R11.22 for cyclicity; implementation interpretation LH-II42). Records unchanged; see the LH-T08.10
# changed-expectation register.
qn("REG-N02", ["LH-R18"], "Matrix: one complete nonzero-amplitude sinusoidal cycle: periodic consistent (LH-R11.12); a continuously varying interval contradicts stepwise (LH-R11.31)."
   + REVISED + "a single loading-unloading excursion without an established cyclic prescription (one cycle) is cyclic undetermined (LH-R18.4, LH-R18.13, LH-R18.26).", [sin_st(0, None, 0, 1)], pcs(CO, UN, CN))
qn("REG-N03", ["LH-R18"], "Matrix: prescribed nonconstant quarter-cycle sinusoid (monotonic attained values): periodic consistent with the prescribed law (LH-R11.14); stepwise contradicted."
   + REVISED + "a complete monotonic scalar history without an established cyclic prescription is cyclic contradicted, as the equivalent ramp (LH-R18.2, LH-R18.14, LH-R18.24).", [sin_st(0, None, 0, 0.25)], pcs(CO, CN, CN))
qn("REG-N04", ["LH-R14"], "Matrix: increasing-amplitude cyclic protocol (sinusoidal blocks of amplitude 1, 2 and 3 kN, two cycles each, no recurring block): explicitly nonrepeating cycle evolution, periodic contradicted (LH-R11.17, LH-R14.18, LH-R14-H), cyclic consistent (LH-R11.20), stepwise contradicted.",
   [sinA(0, 2, 1), sinA(2, 4, 2), sinA(4, 6, 3)], pcs(CN, CO, CN))
qn("REG-N05", [], "Matrix: nonconstant rectangular waveform (two cycles): periodic, cyclic and stepwise consistent (LH-R11.30).", [RECT2], pcs(CO, CO, CO))
qn("REG-N06", [], "Matrix: complete nonrepeating increasing staircase (1, 2, 3 kN): periodic and cyclic contradicted (no periodic or cyclic prescription, monotonic complete protocol; LH-R11.24), stepwise consistent (LH-R11.28).",
   [cst(0, 1, 1), cst(1, 2, 2), cst(2, 3, 3)], pcs(CN, CN, CO))
qn("REG-N07", [], "Matrix: complete isolated nonconstant linear ramp: periodic, cyclic and stepwise contradicted.", [lin_st(0, 10, 0, 1)], pcs(CN, CN, CN))
qn("REG-N08", [], "Matrix: isolated reversal without an established cyclic prescription (linear up, linear down): periodic and cyclic undetermined (LH-R11.25); stepwise contradicted by the established ramps.",
   [lin_st(0, 1, 0, 1), lin_st(1, 2, 1, -1)], pcs(UN, UN, CN))
qn("REG-N09", [], "Matrix: isolated reversal through constant levels (1, 3, 2 kN): periodic and cyclic undetermined; stepwise consistent (an isolated reversal may occur in a stepwise history).",
   [cst(0, 1, 1), cst(1, 2, 3), cst(2, 3, 2)], pcs(UN, UN, CO))
qn("REG-N10", [], "Matrix: nonconstant ramp-and-hold protocol without a repeating prescription (constant with initial ramp, 0 -> 300 kN at 5 kN/s, then held): periodic and cyclic contradicted (monotonic, no prescription); stepwise contradicted (LH-R11.32).",
   [{"type": "constant_with_initial_ramp", "begin_time": 0, "end_time": 1000, "parameters": {"initial_value": 0, "constant_value": 300, "ramp_rate": 5}}], pcs(CN, CN, CN))
qn("REG-N11", [], "Matrix: repeated ramp-and-hold protocol (ramp up, hold, ramp down, hold; period 4 s, three repetitions): periodic and cyclic consistent with the repeated prescription (LH-R11.13); stepwise contradicted (LH-R11.32).",
   [seq(0, [lin_st(0, 1, 0, 1), cst(1, 2, 1, transition="continuous"), lin_st(2, 3, 1, -1, transition="continuous"), cst(3, 4, 0, transition="continuous")], period=4, number_of_cycles=3)], pcs(CO, CO, CN))
qn("REG-N12", [], "Matrix: tabulated points with unknown interpolation (0, 1, 0, 1): periodic, cyclic and stepwise undetermined (LH-R11.33).",
   [{"type": "tabulated", "parameters": {"values": [[0, 0], [1, 1], [2, 0], [3, 1]]}}], pcs(UN, UN, UN))
qn("REG-N13", [], "Matrix: feedback-controlled sinusoidal CMOD target without established external evolution: undetermined (LH-R11.34).",
   [sin_st(0, None, 0, 2, lo=0, hi=0.2) | {"control": CMOD}], pcs(UN, UN, UN))
# Periodic verification (LH-R11 section 8.3).
qn("REG-N14", ["LH-R18"], "Triangular waveform (one complete cycle): periodic consistent; stepwise contradicted (LH-R11.31)."
   + REVISED + "one triangular excursion is cyclic undetermined (LH-R18.4, LH-R18.11, LH-R18.13, R18-A).", [TRI], pcs(CO, UN, CN))
qn("REG-N15", [], "Trapezoidal waveform (two cycles): periodic and cyclic consistent; stepwise contradicted by the rise and fall.", [TRAP], pcs(CO, CO, CN))
qn("REG-N16", [], "Vector periodic history (one nonzero component amplitude): periodic and cyclic consistent; the varying component contradicts stepwise.",
   [{"type": "sinusoidal", "begin_time": 0, "parameters": {"midpoint_value": [1, 2, 3], "amplitude": [0, 1, 0], "period": 1, "phase": 0, "number_of_cycles": 2}}], pcs(CO, CO, CN), value_type="vector")
qn("REG-N17", [], "Nonzero phase (pi/2) over 1.5 cycles: periodic and cyclic consistent.", [sin_st(0, None, math.pi / 2, 1.5)], pcs(CO, CO, CN))
qn("REG-N18", [], "Complete nonconstant repeated reference sequence (linear up and down, three repetitions): periodic and cyclic consistent (LH-R11.13); stepwise contradicted.",
   [seq(0, UPDOWN, period=2, number_of_cycles=3)], pcs(CO, CO, CN))
qn("REG-N19", [], "Repeated sequence with internal constant intervals (0 kN then 5 kN, three repetitions): periodic, cyclic and stepwise consistent.",
   [seq(0, [cst(0, 1, 0), cst(1, 2, 5)], period=2, number_of_cycles=3)], pcs(CO, CO, CO))
qn("REG-N20", [], "Zero-amplitude sinusoid: definitively constant, every qualifier contradicted (LH-R11.16 does not apply to a single-stage history).",
   [{"type": "sinusoidal", "begin_time": 0, "parameters": dict(ZERO, period=1, number_of_cycles=3)}], pcs(CN, CN, CN))
qn("REG-N21", [], "Entirely constant repeated sequence (3 kN, 3 kN): every qualifier contradicted.", [seq(0, [cst(0, 1, 3), cst(1, 2, 3)], period=2, number_of_cycles=3)], pcs(CN, CN, CN))
# REG-N22 expectation changed under LH-T08.7: cyclic was "consistent" because a recurring nonconstant pattern was taken as cyclic
# (LH-II28); LH-R13.9, LH-R13.19 and LH-R13-J establish that repetition alone is insufficient and that no unloading or reset is
# assumed in the undocumented intervals, so the classification is undetermined.
qn("REG-N22", ["LH-R06", "LH-R13"], "Repeated sequence with undocumented intervals (1 kN on [0, 1], 2 kN on [2, 3], period 4 s): the reference cycle is not completely established (periodic undetermined); repetition alone does not establish cyclicity and no reversal is assumed in the undocumented intervals (cyclic undetermined, LH-R13.9, LH-R13.19, LH-R13-J); stepwise undetermined (LH-R11.33).",
   [seq(0, [cst(0, 1, 1), cst(2, 3, 2)], period=4, number_of_cycles=2)], pcs(UN, UN, UN))
qn("REG-N23", ["LH-R04"], "Incomplete reference extent (no period, completeness not declared): undetermined.", [seq(0, [cst(0, 1, 1), cst(1, 3, 2)], number_of_cycles=2)], pcs(UN, UN, UN))
qn("REG-N24", ["LH-R03"], "Unresolved period and frequency discrepancy (period 1 s, frequency 2 Hz): a warning, the stage is not reconstructed, and every qualifier is undetermined.",
   [{"type": "sinusoidal", "begin_time": 0, "parameters": {"minimum_value": 0, "maximum_value": 2, "period": 1, "frequency": 2, "phase": 0, "number_of_cycles": 2}}], pcs(UN, UN, UN), warnings=["periodic_relation_inconsistent"])
qn("REG-N25", ["LH-R08"], "Mixed effective control in the reference sequence (direct force, then CMOD feedback): the external evolution is not established over the cycle; undetermined.",
   [seq(0, [cst(0, 1, 8, control={"mode": "direct"}), cst(1, 2, 0.2, control=CMOD)], period=2, number_of_cycles=2)], pcs(UN, UN, UN))
qn("REG-N26", ["LH-R14"], "Decreasing-amplitude blocks (3, 2, 1 kN): explicitly nonrepeating cycle evolution, periodic contradicted (LH-R14.18), cyclic consistent.", [sinA(0, 2, 3), sinA(2, 4, 2), sinA(4, 6, 1)], pcs(CN, CO, CN))
# REG-N27, REG-N28 and REG-N29 expectations changed under LH-T08.7: periodic was "contradicted" because two successive periodic
# laws of which none recurs were taken as incompatible (LH-II30); LH-R14.4, LH-R14.16, LH-R14.17 and LH-R14.22 establish that two
# distinct fully specified periodic blocks without enclosing evidence are undetermined (LH-R14-C, LH-R14-D, LH-R16-E).
qn("REG-N27", ["LH-R14"], "Variable-frequency blocks (periods 1 s and 0.5 s, two and four cycles): two distinct periodic blocks without enclosing evidence, periodic undetermined (LH-R14.22, LH-R14-C); cyclic consistent (LH-R11.20).", [sinA(0, 2, 1), sinA(2, 4, 1, T=0.5)], pcs(UN, CO, CN))
qn("REG-N28", ["LH-R14"], "Variable-midpoint blocks (midpoints 0 and 5 kN): two distinct periodic blocks without enclosing evidence, periodic undetermined (LH-R14.22, LH-R14-D); cyclic consistent.", [sinA(0, 2, 1), sinA(2, 4, 1, qm=5)], pcs(UN, CO, CN))
qn("REG-N29", ["LH-R14", "LH-R16"], "Variable-waveform blocks (sinusoidal, then triangular with the same range and period): the laws are not equivalent, and two distinct periodic blocks without enclosing evidence leave periodic undetermined (LH-R14.22); cyclic consistent.",
   [sinA(0, 2, 1), {"type": "triangular", "begin_time": 2, "end_time": 4, "parameters": {"midpoint_value": 0, "amplitude": 1, "period": 1, "rise_fraction": 0.5, "phase": 0}}], pcs(UN, CO, CN))
qn("REG-N30", [], "Recurring blocks (amplitudes 1, 2, 1, 2 kN): a larger repeating pattern remains possible, so periodic is undetermined (LH-R11.17, LH-R11.18); cyclic consistent.",
   [sinA(0, 2, 1), sinA(2, 4, 2), sinA(4, 6, 1), sinA(6, 8, 2)], pcs(UN, CO, CN))
qn("REG-N31", ["LH-R08"], "Constant stage followed by a periodic sinusoidal stage: periodicity can be neither established nor excluded without discovering a fundamental period (LH-R11.18); cyclic consistent.",
   [cst(0, 10, 1), {"type": "sinusoidal", "begin_time": 10, "parameters": {"minimum_value": 1, "maximum_value": 3, "period": 2, "phase": 0, "number_of_cycles": 5}}], pcs(UN, CO, CN))
# Cyclic verification (LH-R11 section 8.4).
qn("REG-N32", [], "Incomplete cyclic record: a sinusoid with a period but no amplitude, range or extent: undetermined (LH-R11.6).", [{"type": "sinusoidal", "begin_time": 0, "parameters": {"period": 2}}], pcs(UN, UN, UN))
qn("REG-N33", ["LH-R07a"], "Event-dependent termination: a nonzero-amplitude sinusoid terminated by specimen failure; premature termination does not change the prescribed protocol, so periodic and cyclic are consistent; the initial interval is continuously varying, which contradicts stepwise.",
   [sin_st(0, None, 0, 100) | {"termination_criteria": FAIL}], pcs(CO, CO, CN))
qn("REG-N34", ["LH-R18"], "Monotonic portion of a triangular waveform executed for 0.4 of a cycle within its rise: periodic consistent, stepwise contradicted."
   + REVISED + "0.4 of one prescribed cycle is not an established cyclic prescription; the complete monotonic scalar history is cyclic contradicted (LH-R18.11, LH-R18.14, LH-R18.24).",
   [dict(TRI, parameters=dict(TRI["parameters"], number_of_cycles=0.4))], pcs(CO, CN, CN))
qn("REG-N35", ["LH-R07a", "LH-R08"], "Event-dependent monotonic linear ramp (intrinsic domain [0, 10] s, specimen-failure criterion): premature termination does not change the prescribed protocol, which the qualifiers describe over its intrinsic domain (as in REG-K06); a monotonic complete protocol without periodic or cyclic prescription contradicts periodic and cyclic, and the ramp contradicts stepwise.",
   [dict(LB)], pcs(CN, CN, CN))
# Stepwise verification (LH-R11 section 8.5).
qn("REG-N36", [], "Decreasing piecewise constant history (3, 2, 1 kN): stepwise consistent; periodic and cyclic contradicted.", [cst(0, 1, 3), cst(1, 2, 2), cst(2, 3, 1)], pcs(CN, CN, CO))
qn("REG-N37", ["LH-R05"], "Previous-interpolated tabulated history (levels 0, 2, 1 kN and a terminal observation 1 kN): stepwise consistent; periodic and cyclic undetermined.",
   [{"type": "tabulated", "parameters": {"values": [[0, 0], [1, 2], [2, 1], [3, 1]], "interpolation": "previous"}}], pcs(UN, UN, CO))
qn("REG-N38", [], "Constant linear parametrization (zero rate): definitively constant; every qualifier contradicted.", [lin_st(0, 5, 2, 0)], pcs(CN, CN, CN))
qn("REG-N39", [], "Linear tabulated interpolation with distinct values (0, 2, 2): the interpolated ramp contradicts stepwise; monotonic complete protocol without prescription contradicts periodic and cyclic.",
   [{"type": "tabulated", "parameters": {"values": [[0, 0], [1, 2], [2, 2]], "interpolation": "linear"}}], pcs(CN, CN, CN))
qn("REG-N40", [], "Linear tabulated interpolation with equal values (1, 1): definitively constant; every qualifier contradicted.",
   [{"type": "tabulated", "parameters": {"values": [[0, 1], [1, 1]], "interpolation": "linear"}}], pcs(CN, CN, CN))
qn("REG-N41", ["LH-R06"], "Constant levels separated by an undocumented interval (1 kN on [0, 1], 2 kN on [2, 3]): nothing is assumed inside the interval; undetermined (LH-R11.33).", [cst(0, 1, 1), cst(2, 3, 2)], pcs(UN, UN, UN))
qn("REG-N42", ["LH-R09", "LH-R05", "LH-R18"], "Fractional repetition of two constant levels (0 and 5 kN, 1.5 repetitions): the executed history 0, 5, 0 kN is stepwise; the repeated prescription is periodic."
   + REVISED + "the executed history is a single excursion and the reference cycle contains no reversal, so cyclic is undetermined (LH-R18.4, LH-R18.12, LH-R18.26).",
   [seq(0, [cst(0, 1, 0), cst(1, 2, 5)], period=2, number_of_cycles=1.5)], pcs(CO, UN, CO))
qn("REG-N43", ["LH-R09"], "Degenerate attained segment of a nonconstant prescribed cycle: half a repetition of (0 kN, 5 kN) executes only the constant 0 kN level; the attained segment is constant while the prescribed law is not, so the approved principles do not determine the classification; conservative undetermined (LH-R11 section 8.2).",
   [seq(0, [cst(0, 1, 0), cst(1, 2, 5)], period=2, number_of_cycles=0.5)], pcs(UN, UN, UN))
qn("REG-N44", ["LH-R05", "LH-R10"], "Excluded terminal observation: previous-interpolated rows [0,0], [1,5] followed by 0 kN from 1 s; the excluded 5 kN creates no change, so the history is definitively constant and every qualifier is contradicted.",
   [{"type": "tabulated", "parameters": {"values": [[0, 0], [1, 5]], "interpolation": "previous"}}, cst(1, 2, 0)], pcs(CN, CN, CN))
qn("REG-N45", ["LH-R10"], "Terminal point-domain observation after two levels (0 and 5 kN, then a point 9 kN at 2 s): the levels change, so stepwise is consistent; monotonic complete protocol without prescription contradicts periodic and cyclic.",
   [cst(0, 1, 0), cst(1, 2, 5), pt(2, 9)], pcs(CN, CN, CO))
qn("REG-N46", ["LH-R10"], "A terminal point is not a level (1 kN on [0, 2], then a point 9 kN at 2 s): no discrete change between constant levels of positive duration is established, so stepwise is undetermined; periodic and cyclic contradicted (monotonic, no prescription).",
   [cst(0, 2, 1), pt(2, 9)], pcs(CN, CN, UN))
qn("REG-N47", [], "Degenerate rectangular segment: a quarter cycle of a nonzero-amplitude rectangular waveform executes only its upper level; conservative undetermined (LH-R11 section 8.2).",
   [dict(RECT2, parameters=dict(RECT2["parameters"], number_of_cycles=0.25))], pcs(UN, UN, UN))
qn("REG-N48", ["LH-R18"], "An increasing staircase as a fractional portion of a repeated sequence: 0.75 of a repetition of levels 1, 2, 3, 2 kN executes 1, 2, 3 kN; periodic consistent with the prescription, stepwise consistent."
   + REVISED + "fewer than two prescribed repetitions establish no cyclic prescription; the complete monotonic scalar history is cyclic contradicted (LH-R18.12, LH-R18.13, LH-R18.24).",
   [seq(0, [cst(0, 1, 1), cst(1, 2, 2), cst(2, 3, 3), cst(3, 4, 2)], period=4, number_of_cycles=0.75)], pcs(CO, CN, CO))
qn("REG-N49", [], "Constant-with-initial-ramp parametrization with a zero ramp rate and positive ramp duration: definitively constant; every qualifier contradicted.",
   [{"type": "constant_with_initial_ramp", "begin_time": 0, "end_time": 10, "parameters": {"initial_value": 2, "ramp_rate": 0, "ramp_duration": 1}}], pcs(CN, CN, CN))

# P. LH-T08.3a cross-feature verification matrix.
qn("REG-P01", ["LH-R08", "LH-R02"], "Signed derived-control transformation: a sinusoidal nominal flexural stress target with a negative flexural conversion coefficient; the external force is a scaled periodic law (periodic and cyclic consistent; stepwise contradicted).",
   [sin_st(0, None, 0, 2)], pcs(CO, CO, CN),
   control={"mode": "derived", "target_quantity": "nominal_flexural_stress", "transformation": "nominal_flexural_stress_to_force", "reference_parameters": {"flexural_conversion_coefficient": {"value": -6667, "unit": "mm2"}}})
qn("REG-P02", ["LH-R08"], "Feedback target with constant value: the external evolution is not established, so the constant target does not contradict periodic, cyclic or stepwise (LH-R11.34).", [cst(0, 10, 0.2, control=CMOD)], pcs(UN, UN, UN))
qn("REG-P03", ["LH-R08", "LH-R18"], "Periodic and monotonic qualifiers together on a quarter-cycle sinusoid: both consistent." + REVISED + "cyclic contradicted, as in REG-N03 (LH-R18.24).", [sin_st(0, None, 0, 0.25)], {"periodic": CO, "cyclic": CN, "monotonic": CO})
qn("REG-P04", ["LH-R08", "LH-R18"], "Cyclic and monotonic qualifiers on a complete cycle: monotonic contradicted." + REVISED + "cyclic undetermined, as in REG-N02 (LH-R18.4).", [sin_st(0, None, 0, 1)], {"cyclic": UN, "monotonic": CN}, extra_errors=["qualifier_monotonic_violated"])
qn("REG-P05", ["LH-R09", "LH-R04"], "Large repetition count with a fractional terminal boundary: one million and a half repetitions of levels 10 N and 20 N; terminal value 10 N (constituent A of the final executed repetition); periodic, cyclic and stepwise consistent.",
   [seq(0, [L_A, L_B], period=4, number_of_cycles=1000000.5)], pcs(CO, CO, CO),
   evaluations=[at(4000002, 10, governing=[0, 0]), at(4000000, 10, governing=[0, 0]), at(3999999, 20, governing=[0, 1]), at(4000001, 10)], **N_REC)
qn("REG-P06", ["LH-R09", "LH-R10"], "Terminal ownership and stepwise: a fractional repetition ending at the terminal point constituent (A 10 N, point 30 N at 2 s, B 20 N; 0.5 repetitions): the point governs the terminal time but is not a level, so the single executed level 10 N establishes no change between levels (stepwise undetermined).",
   [seq(0, [L_A, pt(2, 30), L_B], period=4, number_of_cycles=0.5)], {"stepwise": UN}, evaluations=[at(2, 30, governing=[0, 1]), at(1, 10, governing=[0, 0])], **N_REC)
qn("REG-P07", ["LH-R10", "LH-R03"], "Unknown interpolation with a point observation: periodic, cyclic and stepwise undetermined; no qualifier is assigned.",
   [{"type": "tabulated", "parameters": {"values": [[0, 0], [1, 1]]}}, pt(2, 3)], pcs(UN, UN, UN))
qn("REG-P08", ["LH-R09", "LH-R08"], "Effective control at a fractional terminal boundary and qualifier evidence: CMOD feedback constituent A then direct constituent B, 1.5 repetitions: the external evolution is not established over the cycle; undetermined.",
   [seq(0, [cst(0, 2, 0.2, control=CMOD), cst(2, 4, 20, control={"mode": "direct"})], period=4, number_of_cycles=1.5)], pcs(UN, UN, UN), **N_REC)

# ----------------------------------------------------------------------------- LH-T08.7 mandatory configurations
# The 76 mandatory regression configurations of the approved corrective decisions LH-R12 to LH-R16
# (workstreams/01-10-loading-histories/LH-R12-R16_Approved_Corrective_Decisions.md). Each configuration identifier appears once;
# a configuration holds one or more synthetic records with expected outcomes, evaluations and governing stages, and, for LH-R16,
# expected results of the analytical equivalence comparison. Expected values are calculated here from the closed-form definitions.
Q = []


def cfg(cid, description, cases=(), equivalence=(), traces=()):
    decision = "LH-" + cid.split("-")[0]
    Q.append({"id": "LH-" + cid, "decision": decision, "traces": sorted({decision, *traces}), "synthetic": True, "description": description,
              "cases": list(cases), "equivalence": list(equivalence)})


def case(stages, valid=True, errors=(), warnings=(), qualifier=None, evaluations=(), **kw):
    item = {"record": hrec(temporal_evolution=stages, **kw),
            "expected": {"valid": valid, "error_codes": sorted(set(errors)), "warning_codes": sorted(set(warnings))}, "evaluations": list(evaluations)}
    if qualifier is not None:
        item["record"]["qualifiers"] = sorted(qualifier)
        item["expected"]["qualifier_classification"] = qualifier
        qerr = {QCODE.get(k) or {"monotonic": "qualifier_monotonic_violated", "nonmonotonic": "qualifier_nonmonotonic_violated", "constant": "qualifier_constant_violated"}[k]
                for k, v in qualifier.items() if v == CN}
        item["expected"]["error_codes"] = sorted(set(errors) | qerr)
        item["expected"]["valid"] = valid and not item["expected"]["error_codes"]
    return item


def eqv(a, b, expected, a_stage=0, b_stage=0, **kw):
    """Analytical equivalence (LH-R16) of stage a_stage of record a and stage b_stage of record b."""
    return {"a": hrec(temporal_evolution=a, **kw), "b": hrec(temporal_evolution=b, **kw), "a_stage": a_stage, "b_stage": b_stage, "expected": expected}


DUP = "stage_point_domain_duplicate"


def sq(begin, constituents, T, N, **kw):
    st_ = seq(begin, constituents, period=T, number_of_cycles=N)
    st_.update(kw)
    return st_


# LH-R12: cross-hierarchy point-domain uniqueness (F28).
cfg("R12-A", "Executed terminal point constituent (5 kN at the closed reference end of the final repetition, 3 s) followed by a coincident top-level point (7 kN at 3 s): structural chronology error; no value is selected at 3 s.",
    [case([sq(0, [cst(0, 1, 1), pt(1, 5)], 1, 3), pt(3, 7)], valid=False, errors=[DUP], evaluations=[at(3, None, governing=None), at(2.5, 1, governing=[0, 0])])])
cfg("R12-B", "Top-level point (7 kN at 0 s) followed by a repeated sequence whose executed initial point constituent (5 kN) lies at 0 s: structural chronology error.",
    [case([pt(0, 7), sq(0, [pt(0, 5), cst(0, 1, 1)], 1, 3)], valid=False, errors=[DUP], evaluations=[at(0, None, governing=None), at(0.5, 1, governing=[1, 1])])])
cfg("R12-C", "Executed terminal point of one repeated sequence (end 2 s) and executed initial point of the next (begin 2 s): structural chronology error.",
    [case([sq(0, [cst(0, 1, 1), pt(1, 5)], 1, 2), sq(2, [pt(2, 6), cst(2, 3, 1)], 1, 2)], valid=False, errors=[DUP], evaluations=[at(2, None, governing=None)])])
cfg("R12-D", "Inadmissible coincident points with identical values (5 kN): structural chronology error, independently of the values (LH-R12.7).",
    [case([sq(0, [cst(0, 1, 1), pt(1, 5)], 1, 2), pt(2, 5)], valid=False, errors=[DUP], evaluations=[at(2, None, governing=None)])])
cfg("R12-E", "Inadmissible coincident points with different effective control configurations (direct force constituent, CMOD feedback top-level point): structural chronology error.",
    [case([sq(0, [cst(0, 1, 1), pt(1, 5)], 1, 2), pt(2, 0.2, control=CMOD)], valid=False, errors=[DUP], evaluations=[at(2, None, governing=None)])])
cfg("R12-F", "Coincidence produced solely by translating successive repetitions of one reference sequence (points at the reference beginning, 4 kN, and end, 6 kN): admissible under LH-R10; internally the incoming repetition governs, where the initial point does not override the incoming interval (LH-R10.11), and the final executed point governs the terminal coordinate.",
    [case([sq(0, [pt(0, 4), cst(0, 1, 1), pt(1, 6)], 1, 3)], evaluations=[at(1, 1, governing=[0, 1]), at(3, 6, governing=[0, 2]), at(1, 1, side="left")])], traces=["LH-R10"])
cfg("R12-G", "Top-level point at the terminal coordinate of a repeated sequence without an executed point constituent there: admissible; the point governs its coordinate.",
    [case([sq(0, [cst(0, 1, 1)], 1, 3), pt(3, 7)], evaluations=[at(3, 7, governing=[1, None]), at(3, 1, side="left")])])
cfg("R12-H", "Coincidence with an unexecuted point constituent: the initial point of a fourth repetition is not executed at the terminal coordinate (LH-R09.5), and a point beyond a fractional final repetition is not executed (LH-R09.4); no duplicate-point error.",
    [case([sq(0, [pt(0, 5), cst(0, 1, 1)], 1, 3), pt(3, 7)], evaluations=[at(3, 7, governing=[1, None])]),
     case([sq(0, [cst(0, 0.5, 1), pt(0.75, 5), cst(0.75, 1, 2)], 1, 2.5), cst(2.5, 2.75, 3), pt(2.75, 7)], evaluations=[at(2.75, 7, governing=[2, None])])])
cfg("R12-I", "Potential coincidence that depends on an unresolved redundant duration (number of cycles 3 at period 1 s and an explicit end of 3.5 s): undetermined; no definitive duplicate-point error (LH-R12.16).",
    [case([sq(0, [cst(0, 1, 1), pt(1, 5)], 1, 3, end_time=3.5), pt(3, 7)], warnings=["sequence_duration_inconsistent"])])
cfg("R12-J", "Simultaneous points in independent Loading Histories (two records each with a point at 2 s): admissible (LH-R12.14).",
    [case([cst(0, 2, 1), pt(2, 5)]), case([pt(2, 5), cst(2, 3, 1)], loading_id="LDG0202")])
cfg("R12-K", "Equivalent compact and expanded inadmissible configurations (a two-repetition sequence with a terminal point constituent followed by a coincident point, and its explicit expansion): consistent structural rejection.",
    [case([sq(0, [cst(0, 1, 1), pt(1, 5)], 1, 2), pt(2, 7)], valid=False, errors=[DUP], evaluations=[at(2, None, governing=None)]),
     case([cst(0, 1, 1), pt(1, 5), cst(1, 2, 1), pt(2, 5), pt(2, 7)], valid=False, errors=[DUP], evaluations=[at(2, None, governing=None)])])
cfg("R12-L", "10^12 repetitions with a terminal point constituent and a coincident top-level point at 10^12 s: structural chronology error identified in closed form, without expanding the repetitions (LH-R12.19).",
    [case([sq(0, [cst(0, 1, 1), pt(1, 5)], 1, 1e12), pt(1e12, 7)], valid=False, errors=[DUP], evaluations=[at(1e12, None, governing=None)])])

# LH-R13: cyclicity (LH-II27).
RAMP = lin_st(0, 1, 0, 1)
cfg("R13-A", "Complete single ascending ramp: cyclic contradicted.", [case([lin_st(0, 10, 0, 1)], qualifier={"cyclic": CN})])
cfg("R13-B", "The same ramp as a repeated sequence executed once: a repetition count of one is insufficient (LH-R13.10); cyclic contradicted.",
    [case([sq(0, [RAMP], 1, 1)], qualifier={"cyclic": CN})])
cfg("R13-C", "Multiple ascending ramps with established downward resets (sawtooth, compact and direct): cyclic consistent (LH-R13.11).",
    [case([sq(0, [RAMP], 1, 3)], qualifier={"cyclic": CO}), case([lin_st(0, 1, 0, 1), lin_st(1, 2, 0, 1), lin_st(2, 3, 0, 1)], qualifier={"cyclic": CO})])
cfg("R13-D", "Multiple ascending increments without reversal (a staircase, and ramps with holds): cyclic contradicted (LH-R13.12).",
    [case([cst(0, 1, 1), cst(1, 2, 2), cst(2, 3, 3)], qualifier={"cyclic": CN}), case([lin_st(0, 1, 0, 1), cst(1, 2, 1), lin_st(2, 3, 1, 1), cst(3, 4, 2)], qualifier={"cyclic": CN})])
# R13-E, R13-H, R13-K and R16-P: expectations revised under LH-T08.10 (LH-R18, Option B2, superseding LH-R13.4 and the LH-R13.15,
# LH-R13.16 reading of a single or partial excursion; LH-II42). The original records are kept with revised expectations; R13-H and
# R13-K gain a case whose premise holds under LH-R18. See the LH-T08.10 changed-expectation register.
cfg("R13-E", "One complete triangular cycle." + REVISED + "cyclic undetermined (LH-R13.4 superseded by LH-R18.4, LH-R18.11, LH-R18.13; R18-A).", [case([TRI], qualifier={"cyclic": UN})], traces=["LH-R18"])
cfg("R13-F", "Increasing cycle amplitudes (sinusoidal blocks of 1 and 2 kN): cyclic consistent (LH-R13.3).", [case([sinA(0, 2, 1), sinA(2, 4, 2)], qualifier={"cyclic": CO})])
cfg("R13-G", "Changing cycle mean (midpoints 0 and 5 kN): cyclic consistent.", [case([sinA(0, 2, 1), sinA(2, 4, 1, qm=5)], qualifier={"cyclic": CO})])
cfg("R13-H", "Partial execution of a prescribed law (0.4 of a triangular cycle, and 0.75 of a repeated 1, 2, 3, 2 kN sequence)." + REVISED + "neither prescribes two cycles, so neither is an established cyclic prescription; each complete monotonic scalar history is cyclic contradicted (LH-R18.11 to LH-R18.14, LH-R18.24). Added case: partial (event-terminated) execution of an explicitly established cyclic prescription, a triangular law of 5 cycles terminated by specimen failure, is cyclic consistent (LH-R18.5, LH-R18.17).",
    [case([dict(TRI, parameters=dict(TRI["parameters"], number_of_cycles=0.4))], qualifier={"cyclic": CN}),
     case([sq(0, [cst(0, 1, 1), cst(1, 2, 2), cst(2, 3, 3), cst(3, 4, 2)], 4, 0.75)], qualifier={"cyclic": CN}),
     case([dict(TRI, parameters=dict(TRI["parameters"], number_of_cycles=5), termination_criteria=FAIL)], qualifier={"cyclic": CO})], traces=["LH-R18"])
cfg("R13-I", "Isolated ascending segment with unknown continuation (a ramp followed by a stage whose value is not established, or by a CMOD feedback stage whose external evolution is not established): cyclic undetermined (LH-R13.17, LH-R13.20).",
    [case([lin_st(0, 1, 0, 1), cst(1, 2, None)], qualifier={"cyclic": UN}), case([lin_st(0, 1, 0, 1), lin_st(1, 2, 0.1, 0.1, control=CMOD)], qualifier={"cyclic": UN})])
cfg("R13-J", "Repeated unidirectional segments separated by undocumented intervals (a 1 s ramp repeated every 2 s, and REG-N22): no reset is assumed; cyclic undetermined (LH-R13.19).",
    [case([sq(0, [RAMP], 2, 3)], qualifier={"cyclic": UN}), case([sq(0, [cst(0, 1, 1), cst(2, 3, 2)], 4, 2)], qualifier={"cyclic": UN})])
cfg("R13-K", "Discontinuous reset within a recurring prescription (levels 0 and 5 kN for 1.5 repetitions; ramp-hold repeated twice)." + REVISED + "each executes a single loading-unloading excursion (0, 5, 0 kN; and 0 to 1 kN, reset, 0 to 1 kN) and its reference cycle contains no reversal, so cyclic is undetermined (LH-R18.4, LH-R18.12, LH-R18.26). Added case: discontinuous resets establishing two excursions (levels 0 and 5 kN for 2.5 repetitions: 0, 5, 0, 5, 0 kN) are cyclic consistent (LH-R18.6, LH-R13.8).",
    [case([sq(0, [cst(0, 1, 0), cst(1, 2, 5)], 2, 1.5)], qualifier={"cyclic": UN}), case([sq(0, [RAMP, cst(1, 2, 1)], 2, 2)], qualifier={"cyclic": UN}),
     case([sq(0, [cst(0, 1, 0), cst(1, 2, 5)], 2, 2.5)], qualifier={"cyclic": CO})], traces=["LH-R18"])
cfg("R13-L", "Complete constant history: cyclic contradicted.", [case([cst(0, 10, 3)], qualifier={"cyclic": CN})])
cfg("R13-M", "Equivalent direct and repeated representations give the same classification: a three-repetition sawtooth (consistent) and a single ramp (contradicted), each compact and direct.",
    [case([sq(0, [RAMP], 1, 3)], qualifier={"cyclic": CO}), case([lin_st(0, 1, 0, 1), lin_st(1, 2, 0, 1), lin_st(2, 3, 0, 1)], qualifier={"cyclic": CO}),
     case([sq(0, [RAMP], 1, 1)], qualifier={"cyclic": CN}), case([RAMP], qualifier={"cyclic": CN})])
STRESS = {"mode": "derived", "target_quantity": "nominal_stress", "target_unit": "MPa", "target_value_type": "scalar", "transformation": "nominal_stress_to_force",
          "reference_parameters": {"reference_area": {"value": 7854, "unit": "mm2"}}}
cfg("R13-N", "Reversal solely between incomparable control targets (direct force rising, then a nominal-stress target falling, whose force values are not established): cyclic undetermined (LH-R13.22).",
    [case([lin_st(0, 1, 0, 1), lin_st(1, 2, 0.5, -0.5, control=STRESS)], qualifier={"cyclic": UN})])
cfg("R13-O", "Single unidirectional vector increment without established cyclic vector prescription: cyclic undetermined (LH-R13.23).",
    [case([{"type": "linear", "begin_time": 0, "end_time": 1, "parameters": {"initial_value": [0, 0, 0], "rate": [1, 0, 0]}}], qualifier={"cyclic": UN}, value_type="vector")])

# LH-R14: global periodicity (LH-II30).
SIN = {"type": "sinusoidal", "begin_time": 10, "parameters": {"minimum_value": 1, "maximum_value": 3, "period": 2, "phase": 0, "number_of_cycles": 5}}
cfg("R14-A", "Consecutive identical sinusoidal laws with compatible phase: periodic consistent.", [case([sinA(0, 2, 1), sinA(2, 4, 1)], qualifier={"periodic": CO})])
cfg("R14-B", "Different amplitudes (1 and 2 kN) without enclosing pattern: periodic undetermined.", [case([sinA(0, 2, 1), sinA(2, 4, 2)], qualifier={"periodic": UN})])
cfg("R14-C", "Different frequencies (periods 1 and 0.5 s) without enclosing pattern: periodic undetermined.", [case([sinA(0, 2, 1), sinA(2, 4, 1, T=0.5)], qualifier={"periodic": UN})])
cfg("R14-D", "Different means (0 and 5 kN) without enclosing pattern: periodic undetermined.", [case([sinA(0, 2, 1), sinA(2, 4, 1, qm=5)], qualifier={"periodic": UN})])
cfg("R14-E", "Repeated A-B reference sequence with different amplitudes: periodic consistent (LH-R14.8, LH-R14.9).",
    [case([sq(0, [sinA(0, 1, 1), sinA(1, 2, 2)], 2, 3)], qualifier={"periodic": CO})])
cfg("R14-F", "Repeated A-B reference sequence with different frequencies: periodic consistent.", [case([sq(0, [sinA(0, 1, 1), sinA(1, 2, 1, T=0.5)], 2, 3)], qualifier={"periodic": CO})])
cfg("R14-G", "Repeated reference containing a periodic and a constant block: periodic consistent (LH-R14.6).", [case([sq(0, [sinA(0, 1, 1), cst(1, 2, 0)], 2, 3)], qualifier={"periodic": CO})])
cfg("R14-H", "Explicitly nonrepeating increasing amplitude (blocks of 1, 2 and 3 kN, two cycles each): periodic contradicted (LH-R14.18).",
    [case([sinA(0, 2, 1), sinA(2, 4, 2), sinA(4, 6, 3)], qualifier={"periodic": CN})])
cfg("R14-I", "Established violation of the governing periodic prescription: the identical sinusoidal law resumed with a half-cycle phase discontinuity (phase pi) after two complete cycles: periodic contradicted (LH-R14.19).",
    [case([sinA(0, 2, 1), sinA(2, 4, 1, phase=math.pi)], qualifier={"periodic": CN})])
cfg("R14-J", "Distinct periodic blocks separated by an undocumented interval, with no enclosing evidence: periodic undetermined (LH-R14.23).", [case([sinA(0, 2, 1), sinA(3, 5, 2)], qualifier={"periodic": UN})])
TRI1 = {"type": "triangular", "begin_time": 0, "end_time": 2, "parameters": {"minimum_value": -1, "maximum_value": 1, "period": 1, "rise_fraction": 0.5, "phase": 0}}
TRAP0 = {"type": "trapezoidal", "begin_time": 2, "end_time": 4, "parameters": {"minimum_value": -1, "maximum_value": 1, "rise_duration": 0.5, "upper_dwell_duration": 0, "fall_duration": 0.5, "lower_dwell_duration": 0, "phase": 0}}


def placed(stage, b, e, **params):
    out = copy.deepcopy(stage)
    out["begin_time"], out["end_time"] = b, e
    out["parameters"].update(params)
    return out


cfg("R14-K", "Equivalent different parametrizations (a triangular block followed by the equivalent zero-dwell trapezoidal block, compatible placement): periodic consistent (LH-R14.11).",
    [case([TRI1, TRAP0], qualifier={"periodic": CO})], traces=["LH-R16"])
cfg("R14-L", "Complete constant history: periodic contradicted (LH-R14.20).", [case([cst(0, 10, 3)], qualifier={"periodic": CN})])
cfg("R14-M", "Fractional nonconstant established law (0.4 of a triangular cycle): periodic consistent; a degenerate quarter cycle of a rectangular waveform executing one level remains undetermined (LH-R11 section 8.2).",
    [case([dict(TRI, parameters=dict(TRI["parameters"], number_of_cycles=0.4))], qualifier={"periodic": CO}),
     case([dict(RECT2, parameters=dict(RECT2["parameters"], number_of_cycles=0.25))], qualifier={"periodic": UN})])
cfg("R14-N", "Finite record without evidence of periodic extension (a constant stage followed by a sinusoid; a finite up-down record without periodic prescription): periodic undetermined (LH-R14.13).",
    [case([cst(0, 10, 1), SIN], qualifier={"periodic": UN}), case([lin_st(0, 1, 0, 1), lin_st(1, 2, 1, -1)], qualifier={"periodic": UN})])
cfg("R14-O", "Unresolved period and frequency discrepancy: a warning, no reconstruction; periodic undetermined (LH-R14.24).",
    [case([{"type": "sinusoidal", "begin_time": 0, "parameters": {"minimum_value": 0, "maximum_value": 2, "period": 1, "frequency": 2, "phase": 0, "number_of_cycles": 2}}],
          qualifier={"periodic": UN}, warnings=["periodic_relation_inconsistent"])])


# LH-R15: terminal-coordinate tolerance (F24). Expected terminal coordinates are the floating-point results of the reported
# parameters, computed here; the constituent values distinguish terminal ownership from an additional repetition.
def lh(c0_end, T):
    """Reference sequence: 0 -> 2 c0_end kN ramp on [0, c0_end), then 5 kN up to T."""
    return [lin_st(0, c0_end, 0, 2), cst(c0_end, T, 5)]


E_A = 0.7 * 3
E_B = 0.1 * 3
assert E_A != 2.1 and E_B != 0.3, "the reference coordinates are expected to differ from the decimal terminal coordinates"
cfg("R15-A", f"Period 0.7 s, 3 repetitions: derived end {E_A!r} s; the queries 2.1 s and {E_A!r} s are terminal-equivalent and give the terminal value of the final executed constituent (5 kN), not the first constituent of an additional repetition (0 kN).",
    [case([sq(0, lh(0.35, 0.7), 0.7, 3)], evaluations=[at(2.1, 5, governing=[0, 1]), at(E_A, 5, governing=[0, 1]), at(2.1, 5, side="left"), at(1.4, 0, governing=[0, 0])])])
cfg("R15-B", f"Period 0.1 s, 3 repetitions: derived end {E_B!r} s; a query at 0.3 s does not activate a fourth repetition.",
    [case([sq(0, lh(0.05, 0.1), 0.1, 3)], evaluations=[at(0.3, 5, governing=[0, 1]), at(E_B, 5, governing=[0, 1])])])
D_C = (0.3 - 0) / 0.1
assert D_C != 3
cfg("R15-C", f"Rate-derived terminal coordinate: linear 0 -> 0.3 kN at 0.1 kN/s, derived end {D_C!r} s; the query 3 s has terminal ownership (0.3 kN), and the following stage beginning at 3 s governs its boundary.",
    [case([{"type": "linear", "begin_time": 0, "parameters": {"initial_value": 0, "final_value": 0.3, "rate": 0.1}}], evaluations=[at(3, 0.3, governing=[0, None]), at(D_C, 0.3, governing=[0, None])]),
     case([{"type": "linear", "begin_time": 0, "parameters": {"initial_value": 0, "final_value": 0.3, "rate": 0.1}}, cst(3, 4, 8)], evaluations=[at(3, 8, governing=[1, None]), at(3, 0.3, side="left")])])
E_D = 0.7 * 2.5
cfg("R15-D", f"Fractional execution ending at a constituent boundary (period 0.7 s, 2.5 repetitions, end {E_D!r} s): the final executed constituent (the ramp, 0.7 kN at its end) governs; the constituent beginning at the truncation is not activated.",
    [case([sq(0, lh(0.35, 0.7), 0.7, 2.5)], evaluations=[at(E_D, 2 * 0.35, governing=[0, 0]), at(1.75, 2 * 0.35, governing=[0, 0])])])
E_E = 0.7 * 2.25
cfg("R15-E", f"Fractional execution ending inside a constituent (period 0.7 s, 2.25 repetitions, end {E_E!r} s): the ramp governs with its value at the executed fraction (0.35 kN).",
    [case([sq(0, lh(0.35, 0.7), 0.7, 2.25)], evaluations=[at(E_E, 2 * (E_E - 1.4), governing=[0, 0]), at(1.575, 2 * (1.575 - 1.4), governing=[0, 0])])])
cfg("R15-F", "Definitively outside the domain: queries 1e-6 s beyond the terminal coordinate and before the beginning are unspecified (no extrapolation).",
    [case([sq(0, lh(0.35, 0.7), 0.7, 3)], evaluations=[at(2.1 + 1e-6, None, governing=None), at(-1e-6, None, governing=None), at(2.1 + 1e-6, None, side="left")])])
cfg("R15-G", "Rounded internal repetition boundary (period 0.1 s, 5 repetitions): at 0.3 s and 0.30000000000000004 s the incoming repetition governs (0 kN); the left limit belongs to the outgoing repetition (5 kN).",
    [case([sq(0, lh(0.05, 0.1), 0.1, 5)], evaluations=[at(0.3, 0, governing=[0, 0]), at(E_B, 0, governing=[0, 0]), at(0.3, 5, side="left")])])
K_H = next(k for k in range(1, 200) if (k * 0.7 + 0.35) - math.floor((k * 0.7 + 0.35) / 0.7) * 0.7 < 0.35)
T_H = K_H * 0.7 + 0.35
cfg("R15-H", f"Rounded internal constituent boundary: the query {T_H!r} s (repetition {K_H}, constituent boundary at 0.35 s of the reference) reduces below 0.35 s in floating point; the incoming constituent governs (5 kN), and the left limit is the outgoing ramp (0.7 kN).",
    [case([sq(0, lh(0.35, 0.7), 0.7, K_H + 2)], evaluations=[at(T_H, 5, governing=[0, 1]), at(0.35, 5, governing=[0, 1]), at(T_H, 0.7, side="left")])])
E_I = 1.3 + 0.7 * 3
cfg("R15-I", f"Nonzero starting coordinate (begin 1.3 s, period 0.7 s, 3 repetitions, end {E_I!r} s): the query 3.4 s has terminal ownership.",
    [case([sq(1.3, [lin_st(1.3, 1.65, 0, 2), cst(1.65, 2.0, 5)], 0.7, 3)], evaluations=[at(3.4, 5, governing=[0, 1]), at(E_I, 5, governing=[0, 1])])])
B_J = 2.0 ** 40
cfg("R15-J", "Large absolute start (2^40 s) with 0.0625 s constituents (period 0.125 s, 3 repetitions): constituent and repetition boundaries remain distinct; a query one representable step (2^-12 s) before a boundary is not merged with it.",
    [case([sq(B_J, [cst(B_J, B_J + 0.0625, 1), cst(B_J + 0.0625, B_J + 0.125, 5)], 0.125, 3)],
          evaluations=[at(B_J + 0.0625, 5, governing=[0, 1]), at(B_J + 0.0625 - 2.0 ** -12, 1, governing=[0, 0]), at(B_J + 0.125, 1, governing=[0, 0]),
                       at(B_J + 0.375, 5, governing=[0, 1]), at(B_J + 0.375 - 2.0 ** -12, 5, governing=[0, 1])])])
cfg("R15-K", "10^12 repetitions (period 1 s; ramp 5 -> 6 kN on the second half): local phase and terminal ownership are preserved at 10^12 s; a query 2^-10 s before the end is not merged with the terminal coordinate.",
    [case([sq(0, [cst(0, 0.5, 1), lin_st(0.5, 1, 5, 2)], 1, 1e12)],
          evaluations=[at(1e12, 6, governing=[0, 1]), at(1e12 - 0.25, 5.5, governing=[0, 1]), at(1e12 - 0.75, 1, governing=[0, 0]), at(1e12 - 2.0 ** -10, 6 - 2.0 ** -9, governing=[0, 1])])])
cfg("R15-L", "Explicit terminal point constituent at the closed reference end (9 kN at 0.7 s, period 0.7 s, 3 repetitions): it governs the terminal coordinate 2.1 s (LH-R09.8) and is excluded internally (LH-R10.15); a coincident top-level point at 2.1 s is a duplicate-point error (LH-R12).",
    [case([sq(0, [cst(0, 0.35, 1), cst(0.35, 0.7, 2), pt(0.7, 9)], 0.7, 3)], evaluations=[at(2.1, 9, governing=[0, 2]), at(E_A, 9, governing=[0, 2]), at(0.7, 1, governing=[0, 0])]),
     case([sq(0, [cst(0, 0.35, 1), cst(0.35, 0.7, 2), pt(0.7, 9)], 0.7, 3), pt(2.1, 7)], valid=False, errors=[DUP], evaluations=[at(2.1, None, governing=None)])],
    traces=["LH-R09", "LH-R10", "LH-R12"])
cfg("R15-M", "Terminal coordinate in an undocumented interval of the reference sequence (1 kN on [0, 0.35] of each 0.7 s repetition): unspecified at 2.1 s and at the reference coordinate; the constituent end followed by the undocumented interval keeps its own terminal value (LH-R05).",
    [case([sq(0, [cst(0, 0.35, 1)], 0.7, 3)], evaluations=[at(2.1, None), at(E_A, None), at(1.9, None), at(1.75, 1, governing=[0, 0])])])
cfg("R15-N", "Subsequent top-level stage beginning at the explicit decimal coordinate 2.1 s after a sequence with derived end 2.0999999999999996 s: the incoming stage governs both equivalent coordinates (8 kN); the left limit is the terminal value of the sequence.",
    [case([sq(0, lh(0.35, 0.7), 0.7, 3), cst(2.1, 3, 8)], evaluations=[at(2.1, 8, governing=[1, None]), at(E_A, 8, governing=[1, None]), at(2.1, 5, side="left")])])
cfg("R15-O", "Unresolved redundant period and duration (period 0.7 s, 3 repetitions, explicit end 2.2 s): a warning and no reconciliation; no value is selected near either candidate terminal coordinate.",
    [case([sq(0, lh(0.35, 0.7), 0.7, 3, end_time=2.2)], warnings=["sequence_duration_inconsistent"], evaluations=[at(2.1, None), at(2.2, None)])])
cfg("R15-P", "Event-dependent sequence (specimen failure): the actual end is unknown; no assembled value at 2.1 s (LH-R07a).",
    [case([sq(0, lh(0.35, 0.7), 0.7, 3, termination_criteria=FAIL)], evaluations=[at(2.1, None, governing=None), at(E_A, None, governing=None)])])
cfg("R15-Q", "Evaluator, sampler, qualifier verification and Browser treat derived (2.0999999999999996 s) and explicit (2.1 s) terminal coordinates consistently: the same terminal value and the same classifications.",
    [case([sq(0, lh(0.35, 0.7), 0.7, 3)], qualifier={"periodic": CO, "cyclic": CO, "stepwise": CN}, evaluations=[at(2.1, 5, governing=[0, 1])]),
     case([sq(0, lh(0.35, 0.7), 0.7, 3, end_time=2.1)], qualifier={"periodic": CO, "cyclic": CO, "stepwise": CN}, evaluations=[at(2.1, 5, governing=[0, 1]), at(E_A, 5, governing=[0, 1])])])

# LH-R16: mathematical equivalence (F26).
TRI_A = placed(TRI1, 0, 2)
TRAP_A = placed(TRAP0, 0, 2)
TRAP_DWELL = placed(TRAP0, 0, 2, rise_duration=0.25, upper_dwell_duration=0.25, fall_duration=0.25, lower_dwell_duration=0.25)
SINE = {"type": "sinusoidal", "begin_time": 0, "end_time": 2, "parameters": {"minimum_value": -1, "maximum_value": 1, "period": 1, "phase": 0}}
cfg("R16-A", "Identical triangular and zero-dwell trapezoidal laws (range -1 to 1 kN, period 1 s, two cycles): equivalence established; the values coincide.",
    [case([TRI_A], evaluations=[at(0.25, 0), at(0.5, 1), at(1.75, 0), at(2, -1)]), case([TRAP_A], evaluations=[at(0.25, 0), at(0.5, 1), at(1.75, 0), at(2, -1)])],
    [eqv([TRI_A], [TRAP_A], "equivalent")])
cfg("R16-B", "Successive equivalent triangular and trapezoidal stages with compatible phases: periodic consistent.",
    [case([TRI1, TRAP0], qualifier={"periodic": CO, "cyclic": CO, "stepwise": CN})], [eqv([TRI1, TRAP0], [placed(TRAP0, 0, 2), placed(TRI1, 2, 4)], "equivalent", a_stage=1, b_stage=1)])
cfg("R16-C", "Reverse ordering of R16-B (trapezoidal, then triangular): identical classification.",
    [case([placed(TRAP0, 0, 2), placed(TRI1, 2, 4)], qualifier={"periodic": CO, "cyclic": CO, "stepwise": CN})])
cfg("R16-D", "Triangular and trapezoidal laws with different positive dwell durations: not equivalent.",
    [], [eqv([TRI_A], [TRAP_DWELL], "not_equivalent"),
         eqv([placed(TRAP0, 0, 2, rise_duration=0.3, upper_dwell_duration=0.1, fall_duration=0.3, lower_dwell_duration=0.3)],
             [placed(TRAP0, 0, 2, rise_duration=0.3, upper_dwell_duration=0.2, fall_duration=0.3, lower_dwell_duration=0.2)], "not_equivalent")])
cfg("R16-E", "Distinct triangular and positive-dwell trapezoidal blocks without an established enclosing pattern: periodic undetermined (LH-R14).",
    [case([TRI1, placed(TRAP_DWELL, 2, 4)], qualifier={"periodic": UN})])
cfg("R16-F", "Equivalent waveforms placed incompatibly with the explicitly prescribed common period (the zero-dwell trapezoidal block resumes with phase pi): contradiction of the governing periodic prescription.",
    [case([TRI1, placed(TRAP0, 2, 4, phase=math.pi)], qualifier={"periodic": CN})])
ZSIN = {"type": "sinusoidal", "begin_time": 0, "end_time": 2, "parameters": {"midpoint_value": 3, "amplitude": 0, "period": 1, "phase": 0}}
cfg("R16-G", "Constant 3 kN and zero-amplitude sinusoid of midpoint 3 kN: equivalent constant evolution; the complete constant history contradicts periodic.",
    [case([cst(0, 2, 3), placed(ZSIN, 2, 4)], qualifier={"periodic": CN})], [eqv([cst(0, 2, 3)], [ZSIN], "equivalent")])
cfg("R16-H", "Constant 3 kN and constant-valued linear parametrization (rate 0): equivalent evolution.", [], [eqv([cst(0, 2, 3)], [lin_st(0, 2, 3, 0)], "equivalent")])
cfg("R16-I", "Sinusoidal phase representations differing by 2 pi: equivalence established; successive blocks so represented are periodic consistent.",
    [case([sinA(0, 2, 1), sinA(2, 4, 1, phase=2 * math.pi)], qualifier={"periodic": CO})], [eqv([sinA(0, 2, 1)], [sinA(0, 2, 1, phase=2 * math.pi)], "equivalent")])
cfg("R16-J", "Sinusoidal and triangular waveforms of equal range, period and phase agree at the quarter-cycle coordinates but differ between them: equivalence not established.",
    [case([SINE], evaluations=[at(0.25, 0), at(0.5, 1), at(0.125, -math.cos(2 * math.pi * 0.125))]), case([TRI_A], evaluations=[at(0.25, 0), at(0.5, 1), at(0.125, -0.5)])],
    [eqv([SINE], [TRI_A], "not_equivalent")])
cfg("R16-K", "Equal numerical values describing incomparable effective control quantities (direct force and a CMOD feedback target): undetermined.",
    [], [eqv([lin_st(0, 2, 0, 0.1)], [lin_st(0, 2, 0, 0.1, control=CMOD)], "undetermined")])
cfg("R16-L", "Missing parameters preventing analytical comparison (a sinusoid with a period but no range): undetermined.",
    [], [eqv([{"type": "sinusoidal", "begin_time": 0, "end_time": 2, "parameters": {"period": 1}}], [SINE], "undetermined")])
SIN_BAD = {"type": "sinusoidal", "begin_time": 0, "parameters": {"minimum_value": 0, "maximum_value": 2, "period": 1, "frequency": 2, "phase": 0, "number_of_cycles": 2}}
cfg("R16-M", "Unresolved redundant numerical discrepancy (period 1 s, frequency 2 Hz): no silent reconciliation; the stage is not reconstructed and the comparison is undetermined.",
    [case([SIN_BAD], warnings=["periodic_relation_inconsistent"])],
    [eqv([SIN_BAD], [{"type": "sinusoidal", "begin_time": 0, "parameters": {"minimum_value": 0, "maximum_value": 2, "period": 1, "phase": 0, "number_of_cycles": 2}}], "undetermined")])
TAB_N = {"type": "tabulated", "parameters": {"values": [[0, 3], [1, 3], [2, 9]], "interpolation": "previous"}}
TAB_S = {"type": "tabulated", "parameters": {"values": [[0, 3], [1, 3], [2, 3]], "interpolation": "previous"}}
cfg("R16-N", "Equivalent interior evolution (3 kN on [0, 2)) with an incompatible terminal point value (9 kN at 2 s): not equivalent over the complete domain; with an equal terminal value, equivalent.",
    [case([TAB_N], evaluations=[at(1.5, 3), at(2, 9)]), case([cst(0, 2, 3)], evaluations=[at(1.5, 3), at(2, 3)])],
    [eqv([TAB_N], [cst(0, 2, 3)], "not_equivalent"), eqv([TAB_S], [cst(0, 2, 3)], "equivalent")])
RAMPHOLD = {"type": "constant_with_initial_ramp", "begin_time": 0, "end_time": 10, "parameters": {"initial_value": 0, "constant_value": 5, "ramp_rate": 1}}
TAB_RH = {"type": "tabulated", "parameters": {"values": [[0, 0], [5, 5], [10, 5]], "interpolation": "linear"}}
TAB_ST = {"type": "tabulated", "parameters": {"values": [[0, 1], [1, 3], [2, 3]], "interpolation": "previous"}}
ALLQ = lambda m, p, cy, s_: {"monotonic": m, "periodic": p, "cyclic": cy, "stepwise": s_}
cfg("R16-O", "Equivalent laws encoded with distinct piecewise representations: a ramp-and-hold stage and tabulated linear interpolation (equivalence established), and two constant levels and tabulated previous interpolation of the same levels; each pair receives identical classifications of the declared qualifiers (monotonic, periodic, cyclic and stepwise).",
    [case([RAMPHOLD], qualifier=ALLQ(CO, CN, CN, CN)), case([TAB_RH], qualifier=ALLQ(CO, CN, CN, CN)),
     case([TAB_ST], qualifier=ALLQ(CO, CN, CN, CO)), case([cst(0, 1, 1), cst(1, 2, 3)], qualifier=ALLQ(CO, CN, CN, CO))],
    [eqv([RAMPHOLD], [TAB_RH], "equivalent"), eqv([TAB_RH], [RAMPHOLD], "equivalent"), eqv([cst(0, 1, 1)], [lin_st(0, 1, 1, 0)], "equivalent")])
TRI15 = {"type": "triangular", "begin_time": 0, "parameters": {"minimum_value": -1, "maximum_value": 1, "period": 1, "rise_fraction": 0.5, "phase": 0, "number_of_cycles": 1.5}}
TRAP15 = {"type": "trapezoidal", "begin_time": 0, "parameters": {"minimum_value": -1, "maximum_value": 1, "rise_duration": 0.5, "upper_dwell_duration": 0, "fall_duration": 0.5, "lower_dwell_duration": 0, "phase": 0, "number_of_cycles": 1.5}}
cfg("R16-P", "Fractional execution (1.5 cycles) of equivalent triangular and zero-dwell trapezoidal laws: the executed domains, terminal values and classifications coincide." + REVISED + "1.5 cycles from the minimum execute a single excursion (one maximum) without an established cyclic prescription: cyclic undetermined for both (LH-R18.4, LH-R18.14).",
    [case([TRI15], qualifier={"periodic": CO, "cyclic": UN, "stepwise": CN}, evaluations=[at(1.5, 1), at(1.25, 0), at(1.5, 1, side="left")]),
     case([TRAP15], qualifier={"periodic": CO, "cyclic": UN, "stepwise": CN}, evaluations=[at(1.5, 1), at(1.25, 0), at(1.5, 1, side="left")])],
    [eqv([TRI15], [TRAP15], "equivalent")], traces=["LH-R18"])
cfg("R16-Q", "Original records before and after validation and equivalence verification: unchanged (LH-R16.7).",
    [case([TRI_A]), case([TRAP_A])], [eqv([TRI_A], [TRAP_A], "equivalent"), eqv([TAB_N], [cst(0, 2, 3)], "not_equivalent")])

REQUIRED_CONFIGURATIONS = {"R12": "ABCDEFGHIJKL", "R13": "ABCDEFGHIJKLMNO", "R14": "ABCDEFGHIJKLMNO", "R15": "ABCDEFGHIJKLMNOPQ", "R16": "ABCDEFGHIJKLMNOPQ"}
assert sorted(q["id"] for q in Q) == sorted(f"LH-{d}-{x}" for d, xs in REQUIRED_CONFIGURATIONS.items() for x in xs), "every mandatory configuration once"
assert len(Q) == 76


# ----------------------------------------------------------------------------- LH-T08.10 mandatory configurations
# The 64 mandatory regression configurations of the approved decisions LH-R17 (Option A), LH-R18 (Option B2) and LH-R19 (Option A)
# (workstreams/01-10-loading-histories/LH-R17-R19_Approved_Decisions.md). Expected results are derived here from the approved
# principles and closed-form values; temporal boundary relations near the limits of the double representation are decided by exact
# rational arithmetic on the binary64 inputs (fractions.Fraction), independently of the implementation under test:
#   |D| <= tau L: equivalent;  tau L < |D| < spacing(t): unresolved (no representable query can address the target, LH-R17.17);
#   otherwise distinct; a coordinate derived by an inexact operation carries one representation spacing of uncertainty (LH-II41).
Q10 = []
TAU_F = Fraction(1e-9)


def ulp(x):
    m, e = math.frexp(abs(x))
    return Fraction(2) ** (e - 53)


def exact_relation(query, target, L, uncertainty=Fraction(0)):
    """Relation of the binary64 query to an exactly known target (Fraction) at local scale L (LH-R17; LH-II41)."""
    d = abs(Fraction(query) - target)
    w = TAU_F * Fraction(L)
    if d == 0 and uncertainty == 0:
        return "equivalent"
    if d <= w and uncertainty <= w:
        return "equivalent"
    if d > w + uncertainty:
        return "unresolved" if d < ulp(query) else "distinct"
    return "unresolved"


def cfg10(cid, description, required, cases=(), equivalence=(), traces=(), status="verified", consumers=("validator", "evaluator"), note=None):
    decision = "LH-" + cid.split("-")[0]
    item = {"id": "LH-" + cid, "decision": decision, "traces": sorted({decision, *traces}), "synthetic": True, "description": description,
            "required_result": required, "status": status, "consumers": list(consumers), "cases": list(cases), "equivalence": list(equivalence)}
    if note:
        item["note"] = note
    Q10.append(item)


ALLC = ("validator", "evaluator", "sampler", "qualifier verification")


# LH-R17: local temporal comparison and numerical resolution (LH-F29, LH-F30; LH-F33 under LH-R09, LH-R10, LH-R12, LH-R15, LH-R17).
def r17_points(b):
    # Two point domains 1 ms apart: the first terminates the interval [b, b + 1]; an undocumented interval separates them from the
    # interval beginning at b + 1.002. Local scale of the pair: 1 s (the adjoining interval), never the absolute coordinate.
    p1, p2, c2 = b + 1, b + 1.001, b + 1.002
    assert exact_relation(p2, Fraction(p1), 1) == "distinct"
    return case([cst(b, b + 1, 1), pt(p1, 5), pt(p2, 6), cst(c2, b + 2, 3)],
                evaluations=[at(p1, 5, governing=[1, None]), at(p2, 6, governing=[2, None]), at(b + 1.0005, None, governing=None),
                             at(p1, 1, side="left"), at(c2, 3, governing=[3, None])])


cfg10("R17-A", "Distinct point domains 1 ms apart near the temporal origin (5 kN at 1 s, 6 kN at 1.001 s): admissible; each point governs its own coordinate.", "Admissible",
      [r17_points(0)], traces=["LH-R10"])
cfg10("R17-B", "R17-A translated to 10^6 s, preserving the resolvable 1 ms separation: the same classification and ownership (LH-R17.1, LH-R17.5, LH-R17.9).", "Same classification",
      [r17_points(1e6)], traces=["LH-R10"])
cfg10("R17-C", "R17-A translated to 10^9 s, preserving the resolvable separation (about 1 ms in binary64): the same classification and ownership.", "Same classification",
      [r17_points(1e9)], traces=["LH-R10"])


def r17_cross(b):
    seq_ = sq(b, [cst(b, b + 1, 1), pt(b + 1, 5)], 1, 3)
    # Executed terminal point of the final repetition: b + 2 T + (b + 1 - b), exactly b + 3.
    assert Fraction(b) + 2 + (Fraction(b + 1) - Fraction(b)) == Fraction(b + 3)
    return case([seq_, pt(b + 3, 7)], valid=False, errors=[DUP], evaluations=[at(b + 3, None, governing=None), at(b + 2.5, 1, governing=[0, 0])])


cfg10("R17-D", "Truly coincident cross-hierarchy point domains at large absolute times (executed terminal point constituent and a top-level point at 10^6 + 3 s and 10^9 + 3 s): structural chronology error; no value is selected.", "Structural error",
      [r17_cross(1e6), r17_cross(1e9)], traces=["LH-R12"])


def r17_f29(b):
    seq_ = sq(b, [cst(b, b + 0.9995, 1), pt(b + 0.9995, 2), cst(b + 0.9995, b + 1, 3)], 1, 3)
    q = b + 2.9995
    target = Fraction(b) + 2 + (Fraction(b + 0.9995) - Fraction(b))
    rel = exact_relation(q, target, 0.0005)
    expected = 3 if rel == "equivalent" else None if rel == "unresolved" else (3 if Fraction(q) > target else 1)
    ev_ = [at(b + 3, 7, governing=[1, None])] + [at(q, expected, governing=[0, 2] if expected == 3 else [0, 0] if expected == 1 else None)]
    return case([seq_, pt(b + 3, 7)], evaluations=ev_)


cfg10("R17-E", "Millisecond-separated point domains at large absolute times (the LH-F29 reproduction: a top-level point at the sequence terminal coordinate, 0.5 ms after the nearest executed point constituent, at 10^6 and 10^7 s; and two top-level points 1 ms apart at 10^9 s): no false duplicate-point error.", "No false duplicate error",
      [r17_f29(1e6), r17_f29(1e7), r17_points(1e9)], traces=["LH-R12", "LH-R10"])


def r17_computed(b):
    e1 = (b + 0.1) + 0.2
    e2 = b + 0.3
    assert exact_relation(e1, Fraction(e2), min(e1 - b, b + 1 - e2)) == "equivalent"
    return case([cst(b, e1, 1), cst(e2, b + 1, 2)],
                evaluations=[at(e2, 2, governing=[1, None]), at(e1, 2, governing=[1, None]), at(e2, 1, side="left"), at(e1, 1, side="left")])


cfg10("R17-F", "Equivalent explicit and computed boundary coordinates (an outgoing stage ending at 0.1 + 0.2 s and an incoming stage beginning at the explicit 0.3 s, also at 10^6 s): one shared boundary; the incoming stage governs both representations and the left limit is the outgoing value.", "Consistent ownership",
      [r17_computed(0), r17_computed(1e6)], traces=["LH-R15"])
G_B = 1e6
cfg10("R17-G", "Short interval (0.5 ms at 10^6 s) within a long-duration history ([0, 10^6] and [10^6 + 0.5 ms, 2 x 10^6]): the short interval is preserved and owns its domain (LH-R17.6, LH-R17.16).", "Interval preserved",
      [case([cst(0, G_B, 1), cst(G_B, G_B + 5e-4, 2), cst(G_B + 5e-4, 2e6, 3)],
            evaluations=[at(G_B + 2.5e-4, 2, governing=[1, None]), at(G_B, 2, governing=[1, None]), at(G_B, 1, side="left"),
                         at(G_B + 5e-4, 3, governing=[2, None]), at(G_B + 5e-4, 2, side="left"), at(G_B - 1e-4, 1, governing=[0, None])])])


def r17_short(b):
    seq_ = sq(b, [cst(b, b + 1e-6, 1), cst(b + 1e-6, b + 1, 2)], 1, 3)
    o = Fraction(b + 1e-6) - Fraction(b)
    q = b + 1 + 1e-6
    rel = exact_relation(q, Fraction(b) + 1 + o, 1e-6)
    right = 2 if rel == "equivalent" or (rel == "distinct" and Fraction(q) > Fraction(b) + 1 + o) else None if rel == "unresolved" else 1
    left = 1 if rel != "unresolved" else None
    return case([seq_], evaluations=[at(b + 1 + 5e-7, 1, governing=[0, 0]), at(q, right), at(q, left, side="left"), at(b + 1.5, 2, governing=[0, 1])])


cfg10("R17-H", "Short constituents (1 microsecond) within a repeated sequence of period 1 s, at the origin and at 10^6 s: the constituent boundaries of every repetition are resolved locally, never merged by the absolute time or the period.", "Local resolution preserved",
      [r17_short(0), r17_short(1e6)], traces=["LH-R15"])
I_SEQ = sq(0, [cst(0, 0.5, 1), pt(0.5, 2), cst(0.5, 1, 3)], 1, 1e9)
cfg10("R17-I", "Very large repetition count (10^9 repetitions of 1 kN, an internal 2 kN point and 3 kN, period 1 s): constituent boundaries at 10^8 + 0.5 s and the terminal coordinate 10^9 s are resolved as in the first repetition; a query 10^-7 s from the boundary is not merged with it.", "No progressive tolerance inflation",
      [case([I_SEQ], evaluations=[at(1e8 + 0.5, 3, governing=[0, 2]), at(1e8 + 0.5, 1, side="left"), at(1e8 + 0.5 + 1e-7, 3, governing=[0, 2]),
                                  at(1e8 + 0.5 - 1e-7, 1, governing=[0, 0]), at(1e9, 3, governing=[0, 2]), at(1e9 - 0.75, 1, governing=[0, 0])])],
      traces=["LH-R09", "LH-R15"])
J_B = 1e9
cfg10("R17-J", "Coincident points arising solely from successive translations of one reference sequence at 10^9 s (points at the reference beginning, 4 kN, and end, 6 kN): admissible; the incoming repetition governs internally and the final executed point governs the terminal coordinate.", "Admissible under LH-R10",
      [case([sq(J_B, [pt(J_B, 4), cst(J_B, J_B + 1, 1), pt(J_B + 1, 6)], 1, 3)],
            evaluations=[at(J_B + 1, 1, governing=[0, 1]), at(J_B + 1, 1, side="left"), at(J_B + 3, 6, governing=[0, 2]), at(J_B, 1, governing=[0, 1])])],
      traces=["LH-R10", "LH-R12"])


def r17_near(b):
    p = b + 1 + 1e-6
    assert exact_relation(p, Fraction(b + 1), 1) == "distinct"
    return case([cst(b, b + 1, 1), pt(p, 5), cst(p, b + 2, 2)],
                evaluations=[at(b + 1, 1, governing=[0, None]), at(p, 2, governing=[2, None]), at(b + 1 + 5e-7, None, governing=None), at(p, None, side="left")])


cfg10("R17-K", "A point domain 1 microsecond after an interval end, at the beginning of the next interval (at the origin and at 10^6 s): the distinct boundaries are preserved; the outgoing interval keeps its terminal value, the incoming interval governs the point coordinate (LH-R10), and the microsecond between them is undocumented.", "Approved ownership preserved",
      [r17_near(0), r17_near(1e6)], traces=["LH-R09", "LH-R10"])


def r17_frac(b):
    return case([sq(b, [cst(b, b + 0.5, 1), pt(b + 0.5, 2), cst(b + 0.5, b + 1, 3)], 1, 2.5)],
                evaluations=[at(b + 2.5, 2, governing=[0, 1]), at(b + 2.5, 1, side="left"), at(b + 1.5, 3, governing=[0, 2]), at(b + 1.5, 1, side="left")])


cfg10("R17-L", "Fractional repetition termination (2.5 repetitions of 1 kN, an internal 2 kN point at 0.5 s and 3 kN; at the origin and at 10^6 s): the point at the truncation governs the terminal coordinate (LH-R09.8); internally the incoming constituent governs and the left limit is the outgoing constituent.", "Correct terminal ownership",
      [r17_frac(0), r17_frac(1e6)], traces=["LH-R09", "LH-R10"])
M_B = 1e9
M_END = M_B + 3 * 0.1
assert Fraction(M_B) + 3 * Fraction(0.1) != Fraction(M_END), "the derived end is rounded"
M_NEXT = math.nextafter(M_END, math.inf)
assert exact_relation(M_NEXT, Fraction(M_END), min(0.1, 1), uncertainty=ulp(M_END)) == "unresolved"
M_SEQ = sq(M_B, [cst(M_B, M_B + 0.001, 1)], 0.001, 10)
M_K = next(k for k in range(1, 10) if exact_relation(M_B + k * 0.001, Fraction(M_B) + k * Fraction(0.001), min(0.001, M_B + 0.001 - M_B)) == "unresolved")
M_Q = M_B + M_K * 0.001
cfg10("R17-M", f"Numerically unresolved temporal distinctions at 10^9 s: (1) an explicit beginning one representation step after a terminal coordinate derived inexactly from 3 cycles of period 0.1 s, which binary64 cannot resolve at that magnitude: no definitive gap or transition error, and no left limit is selected there; (2) the query {M_Q!r} s, within one representation step of the internal repetition boundary of a 0.001 s period that is not representable there: the sequence governs, but no constituent and no value are selected.", "Conservative undetermined treatment",
      [case([{"type": "sinusoidal", "begin_time": M_B, "parameters": {"midpoint_value": 0, "amplitude": 1, "period": 0.1, "phase": 0, "number_of_cycles": 3}},
             cst(M_NEXT, M_NEXT + 1, 2, transition="continuous")],
            evaluations=[at(M_NEXT, 2, governing=[1, None]), at(M_NEXT, None, side="left"), at(M_B + 0.025, periodic(g_sin, 0, 1, 0.1, 0, M_B, M_B + 0.025), governing=[0, None])]),
       case([M_SEQ], evaluations=[at(M_Q, None), at(M_B + 0.0045, 1, governing=[0, 0])])], traces=["LH-R15"])
cfg10("R17-N", "Unresolved redundant temporal parameters at 10^9 s: an explicit tabulated begin_time one representation step before the first tabulated time, and a repeated sequence whose explicit end disagrees with its number of repetitions: warnings, no silent reconciliation, and no value is selected from the ambiguous domains.", "No silent reconciliation",
      [case([{"type": "tabulated", "begin_time": 1e9, "parameters": {"values": [[1e9 + 2.0 ** -23, 0], [1e9 + 1, 4]], "interpolation": "linear"}}],
            warnings=["tabulated_endpoint_inconsistent"], evaluations=[at(1e9 + 0.5, None)]),
       case([sq(1e9, [cst(1e9, 1e9 + 0.5, 1), cst(1e9 + 0.5, 1e9 + 1, 2)], 1, 3, end_time=1e9 + 3.5)], warnings=["sequence_duration_inconsistent"],
            evaluations=[at(1e9 + 3, None), at(1e9 + 3.5, None)])], traces=["LH-R03"])
NONMONO = {"nonmonotonic": CO, "periodic": CO, "cyclic": CO}
cfg10("R17-O", "Nonmonotonic history (two sinusoidal cycles of period 1 s) at 0, 10^6 and 10^9 s: nonmonotonic, periodic and cyclic consistent at every origin where the turning points are resolvable.", "Classification preserved where numerically resolvable",
      [case([sinA(b, b + 2, 1)], qualifier=NONMONO) for b in (0, 1e6, 1e9)], consumers=("qualifier verification",))
cfg10("R17-P", "LH-F30 original reproduction (sinusoid of two cycles, period 1 s, beginning at 10^8 and 10^9 s, qualifiers periodic, cyclic, nonmonotonic): the false nonmonotonic contradiction at 10^9 s was caused by the absolute-magnitude comparison of turning points and is corrected by the shared local comparison (LH-R17.23).", "Corrected if attributable to the shared comparison mechanism; otherwise formally referred",
      [case([sinA(b, b + 2, 1)], qualifier=NONMONO) for b in (1e8, 1e9)], consumers=("qualifier verification",),
      note="Corrected within LH-T08.10: the cause is the shared comparison mechanism (LH-R17.23); no referral under LH-R17.24.")
Q_B = 1e9
cfg10("R17-Q", "Validator, evaluator, sampler and Browser comparison: the LH-F33 reference sequence (1 kN on [0, 0.105], a 2 kN point at 0.105 s and 3 kN on [0.105, 0.3], period 0.3 s) at 10^9 s gives one result through every consumer.", "Consistent results",
      [case([sq(Q_B, [cst(Q_B, Q_B + 0.125, 1), pt(Q_B + 0.125, 2), cst(Q_B + 0.125, Q_B + 0.25, 3)], 0.25, 4)],
            evaluations=[at(Q_B + 0.375, 3, governing=[0, 2]), at(Q_B + 0.375, 1, side="left"), at(Q_B + 0.625, 3, governing=[0, 2]), at(Q_B + 0.625, 1, side="left"),
                         at(Q_B + 0.125, 3, governing=[0, 2]), at(Q_B + 1, 3, governing=[0, 2])])],
      consumers=ALLC + ("Browser",), traces=["LH-R10", "LH-R12", "LH-R15"])
cfg10("R17-R", "Original records before and after verification: unchanged (LH-R17.19).", "Unchanged",
      [r17_points(1e9), r17_cross(1e9), r17_computed(1e6)])

# LH-R18: representation-independent identification of loading-unloading cycles (LH-F31).
TRI_N = lambda n, **kw: dict(TRI, parameters=dict(TRI["parameters"], number_of_cycles=n), **kw)
TRAP_N = lambda n: dict(TRAP, parameters=dict(TRAP["parameters"], number_of_cycles=n))
UPDOWN2 = lambda b=0: [lin_st(b, b + 1, 0, 2), lin_st(b + 1, b + 2, 2, -2)]
C_ = lambda v: {"cyclic": v}
cfg10("R18-A", "Single triangular excursion (0 to 2 to 0 kN, one cycle) without an established cyclic prescription: cyclic undetermined.", "Undetermined",
      [case([TRI_N(1)], qualifier=C_(UN))], consumers=("qualifier verification",))
cfg10("R18-B", "Equivalent two-stage linear excursion (0 to 2 to 0 kN): cyclic undetermined.", "Undetermined",
      [case(UPDOWN2(), qualifier=C_(UN))], consumers=("qualifier verification",))
cfg10("R18-C", "Equivalent tabulated excursion (linear interpolation of 0, 2, 0 kN at 0, 1, 2 s): cyclic undetermined.", "Undetermined",
      [case([{"type": "tabulated", "parameters": {"values": [[0, 0], [1, 2], [2, 0]], "interpolation": "linear"}}], qualifier=C_(UN))], consumers=("qualifier verification",))
cfg10("R18-D", "Single trapezoidal excursion (rise, dwell, fall and lower dwell of 1 s each, one cycle) without an established cyclic prescription: cyclic undetermined.", "Undetermined",
      [case([TRAP_N(1)], qualifier=C_(UN))], consumers=("qualifier verification",))
cfg10("R18-E", "Equivalent loading-hold-unloading stages (0 to 1 kN, hold, 1 to 0 kN, hold): cyclic undetermined.", "Undetermined",
      [case([lin_st(0, 1, 0, 1), cst(1, 2, 1), lin_st(2, 3, 1, -1), cst(3, 4, 0)], qualifier=C_(UN))], consumers=("qualifier verification",))
cfg10("R18-F", "Single complete excursion belonging to an explicitly established cyclic prescription. CONDITIONAL: the existing schema cannot represent an established execution of exactly one excursion of a longer explicit prescription (no property records the executed extent of an event-terminated stage); the closest representable record, a triangular law prescribing 10 cycles whose execution is terminated by specimen failure, is cyclic consistent (LH-R18.5, LH-R18.17). Referred to the project leader.", "Consistent",
      [case([TRI_N(10, termination_criteria=FAIL)], qualifier=C_(CO))], consumers=("qualifier verification",), status="conditional",
      note="Not an unconditional pass: the configuration as specified is not representable unambiguously with existing schema information; no criterion was invented.")
cfg10("R18-G", "Fractional execution of an explicitly established cyclic prescription (2.4 triangular cycles; 2.5 repetitions of a loading-unloading reference; 10 prescribed triangular cycles terminated by specimen failure): cyclic consistent.", "Consistent",
      [case([TRI_N(2.4)], qualifier=C_(CO)), case([sq(0, UPDOWN2(), 2, 2.5)], qualifier=C_(CO)), case([TRI_N(10, termination_criteria=FAIL)], qualifier=C_(CO))],
      consumers=("qualifier verification",))
cfg10("R18-H", "Multiple identical loading-unloading excursions (3 triangular cycles; 3 repetitions of a loading-unloading reference): cyclic consistent.", "Consistent",
      [case([TRI_N(3)], qualifier=C_(CO)), case([sq(0, UPDOWN2(), 2, 3)], qualifier=C_(CO))], consumers=("qualifier verification",))
cfg10("R18-I", "Multiple excursions with increasing amplitudes (0 to 1 to 0, then 0 to 2 to 0 kN): cyclic consistent.", "Consistent",
      [case([lin_st(0, 1, 0, 1), lin_st(1, 2, 1, -1), lin_st(2, 3, 0, 2), lin_st(3, 4, 2, -2)], qualifier=C_(CO))], consumers=("qualifier verification",))
cfg10("R18-J", "Multiple excursions with changing mean values (0 to 2 to 1, then 1 to 3 to 2 kN): cyclic consistent.", "Consistent",
      [case([lin_st(0, 1, 0, 2), lin_st(1, 2, 2, -1), lin_st(2, 3, 1, 2), lin_st(3, 4, 3, -1)], qualifier=C_(CO))], consumers=("qualifier verification",))
cfg10("R18-K", "Established cyclic structure without sign reversal (sinusoid between 1 and 3 kN, three cycles): cyclic consistent.", "Consistent",
      [case([{"type": "sinusoidal", "begin_time": 0, "parameters": {"minimum_value": 1, "maximum_value": 3, "period": 2, "phase": 0, "number_of_cycles": 3}}], qualifier=C_(CO))],
      consumers=("qualifier verification",))
cfg10("R18-L", "Established cyclic structure without exact recovery of initial values (0 to 2 to 0.5, then 0.5 to 2.5 to 1 kN): cyclic consistent.", "Consistent",
      [case([lin_st(0, 1, 0, 2), lin_st(1, 2, 2, -1.5), lin_st(2, 3, 0.5, 2), lin_st(3, 4, 2.5, -1.5)], qualifier=C_(CO))], consumers=("qualifier verification",))
cfg10("R18-M", "Single excursion encoded as a repeated sequence with repetition count one: cyclic undetermined.", "Undetermined absent additional cyclic evidence",
      [case([sq(0, UPDOWN2(), 2, 1)], qualifier=C_(UN))], consumers=("qualifier verification",))
cfg10("R18-N", "Complete monotonic scalar histories without an established cyclic prescription (a linear ramp; a quarter-cycle sinusoid): cyclic contradicted.", "Contradicted absent established cyclic prescription",
      [case([lin_st(0, 10, 0, 1)], qualifier=C_(CN)), case([sin_st(0, None, 0, 0.25)], qualifier=C_(CN))], consumers=("qualifier verification",))
cfg10("R18-O", "Complete constant history (3 kN): cyclic contradicted.", "Contradicted", [case([cst(0, 10, 3)], qualifier=C_(CN))], consumers=("qualifier verification",))
cfg10("R18-P", "Isolated reversal with unknown continuation (0 to 1 kN, then an unloading stage terminated by specimen failure): cyclic undetermined.", "Undetermined",
      [case([lin_st(0, 1, 0, 1), lin_st(1, 2, 1, -1, termination_criteria=FAIL)], qualifier=C_(UN))], consumers=("qualifier verification",))
cfg10("R18-Q", "Potential cyclic structure requiring assumed unloading within undocumented intervals (three 0 to 1 kN ramps separated by undocumented intervals): cyclic undetermined; the cross-gap decreases establish nonmonotonicity only (LH-R19.7).", "Undetermined",
      [case([lin_st(0, 1, 0, 1), lin_st(2, 3, 0, 1), lin_st(4, 5, 0, 1)], qualifier={"cyclic": UN, "nonmonotonic": CO})], consumers=("qualifier verification",), traces=["LH-R19"])
cfg10("R18-R", "Apparent reversal between incomparable effective control quantities (direct force rising, then a CMOD feedback target or a nominal-stress target falling): cyclic undetermined.", "Undetermined",
      [case([lin_st(0, 1, 0, 2), lin_st(1, 2, 0.5, -0.25, control=CMOD)], qualifier=C_(UN)), case([lin_st(0, 1, 0, 1), lin_st(1, 2, 0.5, -0.5, control=STRESS)], qualifier=C_(UN))],
      consumers=("qualifier verification",))
VLIN = lambda b, q0, r: {"type": "linear", "begin_time": b, "end_time": b + 1, "parameters": {"initial_value": q0, "rate": r}}
cfg10("R18-S", "Vector-component reversals without established vector cyclic structure (component 1 rises and falls twice): scalar reversal criteria do not apply; cyclic undetermined.", "Undetermined",
      [case([VLIN(0, [0, 0, 0], [1, 0, 0]), VLIN(1, [1, 0, 0], [-1, 0, 0]), VLIN(2, [0, 0, 0], [1, 0, 0]), VLIN(3, [1, 0, 0], [-1, 0, 0])], qualifier=C_(UN), value_type="vector")],
      consumers=("qualifier verification",))
cfg10("R18-T", "Apparent cyclic structure relying on overridden point-domain values (0 kN points at 1 s and 2 s between rising ramps, overridden by the incoming ramps): no false cyclicity; the complete monotonic history is cyclic contradicted and monotonic consistent.", "No false establishment of cyclicity",
      [case([lin_st(0, 1, 0, 1), pt(1, 0), lin_st(1, 2, 1, 1), pt(2, 0), lin_st(2, 3, 2, 1)], qualifier={"cyclic": CN, "monotonic": CO})], consumers=("qualifier verification",), traces=["LH-R10"])
cfg10("R18-U", "Apparent cyclic structure relying on unexecuted constituents (0.5 and 1.5 repetitions of a loading-unloading reference): no false cyclicity (contradicted and undetermined respectively).", "No false establishment of cyclicity",
      [case([sq(0, UPDOWN2(), 2, 0.5)], qualifier=C_(CN)), case([sq(0, UPDOWN2(), 2, 1.5)], qualifier=C_(UN))], consumers=("qualifier verification",), traces=["LH-R09"])
DIRECT3 = UPDOWN2(0) + UPDOWN2(2) + UPDOWN2(4)
cfg10("R18-V", "Equivalent direct and repeated-sequence representations (three and one loading-unloading excursions, each compact and direct): identical classifications (consistent; undetermined).", "Identical classification",
      [case([sq(0, UPDOWN2(), 2, 3)], qualifier=C_(CO)), case(DIRECT3, qualifier=C_(CO)), case([sq(0, UPDOWN2(), 2, 1)], qualifier=C_(UN)), case(UPDOWN2(), qualifier=C_(UN))],
      consumers=("qualifier verification",))
cfg10("R18-W", "Submitted cyclic qualifier without independent supporting evidence (two rising ramps separated by an undocumented interval; a ramp followed by a stage whose value is not established): cyclic undetermined, no error.", "Undetermined absent definitive contradiction",
      [case([lin_st(0, 1, 0, 1), lin_st(2, 3, 2, 1)], qualifier=C_(UN)), case([lin_st(0, 1, 0, 1), cst(1, 2, None)], qualifier=C_(UN))], consumers=("qualifier verification",))
cfg10("R18-X", "Original records before and after verification: unchanged (LH-R18.30).", "Unchanged",
      [case([TRI_N(1)], qualifier=C_(UN)), case([sq(0, UPDOWN2(), 2, 3)], qualifier=C_(CO))], consumers=("qualifier verification",))

# LH-R19: evidence of nonmonotonicity and cyclicity across undocumented intervals (LH-F32).
NM = lambda v: {"nonmonotonic": v}
MO = lambda v: {"monotonic": v}
cfg10("R19-A", "Increasing intervals (0 to 1 kN, 0.5 to 1.5 kN) separated by an undocumented interval with an established net decrease: nonmonotonic consistent.", "Nonmonotonic consistent",
      [case([lin_st(0, 1, 0, 1), lin_st(2, 3, 0.5, 1)], qualifier=NM(CO))], consumers=("qualifier verification",))
cfg10("R19-B", "Decreasing intervals (1 to 0 kN, 0.5 to -0.5 kN) separated by an established net increase: nonmonotonic consistent.", "Nonmonotonic consistent",
      [case([lin_st(0, 1, 1, -1), lin_st(2, 3, 0.5, -1)], qualifier=NM(CO))], consumers=("qualifier verification",))
cfg10("R19-C", "Increasing interval followed by a lower established value across a gap (0 to 1 kN, then 0.5 kN): monotonic contradicted.", "Monotonically nondecreasing contradicted",
      [case([lin_st(0, 1, 0, 1), cst(2, 3, 0.5)], qualifier=MO(CN))], consumers=("qualifier verification",))
cfg10("R19-D", "Decreasing interval followed by a higher established value across a gap (1 to 0 kN, then 0.5 kN): monotonic contradicted.", "Monotonically nonincreasing contradicted",
      [case([lin_st(0, 1, 1, -1), cst(2, 3, 0.5)], qualifier=MO(CN))], consumers=("qualifier verification",))
cfg10("R19-E", "Increasing intervals separated by an increasing net change (0 to 1 kN, then 2 to 3 kN): global monotonicity undetermined.", "Global monotonicity undetermined",
      [case([lin_st(0, 1, 0, 1), lin_st(2, 3, 2, 1)], qualifier=MO(UN)), case([lin_st(0, 1, 0, 1), lin_st(2, 3, 2, 1)], qualifier=NM(UN))], consumers=("qualifier verification",))
cfg10("R19-F", "Equal values on opposite sides of a gap (2 kN, gap, 2 kN): constant undetermined.", "Constant behavior undetermined",
      [case([cst(0, 1, 2), cst(2, 3, 2)], qualifier={"constant": UN})], consumers=("qualifier verification",))
cfg10("R19-G", "Single apparent loading-unloading excursion requiring an undocumented unloading branch (0 to 1 kN, gap, 0 kN): cyclic undetermined; nonmonotonic consistent.", "Cyclicity undetermined",
      [case([lin_st(0, 1, 0, 1), cst(2, 3, 0)], qualifier={"cyclic": UN, "nonmonotonic": CO})], consumers=("qualifier verification",))
ALT = [cst(0, 1, 0), cst(2, 3, 1), cst(4, 5, 0), cst(6, 7, 1), cst(8, 9, 0)]
cfg10("R19-H", "Multiple alternating cross-gap changes without established cyclic structure (levels 0, 1, 0, 1, 0 kN separated by undocumented intervals): cyclic undetermined.", "Cyclicity undetermined",
      [case(ALT, qualifier={"cyclic": UN, "nonmonotonic": CO})], consumers=("qualifier verification",))
cfg10("R19-I", "Established cyclic prescriptions with incomplete execution documentation (5 triangular cycles terminated by specimen failure; 3 repetitions of a reference with a loading-unloading excursion followed by an undocumented interval): cyclic consistent.", "Cyclicity consistent",
      [case([TRI_N(5, termination_criteria=FAIL)], qualifier=C_(CO)), case([sq(0, [lin_st(0, 0.5, 0, 4), lin_st(0.5, 1, 2, -4)], 2, 3)], qualifier=C_(CO))],
      consumers=("qualifier verification",), traces=["LH-R18"])
cfg10("R19-J", "Independently established cyclic excursions outside an undocumented interval (0 to 1 to 0 kN, gap, 0 to 1 to 0 kN): cyclic consistent.", "Cyclicity consistent",
      [case(UPDOWN2(0) + UPDOWN2(3), qualifier=C_(CO))], consumers=("qualifier verification",), traces=["LH-R18"])
cfg10("R19-K", "One record demonstrating nonmonotonicity but lacking cyclic structure (0 to 2 to 0 kN, gap, 0 to 2 kN): nonmonotonic consistent; cyclic undetermined.", "Nonmonotonic consistent; cyclic undetermined",
      [case(UPDOWN2(0) + [lin_st(3, 4, 0, 2)], qualifier={"nonmonotonic": CO, "cyclic": UN})], consumers=("qualifier verification",))
cfg10("R19-L", "Cross-gap values with unresolved temporal ordering (a 0 to 1 kN ramp, then a tabulated stage whose explicit begin_time disagrees with its first tabulated time): undetermined.", "Undetermined",
      [case([lin_st(0, 1, 0, 1), {"type": "tabulated", "begin_time": 3, "parameters": {"values": [[2, 0.5], [4, 0.5]], "interpolation": "linear"}}],
            warnings=["tabulated_endpoint_inconsistent"], qualifier=NM(UN)),
       case([lin_st(0, 1, 0, 1), {"type": "tabulated", "begin_time": 3, "parameters": {"values": [[2, 0.5], [4, 0.5]], "interpolation": "linear"}}],
            warnings=["tabulated_endpoint_inconsistent"], qualifier=MO(UN))], consumers=("qualifier verification",))
cfg10("R19-M", "Cross-gap values involving incomparable effective controls (force ramp, gap, CMOD feedback level): undetermined.", "Undetermined",
      [case([lin_st(0, 1, 0, 1), cst(2, 3, 0.1, control=CMOD)], qualifier=NM(UN)), case([lin_st(0, 1, 0, 1), cst(2, 3, 0.1, control=CMOD)], qualifier=MO(UN))], consumers=("qualifier verification",))
cfg10("R19-N", "Cross-gap values requiring an unavailable conversion (force ramp, gap, nominal-stress target level whose force values are not established): undetermined.", "Undetermined",
      [case([lin_st(0, 1, 0, 1), cst(2, 3, 0.1, control=STRESS)], qualifier=NM(UN)), case([lin_st(0, 1, 0, 1), cst(2, 3, 0.1, control=STRESS)], qualifier=MO(UN))], consumers=("qualifier verification",))
cfg10("R19-O", "Apparent reversal relying on an overridden point-domain value (-5 kN point at 1 s between rising ramps, overridden by the incoming ramp): no false reversal; monotonic consistent, nonmonotonic contradicted.", "No false reversal evidence",
      [case([lin_st(0, 1, 0, 1), pt(1, -5), lin_st(1, 2, 1, 1)], qualifier=MO(CO)), case([lin_st(0, 1, 0, 1), pt(1, -5), lin_st(1, 2, 1, 1)], qualifier=NM(CN))], consumers=("qualifier verification",), traces=["LH-R10"])
cfg10("R19-P", "Apparent reversal relying on an unexecuted constituent (0.5 repetitions of a loading-unloading reference): no false reversal; monotonic consistent, nonmonotonic contradicted.", "No false reversal evidence",
      [case([sq(0, UPDOWN2(), 2, 0.5)], qualifier=MO(CO)), case([sq(0, UPDOWN2(), 2, 0.5)], qualifier=NM(CN))], consumers=("qualifier verification",), traces=["LH-R09"])
cfg10("R19-Q", "Cross-gap comparisons translated to 10^9 s (R19-A and R19-C): classifications preserved.", "Classification preserved where numerically resolvable",
      [case([lin_st(1e9, 1e9 + 1, 0, 1), lin_st(1e9 + 2, 1e9 + 3, 0.5, 1)], qualifier=NM(CO)), case([lin_st(1e9, 1e9 + 1, 0, 1), cst(1e9 + 2, 1e9 + 3, 0.5)], qualifier=MO(CN))],
      consumers=("qualifier verification",), traces=["LH-R17"])
cfg10("R19-R", "Apparent periodicity inferred exclusively from cross-gap values (levels 0, 1, 0, 1 kN separated by undocumented intervals): periodic undetermined.", "Undetermined",
      [case(ALT[:4], qualifier={"periodic": UN})], consumers=("qualifier verification",))
cfg10("R19-S", "Apparent stepwise behavior inferred exclusively from cross-gap values (0 kN, gap, 1 kN): stepwise undetermined.", "Undetermined",
      [case([cst(0, 1, 0), cst(2, 3, 1)], qualifier={"stepwise": UN})], consumers=("qualifier verification",))
cfg10("R19-T", "Original REG-N22 configuration (levels 1 and 2 kN separated by undocumented intervals, period 4 s, 2 repetitions) reassessed under LH-R18 and LH-R19: nonmonotonic consistent from the established cross-gap decrease; cyclic undetermined.", "Reassessed according to LH-R18 and LH-R19",
      [case([sq(0, [cst(0, 1, 1), cst(2, 3, 2)], 4, 2)], qualifier={"nonmonotonic": CO, "cyclic": UN})], consumers=("qualifier verification",), traces=["LH-R18"])
cfg10("R19-U", "Original R13-J configuration (a 1 s ramp repeated every 2 s; and REG-N22): insufficient cyclic evidence remains undetermined.", "Insufficient cyclic evidence remains undetermined",
      [case([sq(0, [RAMP], 2, 3)], qualifier=C_(UN)), case([sq(0, [cst(0, 1, 1), cst(2, 3, 2)], 4, 2)], qualifier=C_(UN))], consumers=("qualifier verification",), traces=["LH-R18"])
cfg10("R19-V", "Original records before and after verification: unchanged (LH-R19.30).", "Unchanged",
      [case([lin_st(0, 1, 0, 1), lin_st(2, 3, 0.5, 1)], qualifier=NM(CO)), case(ALT, qualifier={"cyclic": UN})], consumers=("qualifier verification",))

REQUIRED_CONFIGURATIONS_10 = {"R17": "ABCDEFGHIJKLMNOPQR", "R18": "ABCDEFGHIJKLMNOPQRSTUVWX", "R19": "ABCDEFGHIJKLMNOPQRSTUV"}
assert sorted(q["id"] for q in Q10) == sorted(f"LH-{d}-{x}" for d, xs in REQUIRED_CONFIGURATIONS_10.items() for x in xs), "every mandatory configuration once"
assert len(Q10) == 64


# Vocabulary metadata expectations of LH-R01 (value types and SI reference units of the 20 additional control quantities).
R01 = {
    "nominal_stress": (["scalar"], "Pa"), "nominal_flexural_stress": (["scalar"], "Pa"),
    "nominal_strain": (["scalar"], "1"), "normal_strain": (["scalar"], "1"), "shear_strain": (["scalar"], "1"), "volumetric_strain": (["scalar"], "1"),
    "specimen_displacement": (["scalar", "vector"], "m"), "relative_displacement": (["scalar", "vector"], "m"), "crack_opening_displacement": (["scalar", "vector"], "m"),
    "crack_mouth_opening_displacement": (["scalar"], "m"), "crack_tip_opening_displacement": (["scalar"], "m"), "slip": (["scalar", "vector"], "m"),
    "deflection": (["scalar"], "m"), "curvature": (["scalar"], "m⁻¹"), "specimen_temperature": (["scalar"], "K"),
    "specimen_relative_humidity": (["scalar"], "1"), "degree_of_saturation": (["scalar"], "1"), "pore_pressure": (["scalar"], "Pa"),
    "specimen_mass": (["scalar"], "kg"), "electrical_resistance": (["scalar"], "Ω"),
}


# ----------------------------------------------------------------------------- output


def document(kind, description, key, items):
    return {"metadata": {"id": f"civita.experimental.loading_histories.{kind}", "description": description, "synthetic": True,
                         "decision": "CIVITA-ADR-EDB-0021", "generator": "tests/reference/loading_histories_reference.py"}, key: items}


outputs = {
    "loading_histories_reference_scenarios.json": document("reference_scenarios", "The 28 approved Loading Histories reference scenarios LH-EX01 to LH-EX28 (LH-D20). " + SYNTHETIC, "scenarios", S),
    "loading_histories_numerical_references.json": document("numerical_references", "Independently calculated numerical reference values of the nine temporal parametrizations. " + SYNTHETIC, "cases", N),
    "loading_histories_validation_cases.json": document("validation_cases", "Focused positive, negative, boundary-case and incomplete-information validation cases with expected outcome codes. " + SYNTHETIC, "cases", C),
    "loading_histories_regression_cases.json": dict(document("regression_cases", "Corrective regression cases A to I of LH-T08.1 (LH-R01 to LH-R08, LH-R07a; LH-F01 to LH-F15), J (LH-T08.3 mandatory cases, LH-F16 to LH-F22), K (LH-T08.3 cross-feature verification matrix), L (LH-R09), M (LH-R10), N (LH-R11) and P (LH-T08.3a cross-feature verification matrix) with expected outcome codes, values, governing stages, effective metadata and qualifier classifications. " + SYNTHETIC, "cases", G),
                                                    additional_control_quantities=R01),
    "loading_histories_lh_t08_7_configurations.json": dict(document("lh_t08_7_configurations", "The 76 mandatory regression configurations of the approved corrective decisions LH-R12 to LH-R16 (LH-T08.7; LH-F24 to LH-F28), each with synthetic records, expected outcome codes, values, governing stages, qualifier classifications and, for LH-R16, expected analytical equivalence results. " + SYNTHETIC, "configurations", Q),
                                                             required=REQUIRED_CONFIGURATIONS),
    "loading_histories_lh_t08_10_configurations.json": dict(document("lh_t08_10_configurations", "The 64 mandatory regression configurations of the approved decisions LH-R17 (Option A), LH-R18 (Option B2) and LH-R19 (Option A) (LH-T08.10; LH-F29 to LH-F33), each with synthetic records, expected outcome codes, values, governing stages and qualifier classifications, the required result, the verification status (verified or conditional) and the consumers exercised. " + SYNTHETIC, "configurations", Q10),
                                                              required=REQUIRED_CONFIGURATIONS_10),
}


def dump(obj):
    return json.dumps(obj, indent=1, ensure_ascii=False, allow_nan=False) + "\n"


if __name__ == "__main__":
    check = "--check" in sys.argv
    status = 0
    for name, obj in outputs.items():
        path = FIX / name
        text = dump(obj)
        if check:
            if not path.exists() or path.read_text(encoding="utf-8") != text:
                print(f"{name}: differs from the reference generator", file=sys.stderr)
                status = 1
        else:
            path.write_text(text, encoding="utf-8")
    ids = [c["id"] for c in C] + [g["id"] for g in G]
    assert len(ids) == len(set(ids)), "duplicate case identifiers"
    print(f"{len(S)} scenarios, {len(N)} numerical cases, {len(C)} validation cases, {len(G)} regression cases, {len(Q)} LH-T08.7 configurations, {len(Q10)} LH-T08.10 configurations" + (" checked" if check else " written"))
    sys.exit(status)
