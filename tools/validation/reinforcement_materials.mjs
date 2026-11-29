import { readFileSync } from "node:fs";
import { createRequire } from "node:module";

const require = createRequire(import.meta.url);
const Ajv2020 = require("ajv/dist/2020").default;
const schemaUrl = new URL("../../reinforcement_materials.schema.json", import.meta.url);
const schema = JSON.parse(readFileSync(schemaUrl, "utf8"));
const materialType = schema.properties.reinforcement_material_type;
const vocabularyUrl = new URL(materialType["x-civita-vocabulary"], schemaUrl);
const vocabulary = JSON.parse(readFileSync(vocabularyUrl, "utf8"));

// Compile exact membership from the authoritative vocabulary.
materialType.enum = vocabulary.entries.map(({ term }) => term);

const ajv = new Ajv2020({
  allErrors: true,
  strict: true,
  // Conditional required clauses refer to properties defined at the record root.
  strictRequired: false,
  keywords: ["metadata", "x-civita-vocabulary"],
});
const validateSchema = ajv.compile(schema);

export function validateReinforcementMaterial(record) {
  if (!validateSchema(record)) {
    return {
      valid: false,
      errors: validateSchema.errors.map(({ instancePath, message }) => ({
        path: instancePath,
        message,
      })),
      warnings: [],
    };
  }

  const errors = [];
  const warnings = [];
  const curve = record.stress_strain_curve;
  if (curve) {
    const { strain, stress_mpa: stress } = curve;
    if (strain.length !== stress.length) {
      errors.push({
        path: "/stress_strain_curve",
        message: "Strain and stress arrays must have equal lengths.",
      });
    }
    for (let index = 1; index < strain.length; index++) {
      if (strain[index] <= strain[index - 1]) {
        errors.push({
          path: `/stress_strain_curve/strain/${index}`,
          message: "Strain must be greater than the previous value.",
        });
      }
    }
  }

  if (record.elastic_modulus_mpa === undefined) {
    warnings.push({
      path: "/elastic_modulus_mpa",
      message: "The initial elastic modulus is missing.",
    });
  }

  return { valid: errors.length === 0, errors, warnings };
}
