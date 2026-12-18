# SSH execution worlds

English | [中文](README.zh.md)

The Web Host keeps the session log and connects to Linux over SSH. The existing file, Bash, terminal, search and language-server tools operate on the selected machine. No workspace files are mirrored.

## Connect

Run the Web app on localhost. Open **Add workspace → Connect over SSH**. Enter the server, port, account and authentication method. Compare the fingerprint with a trusted copy before continuing. Use the Host's SSH agent, a private key file with optional passphrase, or a password. Browse folders or enter an absolute path, then choose the directory. The short suffix in the workspace title identifies the connection in the saved list.

The Host saves the address, user, method, public host key fingerprint and a random ID in `~/.uqmr/ssh/targets.json`. Authentication material stays in memory. SSH agent forwarding is disabled. After a restart or connection failure, reconnect through the saved entry to keep the same workspace identity. Forgetting the entry permanently breaks its bindings. A changed host key blocks authentication. Verify the change independently before creating a new connection.

## Upload files

In a writable SSH conversation, choose **Upload files to SSH workspace** in the input toolbar. Select or drop one or more files, enter an optional folder relative to the workspace, and choose **Upload**. The receiver creates missing folders. Use **Copy remote paths** to reference the uploaded files in chat.

Uploads preserve the original names and bytes, including files with no extension. The Host streams each file over SSH. The server checks the SHA-256 digest before publishing a file and never replaces an existing file. Identical files are marked as skipped. Change the name or folder to resolve a conflict. Stopping a batch keeps completed files. Clear the list before switching folders.

The SSH worker receives uploads directly, including library exports. It checks the session write mode, opens each directory relative to its parent without following symbolic links, and publishes verified files with `renameat2(RENAME_NOREPLACE)`. Uploads can create subdirectories even when the command sandbox cannot start. Read-only sessions reject uploads.

## Requirements and deployment

The Linux target needs a POSIX shell, `sha256sum`, `gzip`, `mktemp`, and an executable home directory. Confined commands and text edits require `/usr/bin/bwrap` and user namespaces. Use Bash for commands and `rg` for search. Install the relevant stdio servers in the remote login PATH. The Web bundle declares typescript-language-server, pyright-langserver and rust-analyzer. Remote execution uses the SSH account's privileges. Use a dedicated account on trusted machines.

The Host selects a static Linux worker for x86_64 or aarch64, checks the digest and installs a missing binary under `~/.uqmr/ssh`. The worker runs per SSH channel. There is no TCP daemon. To rebuild the bundled archives, install Rust 1.89, add both targets with `rustup target add x86_64-unknown-linux-musl aarch64-unknown-linux-musl` and run `pnpm --filter @deepseek-ai/dsh-ssh-world run build:helper`. The build uses the locked Cargo dependencies and rust-lld.

## Model Experience

### Remote tool calls

#### What the model sees

The model sees the POSIX working directory, remote project instructions and results of the existing tools. Windows Hosts expose `bash` for Linux sessions. Local skills, Host hooks and plugin management are unavailable there. Connection setup and secrets have no tool schema. Process output and file contents are visible to the model, so keep unrelated secrets out of the workspace and commands.

#### Token effect

Available tool schemas vary with the session target. Remote project instructions and returned contents use the usual context budget. Authentication exchanges add no messages.

#### KV Cache effect

The session target is immutable. Reconnection alone leaves the prompt prefix unchanged. A change to project instructions or enabled tools can invalidate that prefix.

## Known Limitations and Deferred Work

- The control dialog requires same-origin loopback Web access. Linux is the only remote platform. Read-only and workspace-write modes constrain writes, allow reads of files accessible to the remote account and isolate the network for child processes. Choose a directory below the filesystem root. Full access intentionally removes these restrictions. A missing sandbox fails closed.
- Regular file tool payloads are capped at 16 MiB. Streaming uploads are separate and collected output retains a bounded tail without Host spill files. Operations interrupted by disconnect require inspection before retry. No password is retained for automatic login.
