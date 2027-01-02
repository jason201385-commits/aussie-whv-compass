# Cloudflare Worker

這個目錄是靜態前端之外的獨立無框架 API。P1-32 的目前版本以「站內找答案」為預設，
選用 AI 入口只使用 Cloudflare Workers AI 原生 binding；外部模型 HTTP 呼叫、供應商切換與模型 API key 設定已移除。
本輪決策見 `docs/DECISIONS.md` D-2026-10-09-03。程式、本機 mock 或 dry-run 通過，均不等於正式部署或模型品質驗收。

已實作 `POST /api/contact`、`/api/contact/manage`、`/api/contact/update`、`/api/contact/delete`、
`/api/metrics`、`/api/accommodation/search`、`/api/assist/cloudflare`，以及 `GET /api/news`、官方消息同步與 retention purge。
住宿端點只接受嚴格白名單欄位，只輸出經平台網域與長度驗證的授權 provider 結果；目前 production provider 清單為空，
只回五個平台的 `external-link-only` 狀態，不會抓平台頁面或假造房源。預設 mail transport 停用；測試的
`emailStatus=sent` 只證明 mock 介面。正式環境設定 `RESEND_API_KEY` 後才會使用 Resend（見下方交易信章節）。

## P1-32：站內搜尋與 Cloudflare AI 入口

前端 `assets/api-config.js` 的 `assistMode: 'local'` 為預設，`assistEnabled` 是入口總開關。
問題先在瀏覽器中比對本站答案與公開搜尋索引，不載入 Turnstile、不呼叫 AI 端點，也不需要模型 key。
舊 `remote`、未填或陌生模式都只保留本機導航，不會沿用舊供應商。

`assistMode: 'cloudflare'` 仍先做本機搜尋；沒有可靠結果時才提供「用 Cloudflare AI 找站內內容」。
使用者點選後先看到 Cloudflare 資料處理揭露並完成 Turnstile，再明確送出才呼叫新端點。
搜尋輸入本身不會自動送模型，也不會在模型失敗後改送其他服務。

| 端點 | 行為 | 資料與用量 |
|---|---|---|
| `POST /api/assist/cloudflare` | 原生 `AI.run(...)` 協助挑選站內連結 | 通過防護後才推論；問題、答案與 token 不保存 |
| `POST /api/assist` | 固定 `410 assist_endpoint_retired`，提示重新整理 | 不讀取 body、不驗 Turnstile、不觸碰 D1／限流／模型；共用 Origin gate 仍有效 |

新端點讓快取中仍揭露舊供應商的前端失效，避免在使用者看見舊揭露時，悄悄把問題改送 Cloudflare。
兩條路由都不產生 request log。

### AI 只挑連結，答案由固定模板組成

模型只回 `{"links":["<SITE_CATALOGUE href>", ...]}`，最多採用 3 個既有站內連結。
使用者看到的每句話都由伺服器固定模板組成（固定導語＋各目錄項目的 `lead`）；
模型自由文字、生成的標題、外部網址及不存在的 anchor 一律不呈現。

只接受 `{ question, turnstileToken }` 兩個欄位，body 上限 2 KiB，問題 4 到 200 字。執行順序為：

1. 敏感關鍵詞先回固定安全出口，不驗 Turnstile、不算額度、不呼叫模型。
2. 個人簽證、法律、醫療或稅務判定回 `official_exit`，依主題提供既有官方查核入口，同樣不呼叫模型。
3. 缺 `CF-Connecting-IP` 回 `400 client_ip_missing`；接著驗 Turnstile hostname/action、HMAC IP 限流。
4. 原子保留每日總額度 `assist_daily_usage(day, count)`，每 Perth 日預設 200 次；額度不足回 `429 assist_daily_cap`。
5. 確認 `AI` binding 及原生模型 ID，缺漏回 `503 assist_not_configured`；最多呼叫一次 `AI.run(...)`。

推論使用 `max_tokens: 1024`、`temperature: 0`、非串流回覆，最多等 20 秒。
Workers AI 必須回含字串 `response` 的物件；格式不符、超出 64 KiB、權限／額度錯誤或逾時都回固定
`502 assist_unavailable`。模型文字不是有效 JSON 或沒有白名單連結，回 `refused` 加站內搜尋／社團入口。
期限到會送取消訊號並停止等待；已開始的推論是否產生用量，以 Cloudflare 計費為準。

成功回應的 `kind` 是 `answer`、`official_exit` 或 `refused`，統一帶 `provider: 'cloudflare'` 供前端核對此路由；
`official_exit` 仍是 Worker 固定前置分類結果，這個欄位不代表已執行模型推論。
每日超額另回 `over_cap`。不記問題、模型回覆、Turnstile token、IP 或每次請求資料；D1 只保留一天一列的計數。

### 原生 binding 設定

`wrangler.jsonc` 頂層及 `env.production` 均包含：

```json
{
  "ai": { "binding": "AI" },
  "vars": {
    "CLOUDFLARE_ASSIST_MODEL": "@cf/meta/llama-3.1-8b-instruct-fp8",
    "ASSIST_DAILY_CAP": "200"
  }
}
```

此為節錄，不能拿它覆蓋整份設定。模型 ID 必須符合 `@cf/<author>/<model>`；不接受外部模型、gateway 或自訂 URL。
[官方模型頁](https://developers.cloudflare.com/workers-ai/models/llama-3.1-8b-instruct-fp8/)
在 2026-10-09 查核時提供 `messages`、`max_tokens`、`temperature` 及 `response: string` 介面。
本輪尚未實測該模型的中文命中率、延遲與實際用量；換模型前須核對相同介面。

原生 [Workers AI binding](https://developers.cloudflare.com/workers-ai/configuration/bindings/) 不需要外部模型 key，
但仍需 Cloudflare 帳戶、模型權限與用量；真正呼叫 AI 時，問題會送至 Cloudflare。
免費額度及超額價格以 [Workers AI pricing](https://developers.cloudflare.com/workers-ai/platform/pricing/) 為準。
依 [Wrangler environments](https://developers.cloudflare.com/workers/wrangler/environments/)，bindings、vars 與 secrets
不會由頂層繼承到 production，因此兩處相應設定都要保留。

## 邊界

- 所有 POST（含退役端點與 `/api/metrics`）都要求白名單 `Origin`；缺少或不符回 `403 origin_not_allowed`。
  `GET /api/health` 可供無 Origin 的健康檢查，但成功不表示 AI 權限、額度或模型功能正常。
- `TURNSTILE_SECRET_KEY`、`RATE_LIMIT_HMAC_KEY`、`RESEND_API_KEY` 不放 repo、前端、檔案回執或 log。
  AI 不需要模型 API key。Turnstile 與 HMAC secrets 只由遠端路由使用，本機搜尋不需要。
- `contactSubmitEnabled`、`dplusMetricsEnabled`、`accommodationSearchEnabled` 維持既有各自旗標；AI 設定不會替其他功能開關。
- `env.production` 已填正式 D1 ID；頂層故意保留全零，避免忘記 `--env production` 時誤部署。
  既有 D1、Rate Limit namespace 及 Turnstile 應先核對並重用，不要因切換 AI 重建。
- Turnstile hostname/action 是嚴格比對：正式 hostname 為 `www.aussiewhvcompass.com`，action 為 `turnstile-spin-v2`。
- 住宿搜尋不寫 D1；AI 只寫 `assist_daily_usage(day, count)`。`observability.enabled`、`workers_dev`、preview URL 維持停用。
- 此 Worker 也包含 P1-29 官方消息路由及排程；部署整個版本時要一併核對 `0004`、`0005` 等所需 migration，不能只驗 AI 就宣稱整版完成。

## 本機驗證

```powershell
cd worker
npm ci
npm run check
```

`vitest.config.ts` 使用 `remoteBindings: false`；所有 AI 案例提供 mock `AI.run`，不建立遠端 binding session，
不呼叫真實模型。Wrangler 可能印出原生 AI 的通用遠端用量提醒，不能把它當成真實模型測試證據。
一般回歸驗證只需此 mock 流程。

若需手動啟動其他本機 API，先把 `.dev.vars.example` 複製為不受版控的 `.dev.vars`，只填官方測試值或本機隨機值，
再執行 `npx wrangler dev --local`。**`--local` 不會把 Workers AI 變成本地模型**，不得在普通本機測試中意外呼叫新 AI 端點。

## 部署與正式驗收

2026-10-09 這次工作環境的 Wrangler 未登入 Cloudflare，程式變更不能代表已部署或已清除帳戶中的舊 secret。
先完成下列帳戶操作，再把前端從 `local` 改為 `cloudflare`。本輪使用者已要求移除外部模型並改用 Cloudflare；
是否有新資源或超出既有範圍的付費設定，依實際帳戶狀態與 `docs/SPEC.md` §0 核對，不重建已存在資源。

1. 在有存取權的終端機執行 `npx wrangler whoami`，核對正式 Worker、D1、Turnstile 與域名。
   先用 `npx wrangler d1 migrations list DB --remote --env production` 核對現有 schema；
   目前整版 Worker 需要 repo 中 `0001` 至 `0005` 的 migration。若仍有未套用項目，先審核完整變更與既有部署狀態，
   再使用 `npx wrangler d1 migrations apply DB --remote --env production`；不要盲目再建立 D1。
2. 核對 production 的 `ai.binding: 'AI'`、原生模型權限、`ASSIST_DAILY_CAP`、既有限流及 Turnstile hostname/action。
   既有 Turnstile/HMAC secrets 若已存在，不要重新輸入或輪替。只有缺少時才在私有終端機以互動式
   `npx wrangler secret put TURNSTILE_SECRET_KEY --env production` 或
   `npx wrangler secret put RATE_LIMIT_HMAC_KEY --env production` 設定；不貼到聊天、不寫入版控。
3. 完成根目錄 `scripts/check.ps1`，在 `worker/` 執行 `npx wrangler deploy --env production`。
   這會發布整個 Worker，也會更新其他既有路由／排程；一併驗證 P1-29 的所需 schema 及正式回應。
4. 用正式 Origin 驗證舊 `POST /api/assist` 回 `410 assist_endpoint_retired`，新
   `POST /api/assist/cloudflare` 用無效 token 回 Turnstile 4xx、陌生 Origin 回 403，且不呼叫模型。
   再用少量受控、真實 Turnstile 請求驗收中文導覽、白名單結果、固定文案、延遲及用量；每日限額／高頻限流用 mock 測試證明，
   不為了測限流去消耗大量真實推論。記錄不含問題、token、secret 的必要部署回執。
5. 新 Worker 驗收後，刪除帳戶中的舊模型 secret：
   `npx wrangler secret delete MINIMAX_API_KEY --env production`。
   此動作只移除 Cloudflare 端儲存的舊 secret；如需撤銷原供應商帳戶的金鑰，另在原供應商管理介面處理。
   程式已不讀舊設定，刪除遠端 secret 的完成狀態必須由實際回執確認。
6. 保留 `assistMode: 'local'` 直到前述驗收完成，再將前端改為 `assistMode: 'cloudflare'`，
   核對送出前揭露、About 資料說明及 `apiBaseUrl`／公開 site key，同批更新資產版本、產物與完整檢查。
   用正式網頁驗收本機搜尋不送 AI、明示確認後只有一次 `/api/assist/cloudflare`、`credentials: 'omit'`、取消不重繪、失敗保留站內入口。
7. 在 DECISIONS／ROADMAP 記錄實際完成與未完成項目；只有正式回執與前端 E2E 都成立才標示 AI 已上線。

回到本機模式：把 `assistMode` 改回 `local` 並發布前端，保留站內搜尋。
這只停止新版前端提供 AI 送出入口；若要停掉伺服器的所有推論，將 production `ASSIST_DAILY_CAP` 設為 `0` 並重新部署，
此時一般 AI 請求會固定走超額處理，安全與個人判定仍回固定出口，其他 API 不需刪除。
不要以舊 Worker 版本回滾而重新引入已移除的外部模型路徑。

## 啟用交易信（Resend）

Contact API 的確認信走 Resend HTTP API（`POST https://api.resend.com/emails`）。Worker 程式已含 `ResendMailTransport`；**在 domain 驗證與 secret 就緒前，前端 `contactSubmitEnabled` 必須維持 `false`。**

1. 在 [Resend](https://resend.com) 建立帳號，把 `aussiewhvcompass.com` 加為 sending domain，並依儀表板指示完成 DNS（SPF / DKIM；有要求再加 DMARC）。
2. Domain 狀態變為 Verified 後，建立 API key（權限只要寄信即可）。
3. 在本機 `worker/` 互動式寫入 secret（不要 echo、不要貼進聊天或檔案）：
   `npx wrangler secret put RESEND_API_KEY --env production`
4. 確認 `wrangler.jsonc` 的 `MAIL_FROM` 為已驗證網域上的位址（預設 `noreply@aussiewhvcompass.com`）。若要另外通知站長，可在 `env.production.vars` 加 `CONTACT_NOTIFY_TO`（例如 About 頁的站長信箱）；owner 信不含 management token，但會設 `reply_to` 為送件人。
5. 重新部署：`npx wrangler deploy --env production`
6. 煙霧：用受控 Turnstile token 打一次 `POST /api/contact`（或本機 mock），確認收件匣有 zh-Hant／en 確認信，且回傳 `emailStatus:"sent"`。Resend dashboard 應看到對應 delivery。
7. **驗證成功後**才把前端打開：
   - `assets/api-config.js` → `contactSubmitEnabled: true`
   - 更新 `about.html`／`lang/en/about` 相關文案（若仍寫「尚未開放送出」）
   - 升資產版本、commit、push

回滾：先把 `contactSubmitEnabled` 改回 `false` 並 push；需要停寄信時可 `npx wrangler secret delete RESEND_API_KEY --env production` 後再 deploy（會回到 DisabledMailTransport，案件仍會寫入且 `emailStatus:"queued"`）。

住宿平台另須逐一通過 [`docs/ACCOMMODATION_PROVIDER_ONBOARDING.md`](../docs/ACCOMMODATION_PROVIDER_ONBOARDING.md)；沒有平台合約／書面許可時，不能把 provider mock 或外部入口稱為站內即時房源。

## 2026-10-11 新聞正式啟用紀錄

- 正式 D1 `0004_verified_news.sql`／`0005_news_topics.sql` 均成功；保留舊 CRM schema 與內容。
- `GET /api/news` 支援 `recent|day|week|month`。recent 為 Perth 當日零時往前 89 日；API 缺參數仍預設 day。前台預設近 90 天，不能把不同發布日期的資料說成本月新聞。
- 來源 feed＋原文保留白名單、大小、日期、標題與 SHA-256 gate；總下載期限 12 秒含 headers＋完整 bounded body，逾時不阻塞後續來源。
- 首次真資料匯入由只綁定正式 D1 的 loopback 管理 executor 執行，8 則 CAV 通過；Scamwatch 403、JSA／Health timeout 保留來源異常。執行位置是本機 workerd，不代表 Cloudflare 出站結果。
- 2027-01-02 本機 curl 複查，原 NewsBot 含網址的 User-Agent 在 Scamwatch、JSA 回傳 403，Health 首次 30 秒逾時、重試 403，CAV 回傳 200。改用 `AussieWHVCompass/1.0`，四個原訂閱網址和各一篇文章都回傳 200。保留原機關、網域限制和文章驗證。正式 Worker 的出口 IP 仍可能影響結果。
- 正式排程保留 `47 */6 * * *` 新聞同步及 `17 3 * * *` 既有保留期清理；自然 Cron 首次執行與來源恢復仍待讀回。沒有新增 public sync route、放寬 WAF/CORS 或呼叫模型。
- 版本與發布、公開網頁回放證據見 `docs/DECISIONS.md` D-2026-10-11-01；回滾 Worker 時通常保留新增的新聞 schema，不用整庫 Time Travel 回退 CRM。

## 免費職缺與 Adzuna AU

`jobs.html` 只讀本站 D1。訪客搜尋、翻頁、地圖和下列測試都不消耗 Adzuna 額度。開源範圍是程式，職缺內容仍屬原提供者。請勿把 API 回應、資料庫、含金鑰的 URL 或真實職缺加入 Git。

### 本機驗證

從 repo 根目錄執行，無須任何金鑰。

```sh
cd worker
npm ci
npx wrangler types
npx wrangler d1 migrations apply DB --local
npm run typecheck
npm test
cd ..
python3 scripts/build_seo.py --check
python3 scripts/build_search.py --check
node --test scripts/test_map_postcode_regression.cjs
node scripts/test_job_router.mjs
node scripts/test_news_ui.mjs
```

瀏覽器驗證使用獨立的 Playwright 與 Leaflet。以下測試會攔截所有請求，從本機提供網頁、Leaflet 和合成 JSON。地圖底圖不連網，測試檢查標記、來源連結、手機寬度與空結果。輸出是渲染後的 HTML 和 JSON。

```sh
npm install --prefix /tmp/jobs-browser playwright leaflet@1.9.4
/tmp/jobs-browser/node_modules/.bin/playwright install chromium
NODE_PATH=/tmp/jobs-browser/node_modules QA_DIR=/tmp/jobs-qa node scripts/test_jobs_browser.cjs
```

可用 `CHROMIUM_PATH` 指定現有的 Chromium 執行檔。Worker 測試透過 `jobsFetch` 注入合成回應，並在本機 D1 驗證排程、授權、額度、去重、到期與查詢。更新 `assets/postcodes.js` 時，在 worker 目錄執行 `node generate-postcodes.mjs` 更新衍生的 `src/job-postcodes.json`，npm test 會檢查兩者一致。

### 正式環境設定（以下指令會變更遠端）

在 worker 目錄執行。先確認帳戶剩餘額度，並使用獨立的高熵隨機值作為手動同步憑證。三個值只放 Worker secrets，勿放前端或 wrangler.jsonc。

```sh
npx wrangler d1 migrations apply DB --remote --env production
npx wrangler secret put ADZUNA_APP_ID --env production
npx wrangler secret put ADZUNA_APP_KEY --env production
npx wrangler secret put JOBS_SYNC_TOKEN --env production
```

手動同步會消耗真實額度。管理端須提供本站允許的 Origin 和獨立 Bearer token。以下假設管理端已安全載入 JOBS_SYNC_TOKEN。Worker 以固定長度 SHA-256 摘要做 timingSafeEqual 比較，未設定 token 時拒絕所有手動操作。沒有前端管理按鈕。

```sh
curl -X POST https://api.aussiewhvcompass.com/api/jobs/sync \
  -H 'Origin: https://www.aussiewhvcompass.com' \
  -H "Authorization: Bearer ${JOBS_SYNC_TOKEN}"
```

### GeoNames

地名與郵遞區號索引改編自 [GeoNames](https://www.geonames.org/) 的 [AU.zip](https://download.geonames.org/export/zip/AU.zip)（2027-01-02 下載）。依[資料集授權聲明](https://download.geonames.org/export/zip/readme.txt)採用 [CC BY 4.0](https://creativecommons.org/licenses/by/4.0/)，可署名再散布。本站將地名轉為大寫、合併重複資料，並將座標分格與取整。

在 worker 目錄執行 `node generate-localities.mjs /path/to/AU.zip`，需要 unzip。加上 `--check` 可離線檢查生成檔。腳本驗證此次下載的 SHA-256。上游若已更新，請先核對來源、授權、內容與日期，再同步更新摘要值、索引及署名。僅在州別明確、地點具體且未提供郵遞區號時推估。州別與地名唯一對應時優先採用，同名多碼時維持待確認。僅在索引查無地名且地名為單一英文字詞時，才檢查附近九格中精度等級至少 4 的座標，8 公里內必須只有一個一致的郵遞區號。地名中心點不代表實際工作地址。

`POST /api/jobs/retag` 沿用手動同步的 Origin 與 Bearer 驗證，無須 Adzuna 金鑰，不呼叫外部服務或變更同步帳本。每批透過內部 Worker 綁定讀取及更新最多 85 筆，試用上限 1,250 筆最多 15 批。依既存職稱、類別、摘要及地點重判 active 與 pending 資料，無法復原原廣告未保存的欄位。不相關或無法分類者轉為 hidden，其餘保留狀態及時間。回傳 `{ok, scanned, updated, hidden}`。分批提交，中斷可重跑。

### 額度與資料生命週期

- 沿用新聞排程 `47 */6 * * *`。每日 UTC 00:47（伯斯 08:47）同時啟動新聞與職缺同步，06:47、12:47、18:47 UTC 只同步新聞。UTC 03:17 的保留期清理維持獨立。兩個同步都結束後才回報例外，任一方失敗不會取消另一方。
- 以 `scheduledTime` 判定時段，跨 UTC 日的舊事件不補跑職缺。D1 以單一 SQL 在 `job_sync_runs` 登記當日首次自動執行，重送或並行觸發都不重跑。即使跳過、失敗或中斷，也等下一天才再自動執行。手動同步可獨立啟動。
- `JOBS_DAILY_CALLS` 預設 2，0 或超出 1–8 時暫停。排程最多使用 UTC 當日前 4 查，手動每次 1 查。首查西澳，後續全澳，每查 50 筆，按日輪換農場採收、肉品加工、工廠倉儲、餐旅、清潔房務、營建。依職稱搭配來源分類與摘要判讀，排除專業管理職與無法歸類者。同輪重複職缺若同時出現 eligible 與 not 則標 maybe。
- `job_sync_runs` 同時是額度帳本，不能清除。D1 在發送前以單一 SQL 預留額度，相隔超過 120 秒才允許下一輪，每輪最多 4 查，低於每分鐘 5 查。無重試、無跟隨重新導向。失敗時只退還尚未交給 fetch 的額度，中斷時保留預留量，避免重複計費。試用共 25 查，已在 Worker 外使用 1 查，兩組 vars 與程式預設的 `JOBS_TRIAL_LIMIT` 均為 24，包含此 D1 已用次數。若另有外部用量，請相應下調。各資料庫無法共用計數。距上次成功同步超過 3 天時，網頁會提示更新可能暫停。從零開始每天 2 查可用 12 天，之後記錄 skipped，需另行確認後續授權。額度或冷卻受限時手動回 429。缺 Adzuna 金鑰記錄 skipped，不送出請求。
- 當日已用 5 查時，可暫將每日上限提高至 6，手動同步一次後立即恢復 2。第 5–8 查僅供手動使用，仍受試用總額與冷卻限制。
- 失敗時 `job_sync_runs.reason` 存 JSON，保留階段代碼 `reason`，另記 `errorName`、本次請求起算的 `elapsedMs`、HTTP `status`、`contentType`。若完整讀取後無法解析 JSON，另記 `excerpt`，先遮罩憑證、網址及常見電郵與電話，再取前 200 字。診斷僅存於 D1，手動回應只提供失敗代碼與預留量，公開 API 不提供診斷。舊紀錄及跳過原因仍為純文字。
- 共用排程遵守 [Workers Free 子請求限制](https://developers.cloudflare.com/workers/platform/limits/#subrequests)。4 個新聞來源各取 1 份 feed、最多驗證 8 篇，共 36 次外部請求。額外重新導向共限 10 次，留給 Adzuna 最多 4 次，合計最多 50 次。D1 另計內部請求，新聞最多 32 次寫入及 4 次狀態批次，職缺最多 6 次（登記、到期維護、預留、首次樣本、結果批次、失敗紀錄），合計最多 42 次。
- [D1 Free 查詢限制](https://developers.cloudflare.com/d1/platform/limits/) 按批次內各 SQL 分開計算。新聞最多 32 + 4 × 2 = 40 條。職缺登記 1、到期維護 2、預留 1、首次診斷 1、職缺批次 3、成功紀錄 1，共 9 條。即使批次失敗再記錄 1 條，合計最多 50 條。以 `json_each` 建立新職缺、綁定來源 ID、依序更新，同批提交成功紀錄。職缺單條 SQL 最多綁定 12 個參數，低於上限 100。
- 兩者共用一次 10 ms CPU 預算。新聞沿用 feed 1 MB、文章 320 kB 上限。職缺每查取第 1 頁（`results_per_page=50`、`sort_by=date`），回應上限 512 KiB、每查逾時 15 秒，預設最多處理 100 筆、最高 200 筆，摘要最多 180 字元，批次寫入，不做全文索引或外部地理編碼。等待網路與 D1 的時間不計 CPU。本機測試能驗證請求上限，實際 CPU 仍需觀察正式環境，必要時調低 `JOBS_DAILY_CALLS`。
- 套用 0007 後，成功與失敗的每輪 `job_sync_runs.rejection_counts` 以 JSON 記錄各類拒收筆數，每筆只計首個原因。`job_sync_debug.response_shape` 只在首次收到回應時寫入一次，即使整輪失敗也保留。僅記錄已知欄位與型別、官方主機、遮罩路徑及已知參數名稱，未知名稱歸為 other。兩者都不由公開 API 提供。
- 先比對來源與歷史 ID。公司、具體地點、州別與郵遞區號完整且一致時，再以正規化公司、職稱、地點、州別和郵遞區號比對 14 天內的職缺。疑似含聯絡資訊的公司與摘要留空，職稱、地點或轉址網址有疑慮則略過該筆。轉址路徑、查詢參數與片段會重複解碼檢查，僅對職缺 ID、時間戳與特定追蹤欄位放行符合格式的長數字。官方數字 ID 路徑支援 `/details/` 與 `/land/ad/`，入庫及公開回傳前移除 `utm_source` 與 `app_id`。地點採用顯示名稱與 area 階層中的州名、州縮寫和明示郵遞區號。缺少郵遞區號時使用上述 GeoNames 索引。模糊地點標 maybe，僅依來源 ID 去重。每頁可略過個別無效資料，格式錯誤或非空頁全部格式無效則整輪失敗，不寫入職缺或更新最後成功時間。
- 每次排程或已授權手動同步先獨立維護到期狀態，停用擷取、缺金鑰、額度耗盡或同步失敗時仍執行，不消耗 API 額度。只按各筆最後成功看見的時間計算，滿 14 天轉 pending，滿 30 天轉 hidden，兩者都不公開。不因失敗次數或空回應整批下架，不刪除資料，再次出現可恢復。若排程本身停止，到期維護會在下次執行時補上。
- `GET /api/jobs?state=WA&category=farm&eligibility=maybe&keyword=fruit&page=1` 每頁 12 筆，以 hasMore 翻頁，無總數。417 採 2026-08-29 清單的 regional 與旅宿餐飲三表聯集，按推定職類選用。郵遞區號或地點不明時標 maybe，工廠倉儲標 unknown，農場、肉品加工與營建比對 regional，餐旅與清潔比對旅宿餐飲清單。eligible 與 not 只是該類地區與職稱初篩。庫內無官方 462 郵遞區號表，462 未評估。
