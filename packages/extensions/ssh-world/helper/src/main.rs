//! One operation per SSH channel. The command line never contains a user path or user command.
mod files;
mod process;
mod upload;
use serde_json::{json, Value};
use std::{
    env, fs,
    io::{self, BufRead, Write},
    path::Path,
    process::Command,
};

type Result<T> = std::result::Result<T, &'static str>;
fn field<'a>(r: &'a Value, k: &str) -> Result<&'a str> {
    r[k].as_str()
        .filter(|s| !s.contains('\0'))
        .ok_or("REMOTE_PROTOCOL")
}
fn emit(v: Value) {
    let mut out = io::stdout().lock();
    if writeln!(out, "{}", v).and_then(|_| out.flush()).is_err() {
        std::process::exit(1)
    }
}
fn line() -> Result<Value> {
    let mut data = String::new();
    io::stdin()
        .lock()
        .read_line(&mut data)
        .map_err(|_| "REMOTE_DISCONNECTED")?;
    if data.is_empty() {
        return Err("REMOTE_DISCONNECTED");
    }
    serde_json::from_str(&data).map_err(|_| "REMOTE_PROTOCOL")
}
fn main() {
    match line().and_then(|r| run(&r)) {
        Ok(v) => emit(json!({"result": v})),
        Err(code) => emit(json!({"error": code})),
    }
}

fn run(r: &Value) -> Result<Value> {
    let op = field(r, "op")?;
    if op == "hello" {
        return Ok(json!({"protocol":1, "home":env::var("HOME").map_err(|_| "REMOTE_PROTOCOL")?}));
    }
    if op == "browse" || op == "directory" {
        return files::run(r);
    }
    let root = Path::new(field(r, "root")?);
    if !root.is_dir() || root.canonicalize().map_err(files::error)? != root {
        return Err("REMOTE_ROOT_CHANGED");
    }
    let mode = field(r, "mode")?;
    // File transfer has its own descriptor-relative, create-only policy.
    // Commands and text edits retain their existing namespace requirements.
    if op == "upload" {
        return upload::run(r, root, mode);
    }
    let mut sandbox = None;
    if mode != "danger-full-access" {
        if !matches!(mode, "read-only" | "workspace-write") || root == Path::new("/") {
            return Err("FS_SANDBOX_DENIED");
        }
        let mut cmd = Command::new("/usr/bin/bwrap");
        cmd.args([
            "--die-with-parent",
            "--unshare-all",
            "--ro-bind",
            "/",
            "/",
            "--proc",
            "/proc",
            "--dev",
            "/dev",
        ]);
        if mode == "workspace-write" {
            cmd.arg("--bind").arg(root).arg(root);
        }
        cmd.arg("--chdir").arg(root).arg("--");
        sandbox = Some(cmd);
    }
    if op == "spawn" {
        return process::run(r, sandbox);
    }
    // Execute mutations inside the same kernel-enforced mount namespace as shell commands.
    if matches!(op, "write" | "edit") {
        if mode == "read-only" {
            return Err("FS_SANDBOX_DENIED");
        }
        if let Some(mut cmd) = sandbox {
            if env::args().nth(1).as_deref() != Some("confined") {
                use std::process::Stdio;
                let mut child = cmd
                    .arg(env::current_exe().map_err(files::error)?)
                    .arg("confined")
                    .stdin(Stdio::piped())
                    .stdout(Stdio::piped())
                    .stderr(Stdio::null())
                    .spawn()
                    .map_err(|_| "REMOTE_SANDBOX_UNAVAILABLE")?;
                writeln!(child.stdin.take().unwrap(), "{}", r)
                    .map_err(|_| "REMOTE_SANDBOX_UNAVAILABLE")?;
                let output = child.wait_with_output().map_err(files::error)?;
                if !output.status.success() {
                    return Err("REMOTE_SANDBOX_UNAVAILABLE");
                }
                io::stdout()
                    .write_all(&output.stdout)
                    .map_err(files::error)?;
                std::process::exit(0)
            }
        }
    }
    files::run(r)
}
