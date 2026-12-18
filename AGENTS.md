# KidsGameCenter 开发约定

## 版本与更新记录

- 开始改动前运行 `npm run version:list` 和 `npm run version:check`，识别上次发布以来已升版的产品。按[版本管理规范](docs/versioning.md)处理本次变化。每个发布批次中，同一产品只升一次，合并多次提交的说明并采用最高变更等级。
- 修改已有游戏的玩法、界面、音效、关卡、资源或专属后端规则时，主动执行 `npm run version:game -- <id> patch|minor|major "给家长看的具体变化"`。只改已有游戏时保留中心版本和其他游戏版本。
- 修改平台、家长端、大厅、公共运行时或服务时，使用 `npm run version:app -- patch|minor|major "更新说明"`。共享改动要复核受影响的游戏。用 `npm run game:new -- <id> "名称"` 新增游戏，完善自动生成的游戏日志，中心至少升 minor。
- 修复、调优和小幅平衡调整用 patch。新增关卡、道具、玩法或兼容功能用 minor。核心重构、重大不兼容变化用 major。只改文档、测试或注释无需升版。已经升版的产品将新内容补到当前条目，检查级别是否足够。
- 提交时包含版本字段及对应的 `CHANGELOG.md`，中心还需同步 `package-lock.json`。不留占位文字，不删除历史。版本脚本不会修改存档版本。
- 仅在存档结构需要迁移时提高 `schemaVersion`。提供迁移、旧档备份和回归测试。保留发布 ID、文件哈希校验、对局保护、离线续局和启动失败回退。
- 完成后执行 `npm run version:check`、构建及受影响的测试。正式发布使用 `npm run release:build`，部署验证通过后用 `npm run release:tag` 管理标签。开发任务中不要自行部署、推送或移动已发布标签。
