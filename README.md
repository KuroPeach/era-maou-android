# Maou Redux 安卓移植版（自动构建）

把 [EraElectron](https://gitgud.io/umaera/engine/era-electron) 游戏
[Maou Redux](https://github.com/Lizabove/era-maou-rebuild-public-release)
自动转成安卓可用的游戏包。

**未修改原作者代码。** 只做了一处打包兼容性修复（见下），因为不改的话
安卓上会崩。

## 使用方法

到 [Releases](../../releases) 下载，密码统一是 `era`。

| 文件 | 说明 |
|---|---|
| `maou-game-*.zip` | **必下**，游戏本体 |
| `maou-res-full-*.zip` | 资源包，首次安装或资源损坏时下（约 181MB） |
| `maou-res-patch-*.zip` | 资源小更新（几 MB），日常只下这个 |

### 安装到手机

1. 装启动器 **ere.app**（[项目地址](https://github.com/KuroPeach/ereapp-fork-modern-shell)）
2. 解压 `maou-game-*.zip` 和 `maou-res-full-*.zip` 到同一个游戏目录
3. 目录结构应该是：
   ```
   你的游戏目录/
   ├── era.bundle.js
   ├── main.bundle.js
   ├── static.json
   ├── ere.config.json
   └── res/
   ```
4. 用启动器打开这个目录

## 自动更新

每天北京时间 04:00 检查上游。有新版本才会构建并发布。

`res/` 那 182MB 是分开的：实测上游的 res **只增不改**，所以平时不动它，
只有真的变了才重出。全量包只保留最近 2 个版本，防仓库膨胀。

### 发布说明带「原作者改动」

每次发布会在 Release 说明里列出**两次发布之间原作者的全部改动**，
数据取自上游 `update-manifest.json` 的 `changelogHistory`（作者自己维护的公告），
按版本号区间筛选后渲染（`scripts/render-changelog.cjs`，模板在 `templates/release-body.md`）。
一次跨越多个上游版本时会全部列出，并注明「从 X 至今共 N 个上游版本」。

## 唯一的技术改动

**动态 `require` 导致模块漏编进 bundle。**

上游源码有 3 处用拼接路径做惰性加载（`require(prefix + mod)` 这类）。
webpack 只认字面量 `require`，所以这些模块不会被收进 bundle：

| 位置 | 漏掉 |
|---|---|
| `ere/event/daily-scenes.js` | 18 个日常子模块 |
| `ere/system/event-bus-lite.js` | 26 个服务提供模块 |
| `ere/kojo/unequip/index.js` | 9 个卸除口上批次 |

合计 53 个模块。PC 端 Electron 能动态加载所以没事，安卓上会报
`Cannot find module`。

构建时用 `scripts/patch-dynamic-require.cjs` 把路径改成「字典 + 字面量
require」，**只作用于本地工作副本，不改上游仓库**。

验收标准：编译输出里 `Critical dependency` 警告必须为 0，
且 `main.bundle.js` 必须大于 20MB（正常约 23MB）。

## 免责

本仓库只做格式转换。游戏版权归原作者所有（GPL-2.0）。
内容含成人向描写，请确认符合当地法规。
