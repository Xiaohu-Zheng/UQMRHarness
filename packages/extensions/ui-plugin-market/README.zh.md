# @deepseek-ai/dsh-client-ui-plugin-market

[English](README.md) | 中文

浏览器侧插件，为侧边栏「更多」菜单贡献插件相关行：精选插件目录面板与三步创建向导面板。

## 注册内容

- **更多菜单行**（`panels.registerAction`）：「浏览更多插件」与「创建你的插件」。
- **目录面板**（`plugin-market`，nav:false）：本生态真实存在的入口（主仓库、官方示例、第一个插件教程、HMR 插件），每条提供打开页面动作，可直接组合的条目附带可复制的 `cordis.yml` patch 片段。
- **创建面板**（`plugin-create`，nav:false）：把官方「第一个插件」教程压缩为三步——插件模块模板、覆盖层模板、启动命令——每步都可原样复制。

## 协作方式

全部通过侧边栏面板服务（`ctx.panels`，由 `@deepseek-ai/dsh-client-ui-sidebar` 提供）完成；本包不触碰侧边栏外壳与 slots。两个面板均为 `nav:false`，只能从更多菜单行打开。词典：`plugin-market` 命名空间，中英双语。

## 宿主半

空的 `apply()`，仅为让插件出现在宿主 cordis.yml / Loader；浏览器半经 `exports["./client"]` 交付。

## 模型体验

无，因为两个面板都只渲染静态精选内容与可原样复制的片段；不注册任何 prompt、schema 或其他模型可见界面。

#### KV Cache effect

None；本包既不组装也不发送 provider 请求。

## 已知限制与暂缓事项

- **目录是编译期快照**——精选条目是本包内的静态列表；从活动注册表动态发现插件属于新能力，而非一次数据更新。
- **向导不校验也不重载**——它给出模板与安装位置；手工修改后的 `cordis.yml` 校验与重载驱动按设计保持手动。
