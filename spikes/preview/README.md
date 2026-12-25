# P0 預覽 spike（#1）

此為實際原型，不是正式檔案整理器。兩個 harness 共用合成 fixture。請勿傳入真實個人資料。無任何掃描、搬移、AI、外部開檔、檔案系統 IPC。

## Tauri / React（macOS / Windows）
先依 [Tauri prerequisites](https://v2.tauri.app/start/prerequisites/) 裝 Node、Rust stable 與平台工具鏈。
從 repo 根目錄：

```sh
cd spikes/preview
python3 scripts/fixtures.py public/fixtures
npm install
npm test
npm run build
npm run tauri -- dev
```

Windows 用 `py -3 scripts/fixtures.py public/fixtures`。fixture 目錄必須不存在；再次執行直接使用已產生的測試資料。點選清單，按 Space / ↑↓ / Esc；搜尋欄空白鍵需正常輸入。文字、PNG 內嵌預覽；PDF、DOCX、未知格式顯示明確 fallback。不是 Windows Shell handler。開發伺服器僅 localhost；正式 build 為本地 WebView。此階段不打包安裝檔。

## macOS 原生（獨立程式）

```sh
swiftc native/QuickLookSpike.swift -o native/quicklook-spike -framework AppKit -framework QuickLookUI
./native/quicklook-spike "$PWD/public/fixtures"
```

以 QLPreviewView 驗證原生預覽，不代表已接上 Tauri 或 Finder 浮動 QLPreviewPanel。視窗內 Space、上下方向鍵及 Esc；未知類型交由系統呈現，缺檔以標題提示。請測試快速切換、Esc 後再開、五種格式、視窗關閉、預覽失敗後復原。

## 驗收紀錄
請填寫 macOS 版本、晶片、Windows 版本、WebView2 版本，逐一記錄文字、圖片、PDF、Word、未知格式（正常／fallback／失敗）、Space/↑↓/Esc、快速切換與原生視窗焦點。不要將個人檔案或路徑貼入公開 issue。尚未真機驗收，不勾選 #1 完成。
