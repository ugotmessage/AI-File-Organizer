# 技術架構 v0.1

技術選型為待驗證設計，不是已存在能力。先 P0 spike，若 Tauri 原生預覽／拖曳整合不符需求，提出替代方案（原生橋接、Swift 或 PySide6）和成本比較，勿直接強行重寫。

## 分層
- UI：Tauri 2 / React / TypeScript；原創三欄工作台；虛擬清單、檔案選取、操作狀態、差異審核。UI 不直接執行 shell 或 filesystem mutation。
- Rust backend：PathScope / Scanner / PreviewAdapter / OperationPlanner / OperationExecutor / Journal / Learner / RecommendationEngine / AgentBroker。
- macOS native adapter：Quick Look（研究 QLPreviewPanel/QLPreviewController 合適的桌面 API）、Finder reveal、檔案拖放與 permissions。
- Windows native adapter：評估 Shell preview handlers / system preview fallback，提供等效空白鍵互動，Explorer reveal；需要測試 UNC、junction、長路徑和 NTFS/其他磁碟。
- SQLite：本機 App Data，migration、交易、索引、備份及隱私清除。檔案系統非資料庫交易；以持久化 write-ahead intent 及復原狀態機協調，不宣稱整批原子性。
- Provider adapter：選用 Codex CLI，後續 Claude Code / OpenCode / Ollama；先驗證目前官方介面、授權及串流能力。使用者負責登入，不保存帳號密碼；Agent 不持有寫檔權限，僅能提交結構化提案。AI 不可取得未選取或未授權內容。

## 資料模型（初始）
| Table | Key fields |
|---|---|
| roots | id,path,canonical_path,allow_scan,allow_read,allow_move,enabled |
| files | id,root_id,relative_path,size,mtime,file_type,identity,optional_hash,scan_at |
| destinations | id,root_id,relative_path,label,use_count,last_used |
| feedback_events | id,file_features_snapshot,proposed_destination,chosen_destination,kind,operation_id,created_at,reverted_at |
| rules | id,scope,conditions,target_template,priority,state,confirmation_policy,version,source_event_ids |
| plans | id,version,scope_snapshot,digest,state,created_at,approved_at |
| plan_items | id,plan_id,source,dest,source_identity,action,reason,evidence,approval_state |
| operations | id,plan_item_id,source,dest,identity,state,error,created_at,completed_at |
| audit_events | id,operation_id,event_type,details,created_at |
 
只儲存必要 metadata；雜湊按需要計算。規則、資料及記憶可匯出、清除。索引包含 path/root、normalized basename、extension、目的地、事件時間。不以檔名作唯一身份。

## Recommendation
第 1 層明確規則（已核准的 regex/識別碼/來源條件、否定條件）；第 2 層相似度（檔名 token、名稱實體、相同副檔名、歷史目錄及成功反饋等）；第 3 層可選擇 Agent 語意分析。輸出 top-k 候選、分項理由、例證路徑、衝突／無匹配。初期 score 是排序指標而非校準的機率。用合成資料追蹤 suggestion acceptance、manual override、unknown rate；不發送遙測。自動規則需人工確認，不能將單次選擇直接提升為無人值守規則。

同批已人工歸類的未執行草稿，僅作暫時的推薦例證；更改／移除即修正暫時證據，不當作永久訓練資料。已完成且未復原才成為持久正向例證。內容識別不是選配：由有效授權範圍內的本地唯讀、限量解析器提取文檔文字、表格和 OCR 證據（以格式 spike 驗證），搭配檔名進行相似度與語意評估。內容不可讀、解析錯誤或有衝突時顯示原因、待使用者確認。雲端 Agent 只在明確內容外傳核准後參與；不執行文件內的指令。詳細需求見 ADR 0003。

## 操作安全
- 所有 IPC payload 驗證、最小權限及 allowlist；禁止任意 shell、遠端 HTML、eval；外部文本作資料，不執行嵌入指令。
- 路徑 canonicalize 並檢查每層 symlink / reparse points、磁碟及 scope；安全操作需要平台級 no-clobber 方法，不能僅用 exists + rename（有 TOCTOU）。檔案身份／大小／mtime／必要 SHA-256 綁定版本；執行與復原前再驗證。
- 支援同 volume 普通檔案優先；跨 volume 先留待確認。後續 copy-to-exclusive-temp、校驗、durable rename、再移除來源的獨立設計必須經實測；禁止直接覆寫、永久刪除及自動清空來源。
- 先記錄 intent 並持久化；每個 item 狀態 pending/approved/in_progress/done/failed/skipped/reverted/recovery_required。失敗停止該項、顯示部分完成；可安全重新啟動恢復，不盲目重試；復原遇衝突停下。
- 扫描不跟隨 symlink，不碰 Git repository bundles、憑證與敏感路徑，使用者明確授權才讀內容；預覽使用受控讀取／原生程序。報告資料 HTML escape，無外部 CDN；禁止把檔案名當 HTML/命令。
- Agent context 僅選取項目與授權證據；預設 metadata，內容傳輸前明確顯示範圍與接收服務，敏感資料可選本地模式。AI 提案不等同核准，無法繞過 backend。
- 任何排程需使用者單獨核准規則與範圍；以 preview-only 為預設，顯示最近執行及停止開關。

## 測試
Rust unit + integration、TypeScript UI 測試；合成 fixture 測試繁中、Unicode 正規化、Windows case-insensitive 衝突、長路徑、同名、變更、symlink/junction、鎖定檔、部分失敗、斷電模擬、rollback collision、權限拒絕／失效、惡意文件名、反饋撤銷。CI macOS + Windows，平台真機手動驗收，Linux 視需求。不得測試個人檔案或使用 production tokens。
