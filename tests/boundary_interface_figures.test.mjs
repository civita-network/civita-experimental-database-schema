// Automated technical checks of the CIVITA Boundary Interface Figure Design Standard
// (boundary-interface-figures/boundary_interface_figure_design_standard.json; CIVITA-ADR-EDB-0019, BIF-D03, BIF-D09,
// BIF-D11 to BIF-D13, BIF-D16). File-level and status consistency is checked by tools/validation/boundary_interface_figures.mjs
// against the real production Boundary Interface Types vocabulary. Isolated negative tests run the same validator on
// temporary copies into which a clearly SYNTHETIC candidate illustration is inserted; the synthetic term is not a boundary
// interface type and is never written to the authoritative folder, which is verified unchanged after the tests. When
// pdflatex and pdftocairo are available, the synthetic style self-test is compiled twice and converted to SVG.
// Graphical and scientific review are outside these automated checks (BIF-D13).
import assert from "node:assert/strict";
import { execFileSync, spawnSync } from "node:child_process";
import { cpSync, existsSync, mkdirSync, mkdtempSync, readFileSync, readdirSync, renameSync, rmSync, writeFileSync, appendFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { after, test } from "node:test";
import { fileURLToPath } from "node:url";
import { illustrationFiles, sha256, styleFiles, validateBoundaryInterfaceFigureFiles, validateStandard } from "../tools/validation/boundary_interface_figures.mjs";

const root = new URL("../", import.meta.url);
const figures = new URL("boundary-interface-figures/", root);
const figuresPath = fileURLToPath(figures);
const readJson = (url) => JSON.parse(readFileSync(url, "utf8"));
const standard = readJson(new URL("boundary_interface_figure_design_standard.json", figures));
const vocabularyUrl = new URL("concrete-experimental-database-vocab/boundary_interface_types.json", root);
const vocabulary = readJson(vocabularyUrl);
const selftestPath = fileURLToPath(new URL("tests/fixtures/boundary_interface_figure_style_selftest.tex", root));
const clone = (value) => JSON.parse(JSON.stringify(value));

// Every file of the authoritative folder, with its checksum, before any test runs; compared again after all tests.
const authoritativeFiles = () => {
  const files = {};
  const walk = (directory, prefix) => {
    for (const name of readdirSync(directory, { withFileTypes: true })) {
      if (name.isDirectory()) walk(join(directory, name.name), `${prefix}${name.name}/`);
      else files[`${prefix}${name.name}`] = sha256(readFileSync(join(directory, name.name)));
    }
  };
  walk(figuresPath, "");
  files["../concrete-experimental-database-vocab/boundary_interface_types.json"] = sha256(readFileSync(vocabularyUrl));
  return files;
};
const authoritativeBefore = authoritativeFiles();
const fixtureRoot = mkdtempSync(join(tmpdir(), "civita-boundary-interface-figures-"));
after(() => {
  rmSync(fixtureRoot, { recursive: true, force: true });
  assert.deepEqual(authoritativeFiles(), authoritativeBefore, "the authoritative boundary-interface-figures/ files and vocabulary must not change");
});

test("standard metadata follows the CIVITA conventions and references CIVITA-ADR-EDB-0019 (ADR-0004)", () => {
  assert.equal(standard.metadata.id, "civita.experimental.boundary_interface_figure_design_standard");
  assert.equal(standard.metadata.type, "model_definition");
  assert.equal(standard.metadata.version, "1.0.0");
  assert.equal(standard.metadata.status, "draft");
  assert.equal(standard.metadata.decision_record, "CIVITA-ADR-EDB-0019");
  assert.equal(standard.references.decision_record.id, "CIVITA-ADR-EDB-0019");
  assert.deepEqual(validateStandard(standard), []);
});

test("all sixteen decisions BIF-D01 to BIF-D16 are traceable to sections of the standard", () => {
  const ids = Array.from({ length: 16 }, (_, index) => `BIF-D${String(index + 1).padStart(2, "0")}`);
  assert.deepEqual(Object.keys(standard.decision_traceability), ids);
});

test("standard preserves conditional applicability and flexible panels and requires TikZ (BI-F02, BIF-D02, BIF-D03, BIF-D11)", () => {
  assert.equal(standard.applicability.illustration_required, "conditional");
  assert.equal(standard.scientific_content.every_category_required, false);
  assert.equal(standard.scientific_content.every_schema_parameter_required_graphically, false);
  assert.equal(standard.scientific_content.additional_scientific_restrictions, "none");
  assert.equal(standard.panel_organization.fixed_layout, false);
  assert.equal(standard.panel_organization.panel_count, "flexible");
  assert.equal("panels" in standard, false, "no fixed panel list");
  assert.equal(standard.tikz_implementation.latex_tikz_mandatory, true);
  assert.equal(standard.tikz_implementation.build.shell_escape, false);
  assert.ok(standard.scope.does_not_apply_to.includes("experimental_record_graphical_reconstruction"));
  assert.deepEqual(Object.keys(standard.asset_status.values), ["candidate_pending_adoption", "adopted"]);
});

test("licensing follows BIF-D14: MIT infrastructure, CC0 1.0 illustrations", () => {
  assert.ok(standard.licensing.mit.includes("boundary_interface_figure_design_standard.json"));
  assert.ok(standard.licensing.mit.includes("tikz/civita_boundary_interface_style.tex"));
  assert.deepEqual(standard.licensing.cc0_1_0.slice(0, 3), ["tikz/{term}.tex", "generated/{term}.pdf", "generated/{term}.svg"]);
});

test("files, README.md checksums, integrity.json, pinned styles and candidate isolation are consistent", () => {
  assert.deepEqual(validateBoundaryInterfaceFigureFiles({ figuresDir: figuresPath, standard, vocabulary }), []);
});

test("the shared style only adds civita/bi/ and CivitaBI definitions and redefines no inherited role (BIF-D09)", () => {
  const style = readFileSync(join(figuresPath, "tikz/civita_boundary_interface_style.tex"), "utf8").replace(/%.*$/gm, "");
  const inherited = ["civita_geometry_style.tex", "civita_test_style.tex"].map((name) => readFileSync(join(figuresPath, "tikz", name), "utf8")).join("\n");
  const names = (text, pattern) => [...text.matchAll(pattern)].map((match) => match[1]);
  const colors = names(style, /\\(?:definecolor|colorlet)\{([^}]+)\}/g);
  const macros = names(style, /\\(?:newcommand|renewcommand|def|newenvironment|renewenvironment)\{?\\?([A-Za-z@]+)/g);
  const keys = names(style, /^\s*([A-Za-z][\w /]*?)\/\.(?:style|tip)=/gm).map((key) => key.trim());
  assert.ok(colors.length > 0 && macros.length > 0 && keys.length > 0);
  for (const color of colors) assert.match(color, /^CivitaBI/, `color ${color}`);
  for (const macro of macros) assert.match(macro, /^CivitaBI/, `macro ${macro}`);
  for (const key of keys) assert.match(key, /^(?:civita\/bi\/|CivitaBI)/, `style ${key}`);
  assert.doesNotMatch(style, /\\renewcommand|\\renewenvironment/);
  for (const name of [...colors, ...macros]) assert.equal(inherited.includes(name), false, `${name} must not exist upstream`);
});

test("adoption and candidate isolation: the production vocabulary registers exactly the adopted platen and its adopted SVG (BI-T07, BI-F13)", () => {
  const integrity = readJson(new URL("integrity.json", figures));
  assert.deepEqual(vocabulary.entries.map(({ term }) => term), ["platen"]);
  assert.deepEqual(Object.fromEntries(Object.entries(integrity.illustrations).map(([term, record]) => [term, record.status])), { platen: "adopted" });
  const references = JSON.stringify(vocabulary).match(/boundary-interface-figures\/[^"]*/g);
  assert.deepEqual(references, ["boundary-interface-figures/generated/platen.svg"]);
  // Accepted illustration assets are preserved byte-for-byte (BI-T02, PL-D15).
  assert.deepEqual({ source: integrity.illustrations.platen.source_sha256, pdf: integrity.illustrations.platen.pdf_sha256, svg: integrity.illustrations.platen.svg_sha256 }, {
    source: "adbaa7ad801fa3a4b6b0721610e29b86a2e7d31892b277b35b2a2190536ad967",
    pdf: "0af202d20e2226543385958d63249b6e3e65dd927059632c208f12be26e0f136",
    svg: "e0b6e871ce401c375b7f41178aa86b9b60429f009b63d418269316f0cc6d7152",
  });
  for (const [key, path] of Object.entries(illustrationFiles("platen"))) {
    assert.equal(sha256(readFileSync(join(figuresPath, path))), integrity.illustrations.platen[`${key}_sha256`], path);
  }
});

test("F3: the reference implementation status records the adopted platen without claiming every role is qualified", () => {
  assert.match(standard.reference_implementation.status, /^adopted: the platen illustration/);
  assert.match(standard.reference_implementation.status, /environmental and other nonmechanical roles await future qualification/);
  assert.deepEqual(standard.roles.qualification.qualified_by_an_adopted_illustration,
    ["specimen", "defined_interface_component", "intermediate_layer", "orientation_vector", "hidden_edges"]);
  for (const role of ["surrounding_medium", "treated_or_exposed_surface", "contextual_component", "contact_surface"]) {
    assert.equal(standard.roles.qualification.qualified_by_an_adopted_illustration.includes(role), false, role);
    assert.ok(standard.roles.qualification.exercised_by_style_self_test.includes(role), role);
  }
  assert.match(standard.roles.qualification.limitation, /Not every graphical role is scientifically qualified/);
});

// Isolated negative tests: a temporary copy of boundary-interface-figures/ with a SYNTHETIC candidate illustration.
const TERM = "synthetic_fixture_interface";
const files = illustrationFiles(TERM);
let fixtureCount = 0;
function syntheticSource() {
  return ["% SYNTHETIC TEST FIXTURE, not a boundary interface type.", "\\documentclass{standalone}", "\\usepackage{tikz}",
    "\\input{civita_geometry_style.tex}", "\\input{civita_test_style.tex}", "\\input{civita_boundary_interface_style.tex}",
    "\\begin{document}\\end{document}", ""].join("\n");
}
function writeChecksums(directory, integrity) {
  const readme = readFileSync(join(directory, "README.md"), "utf8");
  const [head, rest] = readme.split("<!-- checksums:begin -->");
  const tail = rest.split("<!-- checksums:end -->")[1];
  const paths = [...styleFiles(standard), ...Object.keys(integrity.illustrations).flatMap((term) => Object.values(illustrationFiles(term)))];
  const rows = paths.filter((path) => existsSync(join(directory, path))).map((path) => `| \`${path}\` | \`${sha256(readFileSync(join(directory, path)))}\` |`);
  writeFileSync(join(directory, "README.md"), `${head}<!-- checksums:begin -->\n| File | SHA-256 |\n| --- | --- |\n${rows.join("\n")}\n<!-- checksums:end -->${tail}`);
}
function baseFixture() {
  const directory = join(fixtureRoot, String(++fixtureCount));
  cpSync(figuresPath, directory, { recursive: true });
  mkdirSync(join(directory, "generated"), { recursive: true });
  writeFileSync(join(directory, files.source), syntheticSource());
  writeFileSync(join(directory, files.pdf), "%PDF-1.5\n% synthetic\n");
  writeFileSync(join(directory, files.svg), "<?xml version=\"1.0\" encoding=\"UTF-8\"?>\n<svg xmlns=\"http://www.w3.org/2000/svg\"/>\n");
  const integrity = JSON.parse(readFileSync(join(directory, "integrity.json"), "utf8"));
  integrity.illustrations[TERM] = { status: "candidate_pending_adoption" };
  for (const [key, path] of Object.entries(files)) {
    integrity.illustrations[TERM][key] = `boundary-interface-figures/${path}`;
    integrity.illustrations[TERM][`${key}_sha256`] = sha256(readFileSync(join(directory, path)));
  }
  writeFileSync(join(directory, "integrity.json"), JSON.stringify(integrity, null, 2));
  writeChecksums(directory, integrity);
  return directory;
}
function run(directory, overrides = {}) {
  return validateBoundaryInterfaceFigureFiles({ figuresDir: directory, standard: overrides.standard ?? standard, vocabulary: overrides.vocabulary ?? vocabulary });
}
function fixture(defect, overrides) {
  const directory = baseFixture();
  assert.deepEqual(run(directory), [], "the unmodified synthetic fixture is consistent");
  defect?.(directory);
  return run(directory, overrides);
}
const editIntegrity = (directory, edit) => {
  const integrity = JSON.parse(readFileSync(join(directory, "integrity.json"), "utf8"));
  edit(integrity);
  writeFileSync(join(directory, "integrity.json"), JSON.stringify(integrity, null, 2));
};
const escape = (text) => text.replace(/[.*+?^${}()|[\]\\]/g, "\\$&");
const detects = (findings, ...patterns) => {
  assert.ok(findings.length > 0, "the defect must be detected");
  for (const pattern of patterns) assert.ok(findings.some((finding) => pattern.test(finding)), `${pattern} not in: ${findings.join("; ")}`);
};

test("positive: a correctly recorded synthetic candidate illustration is consistent", () => {
  assert.deepEqual(fixture(), []);
});

test("negative: a missing TikZ source is detected", () => {
  detects(fixture((dir) => rmSync(join(dir, files.source))), new RegExp(`^${escape(files.source)} is missing \\(required\\)`),
    new RegExp(`^README\\.md records ${escape(files.source)}, which does not exist`));
});

test("negative: missing generated assets are detected", () => {
  for (const path of [files.pdf, files.svg]) {
    detects(fixture((dir) => rmSync(join(dir, path))), new RegExp(`^${escape(path)} is missing \\(required\\)`));
  }
  detects(fixture((dir) => rmSync(join(dir, "generated"), { recursive: true })), /^generated\/ is missing/);
});

test("negative: incorrect checksums are detected", () => {
  for (const path of Object.values(files)) {
    detects(fixture((dir) => appendFileSync(join(dir, path), "\n")), new RegExp(`^${escape(path)}: checksum mismatch with README\\.md`),
      new RegExp(`^${escape(path)}: checksum mismatch with integrity\\.json`));
  }
  detects(fixture((dir) => editIntegrity(dir, (integrity) => { integrity.illustrations[TERM].svg_sha256 = "0".repeat(64); })),
    new RegExp(`^${escape(files.svg)}: integrity\\.json and README\\.md record different checksums`));
  detects(fixture((dir) => appendFileSync(join(dir, "tikz/civita_boundary_interface_style.tex"), "%\n")),
    /^tikz\/civita_boundary_interface_style\.tex: checksum mismatch with README\.md/, /^tikz\/civita_boundary_interface_style\.tex: checksum mismatch with integrity\.json/);
});

test("negative: a modified or missing pinned style is detected", () => {
  detects(fixture((dir) => appendFileSync(join(dir, "tikz/civita_test_style.tex"), "%\n")), /^tikz\/civita_test_style\.tex: does not match its pinned Git blob/);
  detects(fixture((dir) => rmSync(join(dir, "tikz/civita_geometry_style.tex"))), /^tikz\/civita_geometry_style\.tex is missing \(required\)/);
});

test("negative: invalid or inconsistent filenames are detected", () => {
  const cases = [
    [files.pdf, `generated/${TERM.replaceAll("_", "-")}.pdf`],
    [files.svg, `generated/${TERM.toUpperCase()}.svg`],
    [files.source, `tikz/${TERM}.TEX`],
    [files.pdf, `tikz/${TERM}.pdf`],
    [files.source, `generated/${TERM}.tex`],
  ];
  for (const [from, to] of cases) {
    detects(fixture((dir) => renameSync(join(dir, from), join(dir, to))), new RegExp(`^${escape(to)} is incorrectly named`),
      new RegExp(`^${escape(from)} is missing \\(required\\)`));
  }
  detects(fixture((dir) => writeFileSync(join(dir, "generated/platen.png"), "")), /^generated\/platen\.png is incorrectly named/);
  detects(fixture((dir) => writeFileSync(join(dir, "tikz/stray_interface.tex"), "%\n")), /^tikz\/stray_interface\.tex is unregistered/,
    /^tikz\/stray_interface\.tex is not recorded in README\.md/);
  detects(fixture((dir) => editIntegrity(dir, (integrity) => { integrity.illustrations["Bad-Name"] = integrity.illustrations[TERM]; })),
    /^integrity\.json: Bad-Name is not a canonical/);
});

test("negative: missing required standard metadata is detected", () => {
  for (const key of ["version", "status", "decision_record", "id"]) {
    const broken = clone(standard);
    delete broken.metadata[key];
    detects(validateStandard(broken), new RegExp(`^standard: metadata\\.${key} is missing`));
  }
  const wrongVersion = clone(standard);
  wrongVersion.metadata.version = "1.1.0";
  detects(validateStandard(wrongVersion), /metadata\.version must be 1\.0\.0/);
  const untraced = clone(standard);
  delete untraced.decision_traceability["BIF-D07"];
  detects(validateStandard(untraced), /decision_traceability\.BIF-D07 is missing/);
  const dangling = clone(standard);
  dangling.decision_traceability["BIF-D01"] = ["no_such_section"];
  detects(validateStandard(dangling), /BIF-D01 references missing section no_such_section/);
  const fixed = clone(standard);
  fixed.panel_organization.fixed_layout = true;
  detects(validateStandard(fixed), /panel organization must be flexible/);
  const noTikz = clone(standard);
  noTikz.tikz_implementation.latex_tikz_mandatory = false;
  detects(validateStandard(noTikz), /LaTeX\/TikZ must be mandatory/);
});

test("negative: invalid asset references are detected", () => {
  detects(fixture((dir) => editIntegrity(dir, (integrity) => { integrity.illustrations[TERM].pdf = `boundary-interface-figures/generated/other.pdf`; })),
    new RegExp(`^integrity\\.json: ${TERM}\\.pdf must be boundary-interface-figures/${escape(files.pdf)}`));
  detects(fixture((dir) => editIntegrity(dir, (integrity) => { delete integrity.illustrations[TERM].source_sha256; })),
    new RegExp(`^integrity\\.json: ${TERM}\\.source_sha256 is missing or malformed`));
  detects(fixture((dir) => editIntegrity(dir, (integrity) => { integrity.illustrations[TERM].status = "approved"; })),
    new RegExp(`^integrity\\.json: ${TERM}\\.status must be one of`));
  detects(fixture((dir) => editIntegrity(dir, (integrity) => { delete integrity.styles["tikz/civita_test_style.tex"]; })),
    /^integrity\.json: style tikz\/civita_test_style\.tex is not recorded/);
  detects(fixture((dir) => writeFileSync(join(dir, files.source), syntheticSource().replace("\\input{civita_test_style.tex}\n", ""))),
    new RegExp(`^${escape(files.source)}: must \\\\input the geometry, test and boundary interface styles in that order`));
  detects(fixture((dir) => writeFileSync(join(dir, files.source), `${syntheticSource()}\\immediate\\write18{ls}\n`)),
    new RegExp(`^${escape(files.source)}: shell escape or \\\\write18 is not permitted`));
  detects(fixture((dir) => writeFileSync(join(dir, files.source), syntheticSource().replace("\\input{civita_test_style.tex}", "\\input{civita_test_style.tex}\\input{/abs/path.tex}"))),
    new RegExp(`^${escape(files.source)}: absolute paths are not permitted`));
  detects(fixture((dir) => writeFileSync(join(dir, files.svg), "not svg")), new RegExp(`^${escape(files.svg)} is not an SVG document`));
  detects(fixture((dir) => writeFileSync(join(dir, files.pdf), "not pdf")), new RegExp(`^${escape(files.pdf)} is not a PDF document`));
  detects(fixture((dir) => rmSync(join(dir, "integrity.json"))), /^integrity\.json is missing/);
});

test("negative: unintended registration of a candidate in the production vocabulary is detected", () => {
  const registered = clone(vocabulary);
  registered.entries = [{ term: TERM }];
  detects(fixture(null, { vocabulary: registered }), new RegExp(`^${TERM} is a candidate illustration but is registered in the production Boundary Interface Types vocabulary`));
  const referenced = clone(vocabulary);
  referenced.entries = [{ term: "other_term", illustrations: [{ file: `../boundary-interface-figures/${files.svg}`, caption: "x" }] }];
  detects(fixture(null, { vocabulary: referenced }), /references \.\.\/boundary-interface-figures\/generated\/synthetic_fixture_interface\.svg, which is not an adopted illustration/);
  detects(fixture((dir) => editIntegrity(dir, (integrity) => { integrity.illustrations[TERM].status = "adopted"; })),
    new RegExp(`^${TERM} is recorded as adopted but is not an entry of the production Boundary Interface Types vocabulary`));
});

test("negative: inconsistent adoption and illustration references of the production vocabulary are detected (BI-F13)", () => {
  const unreferenced = clone(vocabulary);
  delete unreferenced.entries[0].illustrations;
  detects(fixture(null, { vocabulary: unreferenced }), /^platen is recorded as adopted but its vocabulary entry does not reference boundary-interface-figures\/generated\/platen\.svg/);
  const pdfReference = clone(vocabulary);
  pdfReference.entries[0].illustrations[0].file = "boundary-interface-figures/generated/platen.pdf";
  detects(fixture(null, { vocabulary: pdfReference }), /references boundary-interface-figures\/generated\/platen\.pdf; its adopted illustration reference must be/);
  // A candidate illustration cannot be published as adopted through the vocabulary.
  const candidateReference = clone(vocabulary);
  candidateReference.entries[0].illustrations.push({ file: `boundary-interface-figures/${files.svg}`, caption: "x" });
  detects(fixture(null, { vocabulary: candidateReference }), /references boundary-interface-figures\/generated\/synthetic_fixture_interface\.svg, which is not an adopted illustration/);
  detects(fixture((dir) => editIntegrity(dir, (integrity) => { integrity.illustrations.platen.status = "candidate_pending_adoption"; })),
    /^platen is a candidate illustration but is registered in the production Boundary Interface Types vocabulary/,
    /references boundary-interface-figures\/generated\/platen\.svg, which is not an adopted illustration/);
  detects(fixture((dir) => writeFileSync(join(dir, "generated/platen.svg"), `${readFileSync(join(figuresPath, "generated/platen.svg"), "utf8")} `)),
    /generated\/platen\.svg: checksum mismatch/);
  detects(fixture((dir) => rmSync(join(dir, "generated/platen.pdf"))), /generated\/platen\.pdf is missing \(required\)/);
});

// F2: the validator runs from the command line, reports findings and fails with a nonzero exit code.
const validatorPath = fileURLToPath(new URL("tools/validation/boundary_interface_figures.mjs", root));
const runCli = (args = []) => spawnSync(process.execPath, [validatorPath, ...args], { encoding: "utf8" });
function cliRoot(defect) {
  const directory = join(fixtureRoot, `cli-${++fixtureCount}`);
  cpSync(figuresPath, join(directory, "boundary-interface-figures"), { recursive: true });
  mkdirSync(join(directory, "concrete-experimental-database-vocab"), { recursive: true });
  cpSync(fileURLToPath(vocabularyUrl), join(directory, "concrete-experimental-database-vocab", "boundary_interface_types.json"));
  defect?.(directory);
  return directory;
}

test("F2: the command line validates the authoritative resources and exits with 0", () => {
  const result = runCli();
  assert.equal(result.status, 0, result.stderr);
  assert.match(result.stdout, /Boundary Interface figure validation passed/);
  assert.match(result.stdout, /platen \(adopted\)/);
  assert.equal(result.stderr, "");
  const copy = runCli(["--root", cliRoot()]);
  assert.equal(copy.status, 0, copy.stderr);
});

test("F2: the command line reports findings and exits nonzero on invalid resources", () => {
  const svg = runCli(["--root", cliRoot((dir) => appendFileSync(join(dir, "boundary-interface-figures/generated/platen.svg"), " "))]);
  assert.equal(svg.status, 1);
  assert.match(svg.stderr, /failed with \d+ finding/);
  assert.match(svg.stderr, /generated\/platen\.svg: checksum mismatch/);
  const status = runCli(["--root", cliRoot((dir) => {
    const path = join(dir, "boundary-interface-figures/integrity.json");
    writeFileSync(path, readFileSync(path, "utf8").replace("\"adopted\"", "\"candidate_pending_adoption\""));
  })]);
  assert.equal(status.status, 1);
  assert.match(status.stderr, /platen is a candidate illustration but is registered/);
  const metadata = runCli(["--root", cliRoot((dir) => {
    const path = join(dir, "boundary-interface-figures/boundary_interface_figure_design_standard.json");
    const edited = JSON.parse(readFileSync(path, "utf8"));
    edited.metadata.status = "released";
    writeFileSync(path, JSON.stringify(edited));
  })]);
  assert.equal(metadata.status, 1);
  assert.match(metadata.stderr, /metadata\.status must be draft/);
  const missing = runCli(["--root", cliRoot((dir) => rmSync(join(dir, "concrete-experimental-database-vocab"), { recursive: true }))]);
  assert.equal(missing.status, 2);
  assert.match(missing.stderr, /could not load its resources/);
  assert.equal(runCli(["--unknown"]).status, 2);
});

test("F2: importing the validator runs no validation and does not terminate the importer", () => {
  const script = `await import(${JSON.stringify(new URL("tools/validation/boundary_interface_figures.mjs", root).href)}); console.log("importer continued");`;
  const result = spawnSync(process.execPath, ["--input-type=module", "-e", script], { encoding: "utf8" });
  assert.equal(result.status, 0, result.stderr);
  assert.equal(result.stdout, "importer continued\n");
  assert.equal(result.stderr, "");
});

// Compilation of the synthetic style self-test (BIF-D11, BIF-D13), when the documented toolchain is installed.
const hasTool = (tool, args) => spawnSync(tool, args, { stdio: "ignore" }).status === 0;
const toolchain = hasTool("pdflatex", ["--version"]) && hasTool("pdftocairo", ["-v"]);
test("style self-test compiles without shell escape, rebuilds byte-identically and converts to a compact vector SVG", { skip: toolchain ? false : "pdflatex or pdftocairo not installed" }, () => {
  const build = (name) => {
    const out = join(fixtureRoot, `selftest-${name}`);
    mkdirSync(out, { recursive: true });
    execFileSync("pdflatex", ["-halt-on-error", "-no-shell-escape", "-interaction=nonstopmode", `-output-directory=${out}`, selftestPath],
      { cwd: join(figuresPath, "tikz"), env: { ...process.env, SOURCE_DATE_EPOCH: "0" }, stdio: "pipe" });
    return join(out, "boundary_interface_figure_style_selftest");
  };
  const first = build("1");
  const second = build("2");
  const log = readFileSync(`${first}.log`, "utf8");
  assert.doesNotMatch(log, /^! /m, "no TeX error");
  assert.doesNotMatch(log, /undefined|Missing character|Font .* not found/i, "no undefined references or missing fonts");
  assert.equal(sha256(readFileSync(`${first}.pdf`)), sha256(readFileSync(`${second}.pdf`)), "two clean builds are byte-identical");
  execFileSync("pdftocairo", ["-svg", `${first}.pdf`, `${first}.svg`]);
  const svg = readFileSync(`${first}.svg`, "utf8");
  assert.match(svg, /^<\?xml[^>]*\?>\s*<svg\b/);
  assert.doesNotMatch(svg, /<image\b/, "no rasterized content");
  assert.ok(svg.length < 300000, `compact SVG (${svg.length} bytes)`);
});
