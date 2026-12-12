# Agent Note: Desktop shell survives unhandled failures with a local crash log

Status: implemented

[English](2026-12-12-desktop-shell-crash-fallback.md) | 中文

## Problem

上游 DeepSeek Harness 桌面端于 2026-12-12 倒下：其服务端 WAF 正在拦截客户端网络，一次发往鉴权/更新端点的 `fetch` 以 `read ECONNRESET` 失败，该 rejection 未经捕获地到达 Electron 主进程，Node 的默认行为（未处理 rejection 即退出）让整个应用死在原生崩溃对话框后面——重启后连续四次崩溃，除对话框外没有任何本地记录。`apps/desktop` 属于同一故障类别：主进程里任何一个未处理 rejection 或未捕获异常——今天如此，未来壳功能新增自己的网络调用后亦然——都会让应用退出，且磁盘上不留任何可诊断的痕迹。

## Decision

桌面壳现在容纳主进程的每一个未处理失败，而不是随之退出：

- 主进程在模块加载时、`app.whenReady()` 之前注册 `process.on('uncaughtException')` 与 `process.on('unhandledRejection')` 处理器。每个失败都会写入 `<userData>/logs/` 下的崩溃日志（`crash-<横线ISO>-main.log`，与上游桌面端发行的「头部字段 + error 块」格式一致），并在窗口内渲染错误页；进程保持存活。日志的 `phase` 字段在 `boot()` 完成前记录 `booting`，完成后记录 `running`。
- `dsh web` 运行时应答后，壳监听子进程的 `exit` 事件，渲染「运行时已停止」错误页（附运行时输出尾部），而不是留下死页面。`before-quit` 处理器先置 `stopping` 标志再杀进程，因此主动的收尾不会被误报为崩溃；退出码与信号作为独立字段上报。
- `showRuntimeFailure` 增加 `heading` 参数，启动失败、运行时停止与未处理失败三类页面共用同一渲染器。

崩溃日志序列化位于 `src/crash-log.ts`，不 import Electron（应用身份全部以注入字段传入），因此可在普通 vitest 下单测。

## Alternatives considered

- **让它崩，用户自己重启。** 只要服务端的拦截持续，崩溃就会重复出现，且原生对话框不留任何事后可诊断的本地记录。拒绝：因一条断开的连接而死掉的桌面壳，辜负其「无需终端」的交付承诺。
- **只写日志，不做窗口兜底。** 只写日志不渲染任何内容，窗口仍停留在用户无法解读的死页面上。拒绝：窗口内错误页本就是壳的失败惯用形态；日志与页面服务不同的读者。
- **只守启动路径。** `boot()` 的 try/catch 已经渲染启动失败，但上游事故发生在 boot 之后，且未来任何未处理 rejection 仍将是致命的。拒绝：进程级处理器是一次注册覆盖当前与未来所有失败路径。

## Consequences

- 传输层失败不再能退出壳，但进程也会带着失败打断时的任何状态继续存活。接受：壳拥有的状态不多，主要是子进程与窗口，而子进程无论如何都会在退出时被杀。
- 崩溃日志在 `<userData>/logs/` 下累积且不轮转。接受：频率是事故级的，不是每请求级的，且与上游一致的格式让现有诊断习惯直接适用。
- `main.ts` 本身只在 Electron 进程内运行，处理器由手动运行检验；vitest 覆盖钉住的是 `crash-log.spec.ts` 中崩溃日志格式、cause 链序列化与尽力而为的写入契约。
