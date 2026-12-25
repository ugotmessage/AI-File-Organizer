#![cfg_attr(not(debug_assertions), windows_subsystem = "windows")]

mod workbench;

#[cfg(target_os = "macos")]
mod native {
    use std::{ffi::CString, fs, os::unix::ffi::OsStrExt};
    use tauri::{AppHandle, State};

    // The WebView can submit a fixed identifier only, never a path or bytes.
    const FIXTURES: &[(&str, &[u8])] = &[
        ("sample.txt", include_bytes!("../../public/fixtures/sample.txt")),
        ("sample.png", include_bytes!("../../public/fixtures/sample.png")),
        ("sample.pdf", include_bytes!("../../public/fixtures/sample.pdf")),
        ("sample.docx", include_bytes!("../../public/fixtures/sample.docx")),
        ("sample.unknown", include_bytes!("../../public/fixtures/sample.unknown")),
    ];

    fn allowed_fixture(name: &str) -> bool {
        FIXTURES.iter().any(|(allowed, _)| *allowed == name)
    }

    pub struct PreviewFixtures(tempfile::TempDir);
    impl PreviewFixtures {
        pub fn new() -> std::io::Result<Self> {
            let root = tempfile::Builder::new().prefix("aifo-preview-").tempdir()?;
            for (name, data) in FIXTURES {
                // A newly created private temporary directory with fixed names.
                let path = root.path().join(name);
                let mut out = fs::OpenOptions::new().write(true).create_new(true).open(path)?;
                std::io::Write::write_all(&mut out, data)?;
            }
            Ok(Self(root))
        }
    }

    extern "C" {
        fn aifo_preview(path: *const std::ffi::c_char) -> i32;
    }

    #[tauri::command]
    pub fn native_available() -> bool { true }

    #[tauri::command]
    pub async fn set_native_preview(
        app: AppHandle,
        fixtures: State<'_, PreviewFixtures>,
        name: Option<String>,
    ) -> Result<(), String> {
        let path = match name {
            Some(name) => {
                if !allowed_fixture(&name) {
                    return Err("僅允許合成測試檔案".into());
                }
                let path = fixtures.0.path().join(&name);
                Some(path)
            }
            None => None,
        };
        present_path(&app, path).await
    }

    pub async fn present_path(app: &AppHandle, path: Option<std::path::PathBuf>) -> Result<(), String> {
        let path = path.map(|p| CString::new(p.as_os_str().as_bytes())).transpose().map_err(|e| e.to_string())?;
        let (tx, rx) = tokio::sync::oneshot::channel();
        app.run_on_main_thread(move || {
            // SAFETY: FFI called on AppKit main thread; CString lives through
            // the call; the bridge copies it to an NSURL.
            let accepted = unsafe {
                aifo_preview(path.as_ref().map_or(std::ptr::null(), |p| p.as_ptr()))
            };
            let _ = tx.send(accepted);
        }).map_err(|e| e.to_string())?;
        match rx.await {
            Ok(1) => Ok(()),
            _ => Err("Quick Look 無法啟動".into()),
        }
    }

    #[cfg(test)]
    mod tests {
        use super::*;
        #[test]
        fn only_fixed_names_are_accepted() {
            for (name, _) in FIXTURES { assert!(allowed_fixture(name)); }
            for name in ["../sample.txt", "/sample.txt", "a/sample.pdf", "sample.PDF", "", "private.txt"] {
                assert!(!allowed_fixture(name));
            }
        }

        #[test]
        fn embedded_fixtures_are_extracted_byte_for_byte() {
            let root = PreviewFixtures::new().unwrap();
            for (name, expected) in FIXTURES {
                assert_eq!(fs::read(root.0.path().join(name)).unwrap().as_slice(), *expected);
            }
        }
    }

    pub fn dismiss() {
        // Called at main-thread window teardown.
        unsafe { aifo_preview(std::ptr::null()); }
    }
}

#[cfg(not(target_os = "macos"))]
mod native {
    #[tauri::command]
    pub fn native_available() -> bool { false }

    #[tauri::command]
    pub fn set_native_preview(name: Option<String>) -> Result<(), String> {
        if name.is_some() { Err("此平台尚無原生預覽".into()) } else { Ok(()) }
    }
}

fn main() {
    let builder = tauri::Builder::default()
        .plugin(tauri_plugin_dialog::init())
        .manage(workbench::Store::default())
        .invoke_handler(tauri::generate_handler![
            native::native_available,
            native::set_native_preview,
            workbench::choose_root,
            workbench::browse_enter,
            workbench::browse_up,
            workbench::browse_focus,
            workbench::browse_refresh,
            workbench::choose_destination,
            workbench::register_destination_path,
            workbench::list_destinations,
            workbench::plan_move,
            workbench::stage_move,
            workbench::list_drafts,
            workbench::remove_draft,
            workbench::preview_selected,
            workbench::close_workbench_preview,
        ]);
    #[cfg(target_os = "macos")]
    let builder = {
        use tauri::Manager;
        builder
        .setup(|app| {
            app.manage(native::PreviewFixtures::new()?);
            app.manage(workbench::PreviewSlot::default());
            Ok(())
        })
        .on_window_event(|window, event| {
            if window.label() == "main" &&
               matches!(event, tauri::WindowEvent::CloseRequested { .. } | tauri::WindowEvent::Destroyed) {
                let _ = window.app_handle().run_on_main_thread(native::dismiss);
            }
        })
    };

    builder
        .run(tauri::generate_context!())
        .expect("preview spike failed to start");
}
