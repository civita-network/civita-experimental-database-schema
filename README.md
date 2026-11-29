# CIVITA Experimental Database Schemas

This repository defines the experimental database hierarchy, record schemas, and [controlled vocabularies](concrete-experimental-database-vocab/README.md).

## Reinforcement materials

Use the [reinforcement materials schema](reinforcement_materials.schema.json) and the [approved material vocabulary](concrete-experimental-database-vocab/reinforcement_material_types.json). Report at least one engineering strength. Black, galvanized, and stainless steel require yield strength. The optional modulus is the initial elastic modulus. Rupture strain is engineering strain at fracture.

### Excel-to-JSON migration

The `reinforcement_materials` worksheet is the legacy field reference.

| Excel column | JSON property and migration |
| --- | --- |
| `reinforcement_material_id`, `source_id` | Copy the identifiers in the `RMT0001` and `SRC0001` formats. |
| `reinforcement_material_type` | Use the exact approved term supported by the source. Flag `other` and unrecognized classifications for review. |
| `elastic_modulus_mpa`, `yield_strength_mpa`, `rupture_strength_mpa`, `rupture_strain` | Carry over the reported values when the source supports the definitions above. |
| `stress_strain_curve_file` | Replace the filename with the embedded `stress_strain_curve` object. Extract the original ordered strain and stress values, establish whether the source reports engineering or true stress and strain, and confirm that the curve represents the source-reported average tensile response. |
| `notes` | Preserve existing notes. Use this field to describe partial curves, source-reported averaging procedures, and relevant measurement details. |
| No legacy column | Populate `ultimate_strength_mpa` only when the source reports the maximum engineering tensile stress. |

Use `curve_type: "engineering"` for engineering stress and strain, or `curve_type: "true"` for true (Cauchy) stress and logarithmic strain. Partial curves are acceptable. Keep the reported points in order and preserve reported scalar properties independently, even when they differ from curve values. Flag historical records for review when they lack mandatory information or when a legacy curve's convention or status as a source-reported average cannot be confirmed. Leave unreported scalar properties absent. If a source reports no curve, omit the curve object.

### Validation

The [record validator](tools/validation/reinforcement_materials.mjs) uses Ajv in strict Draft 2020-12 mode. It resolves the existing `x-civita-vocabulary` annotation to validate exact membership and checks equal curve array lengths and strictly increasing strain. Strict numeric checks reject nonfinite JavaScript values. The exported `validateReinforcementMaterial(record)` returns `valid`, blocking `errors`, and nonblocking `warnings`. Missing initial elastic modulus produces a warning. The validator leaves every reported value untouched.

With Node.js 24, run the tests using a locally installed Ajv 8. No package manifest is required.

```sh
npm install --no-save --no-package-lock ajv@8.20.0
node --test tests/reinforcement_materials.test.mjs
```

## License and Copyright

Original record schemas and technical interfaces are licensed under [MIT](LICENSE). Eligible public metadata and controlled vocabularies use [CC0 1.0](LICENSE-CC0). The [local license scope](LICENSING.md) identifies the terms for mixed libraries and exceptions, including the collection workbook. Copyright in original software contributions remains with the respective contributors or other applicable rights holders.

See the [CIVITA licensing policy](https://github.com/civita-network/civita/blob/main/LICENSING.md), [authors and attribution](https://github.com/civita-network/civita/blob/main/AUTHORS.md), and [contribution guidelines](https://github.com/civita-network/civita/blob/main/CONTRIBUTING.md).
