# ADR-0001：預覽技術驗證（暫定，未通過 P0 gate）

## 決策與依據
- Tauri 2 / React / Rust 保留為候選。依 [Tauri configuration](https://v2.tauri.app/reference/config/) 與 [CSP](https://v2.tauri.app/security/csp/) 建立固定本地資源、無 filesystem IPC 的最小 harness。
- Apple [QLPreviewView](https://developer.apple.com/documentation/quicklookui/qlpreviewview) 支援嵌入原生視圖；[QLPreviewPanel](https://developer.apple.com/documentation/quicklookui/qlpreviewpanel) 需要 responder chain / data source。先獨立 Swift 驗證 View；若成功，再研究 Tauri NSWindow 主執行緒橋接與 panel 生命周期。不得宣稱已整合。
- Windows [Preview Handlers](https://learn.microsoft.com/en-us/windows/win32/shell/preview-handlers) 需要宿主 HWND、COM、handler 存在及生命周期管理；不假設每種 Office 格式都安裝 handler。先用內嵌文字/圖片與明確 fallback，比較後續 PDF 渲染及原生 handler。
- 原生 Swift AppKit 可直接整合 Quick Look，但 Windows 需要另作 UI。PySide6 可共用 UI，仍須平台橋接與打包。只有 Tauri 橋接遇到不可接受的限制時才重新選型。

## 測試矩陣（尚待真機）
| 項目 | Tauri | macOS Swift |
|---|---|---|
| PNG / TXT | 實作，待驗證 | QLPreviewView，待驗證 |
| PDF / DOCX | 明確 fallback | 待驗證 |
| Unknown / missing | fallback / error | 系統 fallback 或標題提示，待驗證 |
| Space / Esc / arrows | 純函式測試與手動測試 | 待手動測試 |
| 快速切換及搜尋框 | 待手動測試 | 待手動測試 |
| Windows 原生 handler | 未實作 | 不適用 |

CI 只驗證合成 fixture、鍵盤狀態及平台編譯，不等於 GUI 驗收。未完成真機與原生橋接前不進 #2、不關閉 #1。P0 無檔案搬移或 LLM。

## P0 第二輪：主程式整合 prototype（2026-12-25）
- [第二輪 CI](https://github.com/ugotmessage/AI-File-Organizer/actions/runs/51725266580) 已通過兩平台編譯及 Swift harness 編譯。
- 保留 Tauri 作為候選，macOS 使用 Objective-C AppKit bridge 連接 QLPreviewView。以 [AppHandle.run_on_main_thread](https://docs.rs/tauri/latest/tauri/struct.AppHandle.html#method.run_on_main_thread) 路由主執行緒，不啟動 shell 或外部程式。
- 非 key 的浮動 NSPanel 保留 WebView 選擇／鍵盤控制；IPC 只接受固定 fixture 名稱或 null。Rust 將內嵌合成內容寫至新建私人暫存目錄，沒有使用者檔案掃描或寫入能力。串行請求並略過過期項目，Esc、搜尋、停用原生模式會關閉視窗。
- QLPreviewView 非同步載入，IPC 成功僅代表請求已受理（[Apple 官方說明](https://developer.apple.com/documentation/quicklookui/qlpreviewview/previewitem)），不保證內容成功呈現。關閉時釋放 preview；若原生請求失敗提供內嵌 fallback。
- macOS CI 另測 allowlist 與抽取內容，輸出 ad-hoc 簽章 APP ZIP；Windows 輸出 portable EXE（WebView2 前提）。不發布正式 release、不提供未驗收的簽章安裝包。
- 合成 fixture 生成及 JS 單元測試已在 Linux 通過（5/5）；新 Rust／AppKit 編譯、打包與真機 GUI 仍待驗證。此 spike 不等同正式 Finder 整合、也非 macOS 系統 QLPreviewPanel。Windows 原生 Shell handler 暫不實作。
