# 🧭 澳打指南針 — 澳洲打工度假開源攻略

給準備去澳洲打工度假（Working Holiday, subclass 417）的中文背包客的一站式開源攻略，
依旅程階段共 19 頁（另含工具、社團與新聞入口）：

| 階段 | 頁面 |
|---|---|
| 出發前 | 自我釐清（快思測驗＋慢想工作表）・簽證與集簽・行前準備與落地 SOP・物價與薪水・英文 |
| 在澳洲 | 住宿與租屋・找工作・防詐騙（只講手法不列黑名單）・保險就醫心理與安全 |
| 之後 | 報稅退休金與離澳・離澳出清 × 初登澳補給（market.html）・PR 之路 |
| 本站 | 資料來源與編輯方法・回報修正・私人 Email／需求單・公開共編・贊助 |

**公開攻略與核心工具免費・官方資料可回查・編輯整理與社群經驗分開標示。**

本站不是個人遊記，也不把未親歷內容寫成親身經驗：規則、費用與資格優先引用官方來源；
本站負責轉成白話步驟、比較與工具；經同意採用的社群第一手回報會另標非官方與適用情境。
受邀課程、工作坊、網站與數位工具或內容製作可另外提需求；是否承接、範圍、費用與交付需確認。
付費合作不會購買本站的推薦或改寫官方事實。本站作者不是
澳洲註冊移民代理或澳洲執業律師，不論是否收費，都不提供個人簽證選項建議、準備／代填或
代表處理簽證申請。需要個案協助時，讀者應從 OMARA 官方名冊自行選擇合格專業人士。目前
沒有指定合作代理或佣金轉介；若未來建立商業轉介，會在連結旁揭露，並在法律與稅務確認前不啟用轉介費。
[推薦與第三方入口政策](https://www.aussiewhvcompass.com/about.html#recommendation-policy)公開說明自然排序、
付費版位、服務分級與爭議處理；[第三方關係登錄表](https://www.aussiewhvcompass.com/third-party-register.json)
列出現行關係與查核狀態。目前沒有付費版位、聯盟連結或佣金轉介。

## 現行互動工具（純前端、不上傳填寫內容）

新聞區例外使用只讀後端：它只處理官方公開 feed／原文與同步狀態，不接收訪客輸入。

- **澳洲打工度假模擬器**（simulator.html）：5 分鐘角色設定＋抵澳 30 天固定情境；遊戲資源、關卡與固定選項只在目前分頁的 session 暫存，從攻略返回或重新整理可繼續，關閉分頁或重新開始即清除；不上傳答案，也不做成功、簽證或醫療預測。
- **首頁釐清器**（index.html）：點階段、護照與需求三層 chips 直達 21 個出口，另有 6 題找職類；選項只在頁面內、不儲存、不送出；無 JavaScript 時整個漏斗仍可見。AI 兜底表單只在後端正式啟用後出現。
- **離澳出清 × 初登澳補給草稿產生器**（market.html）：選賣出／徵求、分類、城市、狀況、價格與面交方式，產生可複製的刊登草稿與 Facebook Marketplace／eBay 搜尋入口；不儲存任何輸入，也不代刊登。
- **各地社團目錄**（首頁 `#communities`）：地點搜尋、LINE／Reddit 篩選、州別地圖鈕與 Facebook／Reddit 平台搜尋；只列公開入口，本站無管理權，不做站內配對。
- **近期新聞與重要提醒**（news.html）：四張人工核對的官方提醒標明適用地區、來源日期、生效或開始日期與下一步；另附官方消息與警報入口。下方保留今天／本週／本月的自動核對新聞。2026-10-11 已更新正式 D1／Worker／排程，管理端首次匯入 8 則 CAV 消息，其他三個來源暫時降級；預設近 90 天，也可選今天／本週／本月。自然 Cron 首次執行另驗，空結果或來源失敗不代表沒有新聞。
- **打工度假職缺**（jobs.html）：提供六類職缺與 417 初篩。地名與郵遞區號索引改編自 [GeoNames](https://www.geonames.org/) 的 [AU.zip](https://download.geonames.org/export/zip/AU.zip)（2027-01-02 下載）。依[資料集授權聲明](https://download.geonames.org/export/zip/readme.txt)採用 [CC BY 4.0](https://creativecommons.org/licenses/by/4.0/)，可署名再散布。本站將地名轉為大寫、合併重複資料，並將座標分格與取整。詳見 [Worker 重建說明](worker/README.md#geonames)。
- **集簽郵遞區號初篩**（visa.html）：郵遞區號＋工作類型 → 比對留存的 subclass 417 清單；不取代實際職務、日期、支薪與個人資格查核。
- **集簽透明地圖**（map.html）：Leaflet + OpenStreetMap 真實地理州界圖，依指定工作圖層著色，並疊加可回查的採收月份；不含雇主名單。
  資料檔 `assets/postcodes.js` 抓取自內政部 specified-work 官方頁（2026-08-29），
  官方更新宣告區時請同步更新此檔。
- **公開求職篩選導流**（map.html `#open-job-portals`）：州別、可選城市／郵遞區號、產業預設與「想優先指定工作地區」說明勾選，在瀏覽器內產生 Workforce Australia JobSearch、Fair Work 與本站 `work.html`／`scam.html` 的公開搜尋連結；Seek 僅在可組透明搜尋網址時附「第三方、非本站職缺庫」標示。政府 Harvest Trail 職缺服務已結束，不列入產生的入口。不上傳輸入、不鏡像職缺、不列雇主。
- **存錢試算器**（cost.html）、**行前互動清單**（prep.html）、
  **防詐實戰測驗**（scam.html）、**DASP 速算**（leave.html）、
  **自我釐清快思測驗＋慢想工作表**（why.html）、**私人合作需求單**（about.html）。
- Header 與首頁提供**全站搜尋**：搜尋 19 頁的頁面與段落入口，查詢只在裝置內比對、不保存也不上傳；載入失敗可重試，中文組字不誤提交。手機導覽有左右按鈕，站名完整顯示。
- **生活需求快查**：首頁新增薪資單、急搬家、政策傳聞、沒車找工、租屋 bills、車況、下簽等待、報稅、換匯與獨旅安全入口。需求來自已取得的一個 Perth 群組匿名研究，群組個案不作為政策或法律依據；短住工具可選 1 晚。
- 全站圖示為內嵌 SVG（`assets/main.js` 注入 sprite），不使用 emoji。

## 多國語言 Quick Start

[語言入口](https://www.aussiewhvcompass.com/lang/)依澳洲內政部目前列出的 417／462 首簽護照
國家與地區，提供 38 種主要官方／通行語言的靜態 Quick Start 與全站語言切換。繁體中文與
英文為來源文案，其他語言標示為未校對機器翻譯或英文 fallback；簽證、法律、稅務與醫療內容
仍須以頁面所連的澳洲政府官方英文來源為準。完整 14 頁目前仍以繁體中文為主，不能把 Quick
Start 說成全站人工翻譯完成。

英文第二階段已上線[417／462 簽證與指定工作指南](https://www.aussiewhvcompass.com/lang/en/visa/)；
它會依護照分流 417／462、保留兩套 specified-work 邊界，並提供明示只適用 417 的英文郵遞區號快查器。
另有[英文行前與落地指南](https://www.aussiewhvcompass.com/lang/en/prep/)，以護照中立方式處理保險、入境申報、
藥品、駕照、TFN、銀行、myGov 與 super，並提供只存在本機的 21 項英文清單；
[英文生活成本與金錢指南](https://www.aussiewhvcompass.com/lang/en/cost/)提供 2026–27 薪資與 WHM 稅來源、
46 個收入週／52 個支出週的本機試算，以及食衣交通、二手車 PPSR 與八州領地過戶入口；
[英文住宿與租屋指南](https://www.aussiewhvcompass.com/lang/en/housing/)提供無分潤的短住／長租入口、看房與押金自保、
八州領地官方租屋機關及工作綁住宿的風險分流；
[英文找工作與職場權益指南](https://www.aussiewhvcompass.com/lang/en/work/)涵蓋求職、雇主／薪資查核、
職場紅旗、採收月份工具與官方求助路徑，以及[英文防詐與剝削指南](https://www.aussiewhvcompass.com/lang/en/scam/)，
提供工作、簽證、租屋、金流與個資風險的辨識及正確通報分流；
[英文健康、保險與人身安全指南](https://www.aussiewhvcompass.com/lang/en/health/)提供 Medicare／RHCA、
訪客保險、就醫、藥品、職災、心理健康、暴力支援與緊急聯絡分流。七頁均尚未經相應母語專業人士校對，不標示為 reviewed。

GA4 consent 架構已就緒，但 Measurement ID 目前留空，因此不會連線 Google Analytics。
站長完成 GA4 與 Search Console 人工前置後，依 [量測與收錄設定](docs/MEASUREMENT_SETUP.md) 啟用；
即使啟用，訪客未同意前仍不載入 Google tag，搜尋字詞與表單內容不會送往 GA。

## 站內搜尋與 Cloudflare AI

P1-32 的一般查找會先用本站公開索引、編輯答案與固定主題分流：不需要模型 key、
API origin 或人機驗證，不送出問題，也不保存查詢。沒有可靠命中時，仍提供分類與搜尋入口。
目前公開設定為 `assistEnabled: true`、`assistMode: "local"`，可直接隨靜態前端發布。

唯一的 AI 介接是 Cloudflare Workers AI 原生 `AI` binding；模型只挑站內白名單連結，
答案文字由本站模板組成。一般搜尋不自動叫模型；完成後端驗收並把前端改為
`assistMode: "cloudflare"` 後，未命中結果才顯示「請 Cloudflare AI 找站內連結」。
選擇後才載入 Turnstile，閱讀揭露、完成驗證並按確認送出後，才會呼叫
`POST /api/assist/cloudflare`。錯誤、取消與關閉都保留本機查找能力。

前端不再有供應商選擇器，Worker 也不再接受外部模型 key／URL。舊 `POST /api/assist`
在新版 Worker 固定回 410，不轉發問題，避免舊快取畫面的資料揭露與新接收者不一致。
Workers AI 不需要第三方模型 key，仍受 Cloudflare 帳戶權限、模型配額與計費約束。
完整啟用、舊設定清理與驗證步驟見 [`worker/README.md`](worker/README.md)。

`worker/` 沿用獨立無框架 API、D1、Origin 白名單、Turnstile、HMAC 限流與每日模型上限。
本機搜尋可先發布；Cloudflare 原生模型須等正式 Worker／binding 與受控驗收完成才開啟。
`GET /api/health` 正常不代表模型推論正常。站內聯絡、D+、住宿與新聞各自的啟用狀態
仍以原有功能旗標與部署文件為準。

## 搜尋引擎與 AI 探索

- 19 頁提供 canonical、Open Graph／Twitter 分享圖與 schema.org JSON-LD。
- `robots.txt` 開放所有公開頁，`sitemap.xml` 列出正式網址；`llms.txt` 提供 AI 可讀導覽、授權與事實界線。
- 修改頁名、description 或頁面清單後，先跑 `python scripts/build_seo.py`，再跑 `scripts/check.ps1`。
- `llms.txt` 是輔助理解的社群提案，不保證搜尋排名、收錄或任何 AI 服務採用。

## 開發者／AI agent 從這裡開始

- [docs/README.md](docs/README.md) — **先讀這頁**：文件分工、依任務只讀哪幾節、更新規則、啟動指令
- [docs/SDD.md](docs/SDD.md) — 憲法與架構：不可協商原則、系統邊界、設計系統、資料檔、重要教訓
- [docs/SPEC.md](docs/SPEC.md) — 現況行為契約：頁面清單、工具規格、內容規範、驗收程序、例行維護
- [docs/ROADMAP.md](docs/ROADMAP.md) — 全部 P0–P2 編號的唯一登記與狀態
- [docs/DECISIONS.md](docs/DECISIONS.md) — 按日期的決策與證據日誌
- `scripts/check.ps1` — 驗收腳本（靜態站結構、連結、錨點、emoji 與 Worker 本機測試），push 前必跑
- 修改內容標題或段落錨點後，先跑 `python scripts/build_search.py` 更新搜尋索引。
- 第一次驗證 Worker 前先在 `worker/` 執行 `npm ci`；之後根目錄的 `scripts/check.ps1` 會連同
  types、Vitest、D1 local migration 與 Wrangler dry-run 一起驗收。

## 專案原則

1. **每個重要數字都要附官方來源與「最後更新」日期。** 頁面裡用
   `<span class="updated-tag">2026-08 查核</span>` 與 `.fact-meta` 標示。
2. **誠實優先於完整。** 查不到就寫「請以官方為準」，不填看起來很有自信的舊數字。
3. **簡單優於華麗。** 公開內容維持純靜態 HTML/CSS/JS、沒有框架或前端建置步驟；
   安全表單後端放在獨立的無框架 `worker/`，不迫使內容貢獻者安裝工具鏈。

## 本地預覽

直接用瀏覽器打開 `index.html` 即可，不需要任何安裝。
後端本機驗證方式與正式啟用 gate 見 [`worker/README.md`](worker/README.md)。

## 部署（GitHub Pages，免費）

1. 把整個資料夾推上 GitHub 儲存庫。
2. Settings → Pages → Source 選 `main` 分支根目錄。
3. 幾分鐘後網站就會在 `https://<帳號>.github.io/<儲存庫名>/` 上線。

## 如何貢獻

- 發現數字過時／政策變動：開 Issue 附上官方來源連結，或直接改好送 PR。
- 每年 **7 月**是澳洲的「數字變動月」（簽證費、最低薪資、所得門檻多在 7/1 調整），
  歡迎認領每年 7 月的例行更新。
- 新增內容請維持現有風格：繁體中文、短段落、官方連結；商業關係必須明示，不得用付費交換推薦、排名或有利說法。

## 最需要定期更新的數字（維護清單）

| 項目 | 官方來源 | 變動週期 |
|---|---|---|
| 417 簽證申請費 | immi.homeaffairs.gov.au | 每年 7/1 前後 |
| 國家最低時薪 | fairwork.gov.au | 每年 7/1 |
| WHM 稅率級距 | ato.gov.au | 財年變動 |
| Superannuation 提撥率 | ato.gov.au | 政策變動 |
| 雇主擔保薪資門檻（CSIT） | immi.homeaffairs.gov.au | 每年 7/1 |
| 各城市租金行情 | 民間平台（標明來源） | 隨時 |

## 授權

- 文字內容：[CC BY-SA 4.0](https://creativecommons.org/licenses/by-sa/4.0/deed.zh-hant)
- 程式碼：MIT

地圖例外：`assets/au-states.geojson` 依專案紀錄改編自 [rowanhogan/australian-states](https://github.com/rowanhogan/australian-states)。上游未明示授權，不適用本站授權，也無法確認為 CC BY 4.0。建議維護者改用 [ABS ASGS 州與領地界線](https://www.abs.gov.au/statistics/standards/australian-statistical-geography-standard-asgs/edition-4-july-2026-june-2031/access-and-downloads/digital-boundary-files)（CC BY 4.0），轉檔、標示來源並測試後再替換。詳見[來源紀錄](assets/GEOJSON_SOURCE.txt)。

## 免責聲明

本專案作者不是澳洲註冊移民代理（RMA）。內容為公開資料整理、編輯轉譯與一般資訊，
不構成移民、法律、稅務或財務建議。一切以
[澳洲內政部](https://immi.homeaffairs.gov.au/) 及各官方機構公告為準。

## 離澳免費二手版

[免費贈送看板](https://www.aussiewhvcompass.com/free.html)提供同城物品篩選與公開刊登草稿。瀏覽不用登入；刊登、留言與管理自己的原貼使用 GitHub 帳號。原貼送出即公開，本站顯示須經 `free-board-approved` 審核；用 `free-board-reserved` 標預約，送出後關閉 Issue。本文修改會移除 approved，需重審。沒有站內金流、匿名後端、電話或住址欄位，不串 CRM。此公開流程與原本 market.html 的本機買賣草稿不同，完整契約與版主操作見 docs/SPEC.md §6。


## AI／Claude 可讀性（P1-26）

公開 HTML 為 canonical，`llms.txt` 列出原頁及同源 Markdown，`ai-index.json` 提供逐頁／段落／来源連結與原始審校範圍，`llms-full.txt` 合併公開閱讀文字。不含表單、私人資料、動態二手刊登或互動結果。修改攻略後請跑 `python scripts/build_seo.py` 與 `python scripts/test_ai_reading.py`，避免閱讀副本漂移。Cloudflare 排查見 [AI_DISCOVERY](docs/AI_DISCOVERY.md)；爬取成功不保證 AI 收錄或引用。

### 網站地圖的內容日期

首次依 Git 主線上各頁 `<main>` 最後變更的提交日期建立 `scripts/page-modifications.json`。日後修改正文或產生翻譯頁後，執行 `python3 scripts/build_seo.py --modified YYYY-MM-DD`，填入實際修改日，再執行 `python3 scripts/build_search.py`。只有正文雜湊變更的頁面會套用日期。分不同日期修改時請分批執行。單純重建、更新頁首或頁尾不會改期。CI 的 `--check` 只核對已提交的內容與日期，不需要 Git 歷史。
