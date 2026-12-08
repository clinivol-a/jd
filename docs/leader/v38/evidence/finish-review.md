disposition: fix

Inputs: no separate QUALITY BAR card or approved comp was supplied; this is an established-world, code-led surface with a user-pinned composition. The existing A interface and original request are the visual authority. Review covers the new leader surface only, not independent certification of the shared backend.

## persistence

Pass: PRODUCT.md and DESIGN.md exist; direction-contract.md records the established A world, desktop viewport set, exact composition and code-led path. A concept seed and hero-repro capture are not applicable to this pinned extension. All 33 named captures and the three additional browser-ui.json captures exist, were opened, and show the expected content and dimensions; deliberate loading, permission and service-error states are valid evidence. design-detect.json is empty. Existing PRODUCT.md/DESIGN.md contain historical no-backend/no-server-auth scope statements; the documenter must distinguish that historical baseline from the new shared-service leader scope when recording this addition.

## fidelity

| Element / promise | Result | Evidence |
| --- | --- | --- |
| TYPE | match | The captured interface retains A's 24px page titles, 16px section titles and 14px operational copy; no new display face or lettering system. |
| MATERIAL | match | Flat TDesign surfaces, existing icons, restrained borders and current 6px corners; no invented physicality or decorative asset substitution. |
| GROUND | match | Light screenshots retain the cool near-white A page field and white containers; Dark remains the existing neutral dark system. |
| Stable shell and three navigation entries | match | Home/orders at 1366, 1440 and 1920 retain the same Header and 224px Sidebar; collapsed orders retain the 64px navigation column. |
| Five counts, units and summary composition | match | Equal-height cards distinguish orders from tasks; the two summary tables are stacked at full available width. The supplied manifest records the count-to-list checks. |
| Orders and scheduling | match | Neutral order numbers, fixed operations, icon-only stages, filters and actual expanded task rows follow the pinned structure. Reviewing/processing captures preserve distinct task states. |
| Four vertically stacked detail Cards and timeline | match | Overview, attachments, design stages and operation records are in the required order; timeline retains the existing green two-line grammar. |
| Four-stage detail readability | contradicted | order-detail-stages-history.png breaks planned dates after a hyphen and compresses dependency/progress copy into an ellipsis beside two actions. This obscures the very upstream conditions and responsibility context the detail surface must explain. LeaderOrderDetail.tsx places these fields on crowded shared lines. |
| Task Drawer controls | contradicted | task-upstream-drawer.png has one left-aligned action in the fixed footer and no footer close control. LeaderWorkspace.tsx supplies no explicit Escape handling, focus containment or return-to-trigger behavior; the installed Drawer focuses its container on entry but does not supply those missing guarantees. |
| Command errors and recovery | contradicted | save-network-error.png shows no visible failure message; save-conflict.png shows a disabled save with no visible explanation or recovery action. LeaderCommandDialog.tsx appends its alert/rebase action after the form inside the 65vh scrolling body, below the visible fold. The actual return-reason flow also shows the missing-reason validation after valid text has been entered. |
| Actual review/assignment flow | match at supplied evidence scope | The five flow captures show the same business number through detail, return, acceptance and reconstruction/CAD allocation. The manifest records real UI and service interactions; this visual review does not independently repeat those tests. |

## ceiling

The established A world governs the ceiling; no additional ornamental, photographic or motion device is owed. Its native strength is operational legibility. The four-stage layout, Drawer controls and hidden error recovery currently fall below that standard. Do not introduce a new visual direction to repair them.

## material_fixes

1. **Detail readability — LeaderOrderDetail.tsx and leader.css only:** give owner, planned date, dependency/progress copy and actions separate readable rows within each stage; preserve complete dates and let essential dependency text wrap rather than compete with action buttons. Retain the four-stage sequence, current card identity and four main detail Cards. Verify the resulting four-stage state at the supplied desktop widths.
2. **Drawer controls and keyboard — LeaderWorkspace.tsx and leader.css only:** provide a consistent fixed footer with a secondary close control and the eligible assignment action grouped in A's action alignment; explicitly enable Escape close, keep keyboard focus within the open modal Drawer and restore it to the invoking control on close. Verify Tab, Shift+Tab, Escape and Drawer-to-assignment-Dialog transfer without modifying GlobalHeader or shared Drawer implementations.
3. **Visible command recovery — LeaderCommandDialog.tsx and leader.css only:** ensure validation, network failure and conflict messages plus “载入最新记录” become visible immediately after failure at both tested heights while preserving entered values and the fixed footer; clear obsolete field-validation feedback when its field is corrected. Re-capture the same network/conflict/loading files with recovery visible and retain loading/duplicate-submit protection.

## keep

Keep the exact A shell, current logo/tokens/6px corners, three-menu information architecture, shared business identities, real state-dependent permissions, four main detail Cards and all frozen sales/designer/admin/professional surfaces.
