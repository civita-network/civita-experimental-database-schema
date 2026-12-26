// File-level consistency of the canonical test type illustrations (CIVITA Test Figure Design Standard,
// test-figures/test_figure_design_standard.json, validation rule files_and_checksums; audit finding TF-A03).
//
// validateTestFigureFiles() establishes bidirectional consistency among
//   1. the approved terms of the Test Types vocabulary,
//   2. the files actually present in tikz/ and generated/,
//   3. the checksum table of README.md, and
//   4. integrity.json,
// and verifies every recorded SHA-256 checksum. The authorized shared styles are the only files in tikz/ that do not
// belong to a term; they are recorded in README.md but not in integrity.json, which is keyed by term. The function only
// reads the directory it is given and returns a list of findings (empty when consistent).
import { createHash } from "node:crypto";
import { existsSync, readFileSync, readdirSync, statSync } from "node:fs";
import { join } from "node:path";

export const ILLUSTRATION_DIRECTORIES = ["tikz", "generated"];
const TERM_PATTERN = /^[a-z][a-z0-9]*(?:_[a-z0-9]+)*$/;

export const sha256 = (buffer) => createHash("sha256").update(buffer).digest("hex");

// Expected files of one term, relative to test-figures/.
export function illustrationFiles(term) {
  return { source: `tikz/${term}.tex`, pdf: `generated/${term}.pdf`, svg: `generated/${term}.svg` };
}

// Authorized shared styles, relative to test-figures/, read from the standard.
export function sharedStyleFiles(standard) {
  const implementation = standard.tikz_implementation;
  return [implementation.shared_test_style_path, implementation.pinned_geometry_style.path]
    .map((path) => path.replace(/^test-figures\//, ""));
}

// Checksum table between <!-- checksums:begin --> and <!-- checksums:end -->: Map(path -> sha256), plus findings.
export function parseReadmeChecksums(readme) {
  const findings = [];
  const entries = new Map();
  const block = readme.split("<!-- checksums:begin -->")[1]?.split("<!-- checksums:end -->")[0];
  if (block === undefined) return { entries, findings: ["README.md: the checksum block is missing"] };
  for (const line of block.split("\n")) {
    if (!line.startsWith("| `")) continue;
    const match = line.match(/^\| `([^`]+)` \| `([0-9a-f]{64})` \|$/);
    if (!match) { findings.push(`README.md: malformed checksum row: ${line}`); continue; }
    if (entries.has(match[1])) findings.push(`README.md: duplicate checksum entry ${match[1]}`);
    entries.set(match[1], match[2]);
  }
  return { entries, findings };
}

function listFiles(figuresDir, findings) {
  const present = [];
  for (const directory of ILLUSTRATION_DIRECTORIES) {
    const absolute = join(figuresDir, directory);
    if (!existsSync(absolute)) { findings.push(`${directory}/ is missing`); continue; }
    for (const name of readdirSync(absolute).sort()) {
      const path = `${directory}/${name}`;
      if (statSync(join(absolute, name)).isDirectory()) findings.push(`${path}/ is an unexpected subdirectory`);
      else present.push(path);
    }
  }
  return present;
}

// Classify a file present in tikz/ or generated/: a shared style, the file of an approved term, or a finding.
function classify(path, terms, sharedStyles) {
  if (sharedStyles.includes(path)) return null;
  const [directory, name] = path.split("/");
  const extensions = directory === "tikz" ? ["tex"] : ["pdf", "svg"];
  const match = name.match(/^(.+)\.([^.]+)$/);
  if (!match || !extensions.includes(match[2]) || !TERM_PATTERN.test(match[1])) {
    return `${path} is incorrectly named: ${directory}/ may contain only ` +
      `${extensions.map((extension) => `<term>.${extension}`).join(" and ")} for approved Test Types terms` +
      (directory === "tikz" ? " and the authorized shared styles" : "");
  }
  if (!terms.includes(match[1])) return `${path} is unregistered: ${match[1]} is not an approved Test Types term`;
  return null;
}

export function validateTestFigureFiles({ figuresDir, terms, sharedStyles }) {
  const findings = [];
  const read = (path) => readFileSync(join(figuresDir, path));
  const present = listFiles(figuresDir, findings);
  const presentSet = new Set(present);

  // Files present -> approved terms or authorized shared styles.
  for (const path of present) {
    const finding = classify(path, terms, sharedStyles);
    if (finding) findings.push(finding);
  }

  // Approved terms and shared styles -> files present.
  const expected = [...sharedStyles];
  for (const term of terms) expected.push(...Object.values(illustrationFiles(term)));
  for (const path of expected) if (!presentSet.has(path)) findings.push(`${path} is missing (required)`);

  // README checksum table <-> files present; checksums.
  const readmePath = join(figuresDir, "README.md");
  const { entries: readme, findings: readmeFindings } = existsSync(readmePath)
    ? parseReadmeChecksums(readFileSync(readmePath, "utf8")) : { entries: new Map(), findings: ["README.md is missing"] };
  findings.push(...readmeFindings);
  for (const path of present) if (!readme.has(path)) findings.push(`${path} is not recorded in README.md`);
  for (const [path, checksum] of readme) {
    if (!presentSet.has(path)) findings.push(`README.md records ${path}, which does not exist`);
    else if (sha256(read(path)) !== checksum) findings.push(`${path}: checksum mismatch with README.md`);
  }

  // integrity.json <-> approved terms and files present; checksums and agreement with README.md.
  const integrityPath = join(figuresDir, "integrity.json");
  let integrity = {};
  if (!existsSync(integrityPath)) findings.push("integrity.json is missing");
  else {
    try { integrity = JSON.parse(readFileSync(integrityPath, "utf8")); }
    catch (error) { findings.push(`integrity.json is not valid JSON: ${error.message}`); }
  }
  for (const term of terms) if (!(term in integrity)) findings.push(`integrity.json has no record for ${term}`);
  for (const [term, record] of Object.entries(integrity)) {
    if (!terms.includes(term)) { findings.push(`integrity.json records ${term}, which is not an approved Test Types term`); continue; }
    for (const [key, path] of Object.entries(illustrationFiles(term))) {
      if (record[key] !== `test-figures/${path}`) findings.push(`integrity.json: ${term}.${key} must be test-figures/${path}`);
      const checksum = record[`${key}_sha256`];
      if (!presentSet.has(path)) continue; // reported as missing above
      if (checksum !== sha256(read(path))) findings.push(`${path}: checksum mismatch with integrity.json`);
      if (readme.has(path) && checksum !== readme.get(path)) findings.push(`${path}: integrity.json and README.md record different checksums`);
    }
  }
  for (const path of present) {
    const term = path.match(/^(?:tikz|generated)\/([^/]+)\.(?:tex|pdf|svg)$/)?.[1];
    if (sharedStyles.includes(path) || !terms.includes(term)) continue;
    const key = Object.entries(illustrationFiles(term)).find(([, file]) => file === path)?.[0];
    if (key && !integrity[term]?.[key]) findings.push(`${path} is not recorded in integrity.json`);
  }
  return [...new Set(findings)];
}
