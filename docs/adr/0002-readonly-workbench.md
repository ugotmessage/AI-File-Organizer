# Read-only workbench (issue #2, experimental)

Stacked on the platform preview spike. The user must choose a home-directory
subfolder through a native dialog. No persistent grants, recursive scan,
filesystem mutation, AI provider, or upload. Listing entries are generation-bound
IDs, and Rust resolves them relative to a directory capability, not an IPC path.
Dotfiles, named sensitive directories, special files, symlinks, and Windows
hidden/system/reparse items are omitted. This is an initial exclusion policy,
not a guarantee of detecting all sensitive documents. No content is read until
an explicit preview is requested. Mac native preview copies up to 16 MiB into
a private temporary directory and disposes of it when the preview closes; the
source is never edited. Windows supports plain text and PNG/JPEG inline; other
formats fall back to metadata. No external program is launched.

First increment: three columns, current-directory subfolder navigation,
search, name/size sort, paging (100 entries/page), keyboard navigation and
multi-select. Lists cap at 20,000 items, with explicit truncation. Preview
size caps at 16 MiB (inline text at 256 KiB). No real user data in tests.
Later: native reveal, full directory tree, modified time, large-list
virtualization, Windows PDF/Office preview, and additional race/permission
tests. This is not the complete issue #2 acceptance.

Release remains experimental and requires CI on both platforms plus native
keyboard/preview validation; no main merge pending acceptance.

## 多欄導覽（使用者驗收後調整，2026-12-25）

維護者回報首版操作正常，要求單擊資料夾即展開下一層。保留來源與條件式詳細資訊面板，中間改為原創、可橫向捲動的資料夾欄位。每欄有自己的搜尋、排序、分頁、選取狀態；單擊資料夾或上下鍵選取資料夾時展開，不需雙擊；左右鍵在欄間移動。Shift／Cmd／Ctrl 多選不自動展開，選取範圍只計目前欄位；選取檔案時顯示詳細資訊，Space 明確開啟預覽。重選祖先資料夾時替換其右側分支，保留有效祖先狀態。最多 32 層，各列上限維持 20,000 項。

backend 維護目前可見欄位的 generation，保留祖先並於替換或收合時使舊分支 generation 失效；IPC 仍禁止任意路徑，不增加讀取權限、不接入 AI 或搬移。補分支失效、祖先預覽及單擊／多選回歸測試。本機 Node 測試 10/10，Rust 與 Tauri 雙平台 CI 待確認，新的欄位 UI 尚需實機驗收。

實機驗收：用自建三層資料夾 fixture，單擊展開三級、切換祖先兄弟節點、左右方向鍵、多選不展開、搜尋／排序及換頁，然後選檔按 Space 預覽、Esc 關閉；檢查原檔未變更。新版本未通過全部驗收前不合併。
