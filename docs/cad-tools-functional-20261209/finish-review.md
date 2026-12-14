## verdict

1. **P1 stale preview commits — resolved.** `CadWorkspace.tsx:266,310–335` invalidates pending computation/preview on engineering-property changes and compares the captured engineering basis at completion and confirmation. `preview-property-invalidation.png` and `preview-worker-invalidation.png` show the updated names, preserved current geometry, recovery message and Generate Preview action. The final browser evidence records rename/material/visibility invalidation, recomputation preserving the new name, and a delayed-worker edit race.
2. **P1 bone-fit feature loss — resolved.** `medicalGeometry.ts:133–139` copies and rebases the contact patch, maps existing feature anchors and replays the recipe instead of appending a resetting shell step. `bone-fit-preview.png` and the recaptured wall/measurement views retain the established feature history. Final geometry evidence includes hole + label + local adjustment → bone-fit → thickness and immutable-source checks; actual-arm browser assertions cover retained holes/labels, thickness 4 / offset 0.4 and exact Undo/Redo.
3. **P2 capability documentation — resolved.** Current `DESIGN.md`, CAD surface record, README, component rules, REPORT, TOOL_MATRIX and SCREENSHOTS describe local WASM computation, preview/confirmation, persistence and sampling limits. They distinguish 52 complete-workspace assertions, 107 shared-panel assertions, 38 Node tests and 10 geometry tests, and retain previous reports as historical. The separately read `protection-evidence.json` records 9 passed assertions and no captured errors.
4. **P3 task guidance — resolved.** Recaptured distance/angle, metrics, analysis, inspection and preview states show the actual next step. `CadWorkspace.tsx:523` supplies matching state-specific guidance rather than directing every operation to parameter entry.

## remaining

Clear for the four scored fixes. All 19 required recaptures and three targeted P1 captures were opened and valid; no fix-induced material regression was observed. This ship covers these scored fixes, not all 49 real-model workflows or clinical/manufacturing certification.

disposition: ship
