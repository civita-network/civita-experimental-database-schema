# Boundary Interface independent audit checklist

This checklist supports independent scientific and technical review of an individual candidate Boundary Interface type. Authorized researchers and independent AI-assisted reviewers may use it. It implements decision BI-F11 of [CIVITA-ADR-EDB-0018](https://github.com/civita-network/civita-project-management/blob/main/decisions/ADR-EDB-0018-boundary-interfaces-finalization-plan.md) and accompanies the [development guidelines](BOUNDARY_INTERFACE_DEVELOPMENT_GUIDELINES.md). It is not an Auditing Master Prompt or a Skill.

An audit recommendation is not scientific approval. Acceptance rests with the authorized CIVITA scientific reviewer or the project leader.

## 1. Before reviewing

- Record the candidate's identity: name, files, package filename and SHA-256 where applicable.
- Record the authoritative revisions used for comparison (this repository, project management and civita-schema).
- Work on copies and preserve the original candidate artifacts unchanged. Any scientific correction requires explicit authorization and must be traceable to it.
- Assess every area below according to its applicability to the particular interface. Do not require scientifically irrelevant parameters, illustrations, validation mechanisms or documentation sections.

## 2. Review areas

| Area | Assessment | Principal references |
| --- | --- | --- |
| Scientific necessity | Is the new canonical type justified, and can no existing approved type with its parameters represent the configuration? | BI-02 |
| Definition and scope | Is the physical configuration defined accurately and unambiguously, with scope, applicability and limitations? | BI-01, BI-F05 |
| Entity boundaries | Is the interface distinguished from instrumentation, loading histories, pretest conditioning and observations? | BI-01, BI-08, TST-08/09 |
| Terminology | Do the canonical name and any aliases follow the lowercase underscore convention and the approved alias rules? | BI-02, BI-12 |
| Record granularity | Does the definition preserve one physical interface per record, without grouping distinct components? | BI-03 |
| Geometrical characterization | Are positions, orientations, extents and dimensions correct and referred to the specimen Geometry coordinate system, with any local convention unambiguously related to it? | BI-05, BI-06 |
| Physical characterization | Are the relevant physical interactions and properties represented appropriately, without inferred or idealized properties? | BI-07, BI-08 |
| Parametrization | Are meanings, units, data types, constraints, dependencies and alternatives correct? | BI-06, BI-08, BI-14 |
| Information requirements | Are mandatory, optional and conditional statuses scientifically justified, with only essential information mandatory? | BI-08, BI-09, BI-10 |
| Evidence | Are literature references and experimental standards accurate, verifiable and adequately supporting the definition? | BI-11a |
| Illustration necessity | Is inclusion or omission scientifically justified? | BI-F02 |
| Graphical conformity | When an illustration is supplied: TikZ source, shared and pinned styles, reproducible PDF and SVG, physical correctness, legibility, grayscale distinctions, caption correspondence and nonprescription? | ADR-EDB-0019 (BIF-D01 to BIF-D16) |
| Schema conformity | Do the vocabulary entry and type definition follow the current entity architecture and entry format? | BI-04, BI-11a, [entity guide](BOUNDARY_INTERFACES_ENTITY.md) |
| Validation | Do positive and negative examples cover the scientific constraints? Do omissions of optional information produce no finding? Are intrinsic rules kept separate from dataset-level checks? | BI-09, BI-14, BI-15 |
| Reproducibility | Can the reported validation, builds and checksums be independently reproduced? | BIF-D11, BIF-D13 |
| Cross-artifact consistency | Are definition, schema, vocabulary entry, examples, illustration and caption mutually consistent? | BI-11a, BIF-D10 |
| Provenance and rights | Are source revisions, contributor authorization, interaction-record fidelity and licensing documented? | BIF-D14, ADR-0016 |
| Candidate isolation | Does the candidate remain outside production admission, with the production vocabulary, schema and validator registry unchanged? | BI-14, BI-17 |
| Approval evidence | Are researcher confirmation, scientific approval and integration authorization distinguished and supported? | BI-17, ADR-0016 SC-05 |

## 3. Dispositions

Assign one disposition to each area:

| Disposition | Use |
| --- | --- |
| Satisfactory | The requirement is met, with the evidence identified |
| Deficiency identified | A finding is recorded below |
| Not applicable | The area does not apply to this interface; state the justification |
| Not verified | The area could not be assessed; explain why |

Record each substantive deficiency with:

| Field | Content |
| --- | --- |
| ID and class | Blocking, nonblocking, or observation |
| Affected artifact or provision | File, section or decision |
| Evidence | What was inspected or executed, with its result |
| Governing requirement | Decision or authoritative file |
| Consequence | Scientific or technical effect |
| Recommended action | Proposed correction, without applying unauthorized scientific changes |
| Effect on acceptance | Whether it prevents scientific acceptance |

A blocking finding prevents scientific acceptance until resolved. A nonblocking finding may be accepted with an explicit qualification. An observation requires no action. No scoring or certification is used.

## 4. Independent verification

Distinguish in the report:

- **executed:** checks run by the reviewer, with commands, tool versions and results;
- **inspected:** published evidence examined but not re-executed;
- **not executable:** checks that could not run in the available environment, with the reason.

Do not report a check as passed on the basis of existing logs alone. When a check cannot be executed, record it as not verified.

Typical executable checks, where applicable:

- checksums of the candidate files;
- candidate structural and semantic validation with Ajv 8 against isolated resources;
- confirmation that the unmodified production validator still rejects the candidate type;
- the existing repository tests, unchanged;
- a clean TikZ rebuild compared with the supplied PDF and SVG.

## 5. Conclusion

Conclude with one recommendation:

| Recommendation | Condition |
| --- | --- |
| Suitable for authorized scientific acceptance | No deficiency |
| Suitable for acceptance subject to documented nonblocking qualifications | Only nonblocking findings, each stated |
| Revision required before acceptance | At least one blocking finding |
| Insufficient evidence to establish readiness for acceptance | Essential areas not verified or evidence missing |

State the reviewer's identity and independence, the revisions used, the limitations of the review, and any check not performed. The recommendation does not approve the candidate, authorize its integration or archive it. Those decisions remain with the authorized CIVITA scientific reviewer or the project leader under [CIVITA-ADR-0016](https://github.com/civita-network/civita-project-management/blob/main/decisions/ADR-0016-unified-scientific-contributions.md).

## License

This document is CIVITA scientific and technical documentation, licensed under [Creative Commons Attribution 4.0 International (CC BY 4.0)](https://creativecommons.org/licenses/by/4.0/) (BI-F17, CIVITA-ADR-EDB-0018). Attribute CIVITA, the Experimental Database Schema repository and the applicable contributors. Reuse or adaptation does not imply CIVITA scientific approval or endorsement of derivative material. The license does not change any scientific definition, validation requirement or canonical resource status. Schemas, controlled vocabularies, software, illustrations and data keep their separately approved licenses ([LICENSING.md](LICENSING.md)).
