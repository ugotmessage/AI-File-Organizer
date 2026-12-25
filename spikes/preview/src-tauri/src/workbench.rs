// Read-only workbench. The dialog is the sole means of selecting a root.
// The webview receives scoped, generation-bound entry IDs, never paths.
use cap_fs_ext::{DirExt, FollowSymlinks, OpenOptionsFollowExt};
#[cfg(unix)]
use cap_fs_ext::OpenOptionsSyncExt;
use cap_std::{ambient_authority, fs::{Dir, OpenOptions}};
use serde::Serialize;
use std::{io::Read, path::{Component, Path, PathBuf}, sync::Mutex};
use tauri::{AppHandle, Manager, State};
use tauri_plugin_dialog::DialogExt;
const MAX_ENTRIES: usize = 20_000;
const MAX_DEPTH: usize = 32;
const MAX_BYTES: u64 = 16 * 1024 * 1024;

fn err(e: impl std::fmt::Display) -> String { e.to_string() }
fn allowed(name: &str) -> bool {
    let lower = name.to_ascii_lowercase();
    !name.is_empty() && !name.starts_with('.') &&
        !name.contains(['/', '\\', ':']) &&
        matches!(Path::new(name).components().collect::<Vec<_>>().as_slice(), [Component::Normal(_)]) &&
        !matches!(lower.as_str(), "library" | "appdata" | "system volume information" |
            "node_modules" | "credentials" | "secrets" | "passwords" | "keychains" | "private") &&
        ![".app", ".bundle", ".framework", ".key", ".pem", ".p12", ".pfx",
          ".kdbx", ".crdownload", ".download", ".part", ".partial", ".lnk", ".url"]
            .iter().any(|s| lower.ends_with(s))
}
fn safe_meta(meta: &cap_std::fs::Metadata) -> bool {
    if meta.file_type().is_symlink() { return false; }
    #[cfg(windows)]
    {
        use cap_std::fs::MetadataExt;
        // Hidden, system and all reparse points (including junctions).
        if meta.file_attributes() & (0x2 | 0x4 | 0x400) != 0 { return false; }
    }
    meta.is_file() || meta.is_dir()
}
fn descend(dir: &Dir, names: &[String]) -> Result<Dir, String> {
    let mut current = dir.try_clone().map_err(err)?;
    for name in names {
        if !allowed(name) { return Err("不允許存取此資料夾".into()); }
        let meta = current.symlink_metadata(name).map_err(err)?;
        if !safe_meta(&meta) || !meta.is_dir() { return Err("不允許跟隨連結或特殊資料夾".into()); }
        current = current.open_dir_nofollow(name).map_err(err)?;
    }
    Ok(current)
}
#[derive(Clone, Serialize)]
#[serde(rename_all = "camelCase")]
struct Entry { id: usize, name: String, directory: bool, size: u64 }
#[derive(Clone, Serialize)]
#[serde(rename_all = "camelCase")]
pub struct Listing { generation: u64, root_label: String, relative_path: Vec<String>, entries: Vec<Entry>, truncated: bool, skipped: usize }
struct Root { dir: Dir, label: String }
#[derive(Default)]
struct Browser { root: Option<Root>, listings: Vec<Listing>, generation: u64 }
#[derive(Default)]
pub struct Store(Mutex<Browser>);
impl Browser {
    fn open_dir(&self, names: &[String]) -> Result<Dir, String> {
        descend(&self.root.as_ref().ok_or("請先選擇資料夾")?.dir, names)
    }
    fn list(&mut self, names: Vec<String>) -> Result<Listing, String> {
        let depth = names.len();
        if depth > MAX_DEPTH { return Err("資料夾層級超過此版本限制".into()); }
        if depth > 0 && self.listings.get(depth - 1).map(|p| p.relative_path.as_slice()) != Some(&names[..depth-1]) {
            return Err("上層清單已變更，請重新選取".into());
        }
        let dir = self.open_dir(&names)?;
        let mut entries = Vec::new();
        let mut skipped = 0;
        let mut truncated = false;
        for (i, entry) in dir.entries().map_err(err)?.enumerate() {
            if i >= MAX_ENTRIES { truncated = true; break; }
            let Ok(entry) = entry else { skipped += 1; continue; };
            let Some(name) = entry.file_name().into_string().ok() else { skipped += 1; continue; };
            if !allowed(&name) { skipped += 1; continue; }
            let Ok(meta) = dir.symlink_metadata(&name) else { skipped += 1; continue; };
            if !safe_meta(&meta) { skipped += 1; continue; }
            entries.push(Entry { id: entries.len(), name, directory: meta.is_dir(), size: if meta.is_file() {meta.len()} else {0} });
        }
        self.generation += 1;
        let listing = Listing { generation: self.generation, root_label: self.root.as_ref().ok_or("沒有來源")?.label.clone(), relative_path: names, entries, truncated, skipped };
        // Keep visible ancestors valid; invalidate replaced columns and descendants.
        self.listings.truncate(depth);
        self.listings.push(listing.clone());
        Ok(listing)
    }
    fn current(&self, generation: u64) -> Result<&Listing, String> {
        self.listings.iter().find(|v| v.generation == generation).ok_or("清單已變更，請重新選取".into())
    }
    fn focus_column(&mut self, generation: u64) -> Result<Listing, String> {
        let listing = self.current(generation)?.clone();
        self.open_dir(&listing.relative_path)?;
        self.listings.truncate(listing.relative_path.len() + 1);
        Ok(listing)
    }
    fn snapshot(&self, generation: u64, id: usize) -> Result<(String, Vec<u8>), String> {
        let listing = self.current(generation)?;
        let entry = listing.entries.get(id).filter(|e| !e.directory && allowed(&e.name)).ok_or("無有效檔案")?;
        let dir = self.open_dir(&listing.relative_path)?;
        let meta = dir.symlink_metadata(&entry.name).map_err(err)?;
        if !safe_meta(&meta) || !meta.is_file() || meta.len() > MAX_BYTES { return Err("不支援特殊檔案或超過 16 MiB 的檔案".into()); }
        let mut opts = OpenOptions::new();
        opts.read(true).follow(FollowSymlinks::No);
        #[cfg(unix)]
        opts.nonblock(true);
        let file = dir.open_with(&entry.name, &opts).map_err(err)?;
        let meta = file.metadata().map_err(err)?;
        if !safe_meta(&meta) || !meta.is_file() || meta.len() > MAX_BYTES { return Err("檔案已變更或超過大小限制".into()); }
        let mut bytes = Vec::new();
        file.take(MAX_BYTES + 1).read_to_end(&mut bytes).map_err(err)?;
        if bytes.len() as u64 > MAX_BYTES { return Err("檔案超過大小限制".into()); }
        Ok((entry.name.clone(), bytes))
    }
}
fn root_from(home: &Path, picked: &Path) -> Result<Root, String> {
    let original_path = home.to_path_buf();
    let home = home.canonicalize().map_err(err)?;
    // Do not canonicalize the selected path through a symlink.
    // Windows dialog may provide an unprefixed absolute path; normalize only
    // the home spelling by taking the path prefix before opening components.
    let original_home = home.clone();
    let unprefixed = PathBuf::from(original_home.to_string_lossy().trim_start_matches(r"\\?\"));
    let relative = picked.strip_prefix(&home).or_else(|_| picked.strip_prefix(&original_path)).or_else(|_| picked.strip_prefix(&unprefixed))
        .map_err(|_| "此測試版只允許使用者家目錄內的子資料夾")?;
    let names: Vec<String> = relative.components().map(|c| match c {
        Component::Normal(s) => s.to_str().filter(|v| allowed(v)).map(str::to_owned).ok_or("此資料夾不允許使用"),
        _ => Err("無效的資料夾路徑"),
    }).collect::<Result<_, _>>()?;
    if names.is_empty() { return Err("請選擇家目錄內的子資料夾（例如 Downloads）".into()); }
    let base = Dir::open_ambient_dir(&home, ambient_authority()).map_err(err)?;
    let dir = descend(&base, &names)?;
    Ok(Root { dir, label: names.join(" / ") })
}
#[tauri::command]
pub async fn choose_root(app: AppHandle, store: State<'_, Store>) -> Result<Option<Listing>, String> {
    let home = app.path().home_dir().map_err(err)?;
    let Some(picked) = app.dialog().file().set_directory(&home).blocking_pick_folder() else { return Ok(None); };
    let path = picked.into_path().map_err(err)?;
    let root = root_from(&home, &path)?;
    let mut browser = store.0.lock().map_err(err)?;
    // Preserve previous view if the newly chosen directory cannot be read.
    let mut next = Browser { generation: browser.generation, root: Some(root), listings: Vec::new() };
    let listing = next.list(vec![])?;
    *browser = next;
    Ok(Some(listing))
}
#[tauri::command]
pub async fn browse_enter(store: State<'_, Store>, generation: u64, id: usize) -> Result<Listing, String> {
    let mut browser = store.0.lock().map_err(err)?;
    let view = browser.current(generation)?;
    let entry = view.entries.get(id).filter(|e| e.directory).ok_or("無有效資料夾")?;
    let mut path = view.relative_path.clone();
    path.push(entry.name.clone());
    browser.list(path)
}
#[tauri::command]
pub async fn browse_up(store: State<'_, Store>, generation: u64) -> Result<Listing, String> {
    let mut browser = store.0.lock().map_err(err)?;
    let depth = browser.current(generation)?.relative_path.len().saturating_sub(1);
    let parent = browser.listings.get(depth).ok_or("沒有上層清單")?.generation;
    browser.focus_column(parent)
}
#[tauri::command]
pub async fn browse_focus(store: State<'_, Store>, generation: u64) -> Result<Listing, String> {
    store.0.lock().map_err(err)?.focus_column(generation)
}
#[tauri::command]
pub async fn browse_refresh(store: State<'_, Store>, generation: u64) -> Result<Listing, String> {
    let mut browser = store.0.lock().map_err(err)?;
    let names = browser.current(generation)?.relative_path.clone();
    browser.list(names)
}
#[derive(Serialize)]
pub struct Preview { kind: &'static str, content: String }
#[cfg(target_os = "macos")]
#[derive(Default)]
pub struct PreviewSlot(tokio::sync::Mutex<Option<tempfile::TempDir>>);

#[tauri::command]
pub async fn preview_selected(app: AppHandle, store: State<'_, Store>, generation: u64, id: usize) -> Result<Preview, String> {
    let (name, bytes) = store.0.lock().map_err(err)?.snapshot(generation, id)?;
    let ext = Path::new(&name).extension().and_then(|v| v.to_str()).unwrap_or("").to_ascii_lowercase();
    #[cfg(target_os = "macos")]
    if ["txt", "md", "csv", "png", "jpg", "jpeg", "pdf", "docx", "xlsx", "pptx"].contains(&ext.as_str()) {
        let slot = app.state::<PreviewSlot>();
        let mut current = slot.0.lock().await;
        let temp = tempfile::Builder::new().prefix("aifo-readonly-").tempdir().map_err(err)?;
        let path = temp.path().join(format!("preview.{}", ext));
        std::fs::write(&path, &bytes).map_err(err)?;
        crate::native::present_path(&app, None).await?;
        *current = None;
        crate::native::present_path(&app, Some(path)).await?;
        *current = Some(temp);
        return Ok(Preview { kind: "native", content: String::new() });
    }
    #[cfg(not(target_os = "macos"))]
    let _ = app;
    if ["txt", "md", "csv", "json", "log"].contains(&ext.as_str()) {
        return Ok(Preview { kind: "text", content: String::from_utf8_lossy(&bytes[..bytes.len().min(256 * 1024)]).into_owned() });
    }
    use base64::Engine;
    let mime = if ext == "png" && bytes.starts_with(b"\x89PNG\r\n\x1a\n") { "image/png" }
       else if ["jpg", "jpeg"].contains(&ext.as_str()) && bytes.starts_with(&[0xff, 0xd8, 0xff]) { "image/jpeg" }
       else { return Ok(Preview { kind: "unsupported", content: String::new() }); };
    Ok(Preview { kind: "image", content: format!("data:{};base64,{}", mime, base64::engine::general_purpose::STANDARD.encode(&bytes)) })
}
#[tauri::command]
pub async fn close_workbench_preview(app: AppHandle) -> Result<(), String> {
    #[cfg(target_os = "macos")]
    {
        let slot = app.state::<PreviewSlot>();
        let mut current = slot.0.lock().await;
        crate::native::present_path(&app, None).await?;
        *current = None;
    }
    #[cfg(not(target_os = "macos"))]
    let _ = app;
    Ok(())
}
#[cfg(test)]
mod tests {
    use super::*;
    #[test]
    fn scope_and_generation() {
        let home = tempfile::tempdir().unwrap();
        let root = home.path().join("Downloads");
        std::fs::create_dir(&root).unwrap();
        std::fs::write(root.join("a.txt"), b"hello").unwrap();
        std::fs::write(root.join(".secret"), b"private").unwrap();
        std::fs::create_dir(root.join("sub")).unwrap();
        assert!(root_from(home.path(), home.path()).is_err());
        assert!(root_from(home.path(), home.path().parent().unwrap()).is_err());
        let mut b = Browser { root: Some(root_from(home.path(), &root).unwrap()), ..Default::default() };
        let l = b.list(vec![]).unwrap();
        assert_eq!(l.entries.len(), 2);
        let id = l.entries.iter().find(|e| e.name == "a.txt").unwrap().id;
        assert_eq!(b.snapshot(l.generation, id).unwrap().1, b"hello");
        assert!(b.snapshot(l.generation, 999).is_err());
        let sub = b.list(vec!["sub".into()]).unwrap();
        // Visible parent entries can still be selected and previewed.
        assert_eq!(b.snapshot(l.generation, id).unwrap().1, b"hello");
        b.focus_column(l.generation).unwrap();
        assert!(b.current(sub.generation).is_err());
        b.list(vec![]).unwrap();
        assert!(b.snapshot(l.generation, id).is_err());
        assert!(b.list(vec!["..".into()]).is_err());
    }
    #[test]
    fn folder_columns_prune_only_replaced_branch() {
        let home = tempfile::tempdir().unwrap();
        let root = home.path().join("test");
        std::fs::create_dir_all(root.join("A").join("deep")).unwrap();
        std::fs::create_dir_all(root.join("B")).unwrap();
        std::fs::write(root.join("A").join("deep").join("a.txt"), b"a").unwrap();
        std::fs::write(root.join("B").join("b.txt"), b"b").unwrap();
        let mut b = Browser { root: Some(root_from(home.path(), &root).unwrap()), ..Default::default() };
        let top = b.list(vec![]).unwrap();
        let a = b.list(vec!["A".into()]).unwrap();
        let deep = b.list(vec!["A".into(), "deep".into()]).unwrap();
        assert_eq!(b.snapshot(deep.generation, 0).unwrap().1, b"a");
        let branch = b.list(vec!["B".into()]).unwrap();
        assert!(b.current(top.generation).is_ok());
        assert!(b.current(a.generation).is_err());
        assert!(b.snapshot(deep.generation, 0).is_err());
        assert_eq!(b.snapshot(branch.generation, 0).unwrap().1, b"b");
        b.focus_column(top.generation).unwrap();
        assert!(b.current(branch.generation).is_err());
        assert!(b.list(vec!["B".into(), "deep".into()]).is_err());
    }
    #[test]
    fn lists_one_thousand_fixtures() {
        let home = tempfile::tempdir().unwrap();
        let root = home.path().join("test");
        std::fs::create_dir(&root).unwrap();
        for i in 0..1000 { std::fs::write(root.join(format!("file-{i:04}.txt")), b"x").unwrap(); }
        let mut b = Browser { root: Some(root_from(home.path(), &root).unwrap()), ..Default::default() };
        assert_eq!(b.list(vec![]).unwrap().entries.len(), 1000);
    }
    #[cfg(unix)]
    #[test]
    fn links_are_not_followed() {
        let home = tempfile::tempdir().unwrap();
        let root = home.path().join("test");
        std::fs::create_dir(&root).unwrap();
        std::os::unix::fs::symlink(home.path(), root.join("escape")).unwrap();
        std::fs::write(root.join("a.txt"), b"x").unwrap();
        let mut b = Browser { root: Some(root_from(home.path(), &root).unwrap()), ..Default::default() };
        let l = b.list(vec![]).unwrap();
        assert_eq!(l.entries.len(), 1);
        assert!(b.list(vec!["escape".into()]).is_err());
        std::fs::remove_file(root.join("a.txt")).unwrap();
        std::os::unix::fs::symlink(home.path(), root.join("a.txt")).unwrap();
        assert!(b.snapshot(l.generation, 0).is_err());
    }
}
