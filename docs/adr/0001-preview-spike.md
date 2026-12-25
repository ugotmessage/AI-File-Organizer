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
