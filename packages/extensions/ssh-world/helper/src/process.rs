use super::*;
use base64::{engine::general_purpose::STANDARD, Engine};
use std::{
    fs::File,
    io::Read,
    os::{
        fd::{AsRawFd, FromRawFd},
        unix::process::{CommandExt, ExitStatusExt},
    },
    process::Stdio,
    thread,
    time::Duration,
};

fn pump(mut input: impl Read + Send + 'static, stream: &'static str) -> thread::JoinHandle<()> {
    thread::spawn(move || {
        let mut data = [0u8; 16384];
        while let Ok(n) = input.read(&mut data) {
            if n == 0 {
                break;
            }
            emit(json!({"stream":stream,"data":STANDARD.encode(&data[..n])}));
        }
    })
}
fn pty(r: &Value) -> Result<(File, File)> {
    let (mut m, mut s) = (0, 0);
    let size = libc::winsize {
        ws_row: r["rows"].as_u64().unwrap_or(24) as _,
        ws_col: r["cols"].as_u64().unwrap_or(80) as _,
        ws_xpixel: 0,
        ws_ypixel: 0,
    };
    unsafe {
        if libc::openpty(
            &mut m,
            &mut s,
            std::ptr::null_mut(),
            std::ptr::null(),
            &size,
        ) != 0
        {
            return Err("REMOTE_PTY");
        }
        for fd in [m, s] {
            libc::fcntl(fd, libc::F_SETFD, libc::FD_CLOEXEC);
        }
        Ok((File::from_raw_fd(m), File::from_raw_fd(s)))
    }
}
fn kill(pid: i32) {
    unsafe {
        libc::kill(-pid, libc::SIGKILL);
    }
}
fn control(pid: i32, mut input: Option<Box<dyn Write + Send>>, master: Option<File>) {
    while let Ok(v) = line() {
        match v["control"].as_str() {
            Some("stdin") => {
                if let (Some(w), Some(data)) = (&mut input, v["data"].as_str()) {
                    if let Ok(bytes) = STANDARD.decode(data) {
                        let _ = w.write_all(&bytes);
                    }
                }
            }
            Some("end") => input = None,
            Some("inspect" | "signal") => {
                let Some(ref m) = master else { break };
                let fg = unsafe { libc::tcgetpgrp(m.as_raw_fd()) };
                if fg <= 0 {
                    emit(json!({"reply":v["id"],"fg":null}));
                    continue;
                }
                if v["control"] == "signal" {
                    let sig = match v["signal"].as_str() {
                        Some("SIGINT") => libc::SIGINT,
                        Some("SIGTERM") => libc::SIGTERM,
                        Some("SIGKILL") => libc::SIGKILL,
                        Some("SIGHUP") => libc::SIGHUP,
                        Some("SIGTSTP") => libc::SIGTSTP,
                        _ => continue,
                    };
                    unsafe {
                        libc::kill(-fg, sig);
                    }
                }
                let waiting = fs::read_to_string(format!("/proc/{fg}/wchan"))
                    .is_ok_and(|w| w.contains("tty_read") || w.contains("wait_woken"));
                emit(json!({"reply":v["id"],"fg":fg,"waiting":waiting}));
            }
            _ => break,
        }
    }
    kill(pid)
}
pub fn run(r: &Value, sandbox: Option<Command>) -> Result<Value> {
    let args = r["argv"].as_array().ok_or("REMOTE_PROTOCOL")?;
    let (exe, rest) = args.split_first().ok_or("REMOTE_PROTOCOL")?;
    let exe = exe.as_str().ok_or("REMOTE_PROTOCOL")?;
    let cwd = Path::new(field(r, "cwd")?)
        .canonicalize()
        .map_err(files::error)?;
    let confined = sandbox.is_some();
    let mut cmd = if let Some(mut c) = sandbox {
        // Override the fixed --chdir before the command without shell interpolation.
        if !cwd.starts_with(field(r, "root")?) {
            return Err("FS_SANDBOX_DENIED");
        }
        c.arg("/bin/sh")
            .arg("-c")
            .arg("cd \"$1\" || exit 126; shift; exec \"$@\"")
            .arg("uqmr")
            .arg(&cwd)
            .arg(exe);
        c
    } else {
        Command::new(exe)
    };
    cmd.current_dir(&cwd);
    for arg in rest {
        cmd.arg(arg.as_str().ok_or("REMOTE_PROTOCOL")?);
    }
    cmd.env_clear();
    for key in [
        "HOME", "USER", "LOGNAME", "LANG", "LC_ALL", "PATH", "SHELL", "TERM",
    ] {
        if let Ok(v) = env::var(key) {
            cmd.env(key, v);
        }
    }
    if let Some(env) = r["env"].as_object() {
        for (k, v) in env {
            if let Some(s) = v.as_str() {
                cmd.env(k, s);
            }
        }
    }
    let terminal = r["pty"] == true;
    let mut master = None;
    if terminal {
        let (m, s) = pty(r)?;
        cmd.stdin(s.try_clone().map_err(files::error)?)
            .stdout(s.try_clone().map_err(files::error)?)
            .stderr(s);
        master = Some(m);
    } else {
        cmd.stdin(Stdio::piped())
            .stdout(Stdio::piped())
            .stderr(Stdio::piped());
    }
    unsafe {
        cmd.pre_exec(move || {
            if libc::setsid() < 0
                || libc::prctl(libc::PR_SET_PDEATHSIG, libc::SIGKILL) < 0
                || (terminal && libc::ioctl(0, libc::TIOCSCTTY, 0) < 0)
            {
                return Err(io::Error::last_os_error());
            }
            Ok(())
        });
    }
    let mut child = cmd.spawn().map_err(|_| {
        if confined {
            "REMOTE_SANDBOX_UNAVAILABLE"
        } else {
            "REMOTE_SPAWN"
        }
    })?;
    drop(cmd);
    let pid = child.id() as i32;
    emit(json!({"pid":pid}));
    let mut readers = vec![];
    let input: Box<dyn Write + Send> = if let Some(ref m) = master {
        readers.push(pump(m.try_clone().map_err(files::error)?, "stdout"));
        Box::new(m.try_clone().map_err(files::error)?)
    } else {
        readers.push(pump(child.stdout.take().unwrap(), "stdout"));
        readers.push(pump(child.stderr.take().unwrap(), "stderr"));
        Box::new(child.stdin.take().unwrap())
    };
    thread::spawn(move || control(pid, Some(input), master));
    let status = child.wait().map_err(files::error)?;
    kill(pid);
    for _ in 0..100 {
        if readers.iter().all(|t| t.is_finished()) {
            break;
        }
        thread::sleep(Duration::from_millis(10));
    }
    Ok(json!({"exitCode":status.code(),"signal":status.signal()}))
}
