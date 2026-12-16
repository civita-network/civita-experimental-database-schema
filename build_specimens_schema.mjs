import { readFileSync } from "node:fs";

const schemaFile = new URL("./specimens.schema.json", import.meta.url);
const schema = JSON.parse(readFileSync(schemaFile, "utf8"));
const form = schema.properties.structural_form_type;
const vocabularyFile = new URL(form["x-civita-vocabulary"], schemaFile);
const vocabulary = JSON.parse(readFileSync(vocabularyFile, "utf8"));

if (!Array.isArray(vocabulary.entries) || vocabulary.entries.length === 0) {
  throw new Error("The structural form types vocabulary must contain a nonempty entries array.");
}

const terms = vocabulary.entries.map((entry) => entry?.term);
if (terms.some((term) => typeof term !== "string" || term.trim() === "")) {
  throw new Error("Each structural form type must be a nonempty string.");
}
if (new Set(terms).size !== terms.length) {
  throw new Error("The structural form types vocabulary contains duplicate terms.");
}

// Emit standard JSON Schema keywords for validators that reject custom annotations.
delete schema.metadata;
delete form["x-civita-vocabulary"];
form.enum = terms;
process.stdout.write(JSON.stringify(schema, null, 2) + "\n");
