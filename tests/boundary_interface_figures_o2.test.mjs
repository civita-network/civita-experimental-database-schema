// Regression configurations for observation O2 (BI-T09 independent audit BI-A04; corrective task BI-T09.4; BI-F13):
// the Boundary Interface figure integrity command line must not accept a figure file that is, or resolves through, a
// symbolic link, in particular one whose target escapes the repository or the authorized figure subdirectory.
//
// Every configuration runs on an isolated temporary copy of the authoritative resources; the authoritative checkout is
// never modified (verified after the tests). Symbolic links whose target stays inside the authorized directory are
// rejected as well, consistently with the BI-F13 companion reader readContainedRepositoryFile(), which refuses every
// symbolic link component (tests/boundary_interfaces.test.mjs, "inside_link.md").
import assert from "node:assert/strict";
import { spawnSync } from "node:child_process";
import { cpSync, mkdirSync, mkdtempSync, readFileSync, readdirSync, renameSync, rmSync, symlinkSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { after, test } from "node:test";
import { fileURLToPath } from "node:url";
import { readContainedFigureFile, sha256, validateRepositoryFigures } from "../tools/validation/boundary_interface_figures.mjs";

const root = fileURLToPath(new URL("../", import.meta.url));
const cli = join(root, "tools", "validation", "boundary_interface_figures.mjs");
const FIGURES = "boundary-interface-figures";
const VOCABULARY = join("concrete-experimental-database-vocab", "boundary_interface_types.json");
const SVG = join(FIGURES, "generated", "platen.svg");
const ACCEPTED_SVG_SHA256 = "e0b6e871ce401c375b7f41178aa86b9b60429f009b63d418269316f0cc6d7152";

const snapshot = () => {
  const files = {};
  const walk = (directory, prefix) => {
    for (const entry of readdirSync(directory, { withFileTypes: true })) {
      if (entry.isDirectory()) walk(join(directory, entry.name), `${prefix}${entry.name}/`);
      else files[`${prefix}${entry.name}`] = sha256(readFileSync(join(directory, entry.name)));
    }
  };
  walk(join(root, FIGURES), `${FIGURES}/`);
  files[VOCABULARY] = sha256(readFileSync(join(root, VOCABULARY)));
  return files;
};
const before = snapshot();
const workspace = mkdtempSync(join(tmpdir(), "civita-bi-o2-"));
after(() => {
  rmSync(workspace, { recursive: true, force: true });
  assert.deepEqual(snapshot(), before, "the authoritative figure directory and vocabulary must not change");
});

let counter = 0;
// A temporary repository containing a copy of the figure directory and the vocabulary, plus a sibling outside/.
function fixture() {
  const base = join(workspace, `case-${counter += 1}`);
  const repository = join(base, "repository");
  mkdirSync(join(repository, "concrete-experimental-database-vocab"), { recursive: true });
  cpSync(join(root, FIGURES), join(repository, FIGURES), { recursive: true });
  cpSync(join(root, VOCABULARY), join(repository, VOCABULARY));
  mkdirSync(join(base, "outside"));
  return { base, repository, outside: join(base, "outside") };
}
const run = (repository) => spawnSync(process.execPath, [cli, "--root", repository], { encoding: "utf8" });
// Replaces a repository file by a symbolic link to target (an identical copy, so only containment can fail).
function replaceWithLink(repository, relative, target) {
  const path = join(repository, relative);
  rmSync(path);
  symlinkSync(target, path);
}

test("O2 valid: the canonical platen assets pass the command line and the contained reader", () => {
  const result = run(root);
  assert.equal(result.status, 0, result.stderr);
  assert.match(result.stdout, /validation passed.*platen \(adopted\)/);
  const { repository } = fixture();
  assert.equal(run(repository).status, 0);
  const svg = readContainedFigureFile(join(root, FIGURES), "generated/platen.svg");
  assert.equal(svg.error, undefined);
  assert.equal(sha256(svg.bytes), ACCEPTED_SVG_SHA256);
  for (const relative of ["tikz/platen.tex", "generated/platen.pdf", "integrity.json", "README.md"]) {
    assert.equal(readContainedFigureFile(join(root, FIGURES), relative).error, undefined, relative);
  }
});

test("O2 absolute paths and parent-directory traversal are rejected by the contained reader", () => {
  const figures = join(root, FIGURES);
  assert.match(readContainedFigureFile(figures, join(root, SVG)).error, /relative path/);
  assert.match(readContainedFigureFile(figures, "/etc/hostname").error, /relative path/);
  assert.match(readContainedFigureFile(figures, "C:/figures/platen.svg").error, /relative path/);
  assert.match(readContainedFigureFile(figures, "generated\\platen.svg").error, /relative path/);
  assert.match(readContainedFigureFile(figures, "../README.md").error, /parent directory/);
  assert.match(readContainedFigureFile(figures, "generated/../integrity.json").error, /parent directory/);
  assert.match(readContainedFigureFile(figures, "generated/./platen.svg").error, /empty or \. segments/);
  assert.match(readContainedFigureFile(figures, "generated//platen.svg").error, /empty or \. segments/);
  assert.match(readContainedFigureFile(figures, "").error, /nonempty/);
  assert.match(readContainedFigureFile(figures, "generated/absent.svg").error, /does not exist/);
  assert.match(readContainedFigureFile(figures, "generated").error, /not a regular file/);
});

test("O2 reproduced defect: an SVG symbolic link escaping the repository is rejected (previously exit 0)", () => {
  const { repository, outside } = fixture();
  const copy = join(outside, "platen.svg");
  cpSync(join(root, SVG), copy);
  replaceWithLink(repository, SVG, copy);
  const result = run(repository);
  assert.equal(result.status, 1);
  assert.match(result.stderr, /generated\/platen\.svg must not be or resolve through a symbolic link/);
});

test("O2 symbolic links escaping the authorized directory while remaining in the repository are rejected", () => {
  // generated/platen.svg -> an identical copy at the repository root.
  const first = fixture();
  cpSync(join(root, SVG), join(first.repository, "platen.svg"));
  replaceWithLink(first.repository, SVG, join(first.repository, "platen.svg"));
  assert.equal(run(first.repository).status, 1);
  // tikz/platen.tex -> a copy placed in generated/ (inside the figure directory, outside tikz/), relative target.
  const second = fixture();
  cpSync(join(root, FIGURES, "tikz", "platen.tex"), join(second.repository, FIGURES, "platen_copy.tex"));
  replaceWithLink(second.repository, join(FIGURES, "tikz", "platen.tex"), "../platen_copy.tex");
  const result = run(second.repository);
  assert.equal(result.status, 1);
  assert.match(result.stderr, /tikz\/platen\.tex must not be or resolve through a symbolic link/);
  // A linked authorized subdirectory and a linked integrity register.
  const third = fixture();
  renameSync(join(third.repository, FIGURES, "generated"), join(third.repository, "generated_elsewhere"));
  symlinkSync(join(third.repository, "generated_elsewhere"), join(third.repository, FIGURES, "generated"));
  assert.match(run(third.repository).stderr, /generated\/ must not be a symbolic link/);
  const fourth = fixture();
  cpSync(join(root, FIGURES, "integrity.json"), join(fourth.outside, "integrity.json"));
  replaceWithLink(fourth.repository, join(FIGURES, "integrity.json"), join(fourth.outside, "integrity.json"));
  assert.match(run(fourth.repository).stderr, /integrity\.json must not be or resolve through a symbolic link/);
});

test("O2 nested symbolic-link chains are rejected", () => {
  const { repository, outside } = fixture();
  cpSync(join(root, SVG), join(outside, "platen.svg"));
  symlinkSync(join(outside, "platen.svg"), join(outside, "hop2.svg"));
  symlinkSync(join(outside, "hop2.svg"), join(repository, "hop1.svg"));
  replaceWithLink(repository, SVG, join(repository, "hop1.svg"));
  const result = run(repository);
  assert.equal(result.status, 1);
  assert.match(result.stderr, /generated\/platen\.svg must not be or resolve through a symbolic link/);
});

test("O2 broken symbolic links are rejected", () => {
  const { repository, outside } = fixture();
  replaceWithLink(repository, SVG, join(outside, "absent.svg"));
  const result = run(repository);
  assert.equal(result.status, 1);
  assert.match(result.stderr, /generated\/platen\.svg must not be or resolve through a symbolic link/);
  const second = fixture();
  replaceWithLink(second.repository, join(FIGURES, "README.md"), join(second.outside, "absent.md"));
  assert.match(run(second.repository).stderr, /README\.md must not be or resolve through a symbolic link/);
});

test("O2 symbolic links resolving entirely inside the authorized directory are rejected, as in the BI-F13 reader", () => {
  const { repository } = fixture();
  cpSync(join(repository, SVG), join(repository, FIGURES, "generated", "platen_copy.svg"));
  replaceWithLink(repository, SVG, "platen_copy.svg");
  const result = run(repository);
  assert.equal(result.status, 1);
  assert.match(result.stderr, /generated\/platen\.svg must not be or resolve through a symbolic link/);
});

test("O2 a linked figure directory, standard or vocabulary cannot be loaded (exit 2)", () => {
  const first = fixture();
  renameSync(join(first.repository, FIGURES), join(first.outside, FIGURES));
  symlinkSync(join(first.outside, FIGURES), join(first.repository, FIGURES));
  const linkedDirectory = run(first.repository);
  assert.equal(linkedDirectory.status, 2);
  assert.match(linkedDirectory.stderr, /boundary-interface-figures\/ must not be a symbolic link/);
  assert.throws(() => validateRepositoryFigures(first.repository), /must not be a symbolic link/);
  const second = fixture();
  cpSync(join(root, VOCABULARY), join(second.outside, "vocabulary.json"));
  replaceWithLink(second.repository, VOCABULARY, join(second.outside, "vocabulary.json"));
  const linkedVocabulary = run(second.repository);
  assert.equal(linkedVocabulary.status, 2);
  assert.match(linkedVocabulary.stderr, /boundary_interface_types\.json must not be or resolve through a symbolic link/);
  const third = fixture();
  const standard = join(FIGURES, "boundary_interface_figure_design_standard.json");
  cpSync(join(root, standard), join(third.outside, "standard.json"));
  replaceWithLink(third.repository, standard, join(third.outside, "standard.json"));
  assert.equal(run(third.repository).status, 2);
});

test("O2 figure integrity verification is preserved: a modified regular SVG is still a checksum mismatch", () => {
  const { repository } = fixture();
  writeFileSync(join(repository, SVG), `${readFileSync(join(root, SVG), "utf8")}<!-- SYNTHETIC modification -->\n`);
  const result = run(repository);
  assert.equal(result.status, 1);
  assert.match(result.stderr, /generated\/platen\.svg: checksum mismatch/);
});
