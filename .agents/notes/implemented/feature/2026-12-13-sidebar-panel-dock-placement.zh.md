# Agent Note: 侧边栏面板停靠形态：面板与对话并排

Status: implemented

[English](2026-12-13-sidebar-panel-dock-placement.md) | 中文

## Problem

[侧边栏面板体系 note](2026-12-13-sidebar-panel-system.md) 通过居中覆盖层交付面板（固定全屏遮罩、800px 卡片）。在面板内工作的用户——论文监测插件的扫描论文列表是具体案例——无法同时与智能体对话，因为覆盖层模态挡住了对话区。职责就是伴随聊天的面板需要另一种呈现形态。

## Decision

**面板获得显式 placement，框架获得第四列。** `PanelEntry` 增加 `placement?: 'overlay' | 'dock'`（默认 `overlay`，既有注册者不变），snapshot 在 `activePanelId` 之外增加 `activeDockId`；`openPanel` 按 placement 路由，两个表面互斥——打开其一即关闭另一个，`closePanel` 双双清空。`ui-layout` 网格从三轨加宽到四轨（`sidebar | center | details | dock`）：dock 列是带独立拖拽把手的常驻右侧窗，`computeColumns` 经让渡链求解四列宽度——全部按 preferred，然后缩 details，然后关 details 并缩 dock，然后关 dock 让 center 兜底吸收缺口（dock 320/520/440 最小/最大/默认）。每一步都把实际剩余空间交给 center，而非写死最小值。

**停靠窗由内容驱动列的几何。** `ui-sidebar` 注册一个 `dock` seat，其 `DockPane` 读取 `activeDockId` 并在 effect 中同步 layout 服务：有激活面板 → `openDock()`，无 → `closeDock()`，并带卸载时 teardown 释放，插件 dispose 不会让列悬挂。在 dock 面板之间切换保持列保持打开（`openDock` 在已打开时是 no-op）。Esc 对齐覆盖层的关闭交互。dock 列只在 dock 面板激活时渲染，因此没有可跨重载泄漏的持久化布局状态。

**授权 render-body 通道保持 overlay 专属。** `sidebar.panel.body` 键控 slot 的授权 `renderSlot` face 由 `SidebarRoot` 持有并传给 `PanelsOverlay`；dock seat 组件拿不到它。因此 dock 面板直接整树渲染 content，`DockPane` 的 `PanelBodyRender` 是 fallback-only 实作。

## Alternatives considered

- **复用 details 列。** 它被 ui-conversation 的 `DetailsPanel` 占用，且该 seat 是 session 作用域——register 会替换整个会话详情面板，而不是在旁边容纳第二个占用者。拒绝。
- **网格之上的 fixed 右锚定窗。** 默认 1280px 窗口宽度下 440px 的窗会盖住消息列右侧三分之一——同一对话阻塞问题换了件衣服。拒绝。
- **把 `sidebar.panel.body` 授权交给 dock seat。** 授权 face 在 `SidebarRoot` 手里，dock seat 不可达；穿针引线只会让两个 slot 无谓耦合。拒绝——dock 面板整树渲染 content。

## Consequences

插件作者以 `placement: 'dock'` 选择停靠形态（论文监测面板如此交付）；overlay 面板行为与之前完全一致。[面板体系 note](2026-12-13-sidebar-panel-system.md) 保留其服务结构、调度能力与市场包，但其把 `openPanel`/`closePanel` 描述为单个 `activePanelId` 翻转的部分被本 note 的双表面契约扩展；该 note 以此交叉链接保留，不归档。
