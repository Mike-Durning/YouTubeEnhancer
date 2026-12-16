//! Publish the package and feed together. Nothing contacts GitHub during a build.
use serde_json::{json, Value};
use sha2::{Digest, Sha256};
use std::{fs, io, process::Command};
const REPO: &str = "Mike-Durning/YouTubeEnhancer";
const ID: &str = "youtube-enhancer@local.invalid";
const FEED: &str = "dist/updates.json";
fn valid(v: &str) -> bool {
    v.split('.').count() == 3
        && v.split('.')
            .all(|n| n.parse::<u16>().is_ok_and(|i| i.to_string() == n))
}
pub fn version() -> io::Result<String> {
    let m: Value = serde_json::from_slice(&fs::read("extension/manifest.json")?)?;
    let g = &m["browser_specific_settings"]["gecko"];
    let v = m["version"].as_str().unwrap_or_default();
    if !valid(v)
        || g["id"] != ID
        || g["update_url"]
            != format!("https://github.com/{REPO}/releases/latest/download/updates.json")
    {
        return Err(io::Error::other(
            "Invalid version, extension ID or update URL",
        ));
    }
    Ok(v.to_owned())
}
fn manifest(v: &str, bytes: &[u8], min: &str) -> Value {
    json!({"addons":{(ID):{"updates":[{
    "version":v,
    "update_link":format!("https://github.com/{REPO}/releases/download/v{v}/YouTubeEnhancer-{v}.xpi"),
    "update_hash":format!("sha256:{:x}",Sha256::digest(bytes)),
    "applications":{"gecko":{"strict_min_version":min}}
    }]}}})
}
pub fn feed(v: &str, xpi: &str, verify: bool) -> io::Result<()> {
    let source = fs::read("extension/manifest.json")?;
    if source != fs::read("dist/unpacked/manifest.json")? {
        return Err(io::Error::other("Rebuild the package first"));
    }
    let m: Value = serde_json::from_slice(&source)?;
    let min = m["browser_specific_settings"]["gecko"]["strict_min_version"]
        .as_str()
        .ok_or(io::Error::other("Missing minimum Firefox version"))?;
    let output = serde_json::to_string_pretty(&manifest(v, &fs::read(xpi)?, min))? + "\n";
    if !verify {
        fs::write(FEED, &output)?
    }
    if fs::read_to_string(FEED)? != output {
        return Err(io::Error::other("Feed mismatch"));
    }
    Ok(())
}
fn git(args: &[&str]) -> io::Result<String> {
    let r = Command::new("git").args(args).output()?;
    if !r.status.success() {
        return Err(io::Error::other("Git check failed"));
    }
    Ok(String::from_utf8_lossy(&r.stdout).trim().to_owned())
}
pub fn publish(v: &str, xpi: &str) -> io::Result<()> {
    let head = git(&["rev-parse", "HEAD"])?;
    let remote = git(&[
        "ls-remote",
        &format!("https://github.com/{REPO}.git"),
        "refs/heads/main",
    ])?;
    if !git(&["status", "--porcelain"])?.is_empty()
        || git(&["branch", "--show-current"])? != "main"
        || remote.split_whitespace().next() != Some(head.as_str())
    {
        return Err(io::Error::other(
            "Publish only from clean main matching GitHub",
        ));
    }
    let notes = format!("releases/v{v}.md");
    let status = Command::new("gh")
        .args([
            "release",
            "create",
            &format!("v{v}"),
            xpi,
            FEED,
            "--repo",
            REPO,
            "--target",
            &head,
            "--title",
            &format!("YouTubeEnhancer {v}"),
            "--notes-file",
            &notes,
            "--latest",
        ])
        .status()?;
    if !status.success() {
        return Err(io::Error::other("GitHub release failed"));
    }
    Ok(())
}
#[cfg(test)]
mod tests {
    use super::*;
    #[test]
    fn versions() {
        assert!(valid("0.2.1"));
        for bad in ["", "01.2.3", "1.2", "1.2.3-beta", "3/../x"] {
            assert!(!valid(bad))
        }
    }
    #[test]
    fn exact_bytes() {
        let data = manifest("0.2.1", b"abc", "140.0");
        let row = &data["addons"][ID]["updates"][0];
        assert_eq!(
            row["update_hash"],
            "sha256:ba7816bf8f01cfea414140de5dae2223b00361a396177a9cb410ff61f20015ad"
        );
        assert_eq!(row["version"], "0.2.1");
        assert_eq!(row["update_link"],"https://github.com/Mike-Durning/YouTubeEnhancer/releases/download/v0.2.1/YouTubeEnhancer-0.2.1.xpi");
        assert_ne!(data, manifest("0.2.1", b"abd", "140.0"));
    }
}
