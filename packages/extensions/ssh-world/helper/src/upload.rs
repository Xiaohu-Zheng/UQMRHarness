//! Receive bytes only. The upload operation cannot run a command, open a socket,
//! follow a symlink, or replace a destination. Every lookup after "/" uses a
//! single component relative to a pinned directory descriptor.
use super::{emit, field, files, json, Result, Value};
use rustix::fs::{
    mkdirat, open, openat, renameat_with, unlinkat, AtFlags, Mode, OFlags, RenameFlags,
};
use rustix::io::Errno;
use sha2::{Digest, Sha256};
use std::{
    fs::File,
    io::{self, Read, Write},
    os::fd::OwnedFd,
    path::{Component, Path},
};

fn error(e: Errno) -> &'static str {
    match e {
        Errno::LOOP | Errno::NOTDIR => "SSH_UPLOAD_PATH",
        _ => files::error(e.into()),
    }
}

fn valid(part: &str) -> bool {
    !matches!(part, "" | "." | "..")
        && part.len() <= 255
        && !part.chars().any(|c| {
            c.is_control()
                || matches!(c, '/' | '\\' | '\u{202a}'..='\u{202e}' | '\u{2066}'..='\u{2069}')
        })
}

fn directory(root: &Path, parts: &[Value]) -> Result<OwnedFd> {
    let flags = OFlags::PATH | OFlags::DIRECTORY | OFlags::NOFOLLOW | OFlags::CLOEXEC;
    let mut dir = open("/", flags, Mode::empty()).map_err(error)?;
    for part in root.components() {
        match part {
            Component::RootDir => (),
            Component::Normal(name) => {
                dir = openat(&dir, name, flags, Mode::empty()).map_err(error)?
            }
            _ => return Err("SSH_UPLOAD_PATH"),
        }
    }
    for component in parts {
        let part = component.as_str().ok_or("SSH_UPLOAD_PATH")?;
        dir = match openat(&dir, part, flags, Mode::empty()) {
            Err(Errno::NOENT) => {
                match mkdirat(&dir, part, Mode::from_raw_mode(0o700)) {
                    Ok(()) | Err(Errno::EXIST) => (),
                    Err(e) => return Err(error(e)),
                }
                openat(&dir, part, flags, Mode::empty()).map_err(error)?
            }
            result => result.map_err(error)?,
        };
    }
    Ok(dir)
}

fn compare(dir: &OwnedFd, name: &str, size: u64, digest: [u8; 32]) -> Result<Value> {
    let flags = OFlags::RDONLY | OFlags::CLOEXEC | OFlags::NONBLOCK | OFlags::NOFOLLOW;
    let Ok(fd) = openat(dir, name, flags, Mode::empty()) else {
        return Ok(json!("conflict"));
    };
    let file = File::from(fd);
    let meta = file.metadata().map_err(files::error)?;
    if meta.is_file() && meta.len() == size {
        let mut hash = Sha256::new();
        let n = io::copy(&mut file.take(size + 1), &mut hash).map_err(files::error)?;
        if n == size && hash.finalize()[..] == digest {
            return Ok(json!("same"));
        }
    }
    Ok(json!("conflict"))
}

fn receive(mut input: impl Read, file: &mut File, size: u64) -> Result<[u8; 32]> {
    let mut hash = Sha256::new();
    let mut buffer = [0; 65536];
    let mut left = size;
    while left > 0 {
        let len = left.min(buffer.len() as u64) as usize;
        let n = input
            .read(&mut buffer[..len])
            .map_err(|_| "SSH_UPLOAD_SIZE")?;
        if n == 0 {
            return Err("SSH_UPLOAD_SIZE");
        }
        file.write_all(&buffer[..n]).map_err(files::error)?;
        hash.update(&buffer[..n]);
        left -= n as u64;
    }
    let mut digest = [0; 32];
    input
        .read_exact(&mut digest)
        .map_err(|_| "SSH_UPLOAD_SIZE")?;
    if hash.finalize()[..] != digest {
        return Err("SSH_UPLOAD_DIGEST");
    }
    file.sync_all().map_err(files::error)?;
    Ok(digest)
}

pub fn run(r: &Value, root: &Path, mode: &str) -> Result<Value> {
    if !matches!(mode, "workspace-write" | "danger-full-access")
        || !root.is_absolute()
        || root == Path::new("/")
    {
        return Err("FS_SANDBOX_DENIED");
    }
    let parts = r["parts"].as_array().ok_or("REMOTE_PROTOCOL")?;
    let name = field(r, "name")?;
    if !valid(name) || !parts.iter().all(|part| part.as_str().is_some_and(valid)) {
        return Err("SSH_UPLOAD_PATH");
    }
    let size = r["size"]
        .as_u64()
        .filter(|n| *n <= i64::MAX as u64)
        .ok_or("SSH_UPLOAD_SIZE")?;
    let dir = directory(root, parts)?;
    let mut nonce = [0; 16];
    File::open("/dev/urandom")
        .and_then(|mut f| f.read_exact(&mut nonce))
        .map_err(files::error)?;
    let tmp = format!(".uqmr-upload.{:032x}", u128::from_ne_bytes(nonce));
    let flags = OFlags::WRONLY | OFlags::CREATE | OFlags::EXCL | OFlags::NOFOLLOW | OFlags::CLOEXEC;
    let mut file =
        File::from(openat(&dir, tmp.as_str(), flags, Mode::from_raw_mode(0o600)).map_err(error)?);
    emit(json!({"upload":true}));
    let result =
        receive(io::stdin().lock(), &mut file, size).and_then(|digest| {
            match renameat_with(&dir, tmp.as_str(), &dir, name, RenameFlags::NOREPLACE) {
                Ok(()) => Ok(json!("saved")),
                Err(Errno::EXIST) => compare(&dir, name, size, digest),
                Err(e) => Err(error(e)),
            }
        });
    let _ = unlinkat(&dir, tmp.as_str(), AtFlags::empty());
    result
}
