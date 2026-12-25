fn main() {
    #[cfg(target_os = "macos")]
    {
        println!("cargo:rerun-if-changed=native/preview.m");
        cc::Build::new()
            .file("native/preview.m")
            .flag("-fobjc-arc")
            .compile("aifo_native_preview");
        println!("cargo:rustc-link-lib=framework=AppKit");
        println!("cargo:rustc-link-lib=framework=QuickLookUI");
    }
    tauri_build::build();
}
