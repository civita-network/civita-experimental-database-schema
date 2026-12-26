// Automated checks of the CIVITA Test Figure Design Standard (test-figures/test_figure_design_standard.json,
// decisions TF-D14 and TF-D16, T-03). For every approved term of the Test Types vocabulary the authoritative
// TikZ source and the generated PDF and SVG must exist and match the SHA-256 checksums recorded in
// test-figures/README.md and test-figures/integrity.json; the pinned geometry style must match its recorded Git blob; panel titles must follow
// the approved panel organization (TF-D01, TF-D02 R2, TF-D13). Compilation and graphical and scientific review
// are outside these automated checks (GA-11).
import assert from "node:assert/strict";
import { createHash } from "node:crypto";
import { existsSync, readFileSync } from "node:fs";
import test from "node:test";

const root = new URL("../", import.meta.url);
const figures = new URL("test-figures/", root);
const readText = (url) => readFileSync(url, "utf8");
const standard = JSON.parse(readText(new URL("test_figure_design_standard.json", figures)));
const vocabulary = JSON.parse(readText(new URL("concrete-experimental-database-vocab/test_types.json", root)));
const readme = readText(new URL("README.md", figures));
const integrity = JSON.parse(readText(new URL("integrity.json", figures)));

const sha256 = (buffer) => createHash("sha256").update(buffer).digest("hex");
const gitBlob = (buffer) => createHash("sha1").update(`blob ${buffer.length}\0`).update(buffer).digest("hex");

function recordedChecksums() {
  const block = readme.split("<!-- checksums:begin -->")[1]?.split("<!-- checksums:end -->")[0];
  assert.ok(block, "README.md must contain the checksum block");
  const entries = new Map();
  for (const match of block.matchAll(/^\| `([^`]+)` \| `([0-9a-f]{64})` \|$/gm)) {
    assert.ok(!entries.has(match[1]), `duplicate checksum entry ${match[1]}`);
    entries.set(match[1], match[2]);
  }
  return entries;
}

function approvedTerms() {
  const entries = Array.isArray(vocabulary) ? vocabulary : (vocabulary.terms ?? vocabulary.entries ?? []);
  const terms = entries.map((entry) => entry.term).filter((term) => typeof term === "string");
  assert.ok(terms.length > 0, "the Test Types vocabulary must contain at least one approved term");
  return terms;
}

const checksums = recordedChecksums();
const terms = approvedTerms();

test("standard metadata follows the pre-release convention (ADR-0004)", () => {
  assert.equal(standard.metadata.version, "1.0.0");
  assert.equal(standard.metadata.status, "draft");
  assert.equal(standard.tikz_implementation.authoritative_source_format, "latex_tikz");
});

test("standard defines the four approved panels (TF-D01)", () => {
  const panels = standard.panels;
  assert.deepEqual(Object.keys(panels), ["panel_a", "panel_b", "panel_c", "panel_d"]);
  assert.equal(panels.panel_a.title, "(a) Experimental Configuration");
  assert.equal(panels.panel_b.title, "(b) Geometric Reference");
  assert.equal(panels.panel_c.title, "(c) Actions and Boundary Conditions");
  assert.equal(panels.panel_d.title_fixed, false);
  assert.equal(panels.panel_d.measurement_arrangement_mandatory, false);
  assert.equal(panels.panel_d.response_diagram_mandatory, false);
  assert.equal(standard.coordinate_system.independent_test_coordinate_system, false);
});

test("every recorded checksum matches its file", () => {
  for (const [path, expected] of checksums) {
    const url = new URL(path, figures);
    assert.ok(existsSync(url), `${path} is missing`);
    assert.equal(sha256(readFileSync(url)), expected, `${path} differs from the checksum recorded in README.md`);
  }
});

test("shared styles are recorded and the pinned geometry style is unmodified", () => {
  assert.ok(checksums.has("tikz/civita_test_style.tex"));
  assert.ok(checksums.has("tikz/civita_geometry_style.tex"));
  const pinned = standard.tikz_implementation.pinned_geometry_style;
  assert.equal(pinned.modification, "none");
  assert.equal(gitBlob(readFileSync(new URL("tikz/civita_geometry_style.tex", figures))), pinned.git_blob);
});

for (const term of terms) {
  test(`illustration of ${term}: source, PDF and SVG recorded and consistent`, () => {
    for (const path of [`tikz/${term}.tex`, `generated/${term}.pdf`, `generated/${term}.svg`]) {
      assert.ok(checksums.has(path), `${path} has no recorded checksum`);
      assert.ok(existsSync(new URL(path, figures)), `${path} is missing`);
    }
    const source = readText(new URL(`tikz/${term}.tex`, figures));
    assert.match(source, /\\input\{civita_geometry_style\.tex\}/);
    assert.match(source, /\\input\{civita_test_style\.tex\}/);
    const titles = [...source.matchAll(/\\begin\{CivitaPanel\}\{(\d)\}\{(\d)\}\{([^}]*)\}/g)]
      .map(([, row, column, title]) => ({ row: Number(row), column: Number(column), title }));
    assert.equal(titles.length, 4, "exactly four panels");
    assert.deepEqual(titles.slice(0, 3), [
      { row: 1, column: 1, title: "(a) Experimental Configuration" },
      { row: 1, column: 2, title: "(b) Geometric Reference" },
      { row: 2, column: 1, title: "(c) Actions and Boundary Conditions" },
    ]);
    assert.equal(titles[3].row, 2);
    assert.equal(titles[3].column, 2);
    assert.match(titles[3].title, /^\(d\) \S.*$/, "panel (d) is titled by its content");
    assert.doesNotMatch(source, /shell-?escape\s*=\s*true|\\write18/);
    const svg = readText(new URL(`generated/${term}.svg`, figures));
    assert.match(svg, /^<\?xml[^>]*\?>\s*<svg\b/);
  });
}

test("integrity.json records exactly the approved terms with the README checksums", () => {
  assert.equal(standard.tikz_implementation.integrity_record, "test-figures/integrity.json");
  assert.deepEqual(Object.keys(integrity).sort(), [...terms].sort());
  for (const [term, record] of Object.entries(integrity)) {
    for (const [key, path] of [["source", `tikz/${term}.tex`], ["pdf", `generated/${term}.pdf`], ["svg", `generated/${term}.svg`]]) {
      assert.equal(record[key], `test-figures/${path}`, `${term}: ${key} path`);
      assert.equal(record[`${key}_sha256`], checksums.get(path), `${term}: ${key}_sha256 differs from README.md`);
    }
  }
});

test("no unrecorded illustration files for terms outside the vocabulary", () => {
  for (const path of checksums.keys()) {
    const match = path.match(/^(?:tikz|generated)\/([a-z0-9_]+)\.(?:tex|pdf|svg)$/);
    if (!match || match[1].startsWith("civita_")) continue;
    assert.ok(terms.includes(match[1]), `${path} does not belong to an approved Test Types term`);
  }
});
