# Agent Note: 侧边栏面板体系：插件、自动化任务与市场面板

Status: implemented

[English](2026-12-13-sidebar-panel-system.md) | 中文

## Problem

本 fork 侧边栏的常驻入口只有一个插件设置按钮和 cordis 运行 badge，而上游 DSH 0.2.x 呈现面板导航区（插件、自动化任务）加"更多"菜单（浏览更多插件、创建你的插件）。桌面用户既不能就地查看已挂载插件、创建定时 prompt 任务，也无法发现额外插件——这三者在上游都是一等侧边栏界面，需求就是对齐上游菜单结构。

## Decision

**面板体系是 ui-sidebar 的一个服务加两个 slot，不移植上游基础设施。** `ui-sidebar` 在 apply 时提供 `PanelsService`：`register({ id, order, label, icon, content, nav })` 返回 disposer，`openPanel`/`closePanel` 切换手写约 30 行 snapshot store 里的 `activePanelId`，组件经 `useSyncExternalStore` 消费——本 fork 没有上游的 store/layout 包，目标是 UI 对齐而非框架对齐。`SidebarRoot` 在 New Session 之下渲染 `sidebar.panel` slot 的导航行（展开列是宽行，rail 是 18px 图标），并在 `sidebar.panellist.actions` slot 之上构建"更多"菜单。`PanelsOverlay` 复用设置面板的覆盖层模式（固定全屏遮罩、800px 卡片）渲染当前激活面板的内容。

**插件面板取代设置 footer 按钮。** `ui-settings-plugins` 注册 `plugins` 面板（order 0）：动态插件运行列表（与 footer badge 相同的 `CordisPanel` 主体，现以 `variant: 'panel'` 渲染）加一个经 `SettingsPanelOpener` 的"打开插件设置"动作。`plugins-settings` 的 `sidebar.footer.action` entry 已移除；footer 只保留 cordis badge，其 order 复位为 0。

**自动化任务端到端：宿主 capability 加 client 面板。** `packages/host/schedule` 是基于 `~/.uqmr/schedule.yaml` 的 capability 服务（fork home-paths，fail loud）：任务 `{ id, name, schedule, prompt, enabled, createdAt, nextDueAt?, lastRun? }`，恰好两种 cadence（`interval` 分钟 ≥ 5、`daily` 本地时区 HH:MM）、30 秒 node-timer 扫描，`fireTask` 经 apiProxy `sessions.create` + `prompt` 缝隙编程式启动真实 headless 会话，以受理结果盖章 `lastRun`，且只对计划触发推进 `nextDueAt`。api 契约新增六个特权 `schedule.*` RPC 方法（PRIVILEGED_METHODS、connection fixture、rpc schema）；`ui-schedules` 包面向它们渲染任务面板与创建表单。

**更多菜单两行收在一个新包。** `ui-plugin-market` 注册全部 `panellist.actions` 两行和两个 `nav: false` 面板：内置精选插件目录（复制安装命令、打开 GitHub）与三步插件创建向导（插件是什么 → 复制 `cordis.yml` 模板 → 安装位置与重载方式）。

## Alternatives considered

- **移植上游的 store/layout/panel 包。** 拒绝：这些包假设本 fork 不共享的基础设施，且需求是 UI 对齐；最小本地服务保持依赖面平坦。
- **调度器引入完整 cron 库。** 拒绝：两种 cadence 都是闭式算术，无需依赖即可穷尽测试。
- **子进程运行计划任务。** 拒绝：宿主会话服务就在进程内；编程式驱动 `sessions.create` + `prompt` 复用真实会话路径，没有 IPC 或序列化边界。
- **footer 插件按钮与面板并存。** 拒绝：两个常驻入口指向同一设置 section 迟早漂移；面板取代它。

## Consequences

四个面板交付——插件与自动化任务在导航区，市场与创建在更多菜单——调度引擎活在桌面 runtime 进程内：应用关闭期间任务不触发、错过的触发不补跑，`lastRun` 记录的是受理而非完成，每次运行消耗所配置的 API 配额。[设置面板 opener note](2026-12-12-settings-panel-opener-service.md) 的 footer 入口决策让位于本面板体系；其 opener 服务仍是插件面板使用的设置 section 缝隙。[停靠形态 note](2026-12-13-sidebar-panel-dock-placement.md) 随后以第二个 dock 表面扩展 `openPanel`/`closePanel`；此处描述的服务结构其余部分不变。
