# Agent Note: Session-bound SSH execution worlds

Status: implemented

English | [中文](2026-12-17-ssh-execution-world.zh.md)

## Problem

The Host used one local filesystem identity for a session directory, its sandbox policy and its tools. A directory selected on another computer could silently resolve on the Host, especially when two computers have a checkout at the same path.

## Decision

Bind an opaque target ID and canonical path to the workspace and immutable session header. A missing ID preserves local execution. Fork, delegation, storage and projection identity carry the binding. Each tool invocation gets providers scoped to that session. Shared presets never switch a global provider.

A loopback dialog probes the server fingerprint before requesting authentication. The Host multiplexes operation channels on a verified SSH transport. A digest-checked static worker uses JSON frames, binary-safe streams, POSIX process groups and PTYs. Bubblewrap runs on the remote machine for confined mutations and processes. Lost connections and permission transitions invalidate live providers. Interrupted writes are never replayed.

## Tests

Exercise the normal picker and session with an isolated Linux SSH server, a local model fixture and a stdio language-server fixture. Check identical directories on different targets, fingerprint mismatch, credential exclusion, process cancellation, write confinement and disconnected operation. Rebuild the worker with the locked toolchain described in the [provider guide](../../../../packages/extensions/ssh-world/README.md).

## Alternatives considered

**Mirror the checkout.** A copy gives language servers and processes a different filesystem identity and introduces conflicting writes.

**Expose remote tools separately.** A second catalog puts the burden of selecting the right machine on the model and leaves other consumers local.

## Consequences

The SSH account and server are trusted execution principals. Remote commands depend on the server's tools and sandbox support. The Host owns durable conversations, authentication and approvals. A disconnected session remains bound to its server until the user reconnects.
