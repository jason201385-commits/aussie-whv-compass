# 澳打指南針 — 現況行為契約（SPEC）

> 版本 2.0｜最後更新 2027-01-02｜本文件只寫「現在的行為是什麼、怎麼驗證」。
> 待辦與狀態在 `ROADMAP.md`，為什麼與證據在 `DECISIONS.md`，原則與架構在 `SDD.md`，
> 閱讀路線在 `README.md`。改動任何功能行為時，必須在同一個 commit 更新本文件對應列並更新標頭日期。

## 0. 執行者邊界（先讀這段）

- 遵守 SDD §1.1 不可協商原則；違反任一條的 PR 不收。
- **只有站長本人**能做的事（agent 不得代辦，規格上視為人工前置條件）：
  註冊任何帳號、輸入身分證件／銀行帳戶／密碼／OTP、金流設定、發布社群貼文。
- Cloudflare Worker／D1／Turnstile／Email Sending 的帳號啟用、方案或付款、網域驗證、
  secret 輸入與正式資源建立同樣屬人工前置；agent 只能在 repo 內準備程式、migration、
  設定範本與本機測試，不得把憑證寫入檔案、log 或 commit。
- Agent 可以做：讀寫此 repo、commit、push（站長已授權此 repo 的部署流程）、
  跑驗收腳本、開 draft 內容。對外部服務的任何寫入操作都要先問站長。
- 受管制服務界線：站長目前不是澳洲註冊移民代理或澳洲執業律師；不論是否收費，都不得提供
  個人簽證選項建議、準備或代填簽證申請、代表申請人處理簽證事項。
- 內容修改必須維持語言一致的來源標註格式：根層繁中頁使用
  `<span class="updated-tag">YYYY-MM 查核</span>` 與
  `<p class="fact-meta">來源：<a ...>名稱</a>｜YYYY-MM-DD 查核</p>`；`lang/en/**`
  使用等義的 `Sources checked YYYY-MM` 與 `Source: ... | checked YYYY-MM-DD`。

## 1. 現況基線（＝驗收基線）

### 1.1 頁面清單（根層 51 頁＋404）

| 檔案 | 旅程階段 | 內容 | 問題入口 | 證據卡 |
|---|---|---|---|---|
| `index.html` | 入口 | 安全列（5 個直達連結）、緊湊 hero（問句 h1）、釐清器（4 階段 × 護照 radiogroup × 需求 → 21 個出口；462 摘要卡）、6 題找職類、搜尋（8 個錨點 chip、查詢改寫）、站內查找與選用 Cloudflare AI、六張入口卡（新手路線、新聞、西澳即時報、社團目錄、工具箱、續讀／收藏）、社團目錄、遊戲區、頁尾承諾一行 | — | — |
| `forum.html` | 全階段 | 澳打論壇，連至 GitHub Discussions 現有分類與歡迎文，列出社群守則 | — | — |
| `starter-route.html` | 全階段 | 新手路線，分四階段勾選並保留本機進度，停用 JavaScript 仍可閱讀 | — | — |
| `why.html` | 還在考慮 | 自我釐清快思測驗＋慢想工作表 | 有 | — |
| `visa.html` | 還在考慮 | 簽證與集簽＋郵遞區號初篩 | 有 | 有 |
| `prep.html` | 決定要去 | 行前準備與落地 SOP＋互動清單＋行前海報 | 有 | — |
| `cost.html` | 還在考慮 | 物價薪水稅務、換匯與匯款（`#exchange`）、採買、買車＋存錢試算器 | 有 | 有 |
| `simulator.html` | 遊戲區 | 抵澳 30 天模擬器 | — | — |
| `housing.html` | 已在澳洲 | 住宿與租屋＋合法混合搜尋 | 有 | 有 |
| `work.html` | 已在澳洲 | 找工作、查核、證照、採收月曆、四季職類、職災 | 有 | 有 |
| `visa-days.html` | 集簽工具 | 417／462 天數估算、證據清單與本機匯出 | — | — |
| `rules-2027.html` | 簽證 | 2026–2027 登記、邀請與過渡時間軸 | — | — |
| `official-links.html` | 全階段 | 政府及急難求助入口 | — | — |
| `jobs.html` | 求職 | 免費瀏覽澳洲職缺 | — | — |
| `map.html` | 已在澳洲（工具頁，不進全站 nav） | 集簽透明地圖（Leaflet + OSM 地理州界）＋公開求職篩選導流；不含雇主名單 | — | — |
| `scam.html` | 已在澳洲 | 防詐騙 16 手法（含私下換匯）、三道防線、救濟包＋測驗 | 有 | 有 |
| `english.html` | 決定要去 | 英文資源與策略 | 有 | — |
| `health.html` | 決定要去 | 保險就醫心理安全 | 有 | 有 |
| `leave.html` | 回程與延續 | 報稅退休金離澳＋DASP 粗估＋離澳收尾清單 | 有 | 有 |
| `free.html` | 回程與延續／初登澳（工具頁） | 離澳免費二手版；GitHub 公開 Issue＋審核標籤、同城篩選、刊登草稿 | 有 | — |
| `market.html` | 回程與延續／初登澳 | 離澳出清 × 初登澳補給：交換草稿產生器與平台入口 | 有 | 有 |
| `communities.html` | 落地後找人 | 各地社團目錄：地區 × 需求的公開入口；不進全站 nav（同工具頁規則） | 有 | 有 |
| `bunbury.html` | 落地生活 | Bunbury 在地租屋與二手車 | — | — |
| `faq.html` | 全階段 | 台灣人澳洲打工度假新手常見問題 FAQ | — | — |
| `harvest-calendar.html` | 找工作 | 澳洲採收月曆 | — | — |
| `job-guide-au-pair.html` | 找工作 | 住家保母與農場換宿 Au Pair / WWOOF | — | — |
| `job-guide-barista.html` | 找工作 | 咖啡師 Barista | — | — |
| `job-guide-care.html` | 找工作 | 長照與身障支持 Aged Care / Disability Support | — | — |
| `job-guide-cleaning.html` | 找工作 | 商業與居家清潔 Cleaner | — | — |
| `job-guide-construction.html` | 找工作 | 工地雜工 Construction Labourer | — | — |
| `job-guide-delivery.html` | 找工作 | 搬家與送貨 Removalist / Delivery Driver | — | — |
| `job-guide-fifo-camp.html` | 找工作 | 礦區營地餐旅 FIFO Camp Hospitality | — | — |
| `job-guide-front-of-house.html` | 找工作 | 餐廳外場與吧台 Front of House / Bar Staff | — | — |
| `job-guide-housekeeping.html` | 找工作 | 飯店房務 Housekeeping / Room Attendant | — | — |
| `job-guide-kitchen.html` | 找工作 | 廚房助手與廚師 Kitchen Hand / Cook / Chef | — | — |
| `job-guide-meat-works.html` | 找工作 | 肉廠 Meat Works / Abattoir | — | — |
| `job-guide-packing-shed.html` | 找工作 | 果蔬包裝廠 Packing Shed | — | — |
| `job-guide-picking.html` | 找工作 | 採果與農場 Picking, Pruning &amp; Thinning | — | — |
| `job-guide-retail.html` | 找工作 | 零售門市 Retail Assistant | — | — |
| `job-guide-seafood.html` | 找工作 | 海鮮、漁業與珍珠場 Seafood, Fishing &amp; Pearling | — | — |
| `job-guide-tourism.html` | 找工作 | 旅遊業 Tourism / Tour Guide | — | — |
| `job-guide-vineyard.html` | 找工作 | 葡萄園與釀酒季 Vineyard / Vintage | — | — |
| `job-guide-warehouse.html` | 找工作 | 倉庫與工廠 Warehouse / Factory Hand | — | — |
| `job-guides.html` | 找工作 | 澳打常見工作圖鑑 | — | — |
| `processor-directory.html` | 找工作 | 澳洲肉廠／加工廠名錄 | — | — |
| `resume-builder.html` | 找工作 | 英文履歷與求職信產生器 | — | — |
| `kangaroo.html` | 西澳生活 | 袋鼠觀察網格、DBCA 景點與自駕安全 | — | 有 |
| `wa-live.html` | 西澳生活 | 417 職缺、學生簽證、政策與民意、九城天氣、活動及景點。由首頁入口卡進入，不進全站 nav | — | — |
| `sunset.html` | 西澳生活 | 海邊看夕陽，13 個景點、珀斯時間日落試算、地圖與安全提醒，由首頁和西澳即時報進入 | — | — |
| `news.html` | 全階段 | 四張人工核對的近期重要提醒、官方快查、近 90 天／今天／本週／本月的自動新聞；來源與生效日期分列、每則回鏈來源；不進全站 nav | — | — |
| `pr.html` | 已在澳洲 | PR 路徑總覽 | 有 | 有 |
| `about.html` | 回程與延續（旅程第 12 站） | 關於、資料分層、回報、私人需求單、自願找路測試、共編、合作治理、贊助、授權、免責 | — | — |
| `404.html` | 復原 | noindex；保留導覽與四階段旅程復原入口 | — | — |

- 旅程順序（`main.js` `JOURNEY_ORDER`，12 站，單一來源）：why → cost → visa（還在考慮）→ prep → health → english（決定要去）→
  housing → work → scam → pr（已在澳洲）→ leave → about（回程與延續）；`index`、`simulator`、`market` 不在線性順序內。
  上表「旅程階段」欄以此為準。
- 每頁：toc（長頁為「完整內容與參考資料」）、來源標註、頁尾免責、回饋列。
- 導覽：根層內容頁 `.nav-links` 統一 13 連結（why→free→visa→about）。`simulator.html`、`market.html`、`communities.html`、`map.html`、`jobs.html`、`starter-route.html`、`forum.html`、`sunset.html`、`wa-live.html`、`kangaroo.html`、`visa-days.html`、`rules-2027.html`、`official-links.html` 與 `news.html` 是工具／動態資訊頁，不進全站 nav、頁內不標 `aria-current`（`news.html` 從首頁入口卡與搜尋進入，`check.ps1` 強制）。
- 內容基準日 2026-08-28／29；換匯段落 2026-09-01 查核。

手機導覽加固（P1-30）：站名與 AI 入口在第一列，語言與搜尋在第二列；主題仍維持單列橫向捲動。JavaScript 增強提供 44px 左右按鈕、首尾停用與依剩餘內容切換的邊緣遮罩，當前頁置中；桌機隱藏按鈕，無 JavaScript 保留原始主題連結。瀏覽器回放檢查站名完整、無全頁水平溢位、按鈕與 Tab 可到最後一個主題。

### 1.2 互動工具契約

生活需求與重要提醒（P1-31）：首頁「生活卡關」提供十個直接深連結，涵蓋工資／薪資單、急搬、群傳政策、無車通勤、租屋 bills、車況、等待下簽、報稅、換匯與獨旅求助。新指南先列核對步驟與既有工具，不提供個案判定；住宿短住晚數加入 1 晚，使用者需核對目的地當地入住日。新聞頁上方的四張人工卡片包含適用地區、來源日期、啟用／開始／生效日期、官方原文、查核日與下一步；沒有可見來源日期時不猜填。卡片不依賴 API，不會自動重驗，並明示不代表即時緊急事故；官方快查另有 417／462 現行規則入口。下方 P1-29 自動 feed 仍保持獨立來源狀態與失敗降級。私人 LINE 匯出只用來發現需求，不發布逐字稿、可識別個案或群友資料；目前研究只涵蓋已取得的一個 Perth 群組，不能宣稱讀到所有澳洲群。

站內搜尋與 Cloudflare AI（P1-32）：一般查找始終先在本機完成。`assistMode: "local"` 為尚未驗收遠端時的公開設定；只有明確 `cloudflare` 且 API origin／site key 完整，才提供未命中後的獨立 AI 動作。未指定、舊 `remote`、未知模式或遠端設定缺漏都只保留本機，不回到任何舊供應商。後端唯一原生 binding、專用路由與正式切換見 `worker/README.md`。

P1-29 時間範圍：前台無合法 URL 選項時預設「近 90 天」，API 缺少 window 時仍維持 day；recent 從 Perth 當日零時往前 89 日，包含今日共 90 日。本機管理端首次匯入與 Cloudflare 自然 Cron 執行分別記錄；feed 最多解析前 40 項，相關候選最多核對 8 項，不能宣稱遍覽所有官方消息。

搜尋互動加固（P1-30）：索引載入失敗或 10 秒逾時可在同頁重試並清理失敗 script／計時器；各入口共用 pending 與錯誤狀態。開啟立即聚焦輸入，載入完成不搶焦點；關閉後舊回應失效並返回來源，來源已移除、停用或 CSS 隱藏時返回 header 搜尋。中文 IME 組字期間不提交、不因 Escape 或斜線快捷鍵誤觸；正常狀態的重試鈕不顯示。

「驗證指標」指向 `scripts/check.ps1` 的區塊註解、獨立測試檔或人工步驟；列「人工」者尚無自動化。

| 工具 | 位置 | 輸入 | 邏輯與隱私邊界 | 輸出 | 驗證指標 |
|---|---|---|---|---|---|
| 集簽天數計算器 | `visa-days.html` | 目標、起訖日、全職等值或實際出勤、證據勾選 | 重疊日依最少相異日計算，僅以 localStorage 留存 | 分段與合計、倒數、純文字匯出 | `scripts/test_visa_days.mjs` |
| 集簽郵遞區號初篩 | `visa.html` `#postcode-tool`；`lang/en/visa/`（417-only） | 4 碼郵遞區號（字串，保留前導零）＋類型（plant/tourism/bushfire/disaster）＋6 個熱門點 chips | 州判定（NT 0800-0999、ACT 2600-2618∪2900-2920、Norfolk 2899…）→ 對應表查 `ALL` 或範圍；tourism＝三表聯集；跨州碼全清單兜底掃描；不寫 storage | 417（2026-08-29）與繁中 462（2027-01-02）分表比對結果＋類型日期條件＋適用限制＋官方頁；不得表述為個人簽證資格判定 | `scripts/test_tools.mjs`（check.ps1 執行；7 案例）；check.ps1「完整英文簽證頁」鎖 417 邊界 |
| 存錢試算器 | `cost.html`／`lang/en/cost/` `#save-calc` | 時薪滑桿 20–60（預設 33.05）、工時 0–50（38）、每週住宿與其他支出 number input 0–2000、有收入週與支出週滑桿 1–52（預設 46／52） | weeklyGross=r×h；annualGross=weeklyGross×incomeWeeks；annualTax 依 2026–27 WHM 15／30／37／45% 級距；afterTaxWeek=(annualGross−annualTax)÷incomeWeeks；year=(annualGross−annualTax)−weeklyExpenses×expenseWeeks；super=weeklyGross×0.12（OTE 粗估）；最近結果存 `whv-save-calc-v2`，讀取時相容 v1 | 六格數據＋稅／super 邊界；繁中台幣示意（係數 22.8 在 tools.js）、英文顯示可覆蓋幾個支出週；四級壓力警語 | `scripts/test_tools.mjs`（check.ps1 執行；預設基準、可調週數與 0 工時）；check.ps1「完整英文生活成本頁」 |
| 行前互動清單 | `prep.html` `#prep-checklist`；`lang/en/prep/`（獨立 key） | 21 項勾選（3 組，JS 產生） | `whv-prep-check-v1`／`whv-prep-check-en-v1`、進度條、100% 文案、清空需 confirm | 進度 x/21 | check.ps1 頁面基線；「完整英文行前頁」 |
| 我的行前海報 | `prep.html` | 工作表答案＋清單進度＋試算結果（皆 localStorage） | Canvas A4 直式 PNG 本機生成；下載／長按儲存備援；空資料引導 | PNG | 桌機／390px E2E 通過；iPhone Safari／Android Chrome 實機為人工 gate（P1-2） |
| 抵澳 30 天模擬器 | `simulator.html` `#simulator-profile-form`＋`#simulator-stage` | 抵達月份／落腳地／交通 3 個固定 select＋5 組固定單選；10 個固定事件各 3 個白名單選項 | 月份、落腳地與交通只改變情境文案，不輸出 vacancy、城市排名或成功預測；資源與關卡只寫 `sessionStorage` `whv-simulator-progress-v1`（envelope v2，嚴格驗證；v1 依事件對照遷移）；不用 localStorage、fetch、自由文字；delta 可重播且恢復不重複套用；緊急就醫事件選項前顯示 `tel:000`；重開需確認；分數不得描述為成功率、適合度、診斷或簽證判定 | 情境化角色快照＋落地手續／住宿／找工等待與通勤／詐騙／薪資／非緊急與緊急就醫／預算／生活支持取捨＋官方出口＋第 30 天行動地圖；no-JS 只顯示靜態入口 | `scripts/test_simulator.mjs`（6 案例）＋ check.ps1「模擬器」區塊 |
| 住宿合法混合搜尋 | `housing.html`／`lang/en/housing/` `#housing-search-tool` | 先選短住／Share House／整租／農區，再輸入地址或地區；入住日、1／7／14／28 晚、1–4 人；8 個城市 chips | 依類型把 1–2 個入口置頂、其餘折疊（入口適配度，非價格排名）；預設不呼叫 API；完整地址只取 suburb／州／郵遞區號；公開開關 `accommodationSearchEnabled` 為 true 時才以 `credentials:omit`、`no-referrer` 呼叫 Worker；後端只查有 `displayAuthorization` 的 provider、限流、4 秒 timeout、欄位／網域白名單、不寫 D1／不記錄搜尋內容；失敗保留原始入口；不寫 storage | 情境摘要＋風險提醒＋降級方案；五個原始入口（Hostelworld、Booking.com、Flatmates、realestate.com.au、Domain）；已授權結果按平台分組並揭露關係，不合併排名 | `scripts/test_housing_search.mjs`（check.ps1 執行）；`worker/test/accommodation.test.ts`；check.ps1「住宿搜尋轉接器」；現況公開開關 false、production provider 空 |
| 離澳收尾清單 | `leave.html` `#leave-checklist-tool` | 9 項零打字勾選（無 JS 可閱讀） | `whv-leave-check-v1`、進度條、清空需 confirm；100% 顯示非強迫感謝銜接 | 進度 x/9 | check.ps1 頁面基線 |
| 防詐測驗 | `scam.html` `#scam-quiz`；`lang/en/scam/` | 8 情境 ×（接受／快跑） | 正解以 `tools.js` 資料的 `run` 旗標為準（目前第 2、5 題為接受）；逐題回饋含紅旗解說；不寫 storage | 計分＋三級稱號（≥7／≥5／其餘） | check.ps1「完整英文防詐頁」 |
| DASP 扣繳粗估 | `leave.html` `#dasp-calc` | 估計總額＋tax-free component＋4 個總額 chips | taxFree=clamp(input,0,total)；taxable=total−taxFree；withholding=taxable×0.65；payment=total−withholding | 估算金額＋component／個案限制警語；不得表述為實際可領款 | 人工（§4） |
| 自我釐清雙模式 | `why.html` `#quick-quiz`＋`#worksheet` | 快思 8 題 × 5 點；慢想 8 題 textarea＋價值／取捨 chips | 快思分四面向各 2 題、不合計總適合度、白名單存 `whv-why-quick-v1`；慢想 600ms 防抖存 `whv-worksheet-v1`，相容舊答案與海報 | 快思分面＋最低面向下一步；慢想匯出 .txt／列印／清空 | check.ps1「自我釐清」區塊 |
| 私人合作需求單 | `about.html` `#private-contact`＋`#contact-brief`＋`#contact-management` | 必填 Email、需求類型、目前卡點、希望結果與邊界確認；姓名／組織、時程、預算選填 | `api-config.js` 空值時不寫 localStorage、不上傳，只產生 Gmail／mailto／複製備援（所有參數 `encodeURIComponent`；clipboard 不可用時只選取預覽）；啟用後需 Turnstile、後端 `{ok:true}` 回執，管理 token 只經 fragment | 現況：Email／複製備援；程式已支援案件編號、sent／queued、查閱、更正、永久刪除 | `worker/test/contact.test.ts`、`security.test.ts`；check.ps1 about.html 需求類型禁招攬檢查；正式啟用屬 P0-4 |
| 自願找路測試（D+） | `about.html` | 固定題目，零打字 | 答案與 `performance.now()` 只留當頁記憶體；origin 留空時 `sendDplusMetric()` 回 `false` 不建 request；啟用後只送 7 個白名單 metricKey；開始鍵 HTML 預設 `hidden`，由 `main.js` 揭露 | 本機結果＋後端是否接受計數的區分 | check.ps1「D+」區塊；`worker/test/metrics.test.ts` |
| 離澳出清 × 初登澳補給草稿 | `market.html` `#market-tool` | 模式（賣出／徵求）、分類、物品、城市、狀況、價格、面交方式、備註、安全確認 | 只在當頁記憶體，不寫 storage、不呼叫 API；產生可複製刊登草稿；Facebook Marketplace／eBay 搜尋連結由分類關鍵字與城市組成；不代刊登、不支援受限物品（頁面 `#restricted-title` 列出） | 草稿文字＋複製＋兩個平台入口＋安全五件事 | check.ps1 對 `market.html` 的 nav／問題入口／證據卡斷言 |
| 集簽透明地圖 | `map.html` `#transparency-map`／`assets/map-transparency.js` | 圖層 select、州別 select 或地圖點選、郵遞區號 | Leaflet + OSM 地理州界著色（`assets/au-states.geojson`）；不寫 storage、不列雇主、不用 Google Maps | 417 州著色＋417 與 462 六表郵區初篩＋`#tm-detail`＋採收月份；鍵盤用 `#tm-state`；舊磚塊地圖為備用 | `scripts/test_job_router.mjs`（`#tm-leaflet-map`、八州 GeoJSON、禁 Google Maps／whvcompass） |
| 公開求職篩選導流 | `map.html` `#open-job-portals`／`assets/job-router.js` | 州別（NSW–ACT）、可選城市或 4 碼郵遞區號、產業預設（agriculture／hospitality／construction／other）、「想優先指定工作地區」核取方塊 | 純前端、不寫 storage、不 fetch、不列雇主；只組公開搜尋／權益 URL。政府 Harvest Trail 職缺服務已於 2024-06-30 結束，**不列入產生的求職入口**（靜態說明連就業部頁；私人 harvest-trail 網站不是官方）。職缺改走 Workforce Australia JobSearch 入口並提示建議關鍵字（不虛構其 query 參數）。Seek 僅在 `jobs?keywords=&where=` 透明搜尋網址可組時出現，並標「第三方、非本站職缺庫」。指定工作勾選只加內政部官方頁與簽證頁初篩，不宣稱職缺符合集簽 | 公開入口清單（政府／權益／第三方／本站 `work.html`＋`scam.html`）＋ aria-live 狀態；無 JS 時固定入口仍可見 | `scripts/test_job_router.mjs`；map.html 必須同時載入 `map-transparency.js` 與 `job-router.js` |
| 回饋列 | 全站（`main.js` 注入） | — | 分享→clipboard 複製網址；回報→`report.yml`；感謝→`thanks.yml`；自動帶入頁名 | — | check.ps1「感謝閉環」區塊 |
| 繼續上次閱讀 | 首頁 `#journey-resume` | 自動記錄最近開啟的白名單內容頁 | `whv-last-page-v1` 只存 `{path}`；固定頁名／階段 map；拒絕未知 path | 續讀連結＋清除；無資料時隱藏 | check.ps1 首頁入口文案 |
| 我的收藏 | 首頁 `#saved-pages`＋內容頁回饋列 | 單鍵收藏；首頁個別移除或確認後清空 | `whv-saved-pages-v1` 白名單 path 陣列；標題／階段由 `JOURNEY_PAGES` 產生 | 依收藏順序顯示；無收藏隱藏 | check.ps1 首頁入口文案 |
| 安全列（P0-8） | 首頁 `<nav id="support-hub" class="safety-bar">`（header 之後、hero 之前，常駐不收合） | 5 個零打字直達連結，前綴「很急？」 | 只連既有內容錨點，依序：受傷 → `health.html#emergency`；剛匯款 → `scam.html#help`；被威脅或扣證件 → `scam.html#help`；簽證到期 → `visa.html#apply`；今晚沒地方住 → `housing.html#housing-search-tool`；任何狀態一鍵可達、鍵盤可操作；`assist.ts` 目錄與各面板「急事先走安全出口」都連到 `#support-hub`；完整說明留在各目的頁 | 先做降低傷害的第一步，不複製可能過時的電話或政策數字 | check.ps1「P0-8 安全列」區塊（恰好 5 個 `<a>`、順序、無 `<details>`）；`scripts/clarifier-contract.mjs` 靜態契約；常駐高度量測值見 DECISIONS D-2026-09-03-02 |
| 首頁釐清器（P0-7／P0-8／P0-10） | 首頁 `#clarifier`：`nav#journey-map`（4 階段 chips，緊接 hero）→ 信任列一句 → 4 個 `.clarifier-panel`（`#considering`、`#committed`、`#in-australia`、`#next-step`；h2 以階段 chip 文案開頭）→ 護照 radiogroup（前兩個面板）→ 需求 chips → `.clarifier-exit` | 階段 chips 4（台灣預設：還在考慮／決定要去／已在澳洲／回程或留下；462 版：還在糾結／決定要去（等抽籤也算）／已經到澳／回程或留下）；護照 `role="radiogroup"` 三顆 `role="radio"`（台灣 417／中國大陸 462／其他；只在前兩個面板，JS 才顯示，無 JS 顯示一句靜態連結；方向鍵換選項、空白鍵選取、`aria-checked` 同步）；需求 chips 6／8／10／6（8 字口語版，含「看公開討論」「全部看」） | hash 驅動、零儲存：`#<stage>` 只顯示該面板並把焦點移到標題；`#exit-*` 只顯示該出口；`#<stage>-exits` 顯示該面板全部出口；`aria-current="step"`／`aria-checked` 只在執行期；選 462 後以 `data-passport` 換字（階段 chips 4＋需求 chips 30＋出口標題 21 = 55 個 `data-label-462`，全部繁體字）、改寫 `data-href-462` 連結並顯示 462 摘要卡（HTML 初始不帶 `hidden`，JS 只在非 462 時加 `hidden`），切回 417 還原；不寫 storage、不 fetch；無 JS 時 4 面板、21 個出口與摘要卡全部可見、chips 皆為錨點；每個面板附「急事先走安全出口」 | 21 個出口（3／6／8／4）：12 張回收的問題卡（保留 `problem-category`／`card-action`）＋9 個一句話精簡出口，各附深連結與「看公開討論」（P1-21 前連 `#communities`）及固定安全句「不配對、不代聊。這裡只放公開入口；找房找工請走平台搜尋，不要先傳護照或匯款。」；出口 3、11、12 與 462 摘要卡附 passport.md §10 短版邊界句；462 摘要卡（considering／committed 各一張）：標題、四行、一句、按鈕 `lang/en/visa/#choose`、次要官方連結、來源列 | check.ps1「首頁首屏」「首頁釐清器」「P0-10 護照 radiogroup」「P0-10 462 摘要卡」「P0-10 換字契約」「P0-8 收尾」區塊；`scripts/clarifier-contract.mjs`（靜態契約＋node:vm 行為契約，check.ps1 執行）；瀏覽器量測值見 DECISIONS D-2026-09-03-02 |
| 6 題找職類 | 首頁 `#job-quiz`（由 `#job-quiz` hash 開啟；靜態六大類清單無 JS 可用） | 6 題各 3 個 chips：工作地點、體力、英文口說、互動程度、證照意願、偏遠意願 | 純前端計分到六大職類（採收與農場／餐飲與服務／清潔與房務／工廠倉儲與物流／零售與門市／辦公與專業）；答案不保存 | 職類結果＋`work.html` 錨點連結 | check.ps1 首頁區塊；vm 煙霧測試 78 斷言（暫存區，未入 repo） |
| 各地社團目錄（首頁快覽） | 首頁 `#communities` | 地點搜尋框（60 字）、平台 select（全部／LINE／Reddit）、9 格州別地圖鈕、清除 | `main.js` 只在當頁過濾 `data-community-*` 條目；Facebook／Reddit 平台搜尋 href 由輸入或州名 `encodeURIComponent` 組成；不寫 storage、不 fetch；9 個公開入口（1 LINE＋8 Reddit）皆登錄 `third-party-register.json` | 過濾後清單＋狀態文字＋空結果提示＋兩個平台搜尋鈕 | check.ps1「商業合作與第三方入口」區塊（LINE 邀請連結全站只在首頁）；篩選邏輯無自動測試（人工） |
| 各地社團目錄（完整頁，P1-21） | `communities.html`；入口為首頁入口卡與 21 個釐清器出口的「看公開討論」（帶 `?need=`） | 8 州＋全部地區 chips × 12 需求 chips；`?region=&need=` 可直接預套 | `community-directory.json` 是單一事實來源，HTML 是手寫鏡像，`check.ps1` 比對 id／entryType／到期日／入口網址；風險分級決定入口型態——`high-risk-intermediary`（找工作、租屋、集簽情報）永遠只有平台搜尋或說明卡，不得直連；`main.js` 只讀 `URLSearchParams`，不寫 storage、不改網址、不 fetch；平台搜尋依所選地區改寫查詢字串並顯示給使用者看 | 卡片含平台／入口型態／風險等級標籤、風險提示、邊界句、查核日與到期日；空結果提示 | check.ps1「社團目錄（P1-21）」區塊 7 項；到期的直連若仍出現 `entryUrl` 即 FAIL |
| 自動核對新聞（P1-29） | `news.html`＋`assets/news.js`；`GET /api/news` | 近 90 天／今天／本週／本月、固定主題 chips；URL query 只接受 `window=recent|day|week|month` 與白名單 topic；同一則消息可屬多個固定主題 | Worker 每 6 小時讀固定官方 feed；項目需同時通過官方來源白名單、HTTPS 原文同網域、日期合理、原文 HTML 可取、標題相符度至少 0.6 才寫 D1 公開表；不儲存未核對全文、不用 AI 摘要或自由分類；下載的 12 秒總期限同時包含 headers 與 bounded body；來源失敗保留狀態且不把空結果說成無新聞；前端只用 `textContent`／DOM API，`credentials:omit`、`no-referrer`、不寫 storage；`/robots.txt` 只開放此公開 read-only endpoint，其他 API 禁止爬取 | 每則最多 5 個固定關鍵字、一句 feed 摘要、官方原文、發布時間、核對時間；來源最近同步狀態；最多 40 則 | `worker/test/news.test.ts` 8 案例＋`scripts/test_news_ui.mjs`；check.ps1「自動核對新聞（P1-29）」；尚未部署時不得宣稱已自動更新 |
| 站內搜尋與 Cloudflare AI（C-4／P1-32） | 首頁 `#assist` 與其他根層頁面 `#assist-dialog` 共用邏輯；`assistEnabled` 控制入口，`lang/` 不載入此功能 | 本機 2–200 字；AI 4–200 字與 Turnstile | 一般送出只比對公開索引，不載入驗證、不送出問題；可信主題／答案最多選 3 個入口。未命中且 Cloudflare 模式有效時，另選 AI 動作才揭露資料接收者與載入驗證，再次確認後 POST `/api/assist/cloudflare`，body 只有 `{question, turnstileToken}`，`credentials: omit`、`no-referrer`。安全／個人判定先給固定出口；編輯、取消或關閉即撤銷待送問題、token 與舊請求。舊 `/api/assist` 固定 410，不讀取或轉發問題 | 本機結果標為本站整理；AI 成功回覆必須標明 `provider: "cloudflare"`，模型只選白名單 href，文字由固定模板組成。驗證、額度、網路、設定或供應商異常保留可用本機入口；晚到的驗證或回應不得重開、重畫、移焦點或恢復同意 | `scripts/test_local_assist.mjs`、`test_search.mjs`、`test_search_ui.mjs`、`clarifier-contract.mjs`、`worker/test/assist.test.ts` 與 `check.ps1`；正式啟用狀態見 ROADMAP P1-32 |
| 全站搜尋（P0-9／P1-30） | header 搜尋鈕＋首頁 `#search`（h2「卡片裡沒有你的說法？直接搜尋」）＋JS dialog；手機釐清器底部固定「搜尋」鈕 | 關鍵詞；8 個熱門 chip 皆為 `<a href>` 直接綁錨點（`work.html#verify`、`visa.html#counting`、`housing.html#bond`、`prep.html#first-week`、`english.html#reality`、`cost.html#budget`、`lang/en/visa/#choose`、`health.html#insurance`；首頁與 dialog 一致，無 JS 可點）；鍵盤 `/` | 首次使用才載入 `search-index.js`（頁數與入口數以 `scripts/build_search.py` 的 `ALL_PAGES` 與產物 `entries` 為準；含 `lang/en/visa/` 與 21 個出口卡 `data-search-entry`）；查詢改寫：NFKC → 去疑問詞／語助詞（`SEARCH_STOP_WORDS`）後 AND 比對 → 仍零結果才二字詞 OR 降級（命中過半）並標示「已用相近詞找」；原詞 1.0、同義詞（索引 `keywords`，48 題意圖表）0.7；排除 `hidden`、`data-search-ui` 與未啟用 UI；不保存、不送出；動態文字只用 `textContent` | 最多 8 個同站深連結；零結果依序：釐清器 4 階段 chip → 安全列入口 → 只揭露「問一次 AI」按鈕（不自動開啟、不移焦點、不載入 Turnstile）→ GitHub 連結最後 | `python scripts/build_search.py --check` 與 `node scripts/test_search.mjs`（10 句零結果數 0、指定第 1 名、不回歸集；皆由 check.ps1 執行）；check.ps1「站內搜尋」「P0-9 搜尋強化」區塊；索引大小前後見 DECISIONS D-2026-09-03-02 |
| 多國語言 Quick Start | 全站語言 select＋`lang/` | 38 種語言 | 49 個現行 417／462 首簽護照國家／地區映射到靜態 locale；`hreflang`、canonical、RTL、reviewStatus；不保存選擇 | 每語言一頁快速入口＋官方 417／462 連結；7 個完整英文頁為 editorial beta，未經母語專業校對不得標 reviewed | `python scripts/build_i18n.py --check`；check.ps1 七個「完整英文…頁」區塊 |
| 頁尾旅程導覽 | 12 個線性內容頁（`main.js` 注入） | — | 依 `JOURNEY_ORDER` 產生上一站／完整旅程／下一站；首頁、模擬器與市集不注入 | 目前階段與第 x/12 頁 | check.ps1 頁面基線 |
| 長頁答案卡與問題入口（P0-11） | visa、cost、housing、work、scam 五頁各一張 `section.answer-card`（取代 quick-answer hub 與證據卡）；其餘 7 頁（why、prep、market、english、health、leave、pr）維持 `#quick-answers` | — | 答案卡：類別標籤＋「417／462 適用」＋查核月 → 主結論 h2（≤ 35 字，無「，」「；」、無英文縮寫）→ 3 個要點（各 ≤ 25 字，同頁錨點）→ 主按鈕直達工具輸入區（visa `#postcode-tool`、cost `#save-calc`、housing `#housing-search-tool`、work `#verify`、scam `#help`）＋官方連結 → `<details class="answer-card-evidence">`（無 JS 可展開；`data-evidence-status="stale"` 時預設 `open`）→ `#full-contents`；quick-answers：4 張真實問題卡各一句「先做」＋同頁深連結；未命中提供 `#full-contents` 捷徑；生命危險卡用 `tel:000`；手機長距離錨點即時跳轉 | 直達段落或工具輸入區 | check.ps1「P0-11」與「長篇攻略先列真實問題」區塊（字數、縮寫、主按鈕目標元素、details）；答案卡高度與第一個正文 h2 位置見 DECISIONS D-2026-09-03-02 |
| 分層證據卡 | 10 頁（visa、cost、work、health、scam、housing、leave、market、pr、kangaroo）；其中 P0-11 五頁的四列 meta 收進答案卡 `<details class="answer-card-evidence">` | — | 白話下一步 → 理由 → 來源機構、查核日期、編輯狀態常駐；`data-evidence-status="checked|stale"`；`<details>` 展開，不依賴 JS | 過期標「待重新確認」並保留官方出口 | check.ps1「高風險主題必須先給安全下一步」與「P0-11」區塊 |
| 採收季節月曆 | `work.html`；`lang/en/work/` | 月份按鈕 | 資料 `assets/seasons.js`（VIC、TAS、NT 官方來源；其他州標無官方資料）；VIC／TAS 為採收規劃表、NT 只作產季訊號，不得混稱職缺表 | 月份 × 州別作物＋來源回鏈；四季職類與條件式抵達建議 | check.ps1「完整英文工作頁」；`seasons.js` 納入共用資產版本 |

### 1.3 回饋機制

`.github/ISSUE_TEMPLATE/report.yml`（回報過時／錯誤：頁面自動帶入、類型下拉、描述、官方來源選填；
label「需要查證」）＋`idea.yml`（許願池）＋`thanks.yml`（公開感謝：旅程階段、受幫助頁面、給後來者的話、
隱私確認、摘錄同意）＋`collaborate.yml`（公開合作／協助需求摘要；必填隱私與服務邊界確認，不接收文件或聯絡資料）。

- 修正閉環：網站回饋列 → 結構化 issue → 查證修正 → push 部署。
- 感謝閉環：點擊前與表單頂端明示 GitHub 登入、帳號／內容公開與個資風險 → 公開 Issue →
  人工確認無敏感／第三人資料 → **只有明確勾選同意**才可去識別化摘錄至本站；使用者可在原 Issue 要求移除。
  不得自動發布、不得虛構留言。
- 合作閉環：about → 公開 Issue 說明需求與預期結果 → 站長人工評估 → 只在確認適合後另議下一步。
  送出不等於委託成立、保證處理或免費服務；不在公開表單收集聯絡資料、報價、合約、公司內部資訊，
  且不處理緊急或專業個案建議。
- 私人合作：about 可直接寄至站長公開合作信箱，或在頁面本地產生需求單後交給使用者選擇的 Gmail／郵件 App；
  本站不接收、儲存或自動寄出內容。第一封明示不附證件、帳密、第三人個資、未公開客戶資料及簽證／醫療／
  法律／稅務個案，且最後寄出動作由使用者本人完成。
- 商業合作：公開攻略與核心工具維持免費；受邀課程、講座、工作坊、網站與數位工具或內容製作可另行報價。
  是否承接、範圍、時程、費用、交付與取消方式必須另外確認。付費不得購買本站推薦、排名或有利說法，
  商業關係需明示。
- 受管制服務界線：本站可提供 OMARA 官方名冊入口（`portal.mara.gov.au`）與中立轉介；目前沒有指定合作代理
  或佣金轉介。未來若有特定商業轉介，必須在每個連結旁明示關係，不得保證結果；是否收取轉介費須先完成
  法律與稅務確認，確認前不得啟用。未經使用者明確同意不得轉交其聯絡方式或個案內容。

### 1.4 搜尋引擎與 AI 探索

- 15 個根層內容頁各有唯一 title、description、canonical、Open Graph／Twitter 分享資訊，
  並以 JSON-LD 描述 `WebSite`、`WebPage`；內容頁另含 `BreadcrumbList`。
- `robots.txt` 對 `User-agent: *` 開放，指向 `sitemap.xml`（完整繁中頁、語言 hub、Quick Start、完整英文頁）；
  404 維持 `noindex,follow`，不放 canonical 或結構化資料。
- `llms.txt` 提供繁體中文站點導覽、正式頁面、授權與事實界線；是社群提案，不是 crawler 存取控制。
- `content-status.json` 揭露 primaryPages、完整英文頁與 Quick Start locale 的風險、編輯與審校狀態；
  `crawler-policy.txt` 與 `robots.txt` 開放公開內容，排除表單 API、CRM、確認、收據與刪除端點。
- 分享圖固定 1200×630 `assets/og-cover.png`；可編輯來源為 SVG，不公開使用者照片。
- `python scripts/build_seo.py --check` 驗證所有產物與頁面同步；修改 title、description 或頁面清單後
  先重跑 builder，再跑 §4。

### 1.5 量測（依 D-2026-09-02-01）

- 允許：Cloudflare Web Analytics（無 cookie、不需同意；尚未加入）；GA4 Basic Consent（ID 目前空字串）；
  D+ 聚合計數（7 個白名單類別，P0-4 前零 request）。
- GA4 契約：設定有效 `G-...` 後仍未選擇或拒絕時不建立 Google tag request；同意後才載入；選擇只存
  `whv-analytics-consent-v1`，頁尾可重開設定；不設 User-ID；停用廣告儲存／個人化與 Google Signals；
  page view 移除 URL query／hash；站內搜尋只送 `result_count` 與白名單 `top_result_page`。
- **敏感頁排除（已實作）**：`assets/analytics.js` 的 `SENSITIVE_PATHS` 固定為 `/scam.html`、`/health.html`、
  `/lang/en/scam/`、`/lang/en/health/`（比對 pathname 尾段，不分大小寫，含無副檔名與子路徑部署）；這些頁即使 ID 有效且已同意，
  也不建立 `dataLayer`、不載入 Google tag、不送 page view 或事件，只保留同意設定 UI。排除以整頁為單位；
  `work.html` 的職場紅旗段落不另行排除（D-2026-09-02-03）。驗證：`scripts/test_analytics.cjs`（check.ps1 執行）與 check.ps1 GA4 區塊斷言。
- 敏感頁面即使量測上線，也不得做個人層級行為量測。
- GA 帳戶／Property／Web data stream、Search Console 網域驗證與 sitemap 提交都屬 §0 人工前置；
  步驟見 `MEASUREMENT_SETUP.md`。

## 2. 內容規範

1. 事實三級標示（SDD §7）；社群經驗必標「社群通報模式／非官方」。
2. 網站定位句固定為：「我們想成為對打工度假者最友善的網站——不替你草率做決定，
   而是幫你看懂選項、查到依據，找到適合自己的下一步。」這是維護目標，不得改寫成已被證明的自我宣稱。
3. 重要內容採「下一步 → 為什麼 → 官方依據」分層證據卡；顯示來源機構、查核日期、翻譯／編輯狀態與官方連結。
   圖片只輔助流程、選項與風險，關鍵資訊不得只靠圖片傳達。
4. 防詐內容：只描述手法、紅旗、自保、救濟管道；**不點名**任何具體對象。
5. 語氣：短段落、講人話、誠實優先（「查不到」比假自信好）；比喻與幽默可以，
   但嚴肅主題（心理健康、性騷擾、死亡風險）不開玩笑。
6. 金流用語一律「贊助／支持」，不用「募款／捐款」（台灣公益勸募條例考量）。
7. 商業內容一律明示關係；不得讓付費影響官方事實、風險揭露、推薦排序或負面資訊的保留。
8. 新數字必附：官方連結＋查核日期；並評估是否列入 §5 年度更新清單。
9. 交接文件的狀態詞只用 `ROADMAP.md` §0 的詞彙。

## 3. 相依與整合點

- 現況：GitHub Pages（公開前端部署）、Google Fonts（全站字體）、Leaflet 1.9.4 + OpenStreetMap tiles（僅 `map.html`）、GitHub Issues（公開回饋）。
- 已批准但未啟用：Cloudflare Web Analytics（啟用時登錄此處與 SDD §2）；Cloudflare Worker、D1、Turnstile
  與可替換交易信服務（P0-4）；GA4（P0-3 與 §1.5 前置）。
- repo 內不得出現 API key／secret；前端不得包含 D1、Turnstile secret 或寄信憑證。

## 4. 驗收程序（每次 push 前必跑）

搜尋恢復加固（P1-30）另由 `scripts/test_search_ui.mjs` 回放：索引載入失敗或 10 秒逾時可在同頁重試，移除失敗 script 並清理計時器；所有入口共用錯誤狀態。開啟時立即聚焦輸入，載入完成不搶焦點；關閉後舊回應失效，焦點返回原入口；中文 IME 組字期間不提交搜尋。查詢不寫 storage、不送出，既有熱門／階段／安全出口仍可使用。此測試納入 `check.ps1`。

```powershell
# 前置：python、node 在 PATH；worker/ 已執行 npm ci
powershell -File scripts/check.ps1
```

`scripts/check.ps1` 全部通過輸出 `ALL CHECKS PASSED (19 pages)` 並以 0 結束。它涵蓋：

1. 結構＋內部連結＋錨點＋nav 數量（12／13 例外寫死）、canonical／og:url／sitemap／robots 鎖定正式網域、
   404 契約、唯一 h1／main、`zh-Hant`、viewport、ID 不重複、`noopener`、`button type`、skip link、
   `aria-current`、共用 `?v=` 資產版本、JSON-LD 可解析。
2. emoji 掃描（`*.html`、`lang/**/*.html`、`assets/*.js`；0 命中才過）。
3. `defer` 斷言：根層與 `lang/` 全部 HTML 的每個本機 `<script src>` 都必須含 `defer`；沒有本機 script 的頁面也算失敗。
4. 主題契約：證據卡、問題入口目的地、高風險語意路徑、檸檬圖文、GA4 空 ID、同意與 `SENSITIVE_PATHS`、多國語言產物、
   七個完整英文頁、站內搜尋索引、自我釐清、模擬器、商業治理與 LINE 位置、D+ 邊界、已撤回的絕對商業承諾、失效 OMARA 網址。
5. 固定案例回放：`scripts/test_housing_search.mjs`（17 案例）、`scripts/test_tools.mjs`（集簽快查器 7 案例＋試算器基準，21 案例）、
   `scripts/test_analytics.cjs`（GA4 敏感頁排除，187 斷言）、`scripts/test_job_router.mjs`（公開求職篩選導流，不含雇主名單）。
6. 產物同步：`build_seo.py --check`、`build_search.py --check`、`build_i18n.py --check`。
7. 交接文件一致性：`docs/README.md` §4 標「[檢查]」的規則。
8. Worker：secret 不進 repo、`npm run check`（TypeScript、Vitest、D1 local migration、Wrangler dry-run）。

**仍是人工步驟**（尚未自動化，列 `ROADMAP.md` §3）：

- DASP 粗估與市集草稿的輸出抽測。
- 線上站抽測集簽快查器與試算器各一組案例（固定案例已由 `test_tools.mjs` 回放：4880/plant=YES、2000/plant=NO、0870/tourism=YES、
  7215/tourism=YES、3000/tourism=NO、5000/plant=YES、2615/bushfire=YES；33.05×38h、住宿 250、其他 240 → $1,256／$10,581／$1,026／$21,710）。
- 部署後：cache-bust 開線上站，抽測一個工具＋回饋列存在。
- 實機手機（iPhone Safari、Android Chrome）下載與外部 App 開啟行為。

## 5. 例行維護

| 週期 | 工作 |
|---|---|
| **每年 7 月**（最重要） | 全站數字年檢：417 簽證費、NMW/casual 時薪、WHM 稅級距、super 率、CSIT/SSIT、Opal 上限；逐項開官方頁核對、更新 updated-tag |
| 每季 | 交通票價政策優惠（myki 半價 2027-01 到期、QLD 50c、Perth $2.80）、手機方案、匯率係數（tools.js 的 22.8）、換匯段落來源（ACCC／Moneysmart／AUSTRAC） |
| 官方公告時 | `postcodes.js` 重抽（SDD §5 程序）；`seasons.js` 各州官方表；WHM 制度變動（88 天檢討、Workplace Justice 試辦狀態） |
| 隨時 | Issue triage：「需要查證」→查官方→修→關單附證據；`third-party-register.json` 查核日期 |

## 6. P1-24 離澳免費二手版

`free.html` 是獨立工具頁；依 P1-25 納入全站主選單，首頁入口移至階段選擇旁，並於離澳、原市集、行前與住宿頁交叉連結。
只收一般生活用品免費贈送，不做付款、運送、保管或身分認證。原市集付費買賣草稿保持獨立。

- 輸入：固定城市／分類／狀況、50 字品名、90 字面交區域、300 字說明、今天至 90 天內截止日。日期統一用 Australia/Perth（UTC+8）。無聯絡資料欄位，不寫 storage。
- 送出：先產生本機預覽，明示尚未刊登。經使用者同意，僅以標題與 body URL 參數前往 GitHub Markdown Issue template；不用 labels query（一般訪客不需標籤權限）。仍需登入 GitHub 自行 Submit。URL 含草稿並可能進入瀏覽紀錄。
- 資料：只在按載入後讀 GitHub 公開 issues API，credentials omit／no-referrer；只列帶 `free-board-approved` 的 open、非 locked、非 PR、格式有效且未過期的 AUD 0 刊登。每批 50 筆，依 Link 判斷是否可載入更多，去除重複；API 失敗與空結果明確區分。
- 顯示：城市、分類、關鍵字、狀態皆在記憶體篩選；截止或最新排序。用 textContent，連結依 issue number 組固定 repo URL，不採使用者 HTML 或圖片 URL。
- 狀態：`free-board-reserved` 顯示已預約；關閉或本文已送出不顯示。修改原文由 `free-board-moderation.yml` 撤下 approved，須重審。到期只隱藏，不自動刪除 GitHub 原貼。
- 審核：站長確認免費、允收範圍、格式、照片與文字沒有敏感個資，再手動加 approved；不是商品安全認證。預約加 reserved；不當刊登移除 approved 或關閉，涉及個資需另外處理原貼刪除。
- 無 JavaScript／API 限流：原生 GitHub 瀏覽與模板連結仍可用；不虛構刊登或成功狀態。GA4 排除 free.html；公開刊登不連接私人需求資料。
- 驗證：`node --test scripts/test_free_board.cjs`；`NODE_PATH=<playwright install>/node_modules node scripts/test_free_board_browser.cjs`；全站 `scripts/check.ps1`。

## 7. P1-25 免費二手可發現性與分享

- 根層所有頁面（含 404）提供第 2 個「免費二手」原生導覽連結；free.html 唯一 aria-current。其他工具頁仍不加入主選單。完整英文頁與語言 Quick Start 連至 /free.html 並標示中文，不宣稱完整翻譯。
- 首頁雙入口位於四階段選擇之後、展開面板之前，直達 free.html#free-board 與 #publish；移除原下方重複卡，不改階段或護照判斷。行前與住宿頁補情境入口。
- 免費二手頁 768px 以下提供底部找物／送物操作列，保留底部安全空間。編輯欄位時隱藏，列印不顯示；原生錨點在無 JS 時仍有效。
- 分享僅讀城市選單，產生固定正式網域的 #free-board?city=... fragment；不含自由搜尋、表單內容或其他網址參數，不寫 storage、不定位、不自動讀取 GitHub。開啟連結僅預選有效城市並捲至看板，仍須使用者按載入才讀物品。
- 分享採裝置原生 share；不可用則複製，拒絕或失敗提供可手動複製的唯讀連結，取消不謊報成功。複製按鈕永遠可獨立使用。
- 不調整 GitHub 投稿／審核契約，不新增資料庫、登入服務或分析追蹤。
- 驗證：scripts/test_free_board_access.cjs（離線契約與分享函式）；scripts/test_free_board_access_browser.cjs（桌機、手機尺寸、鍵盤、深連結、分享失敗、no-JS）；原看板與地圖測試照常。


## 8. AI／Claude 公開內容探索（P1-26）

`build_seo.py` 與 `ai_reading.py` 同源產生 `ai/*.md`、`ai/en/*.md`、`ai-index.json` 與 `llms-full.txt`。只取 `PAGES` 與完整英文攻略的 main；不匯出 form、script、hidden、動態刊登、試算結果、API、CRM、測試或交接文件。不是為爬蟲另寫不同答案，也不抓取外部內容。

原頁是 canonical；保留原始查核日期、來源連結、證據卡範圍、未經專業審校狀態。新格式產生不升級政策或查核日期。sitemap 的根層 lastmod 與既有 content-status 記錄一致，不再把新增頁標成共同舊日期。

各匯出頁原生 head alternate 與 footer 提供逐頁純文字及索引；無 JS 可用。`llms.txt` 仍保留所有原頁，另連單頁 Markdown 與合併文字。Markdown 不包括即時二手庫存，不讀 GitHub 刊登、不繞過載入同意。

Claude-SearchBot、Claude-User 的 robots group 明示允許公開內容，逐組重複私人端點排除；wildcard 的既有權限不放寬，訓練授權不另變更。robots 不是安全防護；Cloudflare 規則及驗證爬蟲存取為獨立層。

驗收：`python scripts/build_seo.py --check`、`python scripts/test_ai_reading.py`、`build_i18n.py --check`、`build_search.py --check`。正式 GET 需比對檔案 bytes 與 UA 相容性；模擬 UA 不等於真實 Anthropic 爬蟲，HTTP 200 也不是收錄或引用證據。操作手冊見 AI_DISCOVERY.md。


## 9. 新手任務與適用條件答案（P1-27）

`answers.json` 是任務摘要、適用範圍、待確認條件、下一步及來源的唯一輸入；`scripts/build_task_answers.py` 產生既有頁面上的原生答案卡與首頁直達入口。卡片數與題目以此登記檔為準，不另維護問答資料庫。`sourceCheckedAt` 是本卡來源／本站操作的人工核對日；`reviewDue` 是維護排程，不是新鮮度保證；`reviewedByDomainProfessional` 保持 false，既有全頁與證據卡查核範圍不變。

首頁仍保留四階段與 21 個出口。第一站城市問題保留舊出口 ID 以相容分享，但實際目的地改為 `prep.html#first-city`。已知問題可直接走三個主要任務或其他問題連結，不必先交護照資訊。

搜尋只在整句正規化後唯一命中已登記 queries 時顯示編輯答案；並非模型即時回答，也不把原演算法的模糊匹配當成確認答案。其他查詢沿用原搜尋。`needs-review`、日期缺漏／不合理或 UTC+8 已到 `reviewDue` 時，瀏覽器不顯示舊摘要，保留條件與查核出口。靜態頁明示核對與複核日期；無 JS 不承諾自動按今日隱藏，到期維護仍須人工或建置處理。純文字同源，沒有新增「最新／已專業審校」宣稱。

`cost.html#runway-tool` 為本機無收入情境試算：可動用現金減尚未支付的一次性支出、未付押金、不動用保留金，再除以每週必要開支。以整數 cents 計算，金額限非負且最多兩位小數，週開支須正數；輸出可用生活金、完整週數、向下取到一位小數的週數、達到使用者目標的資金差額。負可用金另顯示前置費用缺口，不輸出負週數。沒有收入、固定支出、押金期間內不退的假設必須可見；已從現金扣過或已預付的費用不可重複扣。範例需明示非建議金額，不預填讀者的金額。修改輸入清空舊結果；結果與表單不進搜尋、AI 閱讀版。無 JS 保留公式，表單隱藏。新工具不讀寫 storage、不連網、不計算稅率、簽證財力或找工機率。

來源回報只預填卡片名稱與固定網址到現有 GitHub issue form，原貼公開且需要登入，不能附個資。核對入口含單獨 417／462 規則與不確定出口；ABN 登記不作為雇主安全保證，國家最低工資參考不代替 award／agreement 個案核對。

驗收：生成器 check、Python 來源／anchor／字串安全檢查、Node 搜尋與金額邊界、Chromium 桌機／手機／無 JS／逾期／隱私檢查。完整基線保留既存失敗，不宣稱真人完成率或導流成效。
