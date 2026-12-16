# 森林游乐园 v2 游戏开发与升级指南

## 架构和入口

大厅、家长中心和账号入口仍由 Vue 承载。每次只挂载一个游戏容器。游戏代码与网站同源，适用于项目内受信任的模块。运行时没有为不受信任的第三方网页提供沙箱。

| 文件 | 负责内容 |
| --- | --- |
| `shared/catalog.mjs` | 校验游戏元数据、难度、成就和存档声明，生成稳定的槽位键 |
| `src/core` | 档案、额度、目录、存档和云同步 |
| `src/runtime/GameHost.vue` | 挂载、异步准备、暂停、恢复、错误处理和退出 |
| `src/runtime/GameLoop.ts` | 动画、固定步长物理模拟和画质降级 |
| `src/sdk` | Vue 注入接口、音频、触控和资源服务 |
| `src/engines` | Vue 及独立模块加载器、Canvas、PixiJS、Matter.js 和 Three.js 适配 |
| `scripts/packs.ts` | 读取 Vite 依赖图，生成游戏目录和逐文件 SHA-256 清单 |
| `backend/catalog.mjs`、`backend/saves.mjs` | 加载可信清单，校验存档结构、合并最高分和徽章 |
| `src/offline.ts` | 检查缓存、重试下载、清理单款游戏并保留其他游戏共用的文件 |

### 新建游戏

运行以下任一命令。目录若已存在，生成器会停止，保留原内容。

```sh
npm run game:create -- maze --engine pixi --name 迷宫
npm run game:create -- coloring --engine canvas --name 涂色
npm run game:create -- world --engine three --name 小世界
```

生成器提供可运行的起点和清单测试。补充玩法、视觉、难度、暂停及恢复测试。需要独立封面时添加 `cover.webp`。运行时资源放在游戏目录的 assets 子目录中，以静态 import 或 `?url` 引入，确保列入构建依赖图。拼接字符串加载的外部地址无法自动进入离线包。

每款游戏有一份 `manifest.json`。id 与目录名相同，使用小写字母和连字符，以字母开头，长度不超过 40。发布后保持 id 稳定，避免断开时间记录、收藏和存档。version 用于资源展示与校验，schemaVersion 单独用于存档升级。

- category 决定大厅分类。为兼容现有家庭规则，「动动脑」计入学习，其他分类计入娱乐。
- age 是推荐最低年龄。家长可通过单款权限限制游戏。input 列出可替代的输入方式，orientation 可为 any、portrait 或 landscape。
- difficulty 是非空正整数数组。家长可按游戏选择难度，默认难度不可用时取第一项。
- offline 控制下载列表，multiplayer 标注同屏多人。achievements 列出可提交的徽章名称。
- slots 声明数据类型。普通进度可用 `{"progress":"json","best":"max"}`。按需删减。旧游戏保留各自的结构校验，使用专用类型前请检查服务端规则。
- performance 设置目标帧率及降级帧率。静态场景按交互重绘，无需订阅持续帧。

### 游戏生命周期

Vue 游戏提供 Game.vue，在 setup 中调用 `useGame()`。独立游戏提供 index.ts，默认导出返回 GameInstance 的工厂。若两个入口同时存在，以 index.ts 为准。自有引擎可使用 custom 模板，在 init 中接入，避免在模块顶层创建全局循环。Phaser、Rapier、WebAssembly 和外部 HTML5 容器留作后续扩展，本版没有内置这些依赖或外部网页执行权限。

容器依次加载、预载、初始化、等待准备完成，再开始计费和游戏。Vue 组件可在挂载时调用 `ctx.defer(promise)` 注册必要的异步工作。独立实例通过 start、pause、resume、resize 和 destroy 接收通知。正常退出时可选的 finish 在销毁前调用。重新开始会清空当前进度槽并重建实例，保留最高分。加载失败、超时退出或快速切换时，通过 signal 检查旧实例是否已经失效。

```ts
import { useGame } from '../../sdk'

const ctx = useGame()
ctx.clock.delay(() => ctx.audio.note(660), 600)
ctx.loop.fixed(seconds => simulate(seconds))
ctx.loop.frame(seconds => render(seconds))
ctx.own(() => releaseResources())
```

- clock.delay 和 clock.every 先传回调，再传毫秒数，返回取消函数。暂停冻结剩余时间。游戏计时与平台额度分开。
- loop.fixed 按 1/60 秒更新，单帧最多追赶 100 毫秒。loop.frame 接收秒数。两者均可主动取消。物理适配器已经注册固定步长，不要重复调用 Engine.update。
- input.bind 管理多指捕获与释放。input.point 把触控位置换算为逻辑画布坐标。额外的 DOM 事件可传入 `{signal:ctx.signal}`。
- assets.load 按 URL 复用 Blob，空闲资源按最近使用顺序淘汰，预算为 32 MiB。assets.image 自动回收位图。自行创建的材质、模型、纹理和观察器用 own 统一释放。
- audio.note 用于音符，audio.play 接收音频 URL，audio.speak 使用设备中文语音。语音离线能力取决于本机语音包。
- Pixi 场景使用精灵池、一次性纹理和手动渲染。WebGL 不可用时使用 Canvas 绘制。立体积木在 WebGL 不可用时保留平面方格操作。

## 存档与网络

每个孩子、游戏、难度和槽位单独保存。游戏用 `await ctx.storage.load('progress')`、`await ctx.storage.save('progress', value)` 和 `ctx.storage.submitScore(score)`。null 代表删除。最高分保留较高值，徽章去重，普通进度冲突保留服务端版本并在 IndexedDB 写入 conflict 副本。

画作和通用 JSON 使用 IndexedDB。小型存档使用 localStorage，每个槽位只写入一个存储位置。画板每档难度提供三张独立画纸。第一张保留旧键。每张画纸都有独立的服务端修订号。

切换档案或冷启动时检查全部槽位以恢复未上传的数据。游玩期间仅检查变更项，合并到下一次同步，单批最多 20 项。大于 200 万字符或超过单批字节预算的存档仅保留本机。时长和次数按设备上传变化后的累计值。WebSocket 通知到达时，如果已有同步在途，可走轻量 control 请求刷新家长规则。离线时仍需有效的专属设备授权。

升级数据结构时，游戏可以在加载前调用 `await ctx.storage.migrate('progress', convert)`。convert 接收旧值和本机版本，返回新值。变换前保存 backup 副本。迁移函数需能识别已升级的云端值，保持幂等，必要时把格式版本也写入 JSON 内容。发布涉及结构变化的游戏前，在临时档案验证新旧客户端的处理策略。

## 发布与回滚

1. 在家长中心创建备份，另存卷外副本。保存旧镜像标识。不要清除浏览器数据。
2. 使用原有 Docker Compose 部署方式构建并更新服务。数据库表结构和数据卷路径不变。镜像中的服务端从 dist/catalog.json 加载规则。
3. 在实际游玩的浏览器或主屏幕入口安装更新。家长中心「设备」可查看已校验大小、批量下载、逐款下载或清理。升级后重新检查下载状态。相同内容哈希的文件可复用。旧版缓存记录不能证明新版资源完整。
4. 在有效离线授权下，先在线进入一次，再切换飞行模式，重开大厅，检查游戏启动、画作和恢复联网后的同步。
5. 需要回退时保留当前数据库副本，用旧镜像重新启动并更新浏览器端。v2 新槽位不会自动转换为旧版槽位。若确需恢复历史数据库，按 README 的停服恢复步骤操作。恢复会使快照之后的更新不可见，且需要重新授权。

## 验收

```sh
npm run build
npm test
npm run test:ui
WEBKIT=1 npm run test:ui
npm run test:entry
npm run test:family
npm run test:accounts
npm run test:runtime
npm run test:perf
SWITCHES=120 npm run test:perf
```

浏览器测试使用隔离的临时数据库。Chrome 需要本机安装，WebKit 可用 `npx playwright install webkit` 准备。性能脚本会检查大厅未请求游戏专属资源、预热后模块初始化耗时、三款动态游戏的采样帧率，以及垃圾回收后的节点、监听器和 JS 堆。游戏容器也暴露 data-load-ms、data-fps 和 data-quality 便于调试。

合成指针事件到第二次动画回调的时间只用于回归比较。真实触屏延迟、GPU 显存、持续发热和 iPad 主屏幕 PWA 的缓存行为需要在目标设备上验证。建议用横竖屏各跑一轮，测试切后台、家长暂停、息屏恢复、30 次切换、下载中断和低电量模式。目标为大厅可交互 2 秒以内，已缓存游戏启动 500 毫秒以内，普通动作游戏接近 60 FPS，复杂 3D 场景至少 30 FPS，真实触控反馈 P95 不超过 50 毫秒。

### 本地验证记录（2026-12-16）

本次使用 Node 25.8、Chrome 159.0.8154.107 和 Playwright WebKit 27.2，浏览器触屏视口为 1133 × 744。另在 Node 24 Alpine 镜像中验证了生产构建、独立启动、13 份资源包及状态接口。所有账号和存档测试使用临时数据库。

| 检查 | 本次结果 |
| --- | --- |
| 构建和单元测试 | 通过，9 项单元测试通过 |
| Chrome 和 WebKit | 13 款游戏逐款打开、暂停、继续和返回通过 |
| 家庭功能 | 账号、入口、家庭控制、跨设备成绩、配对、备份及恢复测试通过 |
| 离线 | 单款下载、删除时共享资源保留、损坏修复、全量断网启动及重连补传通过 |
| 大厅 | 本地已绑定设备导航到可见游戏列表约 84 ms，未请求游戏专属资源 |
| 已预热游戏 | 6 款轮换 30 次，首轮之后初始化中位 8 ms，最高 14 ms |
| 连续渲染 | 泡泡、弹球和切水果各自短时采样为 60 FPS |
| 合成输入 | 泡泡 12 次合成事件到第二次动画回调为 28–37 ms |
| 资源清理 | 每 6 次切换后强制垃圾回收，监听器均为 113 个，DOM 节点在 3,178–3,179 之间 |
| JS 堆 | 第 6 次和第 30 次分别约 7.66 MB 和 8.58 MB，仍需长期跟踪 |

三维积木的按需 JS 包约 534 kB，超过 Vite 默认单包告警阈值。PWA 预缓存从升级前约 252 KiB 增至约 273 KiB，未包括游戏专属包。上述数据用于后续版本对比，未对升级前的 FPS 和交互延迟做同条件对照。
