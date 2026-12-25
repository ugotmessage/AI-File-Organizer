# P0 預覽 spike（#1）

此為唯讀原型，不是正式檔案整理器。所有可預覽內容均為五個內建合成 fixture。macOS APP 透過 Rust → AppKit 主執行緒 → QLPreviewView 請求原生浮動預覽；Windows 使用內嵌文字、PNG，PDF/DOCX/未知格式顯示明確 fallback。Windows Shell handler 尚未實作。

## 下載測試版（CI 成功後）
前往 [PR #9](https://github.com/ugotmessage/AI-File-Organizer/pull/9) 的 Checks → Preview spike → Actions run → Artifacts：
- macOS：下載 `AIFO-Preview-Spike-macOS-ARM64`（實際依 runner 架構），解壓 GitHub artifact 與內層 ZIP，開啟 `AIFO Preview Spike.app`。暫為 ad-hoc 簽章，未經 Apple Developer ID 公證；若 Gatekeeper 阻擋，先回報提示，勿關閉整個系統安全機制。
- Windows：下載對應 Windows artifact，解壓後直接執行 EXE。需已有 Microsoft Edge WebView2 Runtime；不是安裝程式、沒有 Authenticode 簽章。若 SmartScreen 阻擋，先回報提示。
- CI 僅證明編譯、包裝、單元測試；不代表已執行 GUI。請勿餵入私人檔案。

## 手動驗收（只使用內建測試檔案）
1. 開啟 APP。macOS 右側應有原生 Quick Look 勾選框（預設開啟）；Windows 不應有。
2. 選取文字，按 Space。macOS 應顯示 Quick Look 浮動視窗；Windows 顯示內嵌文字。
3. 連續按 ↑/↓，逐一查看 PNG、PDF、DOCX 及 unknown；內容／標題須對應選中檔案。系統不支援的格式可用 fallback，不應當機。
4. 在主清單按 Esc 或 Space 關閉，再次 Space 重開。測試快速連按、點選、搜尋（輸入空白鍵不能觸發預覽）、切換原生勾選框、關閉主視窗；不應殘留預覽。
5. macOS 如果浮動視窗需要點擊或拖曳，測試返回主清單後方向鍵／Esc 是否正常；原生預覽為非 key panel，滑鼠互動與焦點行為仍待驗證。
6. 填寫 OS 版本、晶片、Windows WebView2 版本，逐項記錄正常／fallback／失敗。若失敗請提供提示或截圖（僅合成資料）。

## 本機開發（macOS / Windows）
依 [Tauri prerequisites](https://v2.tauri.app/start/prerequisites/) 裝 Node、Rust stable 與平台工具鏈。從 repo 根目錄：

```sh
cd spikes/preview
python3 scripts/fixtures.py public/fixtures
npm install
npm test
npm run build
npm run tauri -- dev
```

Windows 用 `py -3 scripts/fixtures.py public/fixtures`。fixture 目錄必須不存在；再次執行直接使用已產生的測試資料。macOS Rust 編譯時內嵌 fixture，啟動後在私人暫存目錄建立固定名稱的測試檔。IPC 只接受合成檔名或 null（關閉），不接受任意路徑、內容、命令。

## macOS 獨立原生參考（可選）
```sh
swiftc native/QuickLookSpike.swift -o native/quicklook-spike -framework AppKit -framework QuickLookUI
./native/quicklook-spike "$PWD/public/fixtures"
```
獨立 QLPreviewView harness 可用來對照 AppKit 本身行為，不是主程式必要依賴。

## 驗收狀態
第二輪 CI（[run 51725266580](https://github.com/ugotmessage/AI-File-Organizer/actions/runs/51725266580)）已通過雙平台 Tauri 編譯與 macOS 獨立 Swift 編譯。本次新增原生橋接、native queue、fixture allowlist 測試及可下載產物；本地 Linux 已執行 5 個 JS 單元測試及合成 fixture 生成，均成功。新橋接及 bundle 待該 commit 的 CI；P0 真機驗收尚未完成，不勾選 #1。
