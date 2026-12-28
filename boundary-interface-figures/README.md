# CIVITA Boundary Interface Figure Design Standard and canonical boundary interface illustrations

This folder holds the authoritative **CIVITA Boundary Interface Figure Design Standard** (draft 1.0.0), its shared TikZ style, the pinned inherited styles and, once prepared, the canonical reference illustrations of boundary interface types of the Experimental Database Boundary Interfaces entity. Its arrangement follows [`test-figures/`](../test-figures/README.md) (BIF-D12).

The CIVITA project leader approved the standard on 2026-12-27 as decisions BIF-D01 to BIF-D16 (CIVITA-ADR-EDB-0019, Workstream 01.09, BI-T02). The decision record is in the CIVITA project-management repository. This folder implements BI-T02.2 and records the platen pilot candidate of BI-T02.3. Both were independently verified under BI-T02.4 and scientifically accepted by the project leader on 2026-12-27, including final acceptance of the platen candidate package (PL-D15); BI-T02 is formally closed. Under BI-T07 (2026-12-28) the platen was canonically integrated and its illustration adopted; it is the first adopted reference implementation of the standard. Publication on `main` is not a formal release (CIVITA-ADR-0004).

## Status

| Item | Status |
| --- | --- |
| Standard, shared style, pinned styles, integrity record, automated checks | Implemented (BI-T02.2), independently verified (BI-T02.4) and accepted by the project leader on 2026-12-27. Maintenance items F2 (command-line entry) and F3 (`reference_implementation.status`) resolved under BI-T07 |
| Platen illustration (`tikz/platen.tex`, `generated/platen.pdf`, `generated/platen.svg`) | **Adopted** (`adopted`, BI-T07, 2026-12-28). Conformity audit and revisions (BI-T02.3), independent verification (BI-T02.4), scientific acceptance of the revised illustration, caption and package (PL-D15, 2026-12-27); canonically integrated with the Boundary Interface Type `platen`, which the production vocabulary references through `generated/platen.svg` with the accepted caption (BI-F13). Assets byte-identical to the accepted files |
| Adopted canonical illustrations | `platen`, the first authoritative reference implementation of the standard |
| Candidate illustrations | None |

## Contents

| Path | Role |
| --- | --- |
| [`boundary_interface_figure_design_standard.json`](boundary_interface_figure_design_standard.json) | Authoritative machine-readable standard: scope, conditional applicability, inheritance, content categories, flexible panels, roles, spatial references, notation, interactions, captions, implementation, asset status, acceptance criteria, licensing, versioning and the BIF-D01 to BIF-D16 traceability map |
| [`tikz/civita_boundary_interface_style.tex`](tikz/civita_boundary_interface_style.tex) | Authoritative shared style; adds the boundary interface roles in the `civita/bi/` namespace without redefining any inherited role |
| [`tikz/civita_geometry_style.tex`](tikz/civita_geometry_style.tex) | Pinned, unmodified copy of the CIVITA geometry figure style (civita-schema) |
| [`tikz/civita_test_style.tex`](tikz/civita_test_style.tex) | Pinned, unmodified copy of the CIVITA test figure style (`test-figures/` of this repository) |
| `tikz/{term}.tex` | Authoritative TikZ source of the illustration of boundary interface type `{term}`; currently the adopted [`tikz/platen.tex`](tikz/platen.tex) |
| `generated/{term}.pdf` | PDF for the CIVITA scientific manual; currently the adopted [`generated/platen.pdf`](generated/platen.pdf) |
| `generated/{term}.svg` | SVG for the CIVITA Browser, referenced by the vocabulary entry (BI-F13); currently the adopted [`generated/platen.svg`](generated/platen.svg) |
| [`integrity.json`](integrity.json) | SHA-256 checksums and Git blobs of the styles, and per-term illustration records with their status |

Related files outside this folder: the validator [`tools/validation/boundary_interface_figures.mjs`](../tools/validation/boundary_interface_figures.mjs), the tests [`tests/boundary_interface_figures.test.mjs`](../tests/boundary_interface_figures.test.mjs) and the synthetic style self-test [`tests/fixtures/boundary_interface_figure_style_selftest.tex`](../tests/fixtures/boundary_interface_figure_style_selftest.tex), which is not an illustration of any boundary interface type.

## Summary of the standard

The JSON file is authoritative; this summary adds no requirement.

- **Scope (BIF-D01).** Canonical reference illustrations of boundary interface types only. Not contributor photographs, experimental setup drawings, supporting files or programmatic reconstruction of experimental records (a separate dataset-level activity under BI-15).
- **Applicability (BI-F02).** Illustrations are conditionally required: when text and parameter definitions cannot communicate the configuration unambiguously. Authoring assesses necessity; auditing independently assesses any omission.
- **Content (BIF-D02).** Conditional categories: physical configuration, geometrical reference, geometrical and physical parametrization, physical interactions and configuration alternatives. Categories may be combined or omitted. Neither every category nor every schema parameter must be drawn.
- **Panels (BIF-D03).** Flexible count, arrangement and relative size; independent scales are allowed. A single panel needs no identifier. Multiple panels use (a), (b), ... with concise titles, ordered left to right then top to bottom. No fixed four-panel or Test layout.
- **Roles (BIF-D04, BIF-D09).** Inherited Geometry and Test roles keep their meanings; the extensions are listed below. Hidden edges are dashed. Every scientific distinction is identifiable without color.
- **Spatial reference (BIF-D05).** The specimen geometry coordinate system is inherited; axes, origins, reference points, signed orientations, normals and extents are shown when needed. Local systems only when the approved definition supports them.
- **Notation (BIF-D06).** Selective parameter illustration, conventional symbols, symbolic dimensions, explicit correspondence to exact schema identifiers, optional, conditional and derived quantities distinguished, nonprescriptive proportions.
- **Interactions (BIF-D07).** Physical configuration first; schematic interactions only when part of the definition; no implied loading control, history, magnitude, restraint, rigidity, bonding, frictionlessness or insulation.
- **Representative configurations (BIF-D08).** Representative, not exhaustive; Geometry Library configurations for specific shapes; the caption states what is not prescribed.
- **Captions (BIF-D10).** Mandatory scientific description and, for multipanel figures, panel descriptions; conditional representative-configuration explanation, symbol definitions, schema correspondence (required for every illustrated parameter), not-prescribed clarification and schematic qualification. The caption is not an independent source of requirements.
- **Implementation (BIF-D11, BIF-D12).** LaTeX/TikZ is mandatory; editable sources and reproducibly generated PDF and SVG are retained; PNG previews are optional.
- **Acceptance (BIF-D13).** Technical (automated), graphical, scientific and publication verification; the authorized scientific reviewer retains acceptance.
- **Licensing (BIF-D14), pilot (BIF-D15), maintenance (BIF-D16).** See below.

## Inherited conventions and pinned dependencies

| Convention | Upstream source | Implementation used here |
| --- | --- | --- |
| Typography (8 pt sans-serif labels, 9 pt bold titles), parameter identifiers | Geometry standard `graphical_style.roles`, `parameter_labels` | `civita/label`, `civita/title`, `\CivitaParameter` |
| Mathematical notation and default symbols | Test standard `notation` | italic symbols; notation of the approved definition takes precedence |
| Palette and color meanings | Geometry `graphical_style.colors`; Test `roles.colors` | all `Civita*` colors of both pinned styles |
| Line weights, visible, hidden (dashed), center and construction lines | Geometry `graphical_style.roles` | `civita/edge`, `civita/hidden`, `civita/centerline`, `civita/construction` |
| Coordinate axes, origin, out-of-plane symbols | Geometry `coordinate_system`; Test `out_of_plane_direction` | `\CivitaAxis`, `\CivitaOrigin`, `\CivitaOutOfPlaneToward`, `\CivitaOutOfPlaneAway` |
| Dimensions | Geometry `dimensioning` | `\CivitaHorizontalDimension`, `\CivitaVerticalDimension` |
| Specimen and apparatus bodies | Geometry surfaces; Test `apparatus_body` | `CivitaSurface` fill; `civita/apparatus` |
| Mechanical actions, reactions, prescribed kinematic quantities | Test `applied_mechanical_action`, `reaction`, `prescribed_kinematic_quantity` | `civita/action`, `civita/reaction`, `civita/kinematic` |
| Environmental actions | Test `environmental_action` | `civita/environment` |
| Generic interface marking, supports, line of action, measurement, subdued content | Test `roles.test_roles` | unchanged Test styles and macros |
| Build toolchain and format roles | Test `tikz_implementation` | pdfLaTeX without shell escape, `pdftocairo -svg` |

| Pinned file | Upstream | Revision | Git blob | Modification |
| --- | --- | --- | --- | --- |
| `tikz/civita_geometry_style.tex` | civita-schema `libraries/geometry/figures/tikz/civita_geometry_style.tex` | `92e94f07db167ffa8f2779a42e2611074d9aed20` | `5bd03f43ed332b6575a8906b1a6acc4666cb551f` | none |
| `tikz/civita_test_style.tex` | civita-experimental-database-schema `test-figures/tikz/civita_test_style.tex` | `3e86abdd0039592fe1e20ee1fe24cc9eca50cb97` | `37893c9e5b2fc8214102a2061d1adb4eddb1cd99` | none |

The inherited standards are pinned at the same revisions: Geometry Figure Design Standard (civita-schema `92e94f07…`, SHA-256 `adb8bc21…`) and Test Figure Design Standard (this repository `3e86abdd…`, SHA-256 `0e0d40c9…`). The upstream files are not modified. A later upstream revision takes effect only when the pinned copies and the standard are updated together, after assessing the effects on existing illustrations (BIF-D16). The Test style is pinned as a copy rather than loaded from `../../test-figures/tikz/` so that a change to the Test figures cannot silently change boundary interface illustrations.

## Boundary interface roles

Defined in `tikz/civita_boundary_interface_style.tex`. Each has a cue that does not depend on color.

| Role | Cue | Style |
| --- | --- | --- |
| Specimen (inherited) | light geometry surface fill, visible edges | `civita/edge` with `CivitaSurface` fill |
| Defined interface component (emphasis) | inherited neutral gray apparatus fill, heavier 1.1 pt outline | `civita/bi/interface body` (`... schematic`: white fill) |
| Contact surface (inherited) | thick line with short perpendicular ticks | `civita/bi/contact surface` (alias of `civita/interface`) |
| Intermediate material layer | thin outline, white background, diagonal hatching | `civita/bi/layer` |
| Surrounding environmental medium | very light tint with a staggered dot grid; optional dashed boundary | `civita/bi/medium`, `civita/bi/medium boundary` |
| Treated or exposed surface | small open circles on the actual surface line, no added thickness | `civita/bi/treated surface` |
| Contextual component | inherited thin light subdued stroke, white fill | `civita/bi/context` |
| Orientation vector (signed normal, definitional direction) | double shaft, open stealth head, axes color, upright bold symbol | `civita/bi/orientation`, `\CivitaBIVector` |
| Hidden edges (inherited) | dashed | `civita/hidden` |

Flexible layout: `\CivitaBICanvas{width}{height}` and the `CivitaBIPanel` environment (`{x}{y}{width}{height}{title}`; leave the title empty for a single panel).

Hatching and dot fills are drawn as explicit clipped strokes, not PDF tiling patterns: `pdftocairo` expands tiling patterns into thousands of clipped paths (a 1.5 MB SVG for the self-test), whereas explicit strokes give a compact SVG (about 70 kB).

**Qualification.** The adopted platen illustration qualifies the specimen, defined interface component, intermediate layer, orientation vector and hidden-edge roles in a reviewed mechanical interface figure. The schematic interface body, contact surface, surrounding medium, treated surface and contextual component roles have been exercised only by the synthetic style self-test (compilation, PDF and SVG conversion, grayscale rendering). Not every role is scientifically qualified: qualification of environmental and nonmechanical roles is expected from future contributions and is not a closure prerequisite (BIF-D16). The standard records this in `roles.qualification` and `reference_implementation.status`.

## Captions and notation

Captions follow the caption elements of the standard (BIF-D10). For every illustrated parameter, the caption or the accompanying definition states the correspondence between the symbol and the exact authoritative schema identifier (BIF-D06). Candidate captions are kept in this README, marked as pending adoption, and are not stored in the production vocabulary. On adoption the accepted caption is stored verbatim in the `illustrations` entry of the vocabulary (BI-F13); the copy below is retained as the record of acceptance.

## Build

From `tikz/`, with TeX Live (`standalone`, `tikz`, `lmodern`) and Poppler, for an illustration `{term}`:

```sh
SOURCE_DATE_EPOCH=0 pdflatex -halt-on-error -no-shell-escape -interaction=nonstopmode -output-directory=../generated {term}.tex
pdftocairo -svg ../generated/{term}.pdf ../generated/{term}.svg
rm -f ../generated/{term}.aux ../generated/{term}.log
```

Every source loads, in this order, `\input{civita_geometry_style.tex}`, `\input{civita_test_style.tex}` and `\input{civita_boundary_interface_style.tex}`, and sets `\pdfmapfile{=lm.map}`, `\pdfinfoomitdate=1` and `\pdftrailerid{}` as the Test sources do. Shell escape is never used and no absolute path is used. The standard log line `Package shellesc Warning: Shell escape disabled` is expected: it confirms that shell escape is off and is also emitted by the Test figure builds.

Recorded toolchain: pdfTeX 3.141592653-2.6-1.40.25 (TeX Live 2023/Debian, Ubuntu 24.04 packages `texlive-latex-base`, `texlive-latex-extra`, `texlive-pictures`, `lmodern`), pdftocairo 24.02.0. With this toolchain the existing Test figures rebuild byte-identically to their recorded checksums (verified 2026-12-27). With other TeX or Poppler versions, compare by controlled rasterization (`pdftoppm -r 300`) and record new checksums after visual review.

The synthetic style self-test is compiled from `tikz/` by the automated tests (skipped when `pdflatex` is unavailable):

```sh
SOURCE_DATE_EPOCH=0 pdflatex -halt-on-error -no-shell-escape -interaction=nonstopmode -output-directory=<temporary directory> ../../tests/fixtures/boundary_interface_figure_style_selftest.tex
```

## Verification and integrity

```sh
npm install --no-save --no-package-lock ajv@8.20.0
node --test tests/boundary_interface_figures.test.mjs
node --test tests/boundary_interface_figures_o2.test.mjs
node tools/validation/boundary_interface_figures.mjs
```

The command line (`[--root <repository checkout>]`) loads the standard, the integrity register and the production vocabulary, runs all checks below, prints the result and exits with 0 only when there is no finding: 1 when findings are reported, 2 when the resources cannot be loaded. Importing the module performs no validation and never terminates the importing process; tests exercise both the command line, on the authoritative files and on corrupted temporary copies, and the importable API.

The validator checks, in both directions, the illustrations recorded in `integrity.json`, the files present in `tikz/` and `generated/`, the checksum table below and the styles of the standard: required files, filenames, exact paths, SHA-256 checksums, pinned Git blobs, style load order, absence of shell escape and absolute paths, PDF and SVG formats, the standard's required metadata and BIF-D01 to BIF-D16 traceability, and candidate isolation and adoption (a candidate term may not be a production vocabulary entry and no entry may reference a candidate file; an adopted term must be an entry whose illustration reference is exactly its `generated/{term}.svg`). The Boundary Interfaces validator separately verifies each vocabulary illustration reference against this register (status `adopted`, paths and checksums of the SVG, PDF and TikZ source; BI-F13). Every file is read through a contained reader (observation O2, corrected under BI-T09.4): a file, authorized subdirectory, register, standard or vocabulary that is or resolves through a symbolic link is rejected, including broken links, chains of links and links whose target stays inside the repository, consistently with the BI-F13 companion reader; real paths must stay inside the figure directory and the authorized subdirectory, and absolute paths and parent-directory traversal are refused (`tests/boundary_interface_figures_o2.test.mjs`). Isolated negative tests run it on temporary copies; the authoritative files are verified unchanged afterward. Compiled tests also check that two builds of the self-test are byte-identical and that the SVG contains no rasterized images. Graphical and scientific review are not automated (BIF-D13).

To record an illustration: build it, add its three files to the table below and an entry to `integrity.json` under `illustrations` with `status` (`candidate_pending_adoption` until adoption), the three paths and their SHA-256 checksums, then run the tests. Adoption sets `status` to `adopted` in the same revision that adds the vocabulary entry referencing `boundary-interface-figures/generated/{term}.svg` with the accepted caption.

<!-- checksums:begin -->
| File | SHA-256 |
| --- | --- |
| `tikz/civita_boundary_interface_style.tex` | `3167a499f60ebc0ff1116d1934f4e36327a6cf623306469748291d55c4ed86a0` |
| `tikz/civita_geometry_style.tex` | `e37a9da3a82c7c8c5b90fc5a074a0d56af1624015ce58494deb72859a151b205` |
| `tikz/civita_test_style.tex` | `ad6b417f3811040f69830e28ce5d99ba0b0689446a5c5a10b75363a97f00d63a` |
| `tikz/platen.tex` | `adbaa7ad801fa3a4b6b0721610e29b86a2e7d31892b277b35b2a2190536ad967` |
| `generated/platen.pdf` | `0af202d20e2226543385958d63249b6e3e65dd927059632c208f12be26e0f136` |
| `generated/platen.svg` | `e0b6e871ce401c375b7f41178aa86b9b60429f009b63d418269316f0cc6d7152` |
<!-- checksums:end -->

## Candidate and adopted illustrations

An illustration recorded with `status: candidate_pending_adoption` is a technical candidate reference asset. It is not adopted, not referenced by the production vocabulary and not deployed; publishing it here, and scientific acceptance of the candidate, are not adoption. Adoption follows independent verification and scientific acceptance and integration of the approved type. The platen illustration was adopted under BI-T07 (2026-12-28); no candidate illustration is currently recorded.

## Consumers

- **Scientific Manual.** civita-documentation synchronizes a byte-identical copy of `generated/{term}.pdf` of each adopted illustration, with the source revision and SHA-256 checksum, into the Boundary Interface Types Catalog (CIVITA-ADR-DOC-0001), with the caption taken from the vocabulary entry. Nothing is regenerated there.
- **Browser.** The CIVITA Browser reads `generated/{term}.svg` from this repository at a recorded revision, through the vocabulary reference validated under BI-F13. The SVG keeps text as vector glyphs and contains no raster images, so it displays through an `<img>` element without font dependencies.
- **Vocabulary companion paths.** Resolved by BI-F13 (CIVITA-ADR-EDB-0018): the vocabulary references illustrations as `boundary-interface-figures/generated/{term}.svg` from the repository root; see `BOUNDARY_INTERFACES_ENTITY.md`.

## Licensing and provenance

| Material | License |
| --- | --- |
| `boundary_interface_figure_design_standard.json`, `tikz/civita_boundary_interface_style.tex`, the validator, tests and self-test | [MIT](../LICENSE) |
| `tikz/civita_geometry_style.tex`, `tikz/civita_test_style.tex` (pinned, unmodified) | [MIT](../LICENSE), upstream terms retained |
| Individual canonical illustration sources `tikz/{term}.tex` and generated `generated/{term}.pdf`, `generated/{term}.svg` and optional PNG previews | [CC0 1.0 Universal](../LICENSE-CC0) |
| Original prose of this README | CC BY 4.0, as for the other README files ([`LICENSING.md`](../LICENSING.md)) |

Contributors must hold the necessary rights; third-party content is included only with compatible rights. Each illustration's contributor and scientific provenance (source package, checksums, approval record) are recorded in its section below. These terms do not govern experimental supporting files or datasets (BIF-D14). The standard, styles and infrastructure were prepared by the CIVITA project under the project leader's approved decisions; no third-party content is included.

## Illustrations

### `platen` (adopted)

| Item | Record |
| --- | --- |
| Status | `adopted` (BI-T07, 2026-12-28), with the canonical Boundary Interface Type `platen`; referenced by the production vocabulary as `boundary-interface-figures/generated/platen.svg` with the accepted caption below. Previously `candidate_pending_adoption` (BI-T02) |
| Files | [`tikz/platen.tex`](tikz/platen.tex), [`generated/platen.pdf`](generated/platen.pdf), [`generated/platen.svg`](generated/platen.svg) (checksums above and in `integrity.json`) |
| Contributor | The CIVITA project leader (package contributor); illustration authored for CIVITA with no third-party content. Publication rights: CC0 dedication under BIF-D14 by the contributor, who holds the rights |
| Source package | `cusatis_2026_12_27_1_platen.zip`, SHA-256 `b132152ce2d97263585b9e586044cb57ba3b8a9dba726e8ab95e279bdcc12388` (321957 bytes; internal `SHA256SUMS.txt` verified for all 32 listed files). The package is a private contribution record and is not published in this repository |
| Original source | `overlay/concrete-experimental-database-vocab/boundary_interface_types/platen/platen_reference.tex`, SHA-256 `7c6ce1bbe7054a595336a84b17c884333734c43eb52a79830f016008161672a4` (library revision 1) |
| Package pinned revisions | this repository `3bd8bdb17b4ab9bcaab65d69ac016602b51f9f63`; civita-project-management `433ff23a7d7610c7fbfeaed27c66a9b0cd8e5d3e`; civita-schema `92e94f07db167ffa8f2779a42e2611074d9aed20` |
| Approval evidence (package decision register) | PL-D01 to PL-D14 approved, including PL-D12a (revised illustration with dashed hidden edges, and caption) and PL-D13 (complete scientific catalog entry). PL-D15 (final package acceptance) was approved by the project leader on 2026-12-27, after independent verification (BI-T02.4), as subsequent evidence recorded in the CIVITA project-management repository; the package's own decision register is unchanged. Formal canonical adoption authorized and performed under BI-T07 (2026-12-28). The package discussion record is a reconstructed record, not a raw transcript |
| Conformity audit | BIF-D01 to BIF-D16 conformity audit and targeted revisions by the implementing agent (BI-T02.3); independent verification by a separate verifying agent (BI-T02.4), with documented qualifications accepted by the project leader |
| Scientific content | Unchanged: canonical identifier, parameters, units, required fields, conditional constraints, absence of aliases and limitations are those of the approved candidate definition |
| PNG preview | Omitted. The original preview was rendered at about 180 dpi although its source comment states 220 dpi; PNG files are optional (BIF-D11) and are not admitted in `generated/` |
| License | [CC0 1.0 Universal](../LICENSE-CC0) |

**Revision register.** The three-panel organization, panel titles, coordinates, geometry, labels and approved hidden-edge convention (PL-D12a) are retained. Revisions are graphical and technical only.

| ID | Revision | Decision |
| --- | --- | --- |
| R1 | Loads the pinned Geometry, Test and Boundary Interface styles in order; deterministic build preamble (`\pdfmapfile{=lm.map}`, `\pdfinfoomitdate=1`, `\pdftrailerid{}`); built with `SOURCE_DATE_EPOCH=0` | BIF-D09, BIF-D11, BIF-D12 |
| R2 | Local colors and styles replaced by inherited roles (`civita/edge`, `CivitaSurface`, `civita/hidden`, `civita/axis`, `civita/dimension`, `civita/extension`, `civita/centerline`, `civita/label`, `civita/title`); schema identifiers set with `\CivitaParameter` instead of monospace text | BIF-D06, BIF-D09 |
| R3 | Platen bodies drawn with `civita/bi/interface body` (emphasized outline) in all panels | BIF-D04 |
| R4 | Visible part of **n** drawn with `civita/bi/orientation`; vector labels with `\CivitaBIVector`; origin with `\CivitaOrigin`; hidden parts of **c** and **n** remain dashed | BIF-D04, BIF-D05 |
| R5 | Panel (b) x and y direction indicators detached from the rectangular plate, so that no local coordinate system or origin at C is implied | BIF-D05 |
| R6 | Intermediate layers drawn with `civita/bi/layer` (northeast hatching) and a mirrored local variant (northwest hatching) to distinguish two layers without color; the TikZ `patterns` library and PDF tiling patterns removed | BIF-D04, BIF-D09, BIF-D11 |
| R7 | Caption revised for BIF-D10 (symbol definitions, schema correspondence, optional status, not-prescribed list, schematic qualification), preserving the approved meaning | BIF-D06, BIF-D08, BIF-D10 |

Retained as approved local representations: the panel frames (local style `platen/frame`) and the lubricant film (white band with dots). Independent verification (BI-T02.4) confirmed that a physical lubricant film need not use the treated-surface role.

**Caption (adopted under BI-T07; revised from the PL-D12a caption without change of meaning).** Accepted under PL-D15 and adopted unchanged under BI-T07; the vocabulary entry stores this text verbatim. Illustrative geometrical and physical configurations of the Boundary Interface Type `platen`. (a) Position and orientation relative to the specimen coordinate system, with origin O and axes x, y and z: C is the center of the specimen-facing bearing surface, its position vector **c** = (c<sub>x</sub>, c<sub>y</sub>, c<sub>z</sub>) corresponds to `center` (mm), and the unit normal **n**, directed from the bearing surface toward the platen body, corresponds to `normal_direction` (here +z); hidden edges are dashed. (b) Geometrical parametrization (`shape`) of circular and rectangular platens of uniform thickness. The geometrical dimensions are identified directly by their schema identifiers: `diameter` (D), `length` (L), `width` (W), and `thickness` (h), all expressed in mm. For a normal along z, length is measured along x and width along y. (c) Representative direct, lubricated and intermediate-layer contact configurations (`contact_condition`, `lubricant`, `intermediate_layers`); intermediate layers are ordered from the specimen toward the platen body and are characterized within the platen record. Only `normal_direction` is required; all other parameters are optional. The cube specimen (Geometry Library configuration GLOB-GEO0002), the relative dimensions, the platen offset, the positive z orientation, the number and materials of layers, and full-area loading are representative and do not constitute requirements of the canonical type. The figure prescribes no rigidity, seating arrangement, motion, loading function or control, friction or bonding idealization, and implies no computational contact law. Layer and film thicknesses are exaggerated for clarity.

## Known limitations

- **Platen adopted.** The revised illustration, caption and candidate package were independently verified and scientifically accepted on 2026-12-27 (PL-D15) and adopted with the canonical type under BI-T07 (2026-12-28). Earlier revisions of this README recorded BI-T02.3 as blocked (package then unavailable), later as pending acceptance, and then as an accepted candidate pending adoption.
- **Maintenance items F2 and F3 resolved (BI-T07).** F2: the validator now has a command-line entry with meaningful output and nonzero exit codes on failure. F3: `reference_implementation.status` and `roles.qualification` record the adopted platen and the roles still unqualified.
- The extension roles are only partly qualified by a reviewed illustration (see Qualification); the medium, treated-surface and contextual-component roles remain unqualified.
- Automated graphical and scientific recognition is deferred (BIF-D13); compilation of individual illustrations is verified when they are built.
