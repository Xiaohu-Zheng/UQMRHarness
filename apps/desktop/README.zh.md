# UQMR 桌面端（@uqmr/desktop）

[English](README.md) | 中文

UQMR Harness 的 Windows 桌面壳：Electron 窗口内嵌完整 `dsh web` 运行时（自带 Node 与全部依赖），安装后开箱即用，不需要终端、Node 安装或仓库检出。

形态决策（自研壳而非同步上游桌面端的原因）见 Agent Note：[Desktop delivery is a thin Electron host over the dsh web runtime](../../.agents/notes/implemented/architecture/2026-12-10-desktop-electron-host-over-web-runtime.md)。

## 形态

- 主进程掌管一个 `dsh web` 子进程的完整生命周期：探测空闲端口（经 `--port` 传入，不占用默认端口）→ 轮询 HTTP 200（60 秒预算）→ 打开 1280×800 窗口加载 `http://127.0.0.1:<port>`。
- 窗口关闭即 `taskkill /T /F` 杀掉整棵运行时进程树；运行时提前退出、就绪超时或会话中途意外退出时，窗口内显示错误页（含运行时输出尾部）。
- 主进程全局兜底未捕获异常与被拒绝的 Promise（上游桌面端曾因启动期 `fetch failed`/ECONNRESET 未被捕获而整体退出）：写崩溃日志到 `%APPDATA%\UQMR\logs\crash-*.log`（与上游诊断报告同格式）并在窗口内渲染错误页，进程不退出。
- 界面与 `dsh web` 完全一致：同一前端 bundle，由 `dsh-host-frontend-static` 内嵌服务。

## 开发

```powershell
# 仓库根执行
corepack pnpm run desktop:dev
```

开发模式以 tsx 直接运行 `apps/cli/src/bin.ts web`（workspace 根 = 仓库根），修改 harness 源码后重启窗口即生效。壳源码在 `src/`（`main.ts` 生命周期、`runtime.ts` 运行时拉起、`window.ts` 窗口），由 tsdown 打包到 `lib/main.js`。

## 打包（Windows NSIS 安装包）

```powershell
# 仓库根执行
corepack pnpm run desktop:package
```

流程由 `scripts/prepare-runtime.ts` 与 `scripts/fixup-closure.ts` 完成：

1. `pnpm --filter … deploy --legacy --prod` 两次（cli、web bundle），robocopy 物化合并为 `.build/dsh-runtime/app`；
2. fixup-closure 广度优先补全依赖闭包（pnpm deploy 不物化 workspace 包自己的 `workspace:^` 依赖）；
3. 将 Node v24 LTS 的 `node.exe` 放入 `.build/dsh-runtime/`（镜像回退官方 dist）；
4. **staging 冒烟（唯一验收门）**：staged `node.exe` 运行 `app/lib/bin.js web`，随机端口 HTTP 200 且内容含 UQMR；
5. `electron-builder --win --x64` 产出 `release/UQMR-Setup-<version>.exe`（`dsh-runtime` 经 extraResources 置于 asar 外，原生模块与 `node.exe` 必须是真实文件）。

二进制下载均走国内镜像：electron dist 由 postinstall 缓存、`electron-builder.yml` 的 `electronDist` 直接指向本地 dist；NSIS/winCodeSign 工具经 `ELECTRON_BUILDER_BINARIES_MIRROR`（默认华为云镜像）获取。

## 系统要求

- 开发：Windows + corepack pnpm + workspace 完整安装（含 `apps/desktop` 依赖树）。
- 终端用户：仅需 `UQMR-Setup-<version>.exe`，双击安装后从开始菜单启动 UQMR。

## 已知边界

- 仅打包 Windows x64；macOS/Linux 属于 electron-builder 配置扩展。
- 暂无桌面特有表面（原生菜单、托盘、自动更新）；界面即 Web UI。
- 凭据与配置使用 UQMR 专属家目录（`~/.uqmr`），与同机安装的 DeepSeek Harness（`~/.dsh`）数据完全隔离。
