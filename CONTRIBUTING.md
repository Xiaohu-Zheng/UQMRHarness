# Contributing

English | [中文](CONTRIBUTING.zh.md)

Thank you for your interest in contributing to UQMR!

UQMR is a domain fork of [DeepSeek Harness](https://github.com/deepseek-ai/deepseek-harness), so contributions split along one line:

- **UQMR-specific work** — domain plugins (uqmrlib algorithm catalog, data, plotting, reporting), UQ&MR workflows, branding, and documentation — happens in this repository. Open an issue or pull request here.
- **Harness core improvements** — kernel, agent loop, tools, sandbox, session, and the plugin system — are best contributed upstream at [deepseek-ai/deepseek-harness](https://github.com/deepseek-ai/deepseek-harness) so the whole ecosystem benefits. This fork tracks the upstream release line and merges upstream changes regularly.

When opening an issue here, please include:

- the commit of this fork you are on;
- minimal reproduction steps;
- relevant logs or screenshots.

Plugin work is always welcome: UQMR inherits the "everything is a plugin" architecture, so most domain capabilities can be built without touching the core.
