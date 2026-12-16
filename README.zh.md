# UQMR

[English](README.md) | 中文

UQMR 是由 UQ&MR 团队在 [DeepSeek Harness](https://github.com/deepseek-ai/deepseek-harness)（MIT 许可）之上构建的开源智能体运行时（agent harness），面向**不确定性量化与多尺度可靠性**（UQ&MR）工作流。

它继承**一切皆插件**的架构，由 [Cordis](https://github.com/cordiverse/cordis) 驱动，其设计参见论文 [_A Programming Paradigm for Spatiotemporal Composability_](https://github.com/cordiverse/paper)。

## 状态

UQMR 跟随上游发布线（当前为 `dsh 0.1.0-rc.7`），并将用户可见产品品牌化为 **UQMR**。上游预览线的破坏性变更同样会作用于本 fork。

## 运行

UQMR 未发布到 npm，请从仓库源码运行：

```sh
git clone https://github.com/Xiaohu-Zheng/UQMRHarness.git
cd UQMRHarness
pnpm install
pnpm run build
pnpm uqmr web
```

该命令会启动 Web UI，默认地址为 `http://127.0.0.1:3080`。详见 [Web UI 指南](docs/user/guide/index.md)。

命令行使用 `uqmr`，保留 `dsh` 别名。默认数据目录为 `~/.uqmr`（Windows 为 `%USERPROFILE%\.uqmr`）。可通过进程环境变量 `UQMR_HOME` 指定其他目录，旧版 `DSH_HOME` 仍可使用。

## UQ&MR 领域插件

面向 UQ&MR 工具链的领域能力——`uqmrlib` 算法目录（经 MCP 暴露）、数据、绘图与报告插件——正在开发中，将以与其他插件完全相同的方式注册。

## 社区与支持

- 欢迎通过 [Issues](https://github.com/Xiaohu-Zheng/UQMRHarness/issues) 提交反馈或 bug 报告。
- 关于底层 harness、插件体系与更广泛生态的一般性问题，请参见上游 [DeepSeek Harness](https://github.com/deepseek-ai/deepseek-harness)。

## 参与贡献

参见 [CONTRIBUTING.md](CONTRIBUTING.md)。

## 开发

请先阅读[开发指南](docs/development.md)与[架构文档](docs/architecture.md)。

面向 agent：请遵循 [AGENTS.md](AGENTS.md)。

## 许可证与署名

[MIT](LICENSE)

UQMR 基于 DeepSeek-AI 的 [DeepSeek Harness](https://github.com/deepseek-ai/deepseek-harness)（MIT 许可）构建。UQMR 名称、海豚标志及领域专属资产归 UQ&MR 团队所有。

第三方依赖及其许可证见 [THIRD_PARTY_NOTICES.md](THIRD_PARTY_NOTICES.md)。
