## verdict

1. **Resolved — four-stage detail readability.** The final order-detail-stages-history.png and detail-stages-1366/1440/1920.png show complete, unbroken dates, separate owner/date rows, complete dependency text and a separate action row. The 1366 layout reflows into two columns while preserving stage order; the larger widths retain four columns. The final stage captures show the intended section and are valid.
2. **Resolved — task Drawer controls and keyboard.** The updated task-upstream-drawer.png shows a fixed, right-aligned footer with secondary “关闭” and primary “调整分配”, plus a visibly focused accessible close button. LeaderWorkspace.tsx explicitly implements Escape, Tab/Shift+Tab containment, original-trigger focus restoration and Drawer-to-Dialog transfer. browser-fix.json records passing real-browser checks for these behaviors.
3. **Resolved — visible command recovery.** Network and conflict captures at 1000px and 720px heights now show the failure explanation and, where applicable, “载入最新记录” above the fixed action buttons. Entered values remain present. Both loading captures show disabled inputs/buttons and the loading indicator; return-reason-fixed.png shows filled text without the obsolete required-field error. browser-fix.json records passing validation, recovery, preserved-input and cancel-without-save checks.

## remaining

Clear for the three scored material fixes. All 14 requested fix captures exist, were opened and are valid. No material regression from this correction batch is visible in those captures. This verdict covers the scored fix list, not a fresh whole-surface or backend review.

disposition: ship
