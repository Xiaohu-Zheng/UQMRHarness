# UQMR 定制登记

[English](uqmr-customizations.md) | 中文

本登记文档记录本 fork 相对上游 [DeepSeek Harness](https://github.com/deepseek-ai/deepseek-harness) 的全部刻意改动，以及让上游同步保持低成本的守则。同步前先阅读下方流程；同步后将每条登记与上游 diff 逐一复查。

## 登记清单

三类保护，强度递减：

### 1. 品牌锁定文件（[.gitattributes](../.gitattributes) 中的 `merge=ours`）

由本 fork 整体重写；合并冲突时自动保留 UQMR 版本。

| 文件 | 原因 |
|---|---|
| `README.md`、`README.zh.md` | 重写为 UQMR 定位、源码构建指引、署名章节 |
| `CONTRIBUTING.md`、`CONTRIBUTING.zh.md` | 重写：fork 与上游的贡献分界 |
| `apps/web/public/favicon.svg` | 海豚标志替换上游鲸鱼 |

### 2. 功能文件内的品牌串（由 `git merge -X ours` 行级保护）

这些文件承载上游功能，刻意不加锁；同步时上游修复照常流入，仅冲突行保留 UQMR 版本。每次同步后逐项复查：

| 文件 | UQMR 内容 |
|---|---|
| `apps/web/index.html` | `<title>UQMR</title>`、favicon/apple-touch-icon 链接 |
| `apps/web/public/manifest.webmanifest` | `name`/`short_name` 为 UQMR、图标条目 |
| `apps/cli/src/args.ts` | CLI 描述行 |
| `packages/core/system-prompt/src/index.ts` | Agent 身份句 |
| `packages/client/ui-settings-models/src/onboarding-copy.ts` | 欢迎引导文案（中英）与 `WELCOME_NOTICE_VERSION` |
| `apps/web/tests/pwa-manifest.e2e.ts`、`apps/web/tests/smoke-real.e2e.ts`、`apps/web/tests/assembled-boot.ts`、`packages/core/system-prompt/tests/system-prompt.spec.ts`、`packages/core/agent-loop/tests/loop.spec.ts`、`packages/client/ui-settings-models/tests/welcome-notice.client.spec.tsx` | 品牌耦合的测试断言 |

### 3. Fork 专属新增文件（不可能冲突）

| 文件 | 用途 |
|---|---|
| `apps/web/public/favicon.ico`、`favicon-32.png`、`favicon-192.png`、`favicon-512.png`、`apple-touch-icon.png` | 海豚图标全套 |
| `branding/UQMRHarness.png` | 方画布源 logo |
| `packages/client/ui-theme/src/styles/uqmr-overrides.css` | 品牌变量覆盖，由壳层 base 样式最后加载 |
| `docs/uqmr-customizations.md`、`docs/uqmr-customizations.zh.md` | 本登记文档 |

## 命令与数据目录

- `apps/cli/src/uqmr.ts` 将进程传入的非空 `UQMR_*` 选项映射到上游入口。`uqmr` 和兼容命令 `dsh` 使用同一启动文件。桌面安装包从 `resources/uqmr-runtime` 启动。
- 主目录由 `packages/util/home-paths` 解析。优先级依次为显式配置、`UQMR_HOME`、`DSH_HOME`、`~/.uqmr`。项目技能优先读取 `.uqmr/skills`，保留 `.dsh/skills` 兼容读取。Shell 同时提供两套受管变量，子进程会过滤两个前缀的环境输入。
- Web 和桌面启动时，若新目录不存在，则复制旧版的两个论文插件目录到 `plugin-data/uqmr-paper-watch` 和 `plugin-data/uqmr-paper-management`。优先查找当前主目录中的旧名称，默认主目录还会检查 `~/.dsh/plugin-data`。保留原件，跳过链接。自定义 PDF 和监测文件路径继续生效。
- 同步上游时保留 `@deepseek-ai/dsh-*` 包名、`dsh.client` 与 `dsh.profile` 清单、协议和存储键。复查 CLI 帮助、Shell 环境过滤和 `apps/cli/tests/uqmr.spec.ts`。

## UI 定制守则

1. **在 token 层换肤。** 编辑 `packages/client/ui-theme/src/styles/uqmr-overrides.css`（内含模板）。token 表绑定在 `body`（亮色）与 `body[data-ds-dark-theme]`（暗色）上——覆盖必须同时命中两个选择器；`:root` 的特异性会被暗色主题压过。CSS Modules 类名经构建 hash，无法从该文件定向覆盖。
2. **新增优于修改。** 新增文件与上游合并永不冲突。
3. **深改必须登记。** 直接修改上游组件的 `*.module.css` 属于接管：加入本登记清单；若该文件被 fork 完全接管，在 `.gitattributes` 中加 `merge=ours` 锁定（该文件内含模板注释）。
4. **欢迎文案变更时升 `WELCOME_NOTICE_VERSION`**，促使客户端重新渲染提示。

## 上游同步流程

```sh
git fetch upstream
git merge -X ours upstream/master
pnpm run build && pnpm run test
git push origin master
```

- `-X ours` 仅在冲突行保留 UQMR 版本；非冲突的上游修复照常流入。
- 盲区：若上游重构了品牌串周边代码，合并后需手工把品牌串补回去。之后运行构建并目检 UI。
- checkout 首次执行 `pnpm install` 会注册 worktree 本地的 Lefthook 钩子与 `dsh-translation-pairing` 合并驱动。
- 上游大版本跨越时，先读上游 release notes，并将每条登记与 diff 逐一复查。
- 绝不使用 GitHub Sync fork 的 "Discard commits" 或 `git reset --hard upstream/master`；它们会丢弃 fork 的提交。

## 变更记录

- 2026-12-10：初始登记。品牌化 `987286b`、文档品牌化 `09904a7`、合并策略 `8458020`、覆盖样式挂载（本次变更）。
