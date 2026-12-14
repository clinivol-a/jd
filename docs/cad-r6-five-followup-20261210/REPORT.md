# CAD R6 五处界面补充 · 2026-12-10

> 历史验收记录。文中以文件名标注的原始附件仅留存于本地。当前规则见[设计规范总目录](../../design-system/README.md)。

依据本轮五张截图修正，只修改本地A方案。原5278服务实测HTTP200，未重启登录环境、Push或部署。

## 1. 视图图标对齐

上轮Tooltip增加了DOM触发容器，原`.cad-tool-entry>button`不再匹配视图按钮，导致原按钮内边距规则失效。改为作用于真实后代button，保留官方GridView图形。Light/Dark ×1366/1440/1920px实测四个导航按钮均32×32px，SVG均在水平/垂直中心，误差小于0.1px。右侧Tooltip与原菜单保持。

导航截图（`navigation-centered.png`），逐项边界值见`browser-evidence.json`。

## 2. 选区双击重命名

新增`CadRegionRow`，在原位置使用TDesign小尺寸Input，面数独立显示。双击或F2进入；Enter及失焦保存；Esc取消并回到原行焦点；空白名称提示并保留原名；沿用80字符上限。单击原有选区编辑行为保持，第二次单击不再重复执行打开处理器；若第一击只建立了切换确认，则双击重命名取消该尚未执行的切换，原草稿不丢失。

名称通过既有工程State、自动保存、撤销/重做处理；没有另写Storage或模拟成功。浏览器比较重命名前后的objects、sketches、features、regions、Task及源版本：只改变目标选区name，faces、points、ID和版本完全相同。已验证取消、空名、F2、失焦提交、自动保存、撤销、重做及离开任务后恢复。

安装的TD1.18.4 Input未把普通aria-label透传到原生input，因此通过公开InputRef补到实际输入元素，浏览器按其真实可访问名称操作。

原位编辑Light（`region-rename-light.png`）、Dark（`region-rename-dark.png`）、保存后（`region-renamed.png`）。只读或模型未就绪时，入口与提交均有代码守卫；不修改正式源模型文件名。

## 3. 设计模型图标

参考模型保留用户此前确认的立方体；设计模型改用TDesign官方LayersIcon，通过CliniVolIcon适配20px、1.5px round。官方mask保持，不自行叠画，也不更改其他分类图形及树布局。

两种分类同屏截图（`distinct-model-icons.png`）。

## 4. 历史滚动条与Hover留白

移除列表负的水平margin，将宽度限制在Dialog内容区。两条历史记录在Light/Dark下，列表及Dialog正文的scrollWidth/clientWidth均414px；scrollHeight/clientHeight均80px，无横向或纵向溢出。该结果不是单凭隐藏滚动条判断。

记录显式使用border-box及8px上下、12px左右内边距；Hover实测名称左边和时间右边各12px，文字上下各9px。保留整行Hover、真实时间、点击定位、长名称省略及title。记录多于可视高度时仍可纵向浏览，不删除或遮蔽记录。

Hover Light（`history-hover-light.png`）、Dark（`history-hover-dark.png`）。

## 5. 框选放大命名

菜单“框选缩放”改为“框选放大”，与实际动作及原提示“拖动框选需要放大的区域”一致。通用“缩放”入口继续表示双向拖动，不改工具ID或相机计算。真实拖框后pixels/mm从5.6933增至14.2333，即2.5倍。

菜单截图（`box-enlarge-menu.png`）。

## 实际验证

- TypeScript + Vite构建通过（`build.log`），保留已有大chunk提示。
- Node45/45通过（`node-tests.log`）：沿用R5/R6、几何、本地工具、走查、坐标及拖动缩放回归。
- 浏览器24/24通过（`browser-evidence.json`），日志（`browser-tests.log`），无未捕获错误。复用既有隔离QA和用户手臂STL；没有复制正式运行库、浏览器用户目录或STL入仓库。
- 浏览器实际流程覆盖：载入STL → 两主题三屏宽居中测量 → 两条真实涂选保存 → 重命名及保护/撤销/恢复 → 支具生成确认及修整 → 两主题历史Hover与溢出测量 → 框选放大；源只读锁保持，两个选区均保留。
- 批量查看了导航、两主题编辑、分类图标、两主题历史Hover和菜单截图。React检查保留原组件State/处理器；原生Input不嵌套button，F2/Enter/Esc、IME组合键和失焦操作有区分，重复提交有守卫，readonly切换退出编辑。
- git diff --check通过。受管理源码快照约0.33MiB、状态completed且无活动临时目录；本轮证据仅数MiB，旧报告未改写。

## 文件与边界

[修改文件及哈希](FILES.md)、仅本轮Diff（`five-followup.diff`）。源改动共5个CAD文件（含新增RegionRow），规范同步AGENTS、Design System与CAD表面记录。Diff使用本轮开始时工作区快照，不覆盖此前未提交改动。

本轮未重新运行全部49项专业工具、五角色完整业务链、独立只读审核账号的整链路或线上站点。只读重命名守卫已代码核对，浏览器另确认源模型锁定仍在；不把这两项合并宣称为完整审核权限验收。未改几何算法、审核、任务/订单数据及既有布局。

浏览器复现脚本：`tests/browser/cad-r6-five-followup-20261210.mjs`，需既有私有QA harness，可通过CLINIVOL_QA_HARNESS指定；STL按用户桌面路径引用。
