# 本轮修改文件

以下19份源码、测试和原有规范文档相对本轮开始时的文件快照变更。Diff不混入此前已存在的其他业务修改。SHA-256见[CHANGES.json](CHANGES.json)。

| 文件 | 类型 | 新增行 | 删除行 |
| --- | --- | ---: | ---: |
| `.impeccable/surfaces/src-doctor-doctorworkspace-tsx.md` | modified | 6 | 8 |
| `design-system/component-rules.md` | modified | 12 | 12 |
| `design-system/ui-ux-consistency.md` | modified | 9 | 9 |
| `docs/DATA_AND_API_HANDOFF.md` | modified | 6 | 2 |
| `docs/doctor/v38/HANDOFF.md` | modified | 8 | 6 |
| `docs/doctor/v38/ux-20261203.md` | modified | 10 | 10 |
| `docs/product/field-dictionary.md` | modified | 13 | 4 |
| `server/doctor/service.mjs` | modified | 3 | 1 |
| `server/doctor/stageSummaries.mjs` | added | 24 | 0 |
| `src/doctor/DoctorCaseMaterials.tsx` | added | 27 | 0 |
| `src/doctor/DoctorResultViewer.tsx` | modified | 8 | 0 |
| `src/doctor/DoctorStageSummary.tsx` | added | 23 | 0 |
| `src/doctor/DoctorWorkspace.tsx` | modified | 18 | 23 |
| `src/doctor/doctor.css` | modified | 21 | 0 |
| `src/doctor/model.ts` | modified | 16 | 7 |
| `src/doctor/orderPresentation.tsx` | modified | 3 | 3 |
| `tests/doctor-case-review-state-20261203.test.mjs` | modified | 4 | 48 |
| `tests/doctor-stage-summary-20261203.test.mjs` | added | 27 | 0 |
| `tests/doctor-workflow-20261202.test.mjs` | modified | 11 | 0 |

新增交付目录还包含本轮HANDOFF、ACCEPTANCE、SCREENSHOTS、REVIEW及evidence。DIFF包括实际源/测试/规范变化和四份主要交付文本；证据JSON、日志及二进制截图独立保存，不纳入文本Diff。

未修改销售、组长、设计师、管理员的布局或共享专业审核状态机。未改登录、全局Token、专业工作区。未Push或部署。
