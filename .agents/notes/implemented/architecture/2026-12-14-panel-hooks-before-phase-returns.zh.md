# Agent Note: 面板组件的 hooks 必须全部位于阶段分流之前

Status: implemented

[English](2026-12-14-panel-hooks-before-phase-returns.md) | 中文

## 问题

论文监测面板（packages/extensions/paper-watch）打开即崩，报 React error #310（"Rendered more hooks than during the previous render"）：`sendToConversation` 与 `openPdf` 的 `useCallback` 挂在 `PaperWatchBody` 的 loading/error 骨架页提前 return 之后。首次渲染（loading）记录的 hooks 数量少于走到这两个回调的就绪渲染，React 拒绝就绪渲染，dock 槽位把崩溃吞成一行日志——点击导航项静默地什么都没打开。面板的 Node 侧 shim 测试抓不到这个问题：它们每次渲染重新播种 hook 队列，从不在同一 fiber 的多次渲染之间比较 hooks 数量。

## 决策

面板主体组件中的每个 hook 都在任何条件 return 之前执行。骨架分流位于最后一个 `useCallback` 之后、首次读取已加载数据之前；return 处的注释写明该约束，防止下一个回调重新引入崩溃。

## 考虑过的替代方案

**把骨架拆为外层门卫组件。** 外层包装组件持有 loading/error 分流，数据就绪后才渲染主体组件，让被 hook 的组件不含任何提前 return。每个面板主体都要为此多付一层组件与 prop 转发，而收益只是挪动两个 return，所以约束仍以注释形式留在分流处。

**用 eslint-plugin-react-hooks 捕获违规。** 其 `rules-of-hooks` 会标记 return 之后调用的 hook，正是本次崩溃。仓库未启用 react-hooks lint；为单一崩溃点引入该依赖，重于一条写在评审者可见处的约束。

## 后果

- 给面板主体加 hook 时放在阶段分流之上，而不是当前最后一个 hook 之后。
- 崩溃可见性取决于宿主槽位的错误捕获；那里的渲染异常退化为"什么都没打开"而非可见的错误页，面板打不开时先去浏览器 console 诊断。
