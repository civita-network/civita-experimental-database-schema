import {
  buildLoadingHistoriesValidationSchema, loadAuthoritativeLoadingHistoriesResources,
} from "./tools/validation/loading_histories.mjs";

// Emit standard Draft 2020-12 keywords: exact vocabulary membership and CIVITA-wide Units Library
// identifiers. Requires CIVITA_COMMON_SCHEMA_DIR to name a civita-schema checkout (CIVITA-ADR-0017).
const schema = buildLoadingHistoriesValidationSchema(loadAuthoritativeLoadingHistoriesResources());
process.stdout.write(JSON.stringify(schema, null, 2) + "\n");
