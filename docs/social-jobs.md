# 西澳社群職缺每日作業

每天用 Muse 搜尋西澳公開貼文，保留不集簽的工作。由主管逐筆核對貼文、公司與工作地，排除已徵滿、過期、公司無法核實或缺原文連結的職缺。短期或單次工作若開工日已過也要排除。不得將 Muse 的集簽說法當成查核結果。搜尋與主管查核在匯入前完成，匯入程式離線運作，不會自行排程或呼叫外部服務。

## 兩份 UTF-8 JSON

每次匯入會取代整份清單。請帶入仍有效且核准的舊職缺。沿用舊資料時，請在個別 posts 項目填原始 capturedAt，在對應決策填原始 verifiedAt，未填時才會使用批次日期。兩份檔案須來自同一批次，使用相同且唯一的 id，切勿跨批次套用其他職缺的決策。原始資料與含個資的查核檔放在網站目錄外。

- [Muse 範例](../scripts/fixtures/social/muse.json) 的 capturedAt 是含時區的擷取時間。posts 每筆含 id（英數、底線、連字號）、employer、town、postcode（西澳四碼，未知的城鎮或郵遞區號填空字串）、industry、platform（Facebook、Instagram、Threads）、postUrl（原文 HTTPS 永久連結，移除追蹤參數）、postedAt（西澳日期 YYYY-MM-DD）、text。text 必須使用已遮蔽的原文，保留換行。逐字節錄加 excerpt=true，Facebook 僅擷取到公開頁開頭時保留原有刪節號，禁止自行補文。只有摘要時不得刊登。可加 expiresAt（最後有效日）、hourly（澳幣時薪數字，不含退休金）。同雇主同文只留第一筆，優先排入主管指定的連結。
- [主管範例](../scripts/fixtures/social/verification.json) 的 verifiedAt 為西澳查核日期。decisions 以 id 為鍵，每筆 decision 填 publish 或 exclude，只有 publish 且附 verification 查核說明才刊登。分開匯入兩份 JSON 時，publish 決策須附上主管核對過的 employer 與 postUrl，任一欄缺漏或與 Muse 不符即停止匯入。合併查核檔可使用 posts 中的同名欄位。先人工遮蔽人名、私人帳號及聯絡方式，private 可列出需再遮蔽的字串陣列。程式另掃描電話、電子郵件與 @帳號。發布前檢查公開 JSON 及兩頁，確認無殘留個資。
- category 填 regional（確認屬農牧初級加工等適用地區清單的指定工作）、tourism（指定觀光餐旅）、not（明確不可集簽）。未填視為待確認。依 assets/postcodes.js 核對 417 工作地，未知地點列為可能，明確不可集簽優先。
- 僅確認適用成人臨時工起薪時填 award。horticulture 對照包裝場指南 Level 1，wine 僅對照採收釀酒葡萄或修剪葡萄藤 Grade 1。肉品與酒窖職務沒有對應數值時留空。

## 直接匯入 Muse Markdown

Muse 檔第一行以 `# Muse run YYYY-MM-DD HH:MM AWST` 開頭，每家以行首編號、空格、雇主名稱與 `|` 開始。其後可有多行縮排說明，需包含刊登日期與原文網址。查核 id 對應編號，同家多筆可加小寫英文字母，例如 1b。重貼若僅列 `.../貼文編號/`，同段須有相同網址前綴的完整連結，主管須另行查證並填入完整重貼網址。

主管查核 Markdown（.md）須有且只有一個標記為 json 的圍欄程式碼區塊，內容為合併上述兩份 JSON 的單一物件，含 capturedAt、posts、verifiedAt、decisions。也可直接傳入合併後的 JSON。posts 放核准的貼文與已遮蔽原文，exclude 不需要附原文。程式會比對 Muse 批次時間、雇主、日期及連結。Muse 摘要與自由書寫的主管報告都不會自動轉成公開文字或決策。

本次依 verification-2027-01-02.md 的決策與 verify/originals.txt 的原文整理出 verified-posts-2027-01-02.md。Facebook 日期依 Muse，Threads 只取首份全文，Instagram 只取圖說。從儲存庫根目錄執行下列指令。

```sh
python3 scripts/ingest_social_jobs.py /workspace/social-jobs/muse-2027-01-02.md /workspace/social-jobs/verified-posts-2027-01-02.md --as-of 2027-01-02
```

## JSON 重建

以下兩份範例可離線重現相同內容。兩種匯入方式都要接著重建 SEO、搜尋並執行測試。

```sh
python3 scripts/ingest_social_jobs.py scripts/fixtures/social/muse.json scripts/fixtures/social/verification.json --as-of 2027-01-02
python3 scripts/build_seo.py --modified 2027-01-02
python3 scripts/build_search.py
python3 scripts/test_social_jobs.py
```

每日執行請替換兩個輸入路徑、移除 --as-of（預設西澳當日），並更新 --modified 日期。匯入會寫入 data/social-jobs/posts.json、jobs.html 及 wa-live.html。發文第 60 天仍有效，超過 60 天或超過 expiresAt 就移除。既有雇主職缺建置步驟也會在發布目錄重新檢查期限。
