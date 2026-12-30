// Data entity (CIVITA-ADR-EDB-0023, DAT-D01 to DAT-D15): dependency-free core shared by the Node.js validator
// (tools/validation/data.mjs) and the CIVITA Browser, which imports this file at a resolved commit.
//
// It implements local scientific consistency validation of one record (DAT-D13, level 2), CSV parsing and typed
// interpretation (DAT-D11, level 3 once the file text is available), provenance inheritance (DAT-D09, DAT-D10),
// statistical dimensional transformations (DAT-D04) and lossless conversion between inline and CSV storage.
//
// Principles: records and observations are never modified; values are never converted, rounded, interpolated or
// reconstructed; types, statistics, provenance and dimensions are never inferred; expressions are stored as text and
// never evaluated (this module contains no code evaluation of any kind). Every check is classified as passed, failed,
// not_applicable or not_evaluated, and missing optional information produces no warning.

export const CANONICAL_IDENTIFIER = /^[a-z][a-z0-9]*(?:_[a-z0-9]+)*$/;
/** DAT-D06. */
export const DATA_TYPES = Object.freeze(["number", "integer", "string", "boolean", "expression"]);
export const NUMERICAL_TYPES = Object.freeze(["number", "integer"]);
/** DAT-D04. */
export const STATISTICS = Object.freeze(["individual", "mean", "standard_deviation", "variance", "median", "minimum",
  "maximum", "coefficient_of_variation", "standard_error", "quantile"]);
/** DAT-D03, DAT-D12: role → required computational type. */
export const ROLES = Object.freeze({ test_repeat_id: "string", specimen_label: "string", number_of_specimens: "integer" });
/** DAT-D09. */
export const SOURCE_PRESENTATIONS = Object.freeze(["text", "table", "plot", "digital_file", "equation"]);
export const EXTRACTION_METHODS = Object.freeze(["transcribed", "digitized", "imported", "computed"]);
export const QUANTITY_ORIGINS = Object.freeze(["measured", "derived", "specified"]);
/** DAT-D09 and DAT-D10: provenance properties, each inherited independently. */
export const PROVENANCE_PROPERTIES = Object.freeze(["source_presentation", "extraction_methods", "quantity_origin",
  "source_location", "extraction_date", "processing_notes"]);
/** DAT-D11. */
export const STORAGE_TYPES = Object.freeze(["inline", "csv"]);
/** DAT-D12. */
export const REQUIRED_PROPERTIES = Object.freeze(["data_id", "source_id", "test_id", "columns", "storage"]);
export const OPTIONAL_PROPERTIES = Object.freeze(["name", "description", "test_repeat_id", "specimen_label",
  "number_of_specimens", "provenance", "plots", "notes"]);
export const COLUMN_PROPERTIES = Object.freeze(["name", "data_type", "description", "quantity", "units", "statistic",
  "statistic_parameters", "role", "measurement_device_ids", "provenance"]);
export const ISQ_BASE_QUANTITIES = Object.freeze(["length", "mass", "time", "electric_current",
  "thermodynamic_temperature", "amount_of_substance", "luminous_intensity"]);
export const STATUS = Object.freeze({ PASSED: "passed", FAILED: "failed", NOT_APPLICABLE: "not_applicable", NOT_EVALUATED: "not_evaluated" });

/** JSON number grammar (RFC 8259): the only admissible lexical form of CSV numerical fields. */
export const NUMBER_LEXEME = /^-?(?:0|[1-9][0-9]*)(?:\.[0-9]+)?(?:[eE][+-]?[0-9]+)?$/;

const isObject = (value) => value !== null && typeof value === "object" && !Array.isArray(value);
const isAggregate = (statistic) => statistic !== undefined && statistic !== "individual";
const describe = (value) => (value === null ? "null" : Array.isArray(value) ? "array" : typeof value);

// ---------------------------------------------------------------------------------------------------------------
// Lossless numbers. JSON.parse discards the lexical form of numbers ("1.50" becomes 1.5). Storage conversion must
// preserve reported numerical precision (DAT-D11), so conversion reads numbers through LosslessNumber, which keeps
// the exact lexeme and its value. Validation uses the value; conversion writes the lexeme.

export class LosslessNumber {
  constructor(text) {
    if (!NUMBER_LEXEME.test(text)) throw new SyntaxError(`invalid number lexeme ${text}`);
    this.text = text;
    this.value = Number(text);
  }
  valueOf() { return this.value; }
  toString() { return this.text; }
  toJSON() { return this.value; }
}

/** Parses JSON text, returning numbers as LosslessNumber; all other values as JSON.parse would. */
export function parseLosslessJson(text) {
  let i = 0;
  const fail = (message) => { throw new SyntaxError(`${message} at position ${i}`); };
  const space = () => { while (i < text.length && " \t\n\r".includes(text[i])) i += 1; };
  const value = () => {
    space();
    const c = text[i];
    if (c === "{") {
      i += 1; const object = {}; space();
      if (text[i] === "}") { i += 1; return object; }
      for (;;) {
        space(); if (text[i] !== "\"") fail("expected a string key");
        const key = string(); space(); if (text[i] !== ":") fail("expected ':'"); i += 1;
        if (Object.hasOwn(object, key)) fail(`duplicate key ${key}`);
        object[key] = value(); space();
        if (text[i] === ",") { i += 1; continue; }
        if (text[i] === "}") { i += 1; return object; }
        fail("expected ',' or '}'");
      }
    }
    if (c === "[") {
      i += 1; const array = []; space();
      if (text[i] === "]") { i += 1; return array; }
      for (;;) {
        array.push(value()); space();
        if (text[i] === ",") { i += 1; continue; }
        if (text[i] === "]") { i += 1; return array; }
        fail("expected ',' or ']'");
      }
    }
    if (c === "\"") return string();
    for (const [word, result] of [["true", true], ["false", false], ["null", null]]) {
      if (text.startsWith(word, i)) { i += word.length; return result; }
    }
    const match = /^-?(?:0|[1-9][0-9]*)(?:\.[0-9]+)?(?:[eE][+-]?[0-9]+)?/.exec(text.slice(i));
    if (!match) fail("unexpected token");
    i += match[0].length;
    return new LosslessNumber(match[0]);
  };
  const string = () => {
    const start = i;
    i += 1;
    while (i < text.length && text[i] !== "\"") i += text[i] === "\\" ? 2 : 1;
    if (i >= text.length) fail("unterminated string");
    i += 1;
    return JSON.parse(text.slice(start, i));
  };
  const result = value();
  space();
  if (i !== text.length) fail("unexpected trailing content");
  return result;
}

/** Replaces LosslessNumber instances by their numerical values, for validation. */
export function plainJson(value) {
  if (value instanceof LosslessNumber) return value.value;
  if (Array.isArray(value)) return value.map(plainJson);
  if (isObject(value)) return Object.fromEntries(Object.entries(value).map(([key, item]) => [key, plainJson(item)]));
  return value;
}

/** Serializes JSON, writing LosslessNumber lexemes unchanged. Indentation follows JSON.stringify(value, null, indent). */
export function stringifyLosslessJson(value, indent = 2) {
  const pad = (level) => (indent ? "\n" + " ".repeat(indent * level) : "");
  const write = (item, level, inline) => {
    if (item instanceof LosslessNumber) return item.text;
    if (Array.isArray(item)) {
      if (!item.length) return "[]";
      // Rows (arrays of scalars) are written on one line, as one observation per line.
      if (inline || item.every((entry) => entry instanceof LosslessNumber || (!Array.isArray(entry) && !isObject(entry)))) {
        return "[" + item.map((entry) => write(entry, level, true)).join(", ") + "]";
      }
      return "[" + item.map((entry) => pad(level + 1) + write(entry, level + 1, false)).join(",") + pad(level) + "]";
    }
    if (isObject(item)) {
      const entries = Object.entries(item);
      if (!entries.length) return "{}";
      return "{" + entries.map(([key, entry]) => pad(level + 1) + JSON.stringify(key) + ": " + write(entry, level + 1, false)).join(",") + pad(level) + "}";
    }
    return JSON.stringify(item);
  };
  return write(value, 0, false);
}

// ---------------------------------------------------------------------------------------------------------------
// CSV (DAT-D11). A conventional CSV parser does not preserve the distinction between a missing value and an empty
// string, so fields are returned as { text, quoted }: an unquoted empty field is a missing value, a quoted empty
// field an empty string.

export class DataCsvError extends Error {
  constructor(code, message, line) {
    super(line === undefined ? message : `line ${line}: ${message}`);
    this.name = "DataCsvError";
    this.code = code;
    this.line = line;
  }
}

/**
 * Parses CSV text into records of fields { text, quoted }. Comma separator, standard double-quote quoting with ""
 * escapes, CRLF or LF record terminators. A terminator at the end of the text ends the last record; it does not
 * create an additional record. A leading byte order mark is not part of the content and is ignored.
 */
export function parseCsvFields(text) {
  if (typeof text !== "string") throw new DataCsvError("csv_encoding", "CSV content must be text");
  let i = text.charCodeAt(0) === 0xfeff ? 1 : 0;
  const records = [];
  let line = 1;
  if (i >= text.length) return records;
  for (;;) {
    const record = [];
    const startLine = line;
    for (;;) {
      let field;
      if (text[i] === "\"") {
        let value = "";
        i += 1;
        for (;;) {
          if (i >= text.length) throw new DataCsvError("csv_malformed", "unterminated quoted field", startLine);
          if (text[i] === "\"") {
            if (text[i + 1] === "\"") { value += "\""; i += 2; continue; }
            i += 1;
            break;
          }
          if (text[i] === "\n") line += 1;
          value += text[i];
          i += 1;
        }
        if (i < text.length && text[i] !== "," && text[i] !== "\n" && text[i] !== "\r") {
          throw new DataCsvError("csv_malformed", "characters after a closing quote", line);
        }
        field = { text: value, quoted: true };
      } else {
        let end = i;
        while (end < text.length && text[end] !== "," && text[end] !== "\n" && text[end] !== "\r") {
          if (text[end] === "\"") throw new DataCsvError("csv_malformed", "quote character inside an unquoted field", line);
          end += 1;
        }
        field = { text: text.slice(i, end), quoted: false };
        i = end;
      }
      record.push(field);
      if (text[i] === ",") { i += 1; continue; }
      break;
    }
    records.push({ line: startLine, fields: record });
    if (i >= text.length) return records;
    if (text[i] === "\r") {
      if (text[i + 1] !== "\n") throw new DataCsvError("csv_malformed", "carriage return without line feed", line);
      i += 1;
    }
    i += 1;
    line += 1;
    if (i >= text.length) return records;
  }
}

/** Typed interpretation of one CSV field according to the declared computational type. */
export function interpretCsvField(field, dataType) {
  if (!field.quoted && field.text === "") return { value: null };
  if (dataType === "string" || dataType === "expression") return { value: field.text };
  if (field.text === "") return { issue: `an empty string is not a valid ${dataType} value` };
  if (dataType === "boolean") {
    if (field.text === "true") return { value: true };
    if (field.text === "false") return { value: false };
    return { issue: `${JSON.stringify(field.text)} is not a Boolean value (lowercase true or false)` };
  }
  if (!NUMBER_LEXEME.test(field.text)) {
    return { issue: `${JSON.stringify(field.text)} is not a numerical value (period decimal separator, no thousands separators, optional exponent)` };
  }
  const number = new LosslessNumber(field.text);
  return { value: number };
}

/** Parses CSV text against the declared columns. Returns { rows } of typed values (numbers as LosslessNumber) or { issues }. */
export function parseDataCsv(text, columns) {
  let records;
  try {
    records = parseCsvFields(text);
  } catch (error) {
    if (error instanceof DataCsvError) return { issues: [{ code: error.code, path: "/storage/path", message: error.message }] };
    throw error;
  }
  const names = columns.map(({ name }) => name);
  if (!records.length) return { issues: [{ code: "csv_header", path: "/storage/path", message: "the file has no header" }] };
  const header = records[0].fields.map(({ text: field }) => field);
  if (header.length !== names.length || header.some((field, index) => field !== names[index])) {
    return { issues: [{ code: "csv_header", path: "/storage/path",
      message: `the header ${JSON.stringify(header)} must list the declared column identifiers in order: ${JSON.stringify(names)}` }] };
  }
  if (records.length < 2) return { issues: [{ code: "csv_observations", path: "/storage/path", message: "the file has no observation" }] };
  const issues = [];
  const rows = [];
  for (const { line, fields } of records.slice(1)) {
    if (fields.length !== names.length) {
      issues.push({ code: "csv_field_count", path: "/storage/path", message: `line ${line}: ${fields.length} fields for ${names.length} declared columns` });
      continue;
    }
    rows.push(fields.map((field, index) => {
      const result = interpretCsvField(field, columns[index].data_type);
      if (result.issue) issues.push({ code: "csv_value", path: "/storage/path", message: `line ${line}, column ${names[index]}: ${result.issue}` });
      return result.value;
    }));
  }
  return issues.length ? { issues } : { rows };
}

function csvField(value) {
  if (value === null) return "";
  if (value instanceof LosslessNumber) return value.text;
  if (typeof value === "number") return String(value);
  if (typeof value === "boolean") return value ? "true" : "false";
  if (value === "" || /[",\r\n]/.test(value)) return "\"" + value.replaceAll("\"", "\"\"") + "\"";
  return value;
}

/** Writes rows as canonical CSV: header of column identifiers, LF terminators, quoting only where required and for empty strings. */
export function writeDataCsv(columns, rows) {
  return [columns.map(({ name }) => name).join(","), ...rows.map((row) => row.map(csvField).join(","))].join("\n") + "\n";
}

/**
 * Lossless conversion of an inline record to CSV storage. recordText is the JSON text of the record, so that the
 * numerical lexemes are preserved. Returns { record, csv }: the record with storage { type: "csv", path } (all other
 * properties unchanged, numbers as LosslessNumber) and the CSV text.
 */
export function inlineToCsv(recordText, path) {
  const record = parseLosslessJson(recordText);
  if (record?.storage?.type !== "inline") throw new Error("the record does not use inline storage");
  const csv = writeDataCsv(record.columns, record.storage.rows);
  return { record: { ...record, storage: { type: "csv", path } }, csv };
}

/** Lossless conversion of a CSV-stored record to inline storage. Returns the record with storage { type: "inline", rows }. */
export function csvToInline(recordText, csvText) {
  const record = parseLosslessJson(recordText);
  if (record?.storage?.type !== "csv") throw new Error("the record does not use CSV storage");
  const parsed = parseDataCsv(csvText, plainJson(record.columns));
  if (parsed.issues) throw new Error(parsed.issues.map(({ message }) => message).join("; "));
  return { ...record, storage: { type: "inline", rows: parsed.rows } };
}

// ---------------------------------------------------------------------------------------------------------------
// Storage references (DAT-D11): dataset-relative files restricted to the dataset package.

/** Returns a reason when path is not an admissible dataset-relative CSV reference, otherwise undefined. */
export function storageReferenceIssue(path) {
  if (typeof path !== "string" || path === "") return "the reference is empty";
  if (/[^\x21-\x7e]/.test(path)) return "the reference contains whitespace or characters outside printable ASCII";
  if (/^[A-Za-z][A-Za-z0-9+.-]*:/.test(path) || path.startsWith("//")) return "URLs and drive letters are not admissible";
  if (path.startsWith("/")) return "absolute paths are not admissible";
  if (path.includes("\\")) return "only / separates path segments";
  const segments = path.split("/");
  if (segments.some((segment) => segment === "" || segment === "." || segment === "..")) return "empty, . and .. segments are not admissible";
  if (segments.some((segment) => !/^[A-Za-z0-9][A-Za-z0-9._-]*$/.test(segment))) {
    return "segments must start with a letter or digit and contain only letters, digits, '.', '_' and '-'";
  }
  if (!path.endsWith(".csv")) return "the file must have the .csv extension";
  return undefined;
}

// ---------------------------------------------------------------------------------------------------------------
// Provenance (DAT-D09, DAT-D10): each property inherited independently.

/** Effective provenance of a column: { property: { value, level } } for every specified property. */
export function effectiveProvenance(record, column) {
  const result = {};
  for (const property of PROVENANCE_PROPERTIES) {
    if (column?.provenance && Object.hasOwn(column.provenance, property)) result[property] = { value: column.provenance[property], level: "column" };
    else if (record?.provenance && Object.hasOwn(record.provenance, property)) result[property] = { value: record.provenance[property], level: "record" };
  }
  return result;
}

// ---------------------------------------------------------------------------------------------------------------
// Dimensions (DAT-D04, DAT-D05).

const isDimension = (value) => isObject(value)
  && ISQ_BASE_QUANTITIES.every((name) => Number.isFinite(value[name]) && Number.isInteger(value[name] * 2));

/** Dimension of a statistic of a quantity of dimension D: D, D^2 for variance, dimension one for the coefficient of variation. */
export function statisticDimension(dimension, statistic) {
  const power = statistic === "variance" ? 2 : statistic === "coefficient_of_variation" ? 0 : 1;
  return Object.fromEntries(ISQ_BASE_QUANTITIES.map((name) => [name, dimension[name] * power + 0]));
}

export function equalDimensions(a, b) {
  return ISQ_BASE_QUANTITIES.every((name) => a[name] === b[name]);
}

const SYMBOLS = { length: "L", mass: "M", time: "T", electric_current: "I", thermodynamic_temperature: "Θ", amount_of_substance: "N", luminous_intensity: "J" };
export function formatDimension(dimension) {
  const parts = ISQ_BASE_QUANTITIES.filter((name) => dimension[name] !== 0)
    .map((name) => (dimension[name] === 1 ? SYMBOLS[name] : `${SYMBOLS[name]}^${dimension[name]}`));
  return parts.length ? parts.join(" ") : "1";
}

/**
 * Validation context. physicalQuantities and units are the authoritative library documents, or undefined when they
 * are unavailable; checks that depend on them are then not evaluated rather than assumed.
 */
export function createContext({ physicalQuantities, units } = {}) {
  const quantities = isObject(physicalQuantities) && Array.isArray(physicalQuantities.entries)
    ? new Map(physicalQuantities.entries.filter(isObject).map((entry) => [entry.term, entry])) : undefined;
  const unitSet = isObject(units) && Array.isArray(units.entries) ? new Set(units.entries.filter((entry) => typeof entry === "string")) : undefined;
  return { quantities, units: unitSet };
}

/** Effective dimension of a column: { status: "available", dimension } or { status, reason } when it cannot be established. */
export function columnDimension(column, context) {
  if (column.quantity === undefined) return { status: "nonphysical", reason: `column ${column.name} declares no physical quantity` };
  if (!context.quantities) return { status: "unavailable", reason: "the Physical Quantities Library is unavailable" };
  const entry = context.quantities.get(column.quantity);
  if (!entry) return { status: "unknown", reason: `${column.quantity} is not an adopted physical quantity` };
  if (!isDimension(entry.dimension)) return { status: "unavailable", reason: `${column.quantity} has no authoritative dimensional definition` };
  return { status: "available", dimension: statisticDimension(entry.dimension, column.statistic) };
}

// ---------------------------------------------------------------------------------------------------------------
// Local scientific validation (DAT-D13, level 2) and observation validation (level 3 for CSV storage).

function checkValue(value, dataType) {
  if (value === null) return undefined;
  if (value instanceof LosslessNumber) value = value.value;
  switch (dataType) {
    case "number":
      if (typeof value !== "number") return `${describe(value)} is not a number`;
      return Number.isFinite(value) ? undefined : "nonfinite numbers are not admissible";
    case "integer":
      if (typeof value !== "number") return `${describe(value)} is not an integer`;
      if (!Number.isFinite(value)) return "nonfinite numbers are not admissible";
      return Number.isInteger(value) ? undefined : `${value} is not an integer`;
    case "boolean":
      return typeof value === "boolean" ? undefined : `${describe(value)} is not a Boolean value`;
    case "string":
    case "expression":
      return typeof value === "string" ? undefined : `${describe(value)} is not text`;
    default:
      return undefined;
  }
}

/**
 * Validates observations (inline rows or typed CSV rows) against the column definitions: one value per column,
 * declared computational types, finite numbers, positive specimen counts and the absence of individual repetition
 * identifiers on aggregate observations (DAT-D03, DAT-D06). Adds checks to the collector.
 */
export function checkObservations(record, rows, add, pathPrefix = "/storage/rows") {
  const columns = Array.isArray(record.columns) ? record.columns : [];
  if (!Array.isArray(rows) || !rows.length) {
    add("observations_present", STATUS.FAILED, pathPrefix, "the record must contain at least one observation");
    return;
  }
  add("observations_present", STATUS.PASSED, pathPrefix);
  let shape = true;
  let types = true;
  rows.forEach((row, index) => {
    if (!Array.isArray(row) || row.length !== columns.length) {
      shape = false;
      add("observation_shape", STATUS.FAILED, `${pathPrefix}/${index}`,
        `observation ${index + 1} has ${Array.isArray(row) ? row.length : 0} values for ${columns.length} declared columns`);
      return;
    }
    row.forEach((value, position) => {
      const issue = checkValue(value, columns[position]?.data_type);
      if (issue) {
        types = false;
        add("value_type", STATUS.FAILED, `${pathPrefix}/${index}/${position}`, `column ${columns[position].name}: ${issue}`);
      }
    });
  });
  if (shape) add("observation_shape", STATUS.PASSED, pathPrefix);
  if (types) add("value_type", STATUS.PASSED, pathPrefix);
  if (!shape) return;

  const countColumn = columns.findIndex((column) => column.role === "number_of_specimens");
  if (countColumn < 0) add("specimen_count_values", STATUS.NOT_APPLICABLE, pathPrefix);
  else {
    const bad = rows.findIndex((row) => row[countColumn] !== null && !(Number(row[countColumn]) >= 1));
    add("specimen_count_values", bad < 0 ? STATUS.PASSED : STATUS.FAILED, bad < 0 ? pathPrefix : `${pathPrefix}/${bad}/${countColumn}`,
      bad < 0 ? undefined : "the number of contributing specimens must be a positive integer");
  }

  const repeatColumn = columns.findIndex((column) => column.role === "test_repeat_id");
  const aggregateColumns = columns.map((column, position) => (isAggregate(column.statistic) ? position : -1)).filter((position) => position >= 0);
  if (repeatColumn < 0 || !aggregateColumns.length) add("aggregate_repetition", STATUS.NOT_APPLICABLE, pathPrefix);
  else {
    const bad = rows.findIndex((row) => row[repeatColumn] !== null && aggregateColumns.some((position) => row[position] !== null));
    add("aggregate_repetition", bad < 0 ? STATUS.PASSED : STATUS.FAILED, bad < 0 ? pathPrefix : `${pathPrefix}/${bad}/${repeatColumn}`,
      bad < 0 ? undefined : "an observation with aggregate values must not carry an individual repetition identifier (DAT-D03)");
  }
}

/**
 * Local scientific consistency of one record that has passed structural validation (DAT-D13, level 2). Observations
 * are checked here for inline storage; CSV observations are checked by checkObservations once the file is read.
 * Returns the list of checks { check, status, path, message }.
 */
export function checkDataRecord(record, context = createContext()) {
  const checks = [];
  const add = (check, status, path, message) => checks.push(message === undefined ? { check, status, path } : { check, status, path, message });
  const columns = Array.isArray(record?.columns) ? record.columns : [];
  const byName = new Map();

  // Column identifiers (DAT-D12).
  const duplicates = columns.filter((column, index) => columns.findIndex((other) => other.name === column.name) !== index);
  add("column_names_unique", duplicates.length ? STATUS.FAILED : STATUS.PASSED, "/columns",
    duplicates.length ? `duplicate column identifiers: ${[...new Set(duplicates.map(({ name }) => name))].join(", ")}` : undefined);
  columns.forEach((column) => { if (!byName.has(column.name)) byName.set(column.name, column); });

  // Statistical descriptors (DAT-D04).
  columns.forEach((column, index) => {
    const at = `/columns/${index}`;
    if (column.statistic === undefined) {
      add("statistic_parameters", column.statistic_parameters === undefined ? STATUS.NOT_APPLICABLE : STATUS.FAILED, at,
        column.statistic_parameters === undefined ? undefined : "statistic_parameters require a statistic");
      add("statistic_type", STATUS.NOT_APPLICABLE, at);
      return;
    }
    const probability = column.statistic_parameters?.probability;
    if (column.statistic === "quantile") {
      const ok = typeof probability === "number" && probability >= 0 && probability <= 1;
      add("statistic_parameters", ok ? STATUS.PASSED : STATUS.FAILED, `${at}/statistic_parameters`, ok ? undefined : "quantile requires a probability between zero and one inclusive");
    } else {
      add("statistic_parameters", column.statistic_parameters === undefined ? STATUS.PASSED : STATUS.FAILED, at,
        column.statistic_parameters === undefined ? undefined : `${column.statistic} admits no statistic_parameters`);
    }
    const numerical = NUMERICAL_TYPES.includes(column.data_type);
    add("statistic_type", !isAggregate(column.statistic) || numerical ? STATUS.PASSED : STATUS.FAILED, at,
      !isAggregate(column.statistic) || numerical ? undefined : `the aggregate statistic ${column.statistic} requires a number or integer column`);
  });

  // Experimental association roles and levels (DAT-D03, DAT-D12).
  for (const [role, dataType] of Object.entries(ROLES)) {
    const positions = columns.map((column, index) => (column.role === role ? index : -1)).filter((index) => index >= 0);
    if (!positions.length) {
      add("role_unique", STATUS.NOT_APPLICABLE, `/${role}`);
      add("role_type", STATUS.NOT_APPLICABLE, `/${role}`);
    } else {
      add("role_unique", positions.length === 1 ? STATUS.PASSED : STATUS.FAILED, `/columns/${positions[1] ?? positions[0]}/role`,
        positions.length === 1 ? undefined : `role ${role} occurs ${positions.length} times; at most once per record`);
      for (const index of positions) {
        const ok = columns[index].data_type === dataType;
        add("role_type", ok ? STATUS.PASSED : STATUS.FAILED, `/columns/${index}/data_type`, ok ? undefined : `role ${role} requires data_type ${dataType}`);
      }
    }
    const both = positions.length > 0 && record[role] !== undefined;
    add("association_level", both ? STATUS.FAILED : (positions.length || record[role] !== undefined ? STATUS.PASSED : STATUS.NOT_APPLICABLE), `/${role}`,
      both ? `${role} is specified both as record-level metadata and through a role column` : undefined);
  }
  const aggregates = columns.filter((column) => isAggregate(column.statistic));
  if (record.test_repeat_id === undefined) add("aggregate_common_repetition", STATUS.NOT_APPLICABLE, "/test_repeat_id");
  else add("aggregate_common_repetition", aggregates.length ? STATUS.FAILED : STATUS.PASSED, "/test_repeat_id",
    aggregates.length ? `a record holding aggregate observations (${aggregates.map(({ name }) => name).join(", ")}) must not carry an individual repetition identifier` : undefined);

  // Physical quantities and units (DAT-D05).
  columns.forEach((column, index) => {
    const at = `/columns/${index}`;
    if (column.units !== undefined && column.quantity === undefined) {
      add("units_require_quantity", STATUS.FAILED, `${at}/units`, "a column with units is a physical quantity column and must declare its quantity");
    } else add("units_require_quantity", column.units === undefined ? STATUS.NOT_APPLICABLE : STATUS.PASSED, at);
    if (column.quantity === undefined) add("quantity_library", STATUS.NOT_APPLICABLE, at);
    else if (!context.quantities) add("quantity_library", STATUS.NOT_EVALUATED, `${at}/quantity`, "the Physical Quantities Library is unavailable");
    else add("quantity_library", context.quantities.has(column.quantity) ? STATUS.PASSED : STATUS.FAILED, `${at}/quantity`,
      context.quantities.has(column.quantity) ? undefined : `${column.quantity} is not an adopted identifier of the Physical Quantities Library`);
    if (column.units === undefined) add("units_library", STATUS.NOT_APPLICABLE, at);
    else if (!context.units) add("units_library", STATUS.NOT_EVALUATED, `${at}/units`, "the Units Library is unavailable");
    else add("units_library", context.units.has(column.units) ? STATUS.PASSED : STATUS.FAILED, `${at}/units`,
      context.units.has(column.units) ? undefined : `${column.units} is not an identifier of the CIVITA-wide Units Library`);
    if (column.units === undefined || column.quantity === undefined) add("unit_dimension", STATUS.NOT_APPLICABLE, at);
    else {
      const dimension = columnDimension(column, context);
      add("unit_dimension", STATUS.NOT_EVALUATED, `${at}/units`, dimension.status === "available"
        ? `expected dimension ${formatDimension(dimension.dimension)}; the Units Library defines no unit dimensions (Task 08.09)`
        : `${dimension.reason}; the Units Library defines no unit dimensions (Task 08.09)`);
    }
  });

  // Provenance (DAT-D09, DAT-D10).
  const dates = [record.provenance, ...columns.map((column) => column.provenance)]
    .map((provenance, index) => [provenance?.extraction_date, index === 0 ? "/provenance/extraction_date" : `/columns/${index - 1}/provenance/extraction_date`])
    .filter(([date]) => date !== undefined);
  if (!dates.length) add("extraction_date", STATUS.NOT_APPLICABLE, "/provenance");
  for (const [date, path] of dates) {
    const match = /^(\d{4})-(\d{2})-(\d{2})$/.exec(date);
    const valid = match && (() => {
      const [year, month, day] = match.slice(1).map(Number);
      const parsed = new Date(Date.UTC(year, month - 1, day));
      return parsed.getUTCFullYear() === year && parsed.getUTCMonth() === month - 1 && parsed.getUTCDate() === day;
    })();
    add("extraction_date", valid ? STATUS.PASSED : STATUS.FAILED, path, valid ? undefined : `${date} is not an ISO 8601 calendar date`);
  }
  columns.forEach((column, index) => {
    const origin = effectiveProvenance(record, column).quantity_origin;
    if (!isAggregate(column.statistic) || !origin) add("aggregate_origin", STATUS.NOT_APPLICABLE, `/columns/${index}`);
    else add("aggregate_origin", origin.value === "measured" ? STATUS.FAILED : STATUS.PASSED, `/columns/${index}`,
      origin.value === "measured" ? `the aggregate statistic ${column.statistic} is classified as derived, not measured (DAT-D09; ${origin.level}-level quantity_origin)` : undefined);
  });

  // Graphical representations (DAT-D07).
  const plots = Array.isArray(record.plots) ? record.plots : [];
  if (!plots.length) for (const check of ["plot_references", "plot_numerical", "plot_dimensions", "plot_units"]) add(check, STATUS.NOT_APPLICABLE, "/plots");
  plots.forEach((plot, index) => {
    const at = `/plots/${index}`;
    const names = [plot.x_column, ...(plot.y_columns ?? [])];
    const missing = names.filter((name) => !byName.has(name));
    add("plot_references", missing.length ? STATUS.FAILED : STATUS.PASSED, at, missing.length ? `undeclared columns: ${missing.join(", ")}` : undefined);
    if (missing.length) {
      for (const check of ["plot_numerical", "plot_dimensions", "plot_units"]) add(check, STATUS.NOT_EVALUATED, at, "the plot references undeclared columns");
      return;
    }
    const textual = names.filter((name) => !NUMERICAL_TYPES.includes(byName.get(name).data_type));
    add("plot_numerical", textual.length ? STATUS.FAILED : STATUS.PASSED, at, textual.length ? `non-numerical columns: ${textual.join(", ")}` : undefined);
    const y = plot.y_columns.map((name) => byName.get(name));
    if (y.length < 2) {
      add("plot_dimensions", STATUS.NOT_APPLICABLE, at);
      add("plot_units", STATUS.NOT_APPLICABLE, at);
      return;
    }
    const dimensions = y.map((column) => columnDimension(column, context));
    const unavailable = dimensions.find((dimension) => dimension.status !== "available");
    if (unavailable) add("plot_dimensions", unavailable.status === "unknown" ? STATUS.FAILED : STATUS.NOT_EVALUATED, `${at}/y_columns`, unavailable.reason);
    else {
      const ok = dimensions.every(({ dimension }) => equalDimensions(dimension, dimensions[0].dimension));
      add("plot_dimensions", ok ? STATUS.PASSED : STATUS.FAILED, `${at}/y_columns`, ok ? undefined
        : `incompatible dimensions on one y axis: ${y.map((column, k) => `${column.name} [${formatDimension(dimensions[k].dimension)}]`).join(", ")}`);
    }
    const withoutUnits = y.filter((column) => column.units === undefined);
    if (withoutUnits.length) add("plot_units", STATUS.NOT_EVALUATED, `${at}/y_columns`, `units are not stated for ${withoutUnits.map(({ name }) => name).join(", ")}`);
    else {
      const ok = y.every((column) => column.units === y[0].units);
      add("plot_units", ok ? STATUS.PASSED : STATUS.FAILED, `${at}/y_columns`, ok ? undefined
        : `one y axis requires identical units; values are never converted: ${y.map((column) => `${column.name} [${column.units}]`).join(", ")}`);
    }
  });

  // Storage (DAT-D11): the inline observations, or the CSV reference syntax.
  const storage = record.storage ?? {};
  if (storage.type === "inline") {
    add("storage_reference", STATUS.NOT_APPLICABLE, "/storage");
    checkObservations(record, storage.rows, add);
  } else if (storage.type === "csv") {
    const issue = storageReferenceIssue(storage.path);
    add("storage_reference", issue ? STATUS.FAILED : STATUS.PASSED, "/storage/path", issue);
  }

  // Dataset-level validation (DAT-D13, level 4) is documented and deferred.
  add("dataset_test_reference", STATUS.NOT_EVALUATED, "/test_id", "dataset-level validation is deferred (DAT-D13)");
  const devices = columns.some((column) => column.measurement_device_ids?.length);
  add("dataset_device_references", devices ? STATUS.NOT_EVALUATED : STATUS.NOT_APPLICABLE, "/columns",
    devices ? "dataset-level resolution of measurement_device_ids within the same Test and literature source is deferred (DAT-D13)" : undefined);
  return checks;
}

/**
 * Summary of a list of checks. valid is true when no check failed: structural and local scientific validity do not
 * imply experimental accuracy or scientific reliability (DAT-D13). notEvaluated lists the checks that could not be
 * evaluated, so that a valid result is never mistaken for a complete one.
 */
export function summarize(checks) {
  const errors = checks.filter(({ status }) => status === STATUS.FAILED).map(({ check, path, message }) => ({ code: check, path, message }));
  const notEvaluated = checks.filter(({ status }) => status === STATUS.NOT_EVALUATED).map(({ check, path, message }) => ({ check, path, message }));
  return { valid: errors.length === 0, errors, notEvaluated, checks };
}
