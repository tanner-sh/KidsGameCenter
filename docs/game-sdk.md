# 游戏 SDK 与接入指南

## 从能玩的模板开始

在仓库根目录执行以下命令。脚本只创建新目录，若 ID 已存在会保留原文件并退出。

```sh
npm run game:new -- star-tap "点亮星星"
npm run build
npm start
```

模板会同时生成首版 `CHANGELOG.md`。完善玩法后补充日志，新增游戏需同步提升游戏中心 minor 或 major，具体见[版本管理](versioning.md)。

打开本机网站，在家长中心给测试档案启用新游戏。模板位于 `src/games/star-tap/`，包含清单和可玩的九宫格。它演示了难度、家长开关、音效、最高分、徽章和统计。开发时修改清单后重启前后端，生产环境需重新构建和部署。

每款游戏有一个 `manifest.json` 和一个入口。Vue 组件使用 `Game.vue`，在 setup 中调用 `useGame()`。独立引擎使用 `index.ts`，默认导出无参工厂，返回符合 `GameInstance` 的对象。容器依次调用可选的 `preload()`、`init(element, ctx)` 和 `start()`，并负责 `pause`、`resume`、`resize`、可选的 `finish` 与 `destroy`。两种入口共用 [上下文类型](../src/runtime/context.ts) 和 [SDK 导出](../src/sdk/index.ts)。

## 声明大厅和家长配置

以 [模板清单](../templates/game/manifest.json) 为基础修改。[清单校验](../shared/catalog.mjs) 同时用于构建、客户端和服务端。

| 字段 | 用途和限制 |
| --- | --- |
| `id`、`order` | ID 必须同目录名一致，用小写英文字母开头，只含小写字母和连字符，长度不超过 40。按 order 从小到大排列。已有游戏改 ID 会改变存档键。 |
| `version`、`schemaVersion` | 游戏版本采用 X.Y.Z，使用 `npm run version:game -- <id> patch "更新说明"` 等命令维护。存档版本为正整数，单独管理迁移。 |
| `lobby` | 填写 icon、action、tags 和 theme。主题可以用 garden、space、neon、ocean。需要手势按钮时声明 gestureAction 和 gesture 输入。 |
| `lobby.modes` | 每项填写 id、name、hint。第一项是普通玩法。声明 competitive 的玩法需要在 settings 中提供 competition 开关。 |
| `settings` | 布尔选项数组，每项填写 key、label 和 default。家长端按声明渲染，游戏通过 `game.flag('large')` 读取。minutes 和 level 由平台管理。 |
| `difficulty`、`performance` | 难度为 1 到 99 的不重复整数。目标帧率支持 30、60、120，降级帧率支持 30、60 且不超过目标值。 |
| `assets` | Vite 自动收集入口依赖、样式、Worker 和导入的资源。直接引用 public 文件时列出相对路径，如 `game-assets/star-tap/bell.mp3`。仅支持 game-assets 和 hands 目录。 |

构建会生成 `dist/catalog.json` 和带 SHA-256 校验值的 `dist/packs.json`。将引擎和游戏专属资源放在游戏入口的依赖树下，避免大厅提前加载。新增联网玩法仍需单独设计服务端的身份校验、状态同步和恢复逻辑。

## 在组件中使用 SDK

```ts
import { useGame } from '../../sdk'

const game = useGame()
const target = game.difficulty === 1 ? 5 : 10
game.round.start()

function complete() {
  if (!game.active) return
  void game.storage.submitScore(target)
  game.achievements.emit(game.manifest.achievements[0])
  game.round.finish('星空收集', { starlight: target })
}
```

- 用 `game.launch.mode` 和 `game.launch.gesture` 获取启动选项。读取 `playerId`、`playerName`、`avatar`、`cameraAllowed`、`offline` 判断当前档案和运行环境。用 `game.home()` 返回大厅。
- `game.viewport` 提供响应式宽高。用 `game.input.bind(element, handler)` 处理指针，`game.input.point(event, element, w, h)` 转换坐标。`game.input.keyboard(handler)` 在暂停或操作表单时不接管按键。
- Vue 游戏在清单的 `input` 中声明 `gamepad` 后，可从 [手柄模块](../src/sdk/gamepad.ts) 导入 `padKey`，通过 `inject(padKey)` 读取平台绑定的标准手柄。连续输入从 `pad.controls` 采样，单次按键由 `pad.command` 接收。大厅、暂停菜单、断线与重新绑定由平台处理。退出时用 `game.own` 释放注册的回调，可参考 [赛车入口](../src/games/kart/Game.vue)。
- `game.clock.delay(fn, ms)` 和 `every(fn, ms)` 随暂停冻结。`game.loop.fixed(fn)` 用于固定步长模拟，`frame(fn)` 用于绘制。两种循环的回调时间单位都是秒。
- 用 `game.defer(promise)` 登记开始前必须完成的加载。可通过 `game.assets.load(url)` 或 `image(url)` 获取资源，通过 `game.audio.note()`、`speak(text)` 或 `play(url)` 发声。
- 将 `game.signal` 传给异步请求或事件监听器，用 `game.own(release)` 登记渲染器、Worker 等资源的释放函数。退出时按登记的逆序释放。`game.beforeClose(fn)` 仅在档案未切换时调用，容器不会等待异步写入，重要进度应及时保存。

## 存档、徽章和报表

存档按孩子、游戏、难度隔离。`slots` 的键仅用小写英文字母。以 best 结尾的槽使用 max 策略，用 `storage.read<number>('best')` 读取，`submitScore(n)` 提交到 best。其他槽使用 json 策略，调用 `await storage.load('progress')` 和 `await storage.save('progress', value)` 读写 IndexedDB。`slotLabels` 为已声明的槽提供展示名称。

调整存档结构时提升 `schemaVersion` 并在读取前执行 `storage.migrate(name, convert)`。转换函数接收旧值和旧版本号，SDK 会保留旧值备份。跨难度访问使用 `game.storageForLevel(level)`。徽章名称需列入 `achievements`，只有已登记的名称才能通过 `game.achievements.emit(label)` 解锁。用 `game.achievements.has(label)` 查询当前孩子是否已获得该游戏登记的徽章。

每局调用一次 `round.start()` 和一次 `round.finish(玩法名, 指标对象)`。玩法名为 1 至 32 个字符，指标必须已在 `metrics` 中声明，值为 0 至 10000000 的整数。续局可恢复 `round.start({ id, seconds })`，放弃时使用 `round.stop()`。用 `round.count(key)` 读取累计值，其中包含本机待上传记录。

- 指标键以小写字母开头，仅含小写字母、数字或下划线，最长 32 位。汇总方式默认为 sum，个人纪录可用 max。不同游戏的同名指标必须使用相同的汇总方式。
- 填写 label 的指标会显示在家长报表中，可选填 unit。比率指标用 ratioOf 指向同一款游戏的分母，汇总后计算百分比。没有 label 的指标仍会保存。
- 服务端启动时为新增指标补齐 SQLite 列并保留历史数据。修改指标含义时使用新键，避免混合新旧口径。

## 验证

运行 `npm run test:plugin` 可在临时副本中生成模板并验证大厅排序、家长开关、独立打包、离线启动、成绩补传、徽章和报表。提交前执行 `npm run check`。新玩法还应补充规则测试和真实操作用例，覆盖暂停、恢复、返回大厅及再次进入。
