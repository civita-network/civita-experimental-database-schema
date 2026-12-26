// Automated checks of the CIVITA Test Figure Design Standard (test-figures/test_figure_design_standard.json,
// decisions TF-D14 and TF-D16, T-03; audit finding TF-A03). File-level consistency is established in both directions among
// the approved Test Types terms, the files present in test-figures/tikz/ and test-figures/generated/, the README.md
// checksum table and integrity.json (tools/validation/test_figures.mjs). Isolated negative tests run the same validator on
// temporary copies; the authoritative files are never modified and are verified unchanged after the tests. The pinned
// geometry style must match its recorded Git blob, and panel titles must follow the approved panel organization (TF-D01,
// TF-D02 R2, TF-D13). Compilation and graphical and scientific review are outside these automated checks (GA-11).
import assert from "node:assert/strict";
import { createHash } from "node:crypto";
import { appendFileSync, cpSync, existsSync, mkdtempSync, readFileSync, readdirSync, renameSync, rmSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { after, test } from "node:test";
import { fileURLToPath } from "node:url";
import { illustrationFiles, sharedStyleFiles, validateTestFigureFiles } from "../tools/validation/test_figures.mjs";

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
const figuresPath = fileURLToPath(figures);
const sharedStyles = sharedStyleFiles(standard);

// Every file of the authoritative directories, with its checksum, before any test runs; compared again after all tests.
const authoritativeFiles = () => Object.fromEntries(["tikz", "generated"].flatMap((directory) =>
  readdirSync(join(figuresPath, directory)).map((name) => [`${directory}/${name}`, sha256(readFileSync(join(figuresPath, directory, name)))]))
  .concat(["README.md", "integrity.json"].map((name) => [name, sha256(readFileSync(join(figuresPath, name)))])));
const authoritativeBefore = authoritativeFiles();
const fixtureRoot = mkdtempSync(join(tmpdir(), "civita-test-figures-"));
after(() => {
  rmSync(fixtureRoot, { recursive: true, force: true });
  assert.deepEqual(authoritativeFiles(), authoritativeBefore, "the authoritative test-figures/ files must not change");
});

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

test("files, README.md checksums and integrity.json are consistent in both directions (TF-A03)", () => {
  assert.deepEqual(validateTestFigureFiles({ figuresDir: figuresPath, terms, sharedStyles }), []);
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

// Isolated negative tests (TF-A03): each runs the validator on a temporary copy of test-figures/ with one defect.
let fixtureCount = 0;
function fixture(defect) {
  const directory = join(fixtureRoot, String(++fixtureCount));
  cpSync(figuresPath, directory, { recursive: true });
  assert.deepEqual(validateTestFigureFiles({ figuresDir: directory, terms, sharedStyles }), [], "the unmodified copy is consistent");
  defect(directory);
  return validateTestFigureFiles({ figuresDir: directory, terms, sharedStyles });
}
const term = terms[0];
const files = illustrationFiles(term);
const detects = (findings, ...patterns) => {
  assert.ok(findings.length > 0, "the defect must be detected");
  for (const pattern of patterns) assert.ok(findings.some((finding) => pattern.test(finding)), `${pattern} not in: ${findings.join("; ")}`);
};

test("negative: an unregistered TikZ source is detected", () => {
  detects(fixture((dir) => writeFileSync(join(dir, "tikz/stray_test_type.tex"), "% unregistered\n")),
    /^tikz\/stray_test_type\.tex is unregistered/, /^tikz\/stray_test_type\.tex is not recorded in README\.md/);
  // A source of an approved term that is present but missing from both registers.
  detects(fixture((dir) => {
    const readme = readFileSync(join(dir, "README.md"), "utf8").split("\n").filter((line) => !line.includes(`\`${files.source}\``));
    writeFileSync(join(dir, "README.md"), readme.join("\n"));
    const integrity = JSON.parse(readFileSync(join(dir, "integrity.json"), "utf8"));
    delete integrity[term].source;
    writeFileSync(join(dir, "integrity.json"), JSON.stringify(integrity));
  }), new RegExp(`^${files.source.replace(".", "\\.")} is not recorded in README\\.md`),
    new RegExp(`^${files.source.replace(".", "\\.")} is not recorded in integrity\\.json`));
});

test("negative: an unregistered PDF is detected", () => {
  detects(fixture((dir) => writeFileSync(join(dir, "generated/stray_test_type.pdf"), "%PDF-1.5\n")),
    /^generated\/stray_test_type\.pdf is unregistered/, /^generated\/stray_test_type\.pdf is not recorded in README\.md/);
});

test("negative: an unregistered SVG is detected", () => {
  detects(fixture((dir) => writeFileSync(join(dir, "generated/stray_test_type.svg"), "<svg/>\n")),
    /^generated\/stray_test_type\.svg is unregistered/, /^generated\/stray_test_type\.svg is not recorded in README\.md/);
});

test("negative: missing required illustration files are detected", () => {
  for (const path of Object.values(files)) {
    detects(fixture((dir) => rmSync(join(dir, path))), new RegExp(`^${path.replace(".", "\\.")} is missing \\(required\\)`),
      new RegExp(`^README\\.md records ${path.replace(".", "\\.")}, which does not exist`));
  }
  detects(fixture((dir) => rmSync(join(dir, sharedStyles[0]))), new RegExp(`^${sharedStyles[0].replace(".", "\\.")} is missing \\(required\\)`));
  detects(fixture((dir) => {
    const integrity = JSON.parse(readFileSync(join(dir, "integrity.json"), "utf8"));
    delete integrity[term];
    writeFileSync(join(dir, "integrity.json"), JSON.stringify(integrity));
  }), new RegExp(`^integrity\\.json has no record for ${term}`));
});

test("negative: incorrectly named illustration files are detected", () => {
  const cases = [
    [`generated/${term}.pdf`, `generated/${term.replaceAll("_", "-")}.pdf`],
    [`generated/${term}.svg`, `generated/${term.toUpperCase()}.svg`],
    [`tikz/${term}.tex`, `tikz/${term}.TEX`],
    [`generated/${term}.pdf`, `tikz/${term}.pdf`],
    [`tikz/${term}.tex`, `generated/${term}.tex`],
  ];
  for (const [from, to] of cases) {
    detects(fixture((dir) => renameSync(join(dir, from), join(dir, to))),
      new RegExp(`^${to.replaceAll(".", "\\.")} is incorrectly named`), new RegExp(`^${from.replaceAll(".", "\\.")} is missing \\(required\\)`));
  }
  detects(fixture((dir) => writeFileSync(join(dir, `generated/${term}.aux`), "")), new RegExp(`^generated/${term}\\.aux is incorrectly named`));
});

test("negative: checksum mismatches are detected", () => {
  for (const path of Object.values(files)) {
    detects(fixture((dir) => appendFileSync(join(dir, path), "\n")),
      new RegExp(`^${path.replace(".", "\\.")}: checksum mismatch with README\\.md`),
      new RegExp(`^${path.replace(".", "\\.")}: checksum mismatch with integrity\\.json`));
  }
  detects(fixture((dir) => appendFileSync(join(dir, sharedStyles[0]), "%\n")),
    new RegExp(`^${sharedStyles[0].replace(".", "\\.")}: checksum mismatch with README\\.md`));
  detects(fixture((dir) => {
    const integrity = JSON.parse(readFileSync(join(dir, "integrity.json"), "utf8"));
    integrity[term].pdf_sha256 = "0".repeat(64);
    writeFileSync(join(dir, "integrity.json"), JSON.stringify(integrity));
  }), new RegExp(`^${files.pdf.replace(".", "\\.")}: checksum mismatch with integrity\\.json`),
    new RegExp(`^${files.pdf.replace(".", "\\.")}: integrity\\.json and README\\.md record different checksums`));
});
