# CIVITA Test Figure Design Standard and canonical test illustrations

This folder holds the authoritative **CIVITA Test Figure Design Standard** (draft 1.0.0), its shared TikZ style and the canonical illustration of each approved test type of the Tests entity. Its arrangement mirrors the Geometry Library figures in [civita-schema](https://github.com/civita-network/civita-schema/tree/main/libraries/geometry): each authoritative figure is maintained together with the definition it illustrates.

The CIVITA project leader approved the standard on 2026-12-26 as decisions TF-D01 to TF-D16 (T-03, Workstream 01.08). The decision record is in the CIVITA project-management repository. Publication on `main` is not a formal release (CIVITA-ADR-0004).

## Contents

| Path | Role |
| --- | --- |
| [`test_figure_design_standard.json`](test_figure_design_standard.json) | Authoritative, machine-readable standard: scope, inheritance, panels, interpretation rules, roles, notation, captions, implementation and validation rules |
| [`tikz/civita_test_style.tex`](tikz/civita_test_style.tex) | Authoritative shared style for test illustrations; loads the geometry style unchanged and adds the test roles |
| [`tikz/civita_geometry_style.tex`](tikz/civita_geometry_style.tex) | Pinned, unmodified copy of the CIVITA geometry figure style |
| `tikz/{term}.tex` | Authoritative TikZ source of the illustration of test type `{term}` |
| `generated/{term}.pdf` | PDF for the CIVITA scientific manual (a derived copy is kept in civita-documentation at `figs/test_types/{term}.pdf`) |
| `generated/{term}.svg` | SVG shown in the CIVITA Browser |
| [`integrity.json`](integrity.json) | Machine-readable record of the SHA-256 checksums of each illustration, keyed by term; read by the provenance check of civita-documentation for the derived PDF |

## Summary of the standard

The JSON file is authoritative; this summary does not add requirements.

- **Scope.** Canonical illustrations of approved test types. The standard does not apply to dataset-specific setup documentation. It also excludes Geometry, Reinforcement, Boundary Interface type and Measurement Device type figures. The figures themselves are illustrative. They add no requirement or restriction to the approved test definition.
- **Inheritance.** The CIVITA Geometry Figure Design Standard (civita-schema `92e94f07db167ffa8f2779a42e2611074d9aed20`) applies except where this standard overrides it explicitly. This covers the coordinate system, the 2 × 2 layout, typography, line roles, colors and dimensioning. The four projection views are replaced by four functional panels.
- **Panels.**
  - (a) Experimental Configuration: representative physical arrangement of specimen and essential apparatus.
  - (b) Geometric Reference: specimen reference system and the geometric quantities of the test definition.
  - (c) Actions and Boundary Conditions: schematic mechanical and/or environmental actions, restraints, supports and boundary interfaces.
  - (d) a flexible panel titled by its content. It shows the scientifically most informative detail not conveyed by (a) to (c), and its choice is justified. Measurement arrangements and response diagrams are never mandatory.
- **Interpretation.**
  - Representative configuration with a "Not prescribed" caption statement.
  - Physical bodies only in (a), idealization only in (c).
  - No implied loading-control mode or history.
  - Generic interfaces and quantity-centered measurement.
  - Schematic response diagrams only under strict limits.
  - Every role is distinguishable without color.
- **Captions.** A fixed template: representative geometry and parameter values, one clause per panel, "Not prescribed", "Symbols". There is no legend inside the figure.

## Build

From `tikz/`, with TeX Live (`standalone`, `tikz`, `lmodern`) and Poppler:

```sh
SOURCE_DATE_EPOCH=0 pdflatex -halt-on-error -no-shell-escape -interaction=nonstopmode -output-directory=../generated {term}.tex
pdftocairo -svg ../generated/{term}.pdf ../generated/{term}.svg
```

Remove the `.aux` and `.log` files from `generated/`. Shell escape is never used. A rebuild with the recorded toolchain reproduces the PDF byte for byte. Other TeX or Poppler versions produce visually identical but not byte-identical files. In that case, record the new checksums after visual review.

Recorded toolchain: pdfTeX 3.141592653-2.6-1.40.25 (TeX Live 2023/Debian), pdftocairo 24.02.0.

## Provenance and checksums (SHA-256)

The automated check in [`tests/test_figures.test.mjs`](../tests/test_figures.test.mjs) uses [`tools/validation/test_figures.mjs`](../tools/validation/test_figures.mjs) to check consistency in both directions among the approved terms of [`test_types.json`](../concrete-experimental-database-vocab/test_types.json), the files present in `tikz/` and `generated/`, this table and [`integrity.json`](integrity.json). Only the two shared styles may be present without a term. Every recorded checksum is verified, and isolated negative tests on temporary copies show that unregistered, missing, misnamed and altered files are detected.

<!-- checksums:begin -->
| File | SHA-256 |
| --- | --- |
| `tikz/civita_geometry_style.tex` | `e37a9da3a82c7c8c5b90fc5a074a0d56af1624015ce58494deb72859a151b205` |
| `tikz/civita_test_style.tex` | `ad6b417f3811040f69830e28ce5d99ba0b0689446a5c5a10b75363a97f00d63a` |
| `tikz/unconfined_compression.tex` | `c62a5d52603cc690701ce01e14d4a286ad76da304fde1c2387b351c255ca5e61` |
| `generated/unconfined_compression.pdf` | `077395636e3e776cfc0c1fa768c3de755e3a238e1f1679e7f39193964a9bbd4e` |
| `generated/unconfined_compression.svg` | `da7b120a647f69d502b4ef9e3987d2c767d4de6931618b384c09ca0b34fe8c8c` |
| `tikz/splitting_tension.tex` | `b7e666404f99c92b79d220ab0b6971afd19df896b2d0b4a2a4ef76bac59f90d8` |
| `generated/splitting_tension.pdf` | `260ec95bc53384d2f8388abb75df63aa0f056b1de78819eb40c241b637002444` |
| `generated/splitting_tension.svg` | `41f9d9aa92c77314887602260531b5212de3a7f8d248099b8075cb379cd4608c` |
<!-- checksums:end -->

The pinned geometry style is the unmodified file `libraries/geometry/figures/tikz/civita_geometry_style.tex` of civita-schema `92e94f07db167ffa8f2779a42e2611074d9aed20` (Git blob `5bd03f43ed332b6575a8906b1a6acc4666cb551f`), reused under its MIT license.

## Illustrations

### `unconfined_compression`

This is the reference implementation of the standard (TF-D15). It is a graphical revision of the illustration approved under CIVITA-ADR-EDB-0015 (UC-13). The scientific content (UC-01 to UC-14) is unchanged, and the project leader confirmed the revised figure and caption on 2026-12-26. The previous UC-13 files remain in the Git history of civita-documentation (`figs/test_types/unconfined_compression/`, last at `3b8c285328661b6bd6ca88755360456ec867fd1d`).

- **Representative specimen.** Cylinder `GLOB-GEO0003`, loaded along its local `z` axis (`compression_axis = z`). Platen and specimen dimensions are illustrative construction values, not test parameters.
- **Panel (d) choice (TF-D02 R1): Representative Measurements.** Panel (d) illustrates representative axial and circumferential deformation measurements because these quantities are scientifically relevant to the characterization of the mechanical response under unconfined compression and complement the information provided in panels (a) through (c). The illustrated quantities, measurement locations, instrumentation, and measurement arrangement are representative and do not constitute requirements of the canonical test type (CIVITA-ADR-EDB-0015, implementation note; audit finding TF-A01). The quantities are labeled by measured quantity, and the circumferential measurement is an instrument, not confinement (UC-01).
- **Caption (confirmed).** Illustrative configuration of the test type `unconfined_compression` for a representative cylinder (`GLOB-GEO0003`) with `compression_axis` = z:
  - (a) specimen between a loading platen and a fixed platen;
  - (b) coordinate system of the geometry and the concentric nominal line of action along z;
  - (c) applied compressive force F or, alternatively, prescribed axial displacement u; fixed support with reaction R; specimen–platen interfaces; and free lateral surface without applied confinement;
  - (d) representative measurement of axial deformation over a gauge length and of circumferential deformation.

  Not prescribed: specimen geometry, platen form and dimensions, interface type (for example direct contact, capping or interlayer), loading-control mode, and instrumentation and its arrangement. Equal instantaneous magnitudes of F and R are not asserted. Symbols: F, compressive force; u, axial displacement; R, support reaction; O, origin of the geometry reference system; x, y, and z, coordinate axes of the geometry reference system. (Symbol definitions completed under audit finding TF-A02; the figure is unchanged.)

### `splitting_tension`

This is the illustration approved with the scientific definition under CIVITA-ADR-EDB-0020 (ST-08, caption wording amended by ST-13), adopted from the candidate archive `cusatis_2026_12_27_2_splitting_tension.zip` and prepared to this standard (BL-01). The scientific content (ST-00 to ST-16) is unchanged.

- **Source and outputs.** The TikZ source is byte-identical to the approved `figures/configuration.tex` (SHA-256 `b7e66640…`), renamed to `{term}.tex`. Its header comments are preserved unchanged and still describe the file as a candidate; the approval is recorded here and in CIVITA-ADR-EDB-0020. The SVG is byte-identical to the approved `configuration.svg` (`41f9d9aa…`). The PDF was rebuilt with the recorded toolchain and differs in bytes from the approved `configuration.pdf` (`b42b83a2…`, preserved in the private approval evidence); the two render pixel-identically at 300 dpi, so the new checksum is recorded after visual review.
- **Representative specimen.** Cube `GLOB-GEO0002` with `loading_axis = z` and `load_line_axis = x`; the nominal loaded width `loaded_width_mm` is shown symbolically. Specimen, strip and construction dimensions are illustrative, not test parameters.
- **Parameter coverage.** `loading_axis` and `load_line_axis` in panels (b) and (d); `loaded_width_mm` in panel (b). The loaded plane in (b) is a derived feature, not a parameter.
- **Panel (d) choice (TF-D02 R1): Alternative Configuration.** Panel (d) shows a representative circular cylinder (`GLOB-GEO0003`) in its x-y view with `loading_axis = y` and `load_line_axis = z`. The definition admits both cylinders or discs and cubes or prisms, with a distinct compatibility rule for cylinders (`load_line_axis` = z, ST-06); the cylinder is the reference specimen of most applicable standards and the classical Brazilian configuration, so it is the most informative aspect not conveyed by panels (a) to (c). The cylinder is representative, and the choice is not prescribed.
- **Caption (confirmed; loaded-width wording revised under ST-13).** Illustrative configuration of the test type `splitting_tension` for a representative cube (GLOB-GEO0002) with `loading_axis` = z, `load_line_axis` = x and the nominal loaded width `loaded_width_mm` shown symbolically: (a) specimen between two load-transfer strips along the center lines of the faces normal to z; (b) coordinate system of the geometry, the loaded plane through the center of the specimen spanned by the loading axis and the load line axis, and the nominal width of the loaded strip; (c) applied compressive line load F or, alternatively, prescribed displacement u on the upper strip, fixed support with reaction R under the lower strip, strip–specimen interfaces and free lateral surfaces; (d) alternative configuration for a representative cylinder (GLOB-GEO0003) with `loading_axis` = y and `load_line_axis` = z. Not prescribed: specimen geometry and dimensions, the admissible axis combination, the form, material and dimensions of the load-transfer elements (for example bearing strips, packing, loading pieces, curved jaws or machined flats), the testing machine, platens and jigs, the loading-control mode, and instrumentation. Equal instantaneous magnitudes of F and R are not asserted. Symbols: F, resultant compressive line load; u, displacement of the upper strip; R, support reaction; O, origin of the geometry reference system; x, y and z, coordinate axes of the geometry reference system; circle with dot, direction toward the viewer.
- **Inspection (2026-12-27).** PDF rendered at 300 dpi in color and grayscale, and SVG rendered independently: four functional panels, no clipping or overlapping labels, consistent strip position and axes across (a) to (c), F (filled head), u (open head) and R distinguishable without color. The drawing depicts single-batch specimens and no interface-bond configuration (ST-11, ST-12).

## License

The TikZ styles and the structure of the standard are MIT ([`LICENSE`](../LICENSE)); the reused geometry style keeps its upstream MIT terms. The CIVITA-authored test illustrations, including their sources and generated outputs, are CC0 1.0 ([`LICENSE-CC0`](../LICENSE-CC0)). See [`LICENSING.md`](../LICENSING.md).
