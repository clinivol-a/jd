# 本地测试产物管理

正式运行库与共用QA长期保留；新的临时数据使用`scripts/local-artifacts.mjs`管理，不能再复制完整运行库。

## 临时任务API

```js
import {createArtifactManager} from './scripts/local-artifacts.mjs';
const artifacts=createArtifactManager();
await artifacts.withRun('example-check',async run=>{
  const input=run.copyFrom('package.json','package.json');
  // 在run.directory内执行需要隔离的检查。
  // 如需保留实际生成的日志，先写入，再指定：run.keep('failure.log');
});
```

任务成功或抛错后都会回收该任务目录；只有明确指定的证据文件会保留到`.local/qa-evidence/`。默认复制预算200MiB，证据预算20MiB。`copyFrom`在复制前拒绝超预算输入，且禁止递归复制正式运行库。任务直接写入文件时，也必须遵守预算，不能绕过管理器生成无界大文件。

需要长期复用的数据使用当前共用QA。现有浏览器harness默认复用`current-clone.json`中的目录，保留原各角色Context隔离，并使用进程租约阻止两个测试同时改写同一QA库。不得把正式运行目录传给测试harness。

## 查看与清理

```bash
node scripts/local-artifacts.mjs audit
node scripts/local-artifacts.mjs cleanup
node scripts/local-artifacts.mjs cleanup --apply
```

第二条命令只预览；第三条仅清理本工具登记的过期、非运行中目录，默认保留7天。无标记历史目录、其他项目目录、符号链接、正式环境和共用QA不进入清理范围。工具不会按日期猜测并删除`.local`下的旧任务。

历史测试脚本若仍包含完整运行库复制，执行前须迁移到共用QA或最小fixture。不得直接重跑它们恢复已经清理的GB级副本。大文件边界验证应显式声明预算，并在本次测试结束后回收输入和上传副本。

## 私有恢复资料

第一批37项历史数据的操作记录保存在`.local/maintenance/cleanup-20261208/`：

- `approved-audit.json`：用户已确认的固定路径及原尺寸/节点信息。
- `unique-files/`与`unique-files.json`：独有文件及原路径、SHA-256。
- `metadata/`与`metadata-index.json`：必要元数据、配置、原始测试资料及哈希。
- `binary-recovery-map.json`：已删重复二进制与保留副本的对应关系；已知2GB填充测试文件单独标注。
- `before.json`、`progress.json`、`result.json`：受保护文件校验、删除过程及磁盘测量。

恢复资料包含私有测试账号或配置，必须保持本地私有，不进入分享包。源码备份、正式数据库、正式上传文件及影像缓存未参与第一批清理。
