# Agent Note: 设置面板 opener 服务与侧边栏常驻插件入口

Status: implemented

[English](2026-12-12-settings-panel-opener-service.md) | 中文

## Problem

设置面板的 open-section 状态原是 `SettingsRoot` 的组件内状态，在其他位置拥有界面的 client 插件（例如侧边栏 footer 按钮）无法把自己的 section 直接打开——Plugins section 只能靠打开设置后翻导航列表到达。侧边栏 footer 唯一的现有入口 `ui-cordis` 插件运行 badge 在没有动态插件挂载时渲染为空，而这正是桌面部署的常态，因此侧边栏完全没有任何常驻插件入口。

## Decision

**打开面板走 cordis 服务，不共享状态。** `ui-settings-general` 在 apply 时以服务名 `settingsPanel` 提供 `SettingsPanelOpener`。`SettingsRoot` 挂载时把本地 `openSection` 绑定到服务、卸载时解除绑定；消费方声明 `inject: ['settingsPanel']` 后调用 `open(sectionId)`。未绑定或已 dispose 时 `open` 是 no-op，消费方与 shell 的先后顺序无关紧要。形态沿用 settingsScope binder 先例。

**opener 走 InjectFace verbatim，不进 hooks compartment。** `HooksSources` 要求每个成员都是 `HostObservable`；服务实例混进 `hooks` 会让 `InjectFace` 条件失配，sections、onboarding steps 等所有 hook prop 停止展开。因此 `SettingsRootInjected` 把 `panelOpener` 放在顶层，`shellInjected` 把它与 `hooks` 并排返回——非 observable 成员原样透传。

**Plugins section 拥有常驻 footer 入口。** `ui-settings-plugins` 注册 `sidebar.footer.action` entry（`plugins-settings`，order 0），点击在 `plugins` 上打开面板；`ui-cordis` badge 显式 `order: 10` 排在其后。footer 容器纵排其 entry。

**本 fork 无法支撑的面板不加入口。** 上游 0.2.x 在"更多"下展示自动化任务与插件市场；本 fork 没有 workflow、automation、marketplace 包，因此不为它们渲染按钮。

## Alternatives considered

- **用 slot 框架事件打开面板。** 拒绝：`openSection` 是 shell 本地 UI 状态、面板之外没有 owner；事件通道会让每个插件都能驱动 shell UI 而没有生命周期兜底。
- **hash 深链（`#settings/plugins`）。** 拒绝：桌面 shell 没有路由、也不拥有 hash 语义；为一个调用点发明它们是投机选项。
- **去掉 `ui-cordis` badge 的空态判空、拿它当常驻入口。** 拒绝：badge 为空就是它正确的空态——它管理已挂载的动态插件，不是插件配置。
- **在 `SidebarRoot` 里硬编码按钮。** 拒绝：sidebar 是通用 shell 插件，不应知道存在名为 `plugins` 的设置 section；跨插件触达走服务。

## Consequences

其他插件在自己包内一次注册即可增加常驻入口；纵排、间距与顺序由 shell 容器和 slot 的 `order` 负责。本 fork 将来长出真正的自动化或市场能力时，其入口沿用同一模式——一个 `order`、一个 locale key、一次经同一服务的 `open(<section>)` 调用。
