import { buildTestsValidationSchema, loadAuthoritativeTestsResources } from "./tools/validation/tests.mjs";

// Emit standard Draft 2020-12 keywords: exact vocabulary membership and test type dispatch.
const schema = buildTestsValidationSchema(loadAuthoritativeTestsResources());
process.stdout.write(JSON.stringify(schema, null, 2) + "\n");
