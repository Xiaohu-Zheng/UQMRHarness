# Agent Note: 面板组件的 hooks 必须全部位于阶段分流之前

Status: implemented

[English](2026-12-14-panel-hooks-before-phase-returns.md) | 中文

## 问题

论文监测面板（packages/extensions/paper-watch）打开即崩，报 React error #310（"Rendered more hooks than during the previous render"）：`sendToConversation` 与 `openPdf` 的 `useCallback` 挂在 `PaperWatchBody` 的 loading/error 骨架页提前 return 之后。首次渲染（loading）记录的 hooks 数量少于走到这两个回调的就绪渲染，React 拒绝就绪渲染，dock 槽位把崩溃吞成一行日志——点击导航项静默地什么都没打开。面板的 Node 侧 shim 测试抓不到这个问题：它们每次渲染重新播种 hook 队列，从不在同一 fiber 的多次渲染之间比较 hooks 数量。

## 决策

面板主体组件中的每个 hook 都在任何条件 return 之前执行。骨架分流位于最后一个 `useCallback` 之后、首次读取已加载数据之前；return 处的注释写明该约束，防止下一个回调重新引入崩溃。

## 后果

- 给面板主体加 hook 时放在阶段分流之上，而不是当前最后一个 hook 之后。
- 崩溃可见性取决于宿主槽位的错误捕获；那里的渲染异常退化为"什么都没打开"而非可见的错误页，面板打不开时先去浏览器 console 诊断。
