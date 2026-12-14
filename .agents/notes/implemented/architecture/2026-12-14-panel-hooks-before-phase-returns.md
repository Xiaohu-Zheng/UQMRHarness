# Agent Note: Panel component hooks must all precede phase returns

Status: implemented

English | [中文](2026-12-14-panel-hooks-before-phase-returns.zh.md)

## Problem

The paper-watch panel (packages/extensions/paper-watch) crashed on open with React error #310 ("Rendered more hooks than during the previous render"): the `sendToConversation` and `openPdf` callbacks hung their `useCallback` after the loading/error skeleton early returns in `PaperWatchBody`. The first render (loading) recorded fewer hooks than the ready render that reached them, so React rejected the ready render and the dock slot swallowed the crash as a log line — clicking the nav item silently opened nothing. The panel's Node-side shim tests cannot catch this: they re-seed the hook queue per render and never compare hook counts across renders of one fiber.

## Decision

Every hook in a panel body component runs before any conditional return. The skeleton returns sit after the last `useCallback` and before the first read of loaded data; a comment at the returns states the constraint so the next callback does not re-introduce the crash.

## Alternatives considered

**Split the skeleton into an outer gate component.** An outer wrapper would own the loading/error returns and render the body component only once data is ready, keeping every return out of the hooked component. Every panel body would then pay an extra component layer plus prop forwarding for what moving the two returns achieves, so the constraint instead stays as a comment at the returns.

**Capture the violation with eslint-plugin-react-hooks.** Its `rules-of-hooks` flags a hook called after a return — exactly this crash. The repo enables no react-hooks lint, and adding that dependency to guard one crash site outweighs a constraint written where the reviewer sees it.

## Consequences

- Adding a hook to a panel body means placing it above the phase returns, not below the current last hook.
- Crash visibility depends on the host slot's error capture; a renderer exception there degrades to "nothing opened" rather than a visible error page, so a panel that fails to open is diagnosed in the browser console first.
