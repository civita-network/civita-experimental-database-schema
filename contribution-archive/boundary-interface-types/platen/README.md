# Archival record: `platen` original contribution package

Archival record under BI-F16 ([CIVITA-ADR-EDB-0018](https://github.com/civita-network/civita-project-management/blob/main/decisions/ADR-EDB-0018-boundary-interfaces-finalization-plan.md), approved revision BI-F16, 2026-12-28). It documents the original platen contribution and its relationship to the scientific approval, the independent audits and the canonical adoption. It is a provenance record only: the authoritative platen definition is `$defs/boundary_interface_types/$defs/platen` of `boundary_interfaces.schema.json`, the `platen` entry of `concrete-experimental-database-vocab/boundary_interface_types.json`, its companion `concrete-experimental-database-vocab/boundary_interface_types/platen/platen.md` and the adopted illustration in `boundary-interface-figures/`, together with their approved subsequent revisions.

## Package status

| Item | Record |
| --- | --- |
| Original filename | `cusatis_2026_12_27_1_platen.zip` |
| Expected SHA-256 | `b132152ce2d97263585b9e586044cb57ba3b8a9dba726e8ab95e279bdcc12388` |
| Expected size and inventory | 321,957 bytes; 33 entries, of which `SHA256SUMS.txt` lists the other 32 (as verified under BI-T02.3 and BI-T02.4) |
| **Archival status** | **Deposited (2026-12-28)** in this directory as [`cusatis_2026_12_27_1_platen.zip`](cusatis_2026_12_27_1_platen.zip), the original package recovered and supplied by the project leader, unmodified (MT-01 of the Workstream 01.09 maintenance transfer register). The package was not available to the BI-T09 corrective implementation, the final independent audit (BI-A11) or the targeted independent verification (BI-CIV03); those records and their documented limitation are preserved unchanged |
| Integrity verification (2026-12-28) | SHA-256 of the supplied file reproduced: `b132152ce2d97263585b9e586044cb57ba3b8a9dba726e8ab95e279bdcc12388`, equal to the value recorded at scientific acceptance; size 321,957 bytes; 33 entries; the internal `SHA256SUMS.txt` verifies 32/32 files. The deposited bytes are those of the supplied file |
| Public archival authorization | The package's own README and decision register name its contributor as Gianluca Cusatis, the CIVITA project leader, so the contributor's and the project leader's authorization coincide. The project leader authorized archival under BI-F16 and its deposit in this public directory (2026-12-28). Inspection before deposit: the interaction record `INTERACTION.md` holds the project leader's own decision statements and summaries of proposals, and no third-party personal data, credentials or private research data; `baseline/` holds byte-for-byte copies of public files of this repository; no confidentiality marking or archival restriction is present (BI-F16 principle 11) |
| License | The package carries no license file. It is not relicensed by archival; it keeps the terms under which it was contributed (BI-F17 principle 6). The CC BY 4.0 terms of this record and the CC0 terms of the canonical resources do not extend to it |

The package is provenance only (BI-F16 principles 4 to 7, 9): its candidate schema fragment, vocabulary entry, overlay, illustration, caption and validation files are historical content and are not authoritative, admissible or validated here. The package's own status lines ("PL-D15 acceptance and independent audit pending", "candidate") describe the state at submission; the subsequent approvals are recorded below.

## Contribution and approval provenance

| Item | Record |
| --- | --- |
| Original contributor | Gianluca Cusatis, the CIVITA project leader, as stated in the package's `README.md` and `scientific_decisions.md` (confirmed at deposit, 2026-12-28); consistent with the contributor surname `cusatis` in the package name under the package naming convention of CIVITA-ADR-0016 |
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

Performed 2026-12-28 on the deposited package against civita-experimental-database-schema `main` at [`17bce5a`](https://github.com/civita-network/civita-experimental-database-schema/commit/17bce5a). Every difference corresponds to an approved adaptation or illustration revision listed above; no unexplained scientific difference was found.

| Package file | Canonical counterpart | Result |
| --- | --- | --- |
| `candidate/platen.schema.fragment.json` | `tests/fixtures/platen_accepted_candidate_fragment.json` | Byte-identical (SHA-256 `49c9a82a5b1c60a779f80ad0d34210c3967659f057570e3dd7671bd1520d73ef`): the in-repository fixture used for the BI-F15 record and the BI-T09 audit is the original fragment |
| `candidate/platen.schema.fragment.json` | `boundary_interfaces.schema.json` `#/$defs/boundary_interface_types/$defs/platen` | Five differences in a structural comparison: `description` (BI-T07) and the four unit annotations of the BI-F15 table. No property, requirement, constraint, enumeration, range or condition differs |
| `overlay/boundary_interfaces.schema.json` (platen definition) | `candidate/platen.schema.fragment.json` | Identical in a structural comparison |
| `candidate/platen.vocabulary.entry.json` | `platen` entry of `concrete-experimental-database-vocab/boundary_interface_types.json` | `term`, `definition`, `scope`, `limitations`, `aliases` and `schema` identical. Three differences: the documentation reference (BI-F13), the illustration file (`boundary-interface-figures/generated/platen.svg`, adopted figure, PL-D15) and the caption (clarified caption of `b454eba`, PL-D15) |
| `overlay/.../platen/platen.md` | `concrete-experimental-database-vocab/boundary_interface_types/platen/platen.md` | Three changed passages: illustration link and caption location, location of the authoritative parameter definitions with the BI-F15 unit identifiers, and the approval and integration statement (BI-T07, BI-F13, BI-F15). Definitions, parameter tables, constraints and exclusions unchanged |
| `overlay/.../platen/platen_reference.tex` | `boundary-interface-figures/tikz/platen.tex` | Package file SHA-256 `7c6ce1bbe7054a595336a84b17c884333734c43eb52a79830f016008161672a4`, equal to the source checksum recorded in the header of the adopted TikZ file. Differences are the BI-T02.3 revisions R1 to R7: inherited styles and roles, `\CivitaParameter`, `\CivitaBIVector` and `\CivitaOrigin` labels (including `center` for the former `c = (c_x, c_y, c_z)` label), emphasized bodies, detached direction indicators and layer hatching. Panel organization, geometry and scientific content unchanged (PL-D15) |
| `overlay/.../platen/caption.txt` | Caption in the vocabulary entry | Original PL-D12a caption, superseded by the clarified caption accepted under PL-D15 (R7) |
| `overlay/.../platen/platen_reference.{pdf,svg,png}` | `boundary-interface-figures/generated/platen.{pdf,svg}` | Superseded historical renderings of the original illustration; the PNG preview was not adopted |
| `baseline/`, `validation/`, `README.md`, `DEVELOPMENT_REPORT.md`, `HANDOFF_TO_PARENT.md`, `INTERACTION.md`, `scientific_decisions.md`, `provenance.json` | None | Pinned pre-adoption copies, candidate validation evidence and provenance; historical only |
