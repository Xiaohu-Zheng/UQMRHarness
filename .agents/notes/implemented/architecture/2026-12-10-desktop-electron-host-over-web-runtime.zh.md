# Agent Note: Desktop delivery is a thin Electron host over the dsh web runtime

Status: implemented

[English](2026-12-10-desktop-electron-host-over-web-runtime.md) | 中文

## Problem

UQMR Harness 需要一个 Windows 桌面应用：一个非开发者也能双击安装的安装包，在无需终端、无需安装 Node、无需检出仓库的前提下提供与 `dsh web` 相同的界面。上游 DeepSeek Harness 自带 Electron 桌面客户端，但其当前 master 依赖本 fork 0.1.0-rc.7 基线中不存在的包结构，无法整体采用；fork 需要自己的桌面形态。

## Decision

`apps/desktop`（`@uqmr/desktop`，私有包）是一个自研的薄 Electron 壳：主进程掌管唯一一个 `dsh web` 运行时的生命周期，窗口渲染普通 Web UI——桌面客户端就是 Web 客户端，由 [profile plugin bundles 决策](2026-08-05-profile-plugin-bundles.md)交给 web profile 的同一前端 bundle 提供服务。壳的行为：

- 探测一个空闲回环端口，通过 `dsh web --port` 传给运行时，不占用 webserver 默认端口；
- 以子进程方式拉起运行时——开发模式用 tsx 跑检出入口（`node --import tsx/esm apps/cli/src/bin.ts web`），以仓库为 workspace 根；打包版运行捆绑的编译产物（`<resources>/dsh-runtime/node.exe <resources>/dsh-runtime/app/lib/bin.js web`），以用户主目录为 workspace 根；
- 轮询服务根路径直至 HTTP 200（60 秒预算），然后打开 1280×800 窗口指向回环 URL；
- 窗口关闭时杀掉整个运行时进程树（`taskkill /T /F`）；运行时在开始服务前退出或未在就绪期限内完成时，在窗口内渲染错误页。

打包（`scripts/prepare-runtime.ts`）组装 `apps/desktop/.build/dsh-runtime/`：两次 pnpm legacy deploy（`apps/cli` 与 web bundle）用 `robocopy` 物化合并为一棵应用树，补入 peer 包，并由闭包补全器（`scripts/fixup-closure.ts`）广度优先复制每个缺失的 workspace 包与已安装第三方包，直到整树可启动；Node v24 LTS 的 `node.exe` 随运行时目录一起发行。staging 冒烟——staged `node.exe` 在随机端口以 HTTP 200 服务 `dsh web`——是 `electron-builder` 产出 NSIS 安装包前的唯一验收门；运行时目录放在 asar 之外的 `extraResources`，因为原生模块和 `node.exe` 必须是真实文件。

## Alternatives considered

- **采用上游桌面客户端。** 上游 master 的 Electron 应用依赖本 fork 基线中不存在的包与 workspace 布局；采用它意味着整体吞下上游的前端与包改名浪潮，而这正是本 fork 有意未跟的方向。拒绝：桌面客户端只是同一 Web 应用之上的一个窗口，薄壳即可复用 fork 已交付的全部内容。
- **不捆绑 Node 发行运行时。** 系统 Node 前置条件重新引入了桌面形态本要为非开发者消除的安装负担。拒绝：捆绑 `node.exe` 让安装包自包含。
- **用浏览器快捷方式代替应用。** `dsh web` 已经提供 UI，固定标签页完全不需要 Electron，但缺少单窗口生命周期、任务栏身份和"安装即用"的交付体验。拒绝其作为交付形态；浏览器仍是同一界面的零安装后备。

## Consequences

- 安装包体积大（Electron 加 staged 运行时压进一个 NSIS 可执行文件）；优化目标是自包含，而非体积。
- `prepare-runtime.ts` 与 `fixup-closure.ts` 是 fork 专属的构建机制，锚定在 pnpm legacy deploy 行为（被 deploy 的 workspace 包保留未物化的 `workspace:^` 声明）与仓库布局之上；deploy 行为或布局的任何变化都必须重跑 staging 冒烟，冒烟钉住交付质量。
- 桌面客户端目前没有桌面特有表面（原生菜单、托盘、自动更新），Windows 是唯一打包目标；由于壳已掌管运行时生命周期，两者都可在需要时增量添加。
- 开发保持纯 Electron：`pnpm run desktop:dev` 构建壳并针对仓库内运行时打开窗口。
