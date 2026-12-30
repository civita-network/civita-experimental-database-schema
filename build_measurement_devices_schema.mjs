import {
  buildMeasurementDevicesValidationSchema, loadAuthoritativeMeasurementDevicesResources,
} from "./tools/validation/measurement_devices.mjs";

// Emit standard Draft 2020-12 keywords: exact vocabulary membership and measurement device type dispatch.
// Set CIVITA_COMMON_SCHEMA_DIR to a civita-schema checkout to check units against the authoritative Units Library.
const schema = buildMeasurementDevicesValidationSchema(loadAuthoritativeMeasurementDevicesResources());
process.stdout.write(JSON.stringify(schema, null, 2) + "\n");
