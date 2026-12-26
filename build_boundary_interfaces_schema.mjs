import {
  buildBoundaryInterfacesValidationSchema, loadAuthoritativeBoundaryInterfacesResources,
} from "./tools/validation/boundary_interfaces.mjs";

// Emit standard Draft 2020-12 keywords: exact vocabulary membership and boundary interface type dispatch.
const schema = buildBoundaryInterfacesValidationSchema(loadAuthoritativeBoundaryInterfacesResources());
process.stdout.write(JSON.stringify(schema, null, 2) + "\n");
