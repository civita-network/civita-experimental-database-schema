# Boundary Interface scientific development guidelines

These guidelines state the minimum scientific deliverables and acceptance conditions for developing an individual canonical Boundary Interface type of the Experimental Database. They apply to researchers and to AI-assisted development agents. They implement decision BI-F11 of [CIVITA-ADR-EDB-0018](https://github.com/civita-network/civita-project-management/blob/main/decisions/ADR-EDB-0018-boundary-interfaces-finalization-plan.md), approved by the CIVITA project leader on 2026-12-27.

They are not an Authoring Master Prompt or a Skill. They prescribe no sequence of scientific decisions and no dialogue structure. Where they summarize an approved decision, the decision record and the authoritative files govern:

| Source | Governs |
| --- | --- |
| [CIVITA-ADR-EDB-0014](https://github.com/civita-network/civita-project-management/blob/main/decisions/ADR-EDB-0014-boundary-interfaces-entity.md) (BI-01 to BI-17) | Scientific architecture of the entity |
| [CIVITA-ADR-EDB-0018](https://github.com/civita-network/civita-project-management/blob/main/decisions/ADR-EDB-0018-boundary-interfaces-finalization-plan.md) (BI-F01 to BI-F11) | Development plan, documentation and illustration requirements |
| [CIVITA-ADR-EDB-0019](https://github.com/civita-network/civita-project-management/blob/main/decisions/ADR-EDB-0019-boundary-interface-figure-design-standard.md) (BIF-D01 to BIF-D16) and [`boundary-interface-figures/`](boundary-interface-figures/README.md) | Canonical reference illustrations |
| [`BOUNDARY_INTERFACES_ENTITY.md`](BOUNDARY_INTERFACES_ENTITY.md), [`boundary_interfaces.schema.json`](boundary_interfaces.schema.json), [`boundary_interface_types.json`](concrete-experimental-database-vocab/boundary_interface_types.json), [`tools/validation/boundary_interfaces.mjs`](tools/validation/boundary_interfaces.mjs) | Record structure, vocabulary entry format, validation and integration procedure |
| [CIVITA-ADR-0016](https://github.com/civita-network/civita-project-management/blob/main/decisions/ADR-0016-unified-scientific-contributions.md), with the applicable safeguards of [CIVITA-ADR-0015](https://github.com/civita-network/civita-project-management/blob/main/decisions/ADR-0015-private-geometry-zip-submissions.md) | Contribution submission, review and integration |

Use the current GitHub `main` of each source and record the revisions used. The independent review checklist is [`BOUNDARY_INTERFACE_AUDIT_CHECKLIST.md`](BOUNDARY_INTERFACE_AUDIT_CHECKLIST.md).

## 1. Scientific scope and necessity

Establish and record:

- the physical interface represented: a distinct component, a surrounding medium, or a treated or exposed specimen surface through which interactions with the specimen are established, controlled or restricted during testing (BI-01). An interface need not be a discrete apparatus component;
- its scientific purpose and applicability;
- its distinction from Measurement Devices, Loading Histories (prescribed actions and histories), pretest conditioning (Tests) and experimental observations (Data);
- whether an existing canonical type, with its approved parameters, can already represent the configuration;
- the scientific justification for a new canonical type.

Canonical types are distinguished by scientifically meaningful physical configurations, independently of particular test applications and computational boundary conditions (BI-02). A new type is justified only where existing approved parameters cannot adequately describe the configuration. One record represents one physical interface configuration (BI-03); a definition must not require grouping physically distinct components in one record.

## 2. Canonical scientific definition

Provide:

- the canonical name, in the lowercase underscore convention;
- the scientific definition;
- scope and applicability;
- physical characterization;
- scientific limitations;
- aliases, only where scientifically justified, following the approved alias rules (BI-12 and the alias section of the entity guide);
- relevant scientific literature and experimental standards, when applicable and available.

Do not invent references, standards, numerical values or scientific evidence. Identify any reference that cannot be verified as unresolved.

## 3. Type-specific parametrization

Geometrical and physical parametrization is determined individually for each type (BI-06, BI-08). There is no universal geometrical descriptor, classification of physical phenomena or set of common parameters. Where parameters are scientifically necessary, define for each:

- scientific meaning;
- data type and unit;
- required, optional or conditional status;
- permissible values and constraints;
- dependencies and mutually exclusive alternatives;
- the geometrical reference convention used.

Positions and orientations use the coordinate system of the specimen Geometry. A type-specific local convention is admissible only when its relationship to that system is unambiguous (BI-05). State units for numerical parameters as the entity guide requires (`x-civita-unit`), consistently with the CIVITA-wide Units Library ([CIVITA-ADR-0017](https://github.com/civita-network/civita-project-management/blob/main/decisions/ADR-0017-civita-wide-units-library.md)); do not anticipate its pending unit decisions.

Require only information essential to the definition; supplementary information is optional. Do not infer unreported properties, introduce arbitrary defaults or impose unnecessary parameters. Keep test parameters, prescribed actions and observations in their own entities (BI-08, BI-10). A type without meaningful quantitative parametrization is admissible when scientifically justified.

## 4. Reference illustrations

An illustration is required when text and parameter definitions cannot communicate the physical configuration unambiguously (BI-F02). When it is omitted, record the scientific justification.

When an illustration is supplied, including when it is required, apply the Boundary Interface Figure Design Standard ([`boundary_interface_figure_design_standard.json`](boundary-interface-figures/boundary_interface_figure_design_standard.json) and its [README](boundary-interface-figures/README.md)):

- LaTeX/TikZ source with the authoritative shared and pinned styles (BIF-D11, BIF-D12);
- panel content and organization chosen for scientific purpose, with no fixed panel count (BIF-D02, BIF-D03);
- retained editable source and reproducibly generated PDF and SVG;
- a scientifically accurate caption with the correspondence between every illustrated symbol and its schema identifier (BIF-D06, BIF-D10);
- verified physical correctness, legibility, grayscale distinguishability and nonprescription (BIF-D04, BIF-D07, BIF-D08, BIF-D13).

## 5. Schema and validation

Prepare candidate resources compatible with the current entity architecture, as applicable:

- a candidate vocabulary entry in the format of the entity guide;
- a type-specific JSON Schema definition, or `"parameters": false` for a zero-parameter type;
- intrinsic semantic validation requirements, only where JSON Schema cannot express an approved constraint (BI-14);
- representative positive and negative validation examples, in numbers proportionate to the constraints;
- the verification evidence actually obtained.

Validation addresses intrinsic record admissibility only. Dataset-level checks (parent resolution, specimen geometry compatibility, interface compatibility, consistency with Test parameters, graphical reconstruction) are future activities (BI-15) and must not be represented as intrinsic rules. Omitted optional information must produce no error or warning (BI-09).

An unapproved candidate type must not become admissible to the production validator. Test candidates with isolated resources or an equivalent controlled procedure, for example a copy of the authoritative resources with the candidate added. Leave the production schema, vocabulary and semantic validator registry unchanged, and confirm that the unmodified production validator still rejects the candidate type.

## 6. Scientific documentation and provenance

Keep records sufficient to establish:

- the scientific decisions made and the evidence supporting them;
- researcher confirmation of each consequential decision, and unresolved issues;
- the authoritative source revisions used;
- the origin and identity of generated artifacts, with checksums;
- validation procedures and actual results;
- known limitations and deferred matters.

Retain an interaction record consistent with existing CIVITA contribution conventions (for example, the `INTERACTION.md` record with declared fidelity used for Tests under [CIVITA-ADR-INF-0009](https://github.com/civita-network/civita-project-management/blob/main/decisions/ADR-INF-0009-test-development-skills-and-contribution-category.md)). State whether it is verbatim, reconstructed or incomplete. Never present reconstructed material as a verbatim transcript. Protect confidential information, and respect contributor authorization and intellectual property; canonical illustrations are dedicated under CC0 1.0 (BIF-D14).

## 7. Candidate deliverables

| Deliverable | Requirement |
| --- | --- |
| Canonical scientific definition (Section 2) | Mandatory |
| Scientific decision and provenance records (Section 6) | Mandatory |
| Candidate vocabulary entry | Mandatory |
| Validation evidence applicable to the candidate | Mandatory |
| Researcher confirmation | Mandatory |
| Type-specific parametrization and schema definition | Conditional on scientific necessity |
| Intrinsic semantic validation specification | Conditional |
| Illustration source, generated PDF and SVG, caption | Conditional (Section 4) |
| Literature and experimental standards | When applicable and available |
| Audit reports and finding dispositions | When an audit was performed |
| Authorized supporting materials | Optional |

A type without type-specific parameters must still demonstrate compatibility with the schema and validation architecture.

For a ZIP package, follow the existing CIVITA contribution conventions: the filename `<lastname>_<YYYY>_<MM>_<DD>_<n>_<resource_name>.zip`, SHA-256 checksums for integrity, and preservation of the original bytes with a new file for every revision (CIVITA-ADR-0016 SC-03; CIVITA-ADR-0015 GS-03, GS-05). These guidelines establish no package layout, manifest schema or archive admission specification. No Boundary Interface submission category is currently registered in the contribution archive.

## 8. Independent auditing and approval

These stages are distinct:

1. **Candidate development**, confirmed by the researcher.
2. **Independent AI-assisted audit** before submission, optional, as in the Tests precedent (CIVITA-ADR-INF-0009 A-3), using the [audit checklist](BOUNDARY_INTERFACE_AUDIT_CHECKLIST.md).
3. **Authorized scientific review and explicit approval**, required before canonical adoption.
4. **Administrative archival**, only where an authorized submission route exists (CIVITA-ADR-0016 SC-05).
5. **Formal integration and deployment** in the authoritative resources, following the integration procedure of the [entity guide](BOUNDARY_INTERFACES_ENTITY.md#integrating-an-approved-boundary-interface-type).

Do not infer scientific approval or integration authorization from automated validation, package completion, archival or an AI-generated audit recommendation.

## 9. Flexibility

These guidelines set minimum scientific requirements, not an authoring methodology. Researchers may use individual scientific discussions, conventional scientific documentation, AI-assisted development or other suitable methods. No dedicated Skill or Master Prompt is required. They have been checked for consistency against the accepted platen candidate only; they have not been empirically qualified for environmental or other nonmechanical interfaces.

## License

This document is CIVITA scientific and technical documentation, licensed under [Creative Commons Attribution 4.0 International (CC BY 4.0)](https://creativecommons.org/licenses/by/4.0/) (BI-F17, CIVITA-ADR-EDB-0018). Attribute CIVITA, the Experimental Database Schema repository and the applicable contributors. Reuse or adaptation does not imply CIVITA scientific approval or endorsement of derivative material. The license does not change any scientific definition, validation requirement or canonical resource status. Schemas, controlled vocabularies, software, illustrations and data keep their separately approved licenses ([LICENSING.md](LICENSING.md)).
