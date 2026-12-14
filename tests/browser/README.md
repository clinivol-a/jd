# CAD R6 浏览器回归

工作目录为项目根目录。先确保既有本地5278/5279服务与隔离QA夹具可用；此套浏览器验证复用同一QA租约，必须串行运行。依赖项目现有Playwright harness，可通过 CLINIVOL_QA_HARNESS 指定绝对文件URL，默认读取本机 .local/media-review-20261207/harness.mjs。该隔离环境及凭据不进入分享包，不能改指向正式账号运行库。

- node tests/browser/cad-round6-functional.mjs：生成明确标识的非临床STL，通过真实页面执行49处理器、7方案、实际Worker、预览、保存、撤销重做与任务返回；可用 --from=2..7 在前组已有证据基础上重跑某组及之后方案。
- node tests/browser/cad-round6-ui.mjs：空白20次、相机、模型保留、比例尺及双主题三尺寸。
- node tests/browser/cad-round6-state-final.mjs：真实GlobalHeader任务Tab、隐藏源编辑、特征属性、历史离开保护、回收及窄中心。

涉及本地模型的用例默认读取 `.local/qa-fixtures/手臂.stl` 和 `.local/qa-fixtures/Womans_Head.stl`。可设置 `CLINIVOL_ARM_STL`、`CLINIVOL_HEAD_STL` 指定已授权的同名测试模型。录屏对照用 `CLINIVOL_REFERENCE_MOV` 指定本地文件。跨专业上传测试用 `CLINIVOL_QA_CT_ZIP` 指定已脱敏的测试压缩包，校验值从本地样本计算。上述脚本只操作隔离QA和本次输出，不能清空正式运行库。纯Node测试可直接运行 node --test tests/cad-geometry-20261209.test.mjs tests/cad-round5-20261210.test.mjs tests/cad-local-tools-20261209.test.mjs tests/cad-round6-20261210.test.mjs。

- node tests/browser/cad-round6-protection.mjs：隔离QA故障注入，验证保存失败阻止移除、重试、坏文件与正式工程字节保护。
- node tests/browser/cad-round6-logout.mjs：同一浏览器JS会话真实退出/重新登录，验证账号原始网格内存回收。
