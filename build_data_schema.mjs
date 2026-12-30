import { buildDataValidationSchema, loadAuthoritativeDataResources } from "./tools/validation/data.mjs";

// Emit standard Draft 2020-12 keywords: exact membership of the Data controlled vocabularies (CIVITA-ADR-EDB-0023).
// Local scientific consistency and external CSV validation are performed by tools/validation/data.mjs.
// Set CIVITA_COMMON_SCHEMA_DIR to a civita-schema checkout to read the authoritative CIVITA-wide libraries.
const schema = buildDataValidationSchema(loadAuthoritativeDataResources());
process.stdout.write(JSON.stringify(schema, null, 2) + "\n");
