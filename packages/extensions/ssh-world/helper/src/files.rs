use super::*;
use base64::{engine::general_purpose::STANDARD, Engine};
use sha2::{Digest, Sha256};
use std::{
    io::Read,
    os::unix::fs::{MetadataExt, OpenOptionsExt},
    path::PathBuf,
};
const LIMIT: u64 = 16 * 1024 * 1024;

pub fn error(e: io::Error) -> &'static str {
    match e.raw_os_error() {
        Some(libc::ENOENT) => "FS_NOT_FOUND",
        Some(libc::ENOTDIR) => "FS_NOT_DIRECTORY",
        Some(libc::EACCES | libc::EPERM) => "FS_PERMISSION_DENIED",
        Some(libc::EROFS) => "FS_SANDBOX_DENIED",
        Some(libc::EEXIST) => "FS_STALE_VERSION",
        _ => "FS_IO_ERROR",
    }
}

fn canonical(p: &Path) -> Result<PathBuf> {
    match p.canonicalize() {
        Ok(v) => Ok(v),
        Err(e) if e.kind() == io::ErrorKind::NotFound => {
            if p.is_symlink() {
                return Err("FS_NOT_FOUND");
            }
            Ok(canonical(p.parent().ok_or("FS_NOT_FOUND")?)?
                .join(p.file_name().ok_or("FS_NOT_FOUND")?))
        }
        Err(e) => Err(error(e)),
    }
}
fn version(m: &fs::Metadata) -> String {
    format!(
        "{}:{}:{}:{}:{}:{}",
        m.dev(),
        m.ino(),
        m.len(),
        m.mtime(),
        m.mtime_nsec(),
        m.ctime_nsec()
    )
}
fn info(m: &fs::Metadata) -> Value {
    let kind = if m.is_file() {
        "file"
    } else if m.is_dir() {
        "directory"
    } else if m.is_symlink() {
        "symlink"
    } else {
        "other"
    };
    json!({"version":version(m),"type":kind,"size":m.len()})
}
fn read(p: &Path, limit: u64) -> Result<Vec<u8>> {
    let f = fs::OpenOptions::new()
        .read(true)
        .custom_flags(libc::O_NONBLOCK | libc::O_NOFOLLOW)
        .open(p)
        .map_err(error)?;
    if !f.metadata().map_err(error)?.is_file() {
        return Err("FS_NOT_REGULAR_FILE");
    }
    let mut data = Vec::new();
    f.take(limit + 1).read_to_end(&mut data).map_err(error)?;
    if data.len() > limit as usize {
        return Err("FS_TOO_LARGE");
    }
    Ok(data)
}
fn text(p: &Path) -> Result<String> {
    let data = read(p, LIMIT)?;
    if data.contains(&0) {
        return Err("FS_NOT_TEXT");
    }
    String::from_utf8(data).map_err(|_| "FS_NOT_TEXT")
}
pub fn run(r: &Value) -> Result<Value> {
    let op = field(r, "op")?;
    let raw = Path::new(field(r, "path")?);
    if !raw.is_absolute() {
        return Err("FS_NOT_FOUND");
    }
    if op == "lstat" {
        return fs::symlink_metadata(raw).map(|m| info(&m)).map_err(error);
    }
    let path = canonical(raw)?;
    let p = path.as_path();
    match op {
        "directory" | "browse" | "list" => {
            if !fs::metadata(p).map_err(error)?.is_dir() {
                return Err("FS_NOT_DIRECTORY");
            }
            if op == "directory" {
                return Ok(json!(p));
            }
            let mut entries = Vec::new();
            for entry in fs::read_dir(p).map_err(error)? {
                let e = entry.map_err(error)?;
                let Some(name) = e.file_name().to_str().map(str::to_owned) else {
                    continue;
                };
                let Ok(m) = fs::metadata(e.path()) else {
                    continue;
                };
                if op == "browse" && !m.is_dir() {
                    continue;
                }
                let mut v = info(&m);
                v["name"] = json!(name);
                v["path"] = json!(e.path());
                entries.push(v);
                if entries.len() > 50_000 {
                    return Err("FS_TOO_LARGE");
                }
            }
            Ok(json!({"path":p,"entries":entries}))
        }
        "resolve" => Ok(json!(p)),
        "stat" => fs::metadata(p).map(|m| info(&m)).map_err(error),
        "text" => Ok(json!(text(p)?)),
        "bytes" => Ok(json!(
            STANDARD.encode(read(p, r["limit"].as_u64().unwrap_or(LIMIT).min(LIMIT))?)
        )),
        "write" | "edit" => mutate(p, r, op),
        _ => Err("REMOTE_PROTOCOL"),
    }
}

fn mutate(p: &Path, r: &Value, op: &str) -> Result<Value> {
    if r["mode"] != "danger-full-access" && !p.starts_with(field(r, "root")?) {
        return Err("FS_SANDBOX_DENIED");
    }
    let dir = p.parent().ok_or("FS_NOT_REGULAR_FILE")?;
    if op == "write" {
        fs::create_dir_all(dir).map_err(error)?;
    }
    let lock = fs::File::open(dir).map_err(error)?;
    if unsafe { libc::flock(std::os::fd::AsRawFd::as_raw_fd(&lock), libc::LOCK_EX) } != 0 {
        return Err("FS_IO_ERROR");
    }
    let old = match fs::metadata(p) {
        Ok(m) if m.is_file() => Some(m),
        Ok(_) => return Err("FS_NOT_REGULAR_FILE"),
        Err(e) if e.kind() == io::ErrorKind::NotFound => None,
        Err(e) => return Err(error(e)),
    };
    match r["expected"]["kind"].as_str() {
        Some("createIfAbsent") if old.is_some() => return Err("FS_STALE_VERSION"),
        Some("replaceIfVersion")
            if old.as_ref().map(version).as_deref() != r["expected"]["version"].as_str() =>
        {
            return Err("FS_STALE_VERSION")
        }
        _ => (),
    }
    let before = old.as_ref().map(|_| text(p)).transpose()?;
    let after = if op == "edit" {
        let b = before.as_ref().ok_or("FS_NOT_FOUND")?;
        let a = field(&r["edit"], "oldString")?;
        let new = field(&r["edit"], "newString")?;
        if a.is_empty() || !b.contains(a) {
            return Err("FS_EDIT_NOT_FOUND");
        }
        let n = b.matches(a).count();
        if n > 1 && r["edit"]["replaceAll"] != true {
            return Err("FS_AMBIGUOUS_EDIT");
        }
        if b.len() - a.len() * n + new.len() * n > LIMIT as usize {
            return Err("FS_TOO_LARGE");
        }
        b.replace(a, new)
    } else {
        field(r, "content")?.to_owned()
    };
    if after.len() > LIMIT as usize {
        return Err("FS_TOO_LARGE");
    }
    let tmp = dir.join(format!(
        ".uqmr-{:x}-{}",
        Sha256::digest(p.as_os_str().as_encoded_bytes()),
        std::process::id()
    ));
    let mut f = fs::OpenOptions::new()
        .create_new(true)
        .write(true)
        .mode(old.as_ref().map_or(0o644, |m| m.mode() & 0o777))
        .open(&tmp)
        .map_err(error)?;
    let res = (|| {
        f.write_all(after.as_bytes()).map_err(error)?;
        f.sync_all().map_err(error)?;
        if old.is_none() {
            fs::hard_link(&tmp, p).map_err(error)?;
        } else {
            if old.as_ref().map(version) != fs::metadata(p).ok().as_ref().map(version) {
                return Err("FS_STALE_VERSION");
            }
            fs::rename(&tmp, p).map_err(error)?;
        }
        Ok(())
    })();
    let _ = fs::remove_file(tmp);
    res?;
    Ok(
        json!({"operation":if old.is_some(){"update"}else{"create"}, "version":version(&fs::metadata(p).map_err(error)?),"before":before,"after":after}),
    )
}
