# ViewCube｜按最新参考精修

> 历史验收记录。文中以文件名标注的原始附件仅留存于本地。当前规则见[设计规范总目录](../../design-system/README.md)。

图片均点击查看，不默认展开。

| 内容 | Light | Dark |
|---|---|---|
| 最新默认状态 | 查看（`cube-refined-default-light.png`） | 查看（`cube-refined-default-dark.png`） |
| 内面高亮、灰框保留 | 查看（`cube-refined-hover-light.png`） | 查看（`cube-refined-hover-dark.png`） |
| 连续旋转后的状态一 | 查看（`cube-refined-turn-light-23.png`） | 查看（`cube-refined-turn-dark-23.png`） |
| 连续旋转后的状态二 | 查看（`cube-refined-turn-light-35.png`） | 查看（`cube-refined-turn-dark-35.png`） |
| 连续旋转后的状态三 | 查看（`cube-refined-turn-light-59.png`） | 查看（`cube-refined-turn-dark-59.png`） |

[用户指定的细节参考](C-detail-reference.png) · 用户指出问题的旧版（`user-rejected-cube.png`）

本次精修固定：

- 增大立方体外轮廓圆角，保留柔和、均匀的灰框。
- 外框与内面分层绘制；Hover绿色仅填充内面，不覆盖灰框。
- 面名固定在真实面的中心，始终水平正向，不倾斜或变形；字形仅等比缩放，并受真实面内边界与clip约束。
- 灰框是一次绘制的连续整体，不再有边/角交互目标；轴圆点布置在面外，六方向控件、仅内面切换及拖动相机保留。

连续旋转检查（`cube-refinement-evidence.json`） · 三尺寸和两主题导航检查（`navigation-final-evidence.json`） · [完整整改报告](REPORT.md)

[用户最新覆盖意见](frame-horizontal-feedback.png)优先于最初参考中的文字倾斜表现。
