# UQMR

English | [中文](README.zh.md)

UQMR is an open-source agent harness for **uncertainty quantification and multiscale reliability** (UQ&MR) workflows, built by the UQ&MR Team on top of [DeepSeek Harness](https://github.com/deepseek-ai/deepseek-harness) (MIT License).

It inherits the architecture where **everything is a plugin**, powered by [Cordis](https://github.com/cordiverse/cordis), whose design is described in [_A Programming Paradigm for Spatiotemporal Composability_](https://github.com/cordiverse/paper).

## Status

UQMR tracks the upstream release line (currently `dsh 0.1.0-rc.7`) and rebrands the user-facing product as **UQMR**. Compatibility-breaking changes on the upstream preview line apply to this fork as well.

## Run

UQMR is not published to npm; run from a repository checkout:

```sh
git clone https://github.com/Xiaohu-Zheng/UQMRHarness.git
cd UQMRHarness
pnpm install
pnpm run build
pnpm uqmr web
```

The command starts the Web UI, served at `http://127.0.0.1:3080` by default. See the [Web UI guide](docs/user/guide/index.md).

Use `uqmr` for the CLI. The `dsh` alias remains available. Data lives under `~/.uqmr` (`%USERPROFILE%\.uqmr` on Windows). Set `UQMR_HOME` in the process environment to override it. The legacy `DSH_HOME` override still works.

## UQ&MR domain plugins

Domain capabilities for the UQ&MR toolchain — the `uqmrlib` algorithm catalog exposed over MCP, data, plotting, and reporting plugins — are under development and will be registered the same way as any other plugin.

## Community and support

- Submit feedback or bug reports through [Issues](https://github.com/Xiaohu-Zheng/UQMRHarness/issues).
- For general questions about the underlying harness, plugins, and the wider ecosystem, see upstream [DeepSeek Harness](https://github.com/deepseek-ai/deepseek-harness).

## Contributing

See [CONTRIBUTING.md](CONTRIBUTING.md).

## Development

Start with the [development guide](docs/development.md) and [architecture documentation](docs/architecture.md).

For agents, follow [AGENTS.md](AGENTS.md).

## License and attribution

[MIT](LICENSE)

UQMR is based on [DeepSeek Harness](https://github.com/deepseek-ai/deepseek-harness) by DeepSeek-AI (MIT License). The UQMR name, dolphin mark, and domain-specific assets are the UQ&MR Team's own.

Third-party dependencies and their licenses are disclosed in [THIRD_PARTY_NOTICES.md](THIRD_PARTY_NOTICES.md).
