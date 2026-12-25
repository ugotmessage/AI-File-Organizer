# Agent 工作規則

- 先讀 README、docs/PRODUCT.md、docs/ARCHITECTURE.md、docs/ROADMAP.md 及指定 issue。現在是規劃階段，未取得實作任務勿自動建立 app。
- 以繁體中文記錄產品決策、驗收與 PR 摘要；程式碼及技術識別可英文。
- 先確認 issue 驗收標準，採單一功能 branch/PR。不要無關重構或修改未授權設定；不得更改 repository visibility/授權。
- 所有預覽、掃描、移動、復原測試只用自建 fixture／臨時目錄，不接觸使用者真實 Downloads、NAS、Home 或敏感文件。
- 所有寫檔從嚴格範圍與版本化 plan 經 backend 驗證。禁止永久刪除、覆寫、任意 shell 或讓 Agent 直接操控檔案。設計在 collision/permission change/symlink/race/crash 時安全停止與恢復。
- 尊重本地優先、不架設服務、日常不依賴 LLM。未同意不傳檔案內容、索引、路徑或遙測至第三方。
- 不照搬其他產品介面、程式或專有素材。可參考自身既有 File Organizer Skill 的流程與安全設計。
- 不假設 Quick Look、Tauri、Codex CLI 等 API 支援能力：實作前查官方文件，以 spike 驗證；受限時明確揭露。
- PR 必須列變更、測試命令/結果、未驗證平台、風險及手動驗收步驟。未驗證不可宣稱通過。優先 macOS M系列，維持 Windows 相容策略。
