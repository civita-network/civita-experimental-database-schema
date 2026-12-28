// File-level and status consistency of the canonical boundary interface illustrations (CIVITA Boundary Interface Figure
// Design Standard, boundary-interface-figures/boundary_interface_figure_design_standard.json; CIVITA-ADR-EDB-0019,
// BIF-D12, BIF-D13 technical verification, BIF-D15, BIF-D16).
//
// validateBoundaryInterfaceFigureFiles() establishes bidirectional consistency among
//   1. the illustrations recorded in integrity.json (each with a status: candidate_pending_adoption or adopted),
//   2. the files actually present in tikz/ and generated/,
//   3. the checksum table of README.md, and
//   4. the shared and pinned styles recorded in integrity.json and in the standard,
// verifies every recorded SHA-256 checksum and Git blob, and checks candidate isolation against the production Boundary
// Interface Types vocabulary: a candidate term must not be a vocabulary entry and no entry may reference a file of this
// directory while it is a candidate; an adopted term must be a vocabulary entry whose illustration reference is its
// adopted SVG (BI-F13). The function only reads what it is given and returns a list of findings (empty when consistent).
// It never modifies files.
//
// Command line (maintenance finding F2): `node tools/validation/boundary_interface_figures.mjs [--root <repository>]`
// loads the standard, integrity register and production vocabulary of the repository (default: this checkout), runs
// validateStandard() and validateBoundaryInterfaceFigureFiles(), prints the result and exits with 0 only when there is
// no finding (1: findings; 2: the resources cannot be loaded or the arguments are invalid). Importing the module runs
// nothing and never terminates the importing process.
import { createHash } from "node:crypto";
import { existsSync, readFileSync, readdirSync, realpathSync, statSync } from "node:fs";
import { join, resolve } from "node:path";
import { fileURLToPath } from "node:url";

export const ILLUSTRATION_DIRECTORIES = ["tikz", "generated"];
export const STATUSES = ["candidate_pending_adoption", "adopted"];
const TERM_PATTERN = /^[a-z][a-z0-9]*(?:_[a-z0-9]+)*$/;
const SHA256_PATTERN = /^[0-9a-f]{64}$/;
const PREFIX = "boundary-interface-figures/";

export const sha256 = (buffer) => createHash("sha256").update(buffer).digest("hex");
export const gitBlob = (buffer) => createHash("sha1").update(`blob ${buffer.length}\0`).update(buffer).digest("hex");

// Expected files of one term, relative to boundary-interface-figures/.
export function illustrationFiles(term) {
  return { source: `tikz/${term}.tex`, pdf: `generated/${term}.pdf`, svg: `generated/${term}.svg` };
}

// Authorized style files, relative to boundary-interface-figures/, read from the standard: the shared style and the
// pinned inherited styles, in load order.
export function styleFiles(standard) {
  const implementation = standard?.tikz_implementation ?? {};
  const paths = [implementation.shared_style_path, ...Object.values(implementation.pinned_styles ?? {}).map((style) => style?.path)];
  return paths.filter((path) => typeof path === "string").map((path) => path.replace(PREFIX, ""));
}

// Required metadata and structural commitments of the standard (BIF-D03, BIF-D11, BIF-D16, CIVITA-ADR-0004).
export function validateStandard(standard) {
  const findings = [];
  const metadata = standard?.metadata ?? {};
  for (const key of ["id", "title", "description", "type", "version", "status", "repository", "decision_record", "approval"]) {
    if (typeof metadata[key] !== "string" || metadata[key].length === 0) findings.push(`standard: metadata.${key} is missing`);
  }
  if (metadata.id !== undefined && metadata.id !== "civita.experimental.boundary_interface_figure_design_standard") findings.push("standard: metadata.id is incorrect");
  if (metadata.version !== undefined && metadata.version !== "1.0.0") findings.push("standard: metadata.version must be 1.0.0 (CIVITA-ADR-0004)");
  if (metadata.status !== undefined && metadata.status !== "draft") findings.push("standard: metadata.status must be draft (CIVITA-ADR-0004)");
  if (metadata.decision_record !== undefined && metadata.decision_record !== "CIVITA-ADR-EDB-0019") findings.push("standard: metadata.decision_record must be CIVITA-ADR-EDB-0019");
  const trace = standard?.decision_traceability ?? {};
  for (let index = 1; index <= 16; index += 1) {
    const id = `BIF-D${String(index).padStart(2, "0")}`;
    const sections = trace[id];
    if (!Array.isArray(sections) || sections.length === 0) { findings.push(`standard: decision_traceability.${id} is missing`); continue; }
    for (const section of sections) {
      const resolved = section.split(".").reduce((node, key) => (node && typeof node === "object" ? node[key] : undefined), standard);
      if (resolved === undefined) findings.push(`standard: decision_traceability.${id} references missing section ${section}`);
    }
  }
  for (const id of Object.keys(trace)) if (!/^BIF-D(0[1-9]|1[0-6])$/.test(id)) findings.push(`standard: decision_traceability has unknown decision ${id}`);
  const implementation = standard?.tikz_implementation ?? {};
  if (implementation.authoritative_source_format !== "latex_tikz" || implementation.latex_tikz_mandatory !== true) findings.push("standard: LaTeX/TikZ must be mandatory (BIF-D11)");
  if (implementation.build?.shell_escape !== false) findings.push("standard: shell escape must be disabled");
  if (standard?.panel_organization?.fixed_layout !== false || standard?.panel_organization?.panel_count !== "flexible") findings.push("standard: the panel organization must be flexible (BIF-D03)");
  if (standard?.applicability?.illustration_required !== "conditional") findings.push("standard: illustrations must be conditionally required (BI-F02)");
  if (styleFiles(standard).length !== 3) findings.push("standard: the shared style and two pinned styles must be defined");
  return findings;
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

// Production vocabulary entries: terms and every string value that names a file of boundary-interface-figures/.
function vocabularyReferences(vocabulary) {
  const entries = Array.isArray(vocabulary?.entries) ? vocabulary.entries : [];
  const terms = entries.map((entry) => entry?.term).filter((term) => typeof term === "string");
  const references = [];
  const visit = (node) => {
    if (typeof node === "string") { if (node.includes(PREFIX) || /(^|\/)boundary-interface-figures\//.test(node)) references.push(node); }
    else if (Array.isArray(node)) node.forEach(visit);
    else if (node && typeof node === "object") Object.values(node).forEach(visit);
  };
  visit(entries);
  return { terms, references };
}

function listFiles(figuresDir, findings, generatedOptional) {
  const present = [];
  for (const directory of ILLUSTRATION_DIRECTORIES) {
    const absolute = join(figuresDir, directory);
    if (!existsSync(absolute)) {
      if (!(directory === "generated" && generatedOptional)) findings.push(`${directory}/ is missing`);
      continue;
    }
    for (const name of readdirSync(absolute).sort()) {
      const path = `${directory}/${name}`;
      if (statSync(join(absolute, name)).isDirectory()) findings.push(`${path}/ is an unexpected subdirectory`);
      else present.push(path);
    }
  }
  return present;
}

export function validateBoundaryInterfaceFigureFiles({ figuresDir, standard, vocabulary }) {
  const findings = [];
  const read = (path) => readFileSync(join(figuresDir, path));
  const styles = styleFiles(standard);

  // integrity.json
  const integrityPath = join(figuresDir, "integrity.json");
  let integrity = {};
  if (!existsSync(integrityPath)) findings.push("integrity.json is missing");
  else {
    try { integrity = JSON.parse(readFileSync(integrityPath, "utf8")); }
    catch (error) { findings.push(`integrity.json is not valid JSON: ${error.message}`); }
  }
  const illustrations = integrity.illustrations;
  const recordedStyles = integrity.styles;
  if (!illustrations || typeof illustrations !== "object" || Array.isArray(illustrations)) findings.push("integrity.json: illustrations must be an object keyed by term");
  if (!recordedStyles || typeof recordedStyles !== "object" || Array.isArray(recordedStyles)) findings.push("integrity.json: styles must be an object keyed by path");
  for (const key of Object.keys(integrity)) if (!["illustrations", "styles"].includes(key)) findings.push(`integrity.json: unexpected key ${key}`);
  const records = illustrations && typeof illustrations === "object" ? illustrations : {};
  const terms = Object.keys(records);

  // Files present.
  const present = listFiles(figuresDir, findings, terms.length === 0);
  const presentSet = new Set(present);

  // Files present -> recorded illustrations or authorized styles.
  for (const path of present) {
    if (styles.includes(path)) continue;
    const [directory, name] = path.split("/");
    const extensions = directory === "tikz" ? ["tex"] : ["pdf", "svg"];
    const match = name.match(/^(.+)\.([^.]+)$/);
    if (!match || !extensions.includes(match[2]) || !TERM_PATTERN.test(match[1])) {
      findings.push(`${path} is incorrectly named: ${directory}/ may contain only ` +
        `${extensions.map((extension) => `<term>.${extension}`).join(" and ")} for recorded illustrations` +
        (directory === "tikz" ? " and the authorized styles" : ""));
    } else if (!terms.includes(match[1])) findings.push(`${path} is unregistered: ${match[1]} is not recorded in integrity.json`);
  }

  // Recorded illustrations and styles -> files present.
  for (const path of styles) if (!presentSet.has(path)) findings.push(`${path} is missing (required)`);
  for (const term of terms) {
    if (!TERM_PATTERN.test(term)) findings.push(`integrity.json: ${term} is not a canonical lowercase underscore-separated name`);
    for (const path of Object.values(illustrationFiles(term))) if (!presentSet.has(path)) findings.push(`${path} is missing (required)`);
  }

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

  // Styles: integrity.json <-> standard; checksums; pinned Git blobs.
  const styleRecords = recordedStyles && typeof recordedStyles === "object" ? recordedStyles : {};
  for (const path of styles) if (!(path in styleRecords)) findings.push(`integrity.json: style ${path} is not recorded`);
  for (const [path, record] of Object.entries(styleRecords)) {
    if (!styles.includes(path)) { findings.push(`integrity.json: style ${path} is not an authorized style of the standard`); continue; }
    if (!presentSet.has(path)) continue;
    const buffer = read(path);
    if (record?.sha256 !== sha256(buffer)) findings.push(`${path}: checksum mismatch with integrity.json`);
    if (readme.has(path) && record?.sha256 !== readme.get(path)) findings.push(`${path}: integrity.json and README.md record different checksums`);
  }
  for (const pinned of Object.values(standard?.tikz_implementation?.pinned_styles ?? {})) {
    const path = pinned?.path?.replace(PREFIX, "");
    if (!path || !presentSet.has(path)) continue;
    const buffer = read(path);
    if (pinned.modification !== "none") findings.push(`${path}: pinned style must be unmodified`);
    if (gitBlob(buffer) !== pinned.git_blob) findings.push(`${path}: does not match its pinned Git blob ${pinned.git_blob}`);
    if (sha256(buffer) !== pinned.sha256) findings.push(`${path}: checksum mismatch with the standard`);
    if (styleRecords[path] && styleRecords[path].git_blob !== pinned.git_blob) findings.push(`${path}: integrity.json and the standard record different Git blobs`);
  }

  // Illustrations: paths, checksums, status, sources.
  for (const [term, record] of Object.entries(records)) {
    if (!record || typeof record !== "object") { findings.push(`integrity.json: ${term} must be an object`); continue; }
    if (!STATUSES.includes(record.status)) findings.push(`integrity.json: ${term}.status must be one of ${STATUSES.join(", ")}`);
    for (const [key, path] of Object.entries(illustrationFiles(term))) {
      if (record[key] !== `${PREFIX}${path}`) findings.push(`integrity.json: ${term}.${key} must be ${PREFIX}${path}`);
      const checksum = record[`${key}_sha256`];
      if (typeof checksum !== "string" || !SHA256_PATTERN.test(checksum)) findings.push(`integrity.json: ${term}.${key}_sha256 is missing or malformed`);
      if (!presentSet.has(path)) continue; // reported as missing above
      if (checksum !== sha256(read(path))) findings.push(`${path}: checksum mismatch with integrity.json`);
      if (readme.has(path) && checksum !== readme.get(path)) findings.push(`${path}: integrity.json and README.md record different checksums`);
    }
    const sourcePath = illustrationFiles(term).source;
    if (presentSet.has(sourcePath)) {
      const source = read(sourcePath).toString("utf8");
      const order = ["civita_geometry_style.tex", "civita_test_style.tex", "civita_boundary_interface_style.tex"]
        .map((name) => source.indexOf(`\\input{${name}}`));
      if (order.some((position) => position < 0) || order[0] > order[1] || order[1] > order[2]) {
        findings.push(`${sourcePath}: must \\input the geometry, test and boundary interface styles in that order`);
      }
      if (/shell-?escape\s*=\s*true|\\write18|\\immediate\s*\\write/.test(source)) findings.push(`${sourcePath}: shell escape or \\write18 is not permitted`);
      if (/\\input\{\s*\/|\\includegraphics(?:\[[^\]]*\])?\{\s*\//.test(source)) findings.push(`${sourcePath}: absolute paths are not permitted`);
    }
    const svgPath = illustrationFiles(term).svg;
    if (presentSet.has(svgPath) && !/^<\?xml[^>]*\?>\s*<svg\b/.test(read(svgPath).toString("utf8"))) findings.push(`${svgPath} is not an SVG document`);
    const pdfPath = illustrationFiles(term).pdf;
    if (presentSet.has(pdfPath) && !read(pdfPath).subarray(0, 5).equals(Buffer.from("%PDF-"))) findings.push(`${pdfPath} is not a PDF document`);
  }

  // Candidate isolation against the production vocabulary (BIF-D12, BIF-D15; ADR-EDB-0019 approved implementation scope).
  const { terms: vocabularyTerms, references } = vocabularyReferences(vocabulary);
  for (const [term, record] of Object.entries(records)) {
    if (record?.status === "candidate_pending_adoption" && vocabularyTerms.includes(term)) {
      findings.push(`${term} is a candidate illustration but is registered in the production Boundary Interface Types vocabulary`);
    }
    if (record?.status === "adopted" && !vocabularyTerms.includes(term)) {
      findings.push(`${term} is recorded as adopted but is not an entry of the production Boundary Interface Types vocabulary`);
    }
  }
  for (const reference of references) {
    const term = reference.match(/boundary-interface-figures\/(?:tikz|generated)\/([^/.]+)\.[a-z]+$/)?.[1];
    if (!term || records[term]?.status !== "adopted") {
      findings.push(`the production Boundary Interface Types vocabulary references ${reference}, which is not an adopted illustration`);
    }
  }
  // BI-F13: an adopted illustration is referenced by its own vocabulary entry through exactly its SVG path.
  const entries = Array.isArray(vocabulary?.entries) ? vocabulary.entries : [];
  for (const [term, record] of Object.entries(records)) {
    if (record?.status !== "adopted") continue;
    const entry = entries.find((candidate) => candidate?.term === term);
    if (!entry) continue; // reported above
    const files = Array.isArray(entry.illustrations) ? entry.illustrations.map((item) => item?.file) : [];
    const expected = `${PREFIX}${illustrationFiles(term).svg}`;
    if (!files.includes(expected)) findings.push(`${term} is recorded as adopted but its vocabulary entry does not reference ${expected}`);
    for (const file of files) {
      if (typeof file === "string" && file.includes(PREFIX) && file !== expected) {
        findings.push(`the vocabulary entry ${term} references ${file}; its adopted illustration reference must be ${expected}`);
      }
    }
  }
  return [...new Set(findings)];
}

/**
 * Validates the authoritative resources of a repository checkout (default: this one) as the command line does.
 * Returns { findings, illustrations } where illustrations maps each recorded term to its status. Throws when the
 * standard, the integrity register or the vocabulary cannot be read.
 */
export function validateRepositoryFigures(root = fileURLToPath(new URL("../../", import.meta.url))) {
  const figuresDir = join(root, "boundary-interface-figures");
  const readJson = (path) => JSON.parse(readFileSync(path, "utf8"));
  const standard = readJson(join(figuresDir, "boundary_interface_figure_design_standard.json"));
  const vocabulary = readJson(join(root, "concrete-experimental-database-vocab", "boundary_interface_types.json"));
  let illustrations = {};
  try { illustrations = Object.fromEntries(Object.entries(readJson(join(figuresDir, "integrity.json")).illustrations ?? {})
    .map(([term, record]) => [term, record?.status])); } catch { /* reported as a finding */ }
  const findings = [...new Set([...validateStandard(standard), ...validateBoundaryInterfaceFigureFiles({ figuresDir, standard, vocabulary })])];
  return { findings, illustrations };
}

export function main(argv = process.argv.slice(2), { log = console.log, error = console.error } = {}) {
  let root = fileURLToPath(new URL("../../", import.meta.url));
  for (let index = 0; index < argv.length; index += 1) {
    if (argv[index] === "--root" && typeof argv[index + 1] === "string") root = resolve(argv[++index]);
    else if (argv[index] === "--help" || argv[index] === "-h") {
      log("Usage: node tools/validation/boundary_interface_figures.mjs [--root <repository checkout>]");
      return 0;
    } else { error(`Unknown argument: ${argv[index]}`); return 2; }
  }
  let result;
  try { result = validateRepositoryFigures(root); } catch (failure) {
    error(`Boundary Interface figure validation could not load its resources from ${root}: ${failure.message}`);
    return 2;
  }
  const recorded = Object.entries(result.illustrations).map(([term, status]) => `${term} (${status})`).join(", ") || "none";
  if (result.findings.length === 0) {
    log(`Boundary Interface figure validation passed: standard, styles, integrity register, README checksums, files and vocabulary consistent. Illustrations: ${recorded}.`);
    return 0;
  }
  error(`Boundary Interface figure validation failed with ${result.findings.length} finding(s). Illustrations: ${recorded}.`);
  for (const finding of result.findings) error(`- ${finding}`);
  return 1;
}

const invokedDirectly = (() => {
  try { return typeof process.argv[1] === "string" && realpathSync(process.argv[1]) === realpathSync(fileURLToPath(import.meta.url)); }
  catch { return false; }
})();
if (invokedDirectly) process.exitCode = main();
