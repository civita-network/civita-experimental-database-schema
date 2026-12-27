# CIVITA Boundary Interface Figure Design Standard and canonical boundary interface illustrations

This folder holds the authoritative **CIVITA Boundary Interface Figure Design Standard** (draft 1.0.0), its shared TikZ style, the pinned inherited styles and, once prepared, the canonical reference illustrations of boundary interface types of the Experimental Database Boundary Interfaces entity. Its arrangement follows [`test-figures/`](../test-figures/README.md) (BIF-D12).

The CIVITA project leader approved the standard on 2026-12-27 as decisions BIF-D01 to BIF-D16 (CIVITA-ADR-EDB-0019, Workstream 01.09, BI-T02). The decision record is in the CIVITA project-management repository. This folder implements BI-T02.2. Independent verification, scientific acceptance and closure of BI-T02 (BI-T02.4) are pending. Publication on `main` is not a formal release (CIVITA-ADR-0004).

## Status

| Item | Status |
| --- | --- |
| Standard, shared style, pinned styles, integrity record, automated checks | Implemented by the implementing agent (BI-T02.2); independent verification pending (BI-T02.4) |
| Platen candidate illustration (`tikz/platen.tex`, `generated/platen.pdf`, `generated/platen.svg`) | **Not present.** BI-T02.3 is blocked because the original platen pilot package, its audit and its approval evidence were not available to the implementing agent (see Known limitations) |
| Adopted canonical illustrations | None. No boundary interface type is approved; [Boundary Interface Types](../concrete-experimental-database-vocab/boundary_interface_types.json) is empty and admission remains fail-closed |

## Contents

| Path | Role |
| --- | --- |
| [`boundary_interface_figure_design_standard.json`](boundary_interface_figure_design_standard.json) | Authoritative machine-readable standard: scope, conditional applicability, inheritance, content categories, flexible panels, roles, spatial references, notation, interactions, captions, implementation, asset status, acceptance criteria, licensing, versioning and the BIF-D01 to BIF-D16 traceability map |
| [`tikz/civita_boundary_interface_style.tex`](tikz/civita_boundary_interface_style.tex) | Authoritative shared style; adds the boundary interface roles in the `civita/bi/` namespace without redefining any inherited role |
| [`tikz/civita_geometry_style.tex`](tikz/civita_geometry_style.tex) | Pinned, unmodified copy of the CIVITA geometry figure style (civita-schema) |
| [`tikz/civita_test_style.tex`](tikz/civita_test_style.tex) | Pinned, unmodified copy of the CIVITA test figure style (`test-figures/` of this repository) |
| `tikz/{term}.tex` | Authoritative TikZ source of the illustration of boundary interface type `{term}` (none yet) |
| `generated/{term}.pdf` | PDF for the CIVITA scientific manual (none yet). The folder is created by the first build; it is absent while no illustration is recorded |
| `generated/{term}.svg` | SVG for the CIVITA Browser (none yet) |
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

**Qualification.** The extension roles have been exercised only by the synthetic style self-test (compilation, PDF and SVG conversion, grayscale rendering). No illustration has used them in a reviewed figure. Layers, media and treated surfaces are documented as general conventions; their qualification through an environmental or nonmechanical interface is expected from future contributions and is not a BI-T02 closure prerequisite (BIF-D16).

## Captions and notation

Captions follow the caption elements of the standard (BIF-D10). For every illustrated parameter, the caption or the accompanying definition states the correspondence between the symbol and the exact authoritative schema identifier (BIF-D06). Candidate captions are kept in this README, marked as pending adoption, and are not stored in the production vocabulary.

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
```

The validator checks, in both directions, the illustrations recorded in `integrity.json`, the files present in `tikz/` and `generated/`, the checksum table below and the styles of the standard: required files, filenames, exact paths, SHA-256 checksums, pinned Git blobs, style load order, absence of shell escape and absolute paths, PDF and SVG formats, the standard's required metadata and BIF-D01 to BIF-D16 traceability, and candidate isolation (a candidate term may not be a production vocabulary entry and no entry may reference a candidate file; an adopted term must be an entry). Isolated negative tests run it on temporary copies; the authoritative files are verified unchanged afterward. Compiled tests also check that two builds of the self-test are byte-identical and that the SVG contains no rasterized images. Graphical and scientific review are not automated (BIF-D13).

To record an illustration: build it, add its three files to the table below and an entry to `integrity.json` under `illustrations` with `status` (`candidate_pending_adoption` until adoption), the three paths and their SHA-256 checksums, then run the tests.

<!-- checksums:begin -->
| File | SHA-256 |
| --- | --- |
| `tikz/civita_boundary_interface_style.tex` | `3167a499f60ebc0ff1116d1934f4e36327a6cf623306469748291d55c4ed86a0` |
| `tikz/civita_geometry_style.tex` | `e37a9da3a82c7c8c5b90fc5a074a0d56af1624015ce58494deb72859a151b205` |
| `tikz/civita_test_style.tex` | `ad6b417f3811040f69830e28ce5d99ba0b0689446a5c5a10b75363a97f00d63a` |
<!-- checksums:end -->

## Candidate and adopted illustrations

An illustration recorded with `status: candidate_pending_adoption` is a technical candidate reference asset. It is not adopted, not scientifically accepted, not referenced by the production vocabulary and not deployed; publishing it here is not adoption. Adoption follows independent verification and scientific acceptance (BI-T02.4) and integration of the approved type (BI-T06, BI-T07). No illustration is currently recorded.

## Future interfaces (not implemented here)

- **Scientific Manual.** As for Test figures, the manual would consume a derived copy of `generated/{term}.pdf` with the recorded source revision and SHA-256 checksum, in the Boundary Interface Types catalog arranged under CIVITA-ADR-DOC-0001 (no premature appendix identifier). The catalog generator must first accept the `illustrations` entry key (BI-T06).
- **Browser.** The Browser would read `generated/{term}.svg` from this repository, as it reads `test-figures/generated/{term}.svg`. The SVG keeps text as vector glyphs and contains no raster images, so it displays through an `<img>` element without font dependencies.
- **Vocabulary companion paths.** `BOUNDARY_INTERFACES_ENTITY.md` currently states that companion illustrations are stored under `concrete-experimental-database-vocab/`. Reconciling that statement with this folder (BIF-D12) belongs to type integration (BI-T06/BI-T07) and is not changed here.
- Publication verification in the manual and the Browser is deferred to BI-T07.

## Licensing and provenance

| Material | License |
| --- | --- |
| `boundary_interface_figure_design_standard.json`, `tikz/civita_boundary_interface_style.tex`, the validator, tests and self-test | [MIT](../LICENSE) |
| `tikz/civita_geometry_style.tex`, `tikz/civita_test_style.tex` (pinned, unmodified) | [MIT](../LICENSE), upstream terms retained |
| Individual canonical illustration sources `tikz/{term}.tex` and generated `generated/{term}.pdf`, `generated/{term}.svg` and optional PNG previews | [CC0 1.0 Universal](../LICENSE-CC0) |
| Original prose of this README | CC BY 4.0, as for the other README files ([`LICENSING.md`](../LICENSING.md)) |

Contributors must hold the necessary rights; third-party content is included only with compatible rights. Each illustration's contributor and scientific provenance (source package, checksums, approval record) are recorded in its section below. These terms do not govern experimental supporting files or datasets (BIF-D14). The standard, styles and infrastructure were prepared by the CIVITA project under the project leader's approved decisions; no third-party content is included.

## Illustrations

None recorded. See Known limitations for the platen pilot.

## Known limitations

- **Platen pilot (BI-T02.3) blocked.** The original platen pilot package `cusatis_2026_12_27_1_platen.zip`, its approved scientific specification, its editable TikZ source, its independent audit and the approval evidence were not available to the implementing agent in any accessible CIVITA repository. As required, the platen conformity audit, revisions and asset generation were not performed and no platen asset was reconstructed. `tikz/platen.tex`, `generated/platen.pdf` and `generated/platen.svg` are therefore absent.
- The extension roles are not yet qualified by a reviewed illustration (see Qualification).
- Automated graphical and scientific recognition is deferred (BIF-D13); compilation of individual illustrations is verified when they are built.
- Manual and Browser publication verification is deferred to BI-T07.
