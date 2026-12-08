# 审核通过后的CAD激活

CV-2026-0068三维重建V03已由医生审核通过，但下游CAD仍为未开始，项目汇总也错误显示未开始。

## 完成结果

- 专业审核通过时原子激活已分配的直接下游任务，绑定精确获批成果；已有工作和其他审核状态不覆盖，不虚构设计师开始事件。
- 项目存在已完成阶段且仍有后续阶段时，汇总为进行中。
- 0068保留医生15:16的V03真实通过记录；三维重建已完成，CAD进行中，订单处理中。
- CAD继续设计进入原CAD工作区并读取该V03真实模型。

## 修改文件

- `server/unified/taskActivation.mjs`：下游激活规则。
- `server/unified/professionalReview.mjs`：审核事务接入激活。
- `server/unified/service.mjs`：项目状态汇总。
- `src/App.tsx`、`src/cad/CadWorkspace.tsx`：原CAD入口及实际获批模型读取。
- `tests/downstream-activation-20261204.test.mjs`、`tests/doctor-workflow-20261202.test.mjs`：精确版本、状态及历史保护回归。
- `design-system/component-rules.md`：记录通过后下游激活规则。

## 验证

27项相关测试及生产构建通过。隔离副本浏览器验证项目进行中、重建已完成、CAD进行中，无等待文案；继续设计载入原CAD工作区，网络读取精确V03，无其他示例STL请求，无浏览器错误。浏览器验证未修改当前业务数据。

本地预览：http://127.0.0.1:5278/ 。复用原服务与会话，无线上部署。

证据：`.local/0068-cad-activation-20261204/`内的activation.json、tests.log、build.log、browser-checks.json及两张截图。private-before.json是修复前私有备份，不作为共享包内容。
