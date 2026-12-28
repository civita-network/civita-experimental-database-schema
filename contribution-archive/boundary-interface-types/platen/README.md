# Archival record: `platen` original contribution package

Archival record under BI-F16 ([CIVITA-ADR-EDB-0018](https://github.com/civita-network/civita-project-management/blob/main/decisions/ADR-EDB-0018-boundary-interfaces-finalization-plan.md), approved revision BI-F16, 2026-12-28). It documents the original platen contribution and its relationship to the scientific approval, the independent audits and the canonical adoption. It is a provenance record only: the authoritative platen definition is `$defs/boundary_interface_types/$defs/platen` of `boundary_interfaces.schema.json`, the `platen` entry of `concrete-experimental-database-vocab/boundary_interface_types.json`, its companion `concrete-experimental-database-vocab/boundary_interface_types/platen/platen.md` and the adopted illustration in `boundary-interface-figures/`, together with their approved subsequent revisions.

## Package status

| Item | Record |
| --- | --- |
| Original filename | `cusatis_2026_12_27_1_platen.zip` |
| Expected SHA-256 | `b132152ce2d97263585b9e586044cb57ba3b8a9dba726e8ab95e279bdcc12388` |
| Expected size and inventory | 321,957 bytes; 33 entries, of which `SHA256SUMS.txt` lists the other 32 (as verified under BI-T02.3 and BI-T02.4) |
| **Archival status** | **Not deposited (2026-12-28).** The package was not available to the BI-T09 corrective implementation: it is absent from every CIVITA repository (including the private civita-contributions archive and the project-management evidence folders) and from the corrective implementation environment, and the upload used under BI-T02.4 (`6bc14557-cusatis_2026_12_27_1_platen.zip`) belonged to an earlier session. Its checksum could therefore not be reproduced, and no package is archived here. No reconstructed package is, or may be, represented as the original (BI-F16 principle 12). Recovery from the project leader is requested. |
| Public archival conditions | The package contains a decision register and an interaction record (`INTERACTION.md`, described by its author as "a detailed reconstructed discussion record, not a raw platform transcript"). This repository is public. Before deposit, the project leader and the contributor must confirm that public archival of the complete package, including the interaction record, is authorized (BI-F16 principle 11). If it is not, the package is held in the private project-management evidence folders, following the Tests precedent (`decisions/evidence/ADR-EDB-0015/`, `decisions/evidence/ADR-EDB-0020/`), and this record names that location. |
| License | Not relicensed by archival; the package keeps the terms under which it was contributed (BI-F17 principle 6) |

When the package is supplied, deposit it in this directory under its original filename only after its SHA-256 equals the expected value and its internal `SHA256SUMS.txt` verifies, then compare its scientific contents with the canonical implementation and record the result below.

## Contribution and approval provenance

| Item | Record |
| --- | --- |
| Original contributor | Identified by the contributor surname `cusatis` in the package name, under the package naming convention of CIVITA-ADR-0016. The full contributor attribution is to be confirmed from the package manifest at deposit |
| Resource | Boundary Interface Type `platen`, the first Boundary Interface Type (internal pilot under BI-F07 and BI-F08) |
| Scientific decisions | PL-D01 to PL-D14, including PL-D12a (dashed hidden edges, "Approved, after correction"), recorded in the package's own decision register |
| Final package acceptance | PL-D15, approved 2026-12-27 together with the Boundary Interface Figure Design Standard and the revised illustration and caption ([CIVITA-ADR-EDB-0019](https://github.com/civita-network/civita-project-management/blob/main/decisions/ADR-EDB-0019-boundary-interface-figure-design-standard.md), "Scientific acceptance and formal closure (2026-12-27)"). The package's register is not altered; the approval is recorded as subsequent evidence |
| Illustration conformity audit and revisions | BI-T02.3 (2026-12-27): graphical and technical revisions R1 to R7 only, platen science unchanged; revised illustration introduced at [`56f4029`](https://github.com/civita-network/civita-experimental-database-schema/commit/56f40299558070a0c48ef0293f2dff00ea88826b) as `candidate_pending_adoption` |
| Independent verification | BI-T02.4 (2026-12-27): package checksum and 32/32 internal checksums verified; 76/76 validation cases replayed; caption correspondence clarified at [`b454eba`](https://github.com/civita-network/civita-experimental-database-schema/commit/b454ebaa4351f560cbd20c73be4332d612d9b801) and accepted under PL-D15 |
| Canonical adoption | BI-T07, civita-experimental-database-schema [`27aee12`](https://github.com/civita-network/civita-experimental-database-schema/commit/27aee1203f61e01c17d1ffe9bb6818e5316b08b1) (2026-12-28); BI-T07 formally closed 2026-12-28 |
| Final independent audit | BI-T09 independent audit (2026-12-28), civita-project-management `status-reports/2026-12-28-boundary-interfaces-bi-t09-final-independent-audit.md`: the integrated definition differs from the accepted candidate fragment only in its description and four unit annotations (Section 6.3); the package itself was not available to the audit (finding BI-A11) |

The project-management records named above are in the private civita-project-management repository.

## Correspondence between the original and the adopted representation

The in-repository fixture `tests/fixtures/platen_accepted_candidate_fragment.json` holds the accepted candidate schema fragment. Compared with it, the adopted definition differs only as follows. No property, requirement, constraint, enumeration, range or condition differs.

| Aspect | Original package | Adopted canonical implementation | Approval |
| --- | --- | --- | --- |
| Schema `description` | Candidate wording | References the approval record | BI-T07 (documented adaptation) |
| Unit labels (four substitutions) | `1` and `kg/m³` | CIVITA-wide Units Library identifiers `dimensionless` and `kg_m3` (table below) | BI-F15 |
| Vocabulary companion references | Package-relative | BI-F13 repository-root-relative references | BI-F13 |
| Illustration | Original TikZ, PDF, SVG and PNG, including the PL-D12a correction | Revised under BI-T02.3 (R1 to R7, graphical and technical only); PNG preview not used | PL-D15 (BI-T02 closure) |
| Caption | Original caption | Clarified caption of [`b454eba`](https://github.com/civita-network/civita-experimental-database-schema/commit/b454ebaa4351f560cbd20c73be4332d612d9b801), adopted in the vocabulary entry | PL-D15 |
| Companion `platen.md` | Package overlay | Editorial adaptations only (illustration link and caption location, location of the authoritative definition, approval and integration statement) | BI-T07 |

The original illustration, caption and unit labels inside the package are historical content and remain unchanged in the package (BI-F16 principle 7).

### BI-F15 unit normalization

| Parameter definition (JSON Pointer in the platen definition) | Original label | Adopted identifier |
| --- | --- | --- |
| `/properties/parameters/properties/poisson_ratio` | `1` | `dimensionless` |
| `/properties/parameters/properties/density` | `kg/m³` | `kg_m3` |
| `/properties/parameters/properties/friction_coefficient` | `1` | `dimensionless` |
| `/properties/parameters/properties/intermediate_layers/items/properties/poisson_ratio` | `1` | `dimensionless` |

All other platen unit annotations (`mm`, `MPa`) are unchanged. `dimensionless` and `kg_m3` are entries of the authoritative CIVITA-wide Units Library ([civita-schema `libraries/units/units_types.json`](https://github.com/civita-network/civita-schema/blob/main/libraries/units/units_types.json), SHA-256 `a132c6d71fac98cb696b85910e5931967ee12824b820ce2c97e8a27c555a1a90` at civita-schema [`1c508a2`](https://github.com/civita-network/civita-schema/commit/1c508a2da4687f05cbdbbdce1645eb113d9298d7)). The substitutions are notational: `1` denotes a quantity of dimension one, written `dimensionless` in the library, and `kg/m³` (kilogram per cubic metre) is written `kg_m3` under the library's underscore naming. Physical dimensions and numerical values are preserved, and the scientific platen definition is not revised. The Units Library itself defines identifiers only, without dimensions or conversions, so this equivalence is a documented interpretation rather than a machine-checked one. No formal resource version increment is made (BI-F15 principle 6), and the approval does not complete the CIVITA-wide units integration activity, Task 08.09 (BI-F15 principle 7). `tests/platen.test.mjs` and `tests/contribution_archive.test.mjs` verify the substitutions and library membership.

## Comparison with the canonical implementation

Not performed: the package has not been recovered. To be completed when the package is deposited.
