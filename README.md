# Exhaust Sound Lab

A browser-local FSAE exhaust workbench. The root `index.html` is the new three-stage Sound Lab: understand one Audacity straight-pipe FFT with a matching external dBC reading, optimize ideal frequency-band cuts, and estimate a packed straight-through muffler with quarter-wave and Helmholtz side branches. Its default is the corrected 11k straight-pipe Audacity export with a recorded **121.1 dBC peak** and a **110 dBC target**. The meter peak does not calibrate individual averaged FFT bins; its predicted output is a scenario estimate, not a measured dBC result. New imports clear that reference reading until a matching reading is entered.

Stage 3 also has an **experimental seeded geometry search**. Every result contains a Cerawool-packed perforated straight-through muffler and at least one separate external side branch; layouts include quarter-wave only, Helmholtz only, and both. The quarter-wave tube and Helmholtz neck/cavity have independent minimum and maximum diameter and length limits, plus a maximum Helmholtz cavity volume. The search target is the same dBC goal shown in stage 2. It keeps the entered gas temperature, flow diameters, core wall, steel-wool barrier, and empirical packing peak, then searches muffler and external resonator geometry. It runs in batches and plots the best modeled dBC so far against the goal; the run can be stopped. The seed makes the result repeatable; changing it samples different candidate designs. Search scores strongly penalize a missed goal and then favor smaller packages and fewer branches. Select **Load into model** to inspect and edit a candidate's full attenuation curve. The drawing places the side branches outside the packed muffler, but their axial mounting positions are illustrative and do not enter the acoustic model. These are scenario estimates with no hot-flow, backpressure, package-fit, or measured Cerawool absorption validation. Run `node --test sound-lab-search.test.js` for the seeded-search tests.

Existing advanced functionality remains at these routes:

| Route | Preserved capabilities |
| --- | --- |
| `analysis/` | Excel/CSV FFT data across RPM, C weighting, RPM-to-dBC chart, 3D surface and smoothing, 300 Hz contributions, attenuation-curve import and application, advanced optimizer, CSV and Ansys exports. |
| `classic.html` | Original four-spectrum comparison, custom frequency-map import, two perforated cone and packing controls, two Helmholtz side branches, and modeled CSV export. |
| `resonator-tuning-lab.html` | Quarter-wave and Helmholtz geometry sweep, separate/shared layout comparison, live external-package side view, and CSV export. |

GitHub Pages serves all four from this repository; calculations and uploaded files remain in the browser. The advanced analysis **Use this spectrum in the model** button still sends the selected RPM's relative spectrum to the original scenario model at `classic.html`.

## Measured analysis and handoff

Use **Measured analysis** to import `.xlsx`, `.xls`, `.csv`, or `.tsv` FFT data; choose its RPM/frequency/SPL layout and weighting; inspect RPM versus dBC, the 3D surface, and leading 300 Hz bands; apply or optimize attenuation; and export CSV or Ansys inputs. Its source and tests live in `analysis-app/`. Run `npm ci`, `npm test`, and `npm run build:site` there. That build syncs the generated page into `analysis/` for GitHub Pages, using relative asset paths.

The **Use this spectrum in the model** button takes the selected RPM's C-weighted bin levels, subtracts the highest bin level, and sends the relative shape through browser session storage to `classic.html`. The transfer does not send the uploaded file to a server. The classic model starts with **After current muffler** to avoid applying packing loss twice by default; choose the actual measurement stage before interpreting the curve. The model output is a relative design scenario, not a predicted outlet dBC. The measured analysis requires calibrated source SPL for its dBC results.

`resonator-tuning-lab.html` is a separate, self-contained HTML calculator for a 375 Hz quarter-wave branch, 20–50 Hz Helmholtz geometry sweep, separate-branch transmission loss, and a shared-neck chamber comparison. Its live side view treats the tube and cavity as external to the muffler, with schematic tee routing and dimension-scaled branches. It has no external dependencies and can be opened directly as a file.

## Classic model includes

- Four 511-bin Audacity relative-level exports supplied by the project: straight pipe, free packed muffler, cone muffler, and half-outlet taped cone muffler.
- A custom two-column frequency/level map importer and modeled CSV export.
- Sliders for pipe and housing size, packed-section length, two perforated cones, packing and perforation assumptions, and two sealed side-branch resonators.
- A logarithmic spectrum plot, low-frequency probe, and calculated resonator center frequencies and cavity volumes.

The measured observations shown in the classic page are 120 dBC for the untaped cone and 115 dBC for the half-outlet taped cone at 0.5 m and 45°. The design target is 110 dBC. **The classic model does not predict dBC or whether a design will meet that target.** The Audacity levels are relative export levels, not a calibrated sound pressure spectrum. The taped-outlet result may include changed radiation pattern, flow, and backpressure.

## Model

For each side branch, cavity volume `V = π Dᵢ² Lᵥ / 4`, neck area `Aₙ = π dₙ² / 4`, and effective neck length `Lₑ = Lₙ + 0.85 dₙ`. The estimated resonance is `f₀ = c/(2π) sqrt(Aₙ/(V Lₑ))`. The neck and cavity values shown are assumed internal dimensions based on a 2 mm wall subtracted from the OD sliders. The end correction is a rough approximation.

The frequency-dependent loss uses an idealized shunt impedance with `R = ω₀(Lₑ/Aₙ)/Q`, `X = ωLₑ/Aₙ − c²/(ωV)`, `Z₀ = c/Aₚ`, and `TL = 10 log₁₀{[(R + Z₀/2)² + X²]/[R² + X²]}`. The displayed effect of each branch is capped at 24 dB. The two branch losses are added. This assumes linear acoustics and ignores mean flow, temperature gradients, branch interaction, and engine coupling.

The high-frequency packed-section trend uses octave-band differences between the free packed muffler and straight-pipe exports. It is scaled by assumed packing, radial depth, perforation open area, and hole diameter. The cone term is a bounded frequency trend based on cone length and area ratio, **not a validated cone transmission-loss equation**. The model labels this as an estimate. For an existing muffler export, select “After current muffler” to model resonators only and avoid subtracting packing twice.

## Engineering use

Use the site to compare candidate dimensions and identify a frequency to prototype. Validate on the car at the same RPM, load, meter location, weighting, and environmental conditions. Measure exhaust pressure upstream of the muffler. A flush side branch keeps the main passage open in steady flow, but its junction and reflected pressure waves can still affect performance. Cavity temperatures and installed neck details should be measured before final tuning.

## References

- [Exhaust resonator study, Ohio State](https://mae.osu.edu/sites/default/files/2021-12/J67.pdf)
- [NACA side-branch analysis](https://ntrs.nasa.gov/api/citations/19930083819/downloads/19930083819.pdf)
- [Perforated-duct muffler study, SAE](https://saemobilus.sae.org/papers/a-basic-study-acoustic-response-non-symmetric-perforated-duct-mufflers-2011-37-0023)

The root Sound Lab uses `index.html`, `sound-lab.css`, `sound-lab.js`, and `sound-lab-data.js`. The classic model uses `classic.html`, `styles.css`, `studio-theme.css`, `app.js`, and `data.js`. Keep those files, `resonator-tuning-lab.html`, and the built `analysis/` directory together when hosting the complete site.
