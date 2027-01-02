#!/usr/bin/env python3
"""Build a same-origin, client-side search index from the public HTML pages.

Index contract (assets/search-index.js, consumed by assets/main.js search-core and
scripts/test_search.mjs):
- one "本頁總覽" entry per page (keywords = page alias) plus one entry per <h2> section;
- extra pages outside PAGES (EXTRA_PAGES) get a fixed page title and href base;
- elements carrying data-search-entry="標題|#錨點" inside <main> become their own entry
  (used by the homepage clarifier exits); the element must carry the same id as the anchor;
- INTENT_SYNONYMS (keyed by href) are written into the entry's "synonyms" field: colloquial,
  Simplified-Chinese and English ways of asking the 48 quick-answer questions. The client scores
  synonyms at 0.7 of an original-text hit;
- entries that are navigation hubs (quick-answers, *-first-action evidence cards, clarifier exits)
  carry "hub":1 so the client can down-weight them.
- the wire payload deduplicates (page, pageTitle) pairs in "pages"; a fixed JS suffix restores
  every entry's original string metadata and removes "pages" before consumers read the index.
  Python consumers use parse_index(), which decodes the fixed wrapper without executing JS.
"""

from __future__ import annotations

import argparse
import json
import re
import sys
from html.parser import HTMLParser
from pathlib import Path
from job_guides import JOB_GUIDES
from build_task_answers import load as load_task_answers, search_answer


ROOT = Path(__file__).resolve().parent.parent
OUTPUT = ROOT / "assets" / "search-index.js"
VERSION = "2026-10-11"
TASK_DATA = load_task_answers()
TASK_BY_HREF = {a["href"]: a for a in TASK_DATA["answers"]}
# P0-9 驗收 8：索引檔大小增加不得超過改版前（178,908 bytes）的 30%。
MAX_INDEX_BYTES = 232580
INDEX_PREFIX = "window.WHV_SEARCH_INDEX = "
INDEX_SUFFIX = (
    ";(function(i){i.entries.forEach(function(e){var p=i.pages[e.page];"
    "if(e.f){e.title=e.f[0]||'本頁總覽';e.href=(e.f[1][0]==='#'?p[0]:'')+e.f[1]||p[0];"
    "e.text=e.f[2];e.keywords=e.f[3]||'';delete e.f;}"
    "e.page=p[0];e.pageTitle=p[1];});delete i.pages;})(window.WHV_SEARCH_INDEX);\n"
)
INACTIVE_UI_SENTINELS = {
    "情境載入中",
    "需求已由後端接收",
    "管理已送出的需求",
    "繼續上次閱讀",
}
# 內容頁在前、首頁最後：同分時內容段落排在首頁出口卡之前。
PAGES = [
    "why.html",
    "visa.html",
    "resume-builder.html",
    "harvest-calendar.html",
    "map.html",
    "faq.html",
    "visa-days.html",
    "rules-2027.html",
    "official-links.html",
    "prep.html",
    "simulator.html",
    "cost.html",
    "housing.html",
    "bunbury.html",
    "kangaroo.html",
    "market.html",
    "free.html",
    "work.html",
    "scam.html",
    "english.html",
    "health.html",
    "leave.html",
    "pr.html",
    "communities.html",
    "starter-route.html",
    "forum.html",
    "sunset.html",
    "wa-live.html",
    "news.html",
    "jobs.html",
    "processor-directory.html",
    *JOB_GUIDES,
    "about.html",
    "index.html",
]
# 非繁中主線頁：固定頁名（以「（英文）」標示）與 href 基底。
EXTRA_PAGES = {
    "lang/en/visa/index.html": {"href": "lang/en/visa/", "pageTitle": "462 Work and Holiday（英文）"},
}
ALL_PAGES = PAGES + list(EXTRA_PAGES)
ALIASES = {
    "processor-directory.html": "肉品 包裝廠 packing shed abattoir 應徵",
    **dict.fromkeys(JOB_GUIDES, ""),
    "free.html": "離澳免費二手版 免費二手板 免費贈送 送物 搬家 出清 同城 面交 二手 生活補給 giveaway free stuff",
    "index.html": "澳洲打工度假 WHV 攻略 導覽 工具 搜尋",
    "why.html": "適不適合 自我探索 價值觀 心理 快思 慢想 決定 出發",
    "resume-builder.html": "英文履歷 求職信 應徵信 resume CV cover letter email PDF",
    "map.html": "集簽地圖 郵區 postcode",
    "harvest-calendar.html": "本月該去哪 採收季節 月曆 西澳 WA Eastbrook Manjimup 農場",
    "faq.html": "新手常見問題 FAQ 台灣 打工度假",
    "visa-days.html": "集簽計算機 88天 120天 179天 出勤 薪資單",
    "rules-2027.html": "二簽三簽 登記 抽選 邀請 過渡期 2027 新制",
    "official-links.html": "官方網站 申訴 急難救助 Bond DASP VEVO",
    "visa.html": "417 首簽 一簽 二簽 三簽 集簽 88天 120天 179天 指定工作 郵遞區號",
    "prep.html": "出發 行李 TFN 銀行 開戶 手機 SIM 落地 清單",
    "simulator.html": "澳洲打工度假 模擬器 生存遊戲 抵澳30天 情境 租屋 找工作 payslip 緊急 預算",
    "cost.html": "生活費 薪水 存錢 稅 超市 便宜 吃飯 食譜 買車 二手車 PPSR 衣服 二手衣",
    "kangaroo.html": "kangaroo 袋鼠 WILDCARE",
    "bunbury.html": "找房 租房 中古車 買車 WA",
    "housing.html": "找房 訂房 住宿 hostel share house 合租 bond 押金 房租 看房",
    "market.html": "離澳 出清 初登澳 補給 二手 交換 拍賣 marketplace gumtree ebay 買賣",
    "work.html": "找工作 求職 履歷 CV 農場 雇主 薪資 欠薪 Fair Work 證照 白工",
    "scam.html": "詐騙 騙錢 欠薪 黑工 威脅 性騷擾 求助 報案 救濟",
    "english.html": "英文不好 英語 面試 工作 口說 聽力 學習",
    "health.html": "看醫生 GP 診所 急診 保險 Medicare 心理 壓力 受傷 緊急",
    "leave.html": "回台 離澳 報稅 tax 退休金 super DASP 退租 清單",
    "pr.html": "永居 移民 PR 雇主擔保 技術移民 留澳",
    "communities.html": "社團 社群 群組 找人 line facebook reddit 在地 認識 朋友 公開討論 微信",
    "news.html": "新聞 消息 最新 今天 本週 本月 工作 租屋 防詐 健康 官方 來源 關鍵字",
    "forum.html": "討論區 社群 問答",
    "sunset.html": "sunset 晚霞 沙灘",
    "starter-route.html": "新手路線 行前清單",
    "wa-live.html": "WA Perth 西澳即時報",
    "jobs.html": "Adzuna 職缺地圖",
    "about.html": "關於 合作 幫忙 聯絡 email 需求單 贊助 授權 免責 回饋",
    "lang/en/visa/index.html": "462 中國 大陸 抽籤 名額 Work and Holiday 學歷 英文",
}
# 意圖同義詞：以 12 頁 48 題 quick-answer 問題為單位（scratchpad site-seeds.md §A），每題 3–6 個口語寫法，
# 詞源為 questions.md §D 60 組（含台灣口語、中國用語、英文原詞與城市繁簡英對照）。
# key 是索引裡的 href；--check 會確認每個 key 都對得到一筆 entry。
INTENT_SYNONYMS = {
    "prep.html#first-city": "第一站 落地城市 去哪個城市 城市比較 先去哪",
    "cost.html#runway": "無收入緩衝 錢能撐多久 找工空窗 沒工作幾週",
    # why.html
    "why.html#quick-title": "適不適合 我適合嗎 該不該去 值不值得 還缺什麼 準備好了嗎 8題快思",
    "why.html#slow-title": "想逃 逃離現狀 只是想逃 跟家人談 伴侶反對 父母反對 底線 退場方案 慢想",
    "why.html#after-reflection": "做完測驗 下一步 還是不確定 補資料",
    # visa.html
    "visa.html#first": "能不能申請 可以申請嗎 我能申請嗎 資格 年齡限制 幾歲 財力證明 存款證明 5000澳幣 打工度假簽證 WHV 打工簽 Working Holiday",
    "visa.html#apply": "怎麼申請 自己申請 送件 ImmiAccount 申請流程 申請步驟 体检 體檢 HAP",
    "visa.html#processing": "簽證還沒下來 等下簽 下簽很慢 申請進度 審理時間 processing times",
    "visa.html#where": "算不算集簽 能不能集簽 指定工作 specified work 郵遞區號 postcode 農場簽 三個月農場 偏遠地區 regional",
    "visa.html#evidence": "集簽證明 雇主證明 1263 工作證明 payslip證明 二簽文件 留什麼證明 存證據",
    "visa.html#second": "二簽 三簽 集二簽 集簽 88天 179天 second visa third visa 2nd visa 農場簽 簽證到期 延簽 續簽 簽證過期 快到期 簽證快到了",
    "visa.html#counting": "88天怎麼算 120天 120 天 120天怎麼算 天數怎麼算 集簽天數 算天數 二簽要幾天 三個月 六個月 幾天",
    "visa.html#sixmonth": "同一雇主 六個月限制 6個月 換老闆 換分店 8547 同雇主",
    "visa.html#protect": "欠薪 拖欠薪水 少給薪水 壓薪水 薪水沒給 薪水太低 underpayment wage theft 剝削 壓榨 拖欠工資 Fair Work FWO 檢舉老闆 投訴雇主 勞工局",
    # prep.html
    "prep.html#timeline": "簽證還沒下來 核准前 出發前準備 行前 時間軸 幾個月前 機票",
    "prep.html#72h": "剛落地 落地72小時 下飛機 第一天 剛到澳洲 落地第一週 初到",
    "prep.html#first-week": "三大號 三大件 門號 銀行開戶 TFN 稅號 tax file number myGov super 先辦哪個 落地三件事 電話卡 SIM eSIM",
    "prep.html#checklist": "行李清單 打包 帶什麼 漏東漏西 清單 checklist 行李 成藥",
    "prep.html#money": "錢怎麼帶 帶現金 帶多少現金 匯款過去 外幣帳戶",
    # cost.html
    "cost.html#cost-first-action": "薪水合法嗎 薪水合不合法 最低時薪 基本工資 minimum wage award PACT 時薪多少",
    "cost.html#wage": "薪水多少 時薪 一小時多少 casual 臨時工 薪資單 payslip 工資條 casual loading",
    "cost.html#math": "存得到錢嗎 存錢 存多少 收支 壓力測試 一週花多少 生活費 存不到錢 花費",
    "cost.html#budget": "沒錢 缺錢 錢不夠 帶多少錢 要帶多少錢 要帶多少 起步資金 沒錢了 錢花完 剛去要多少錢 澳幣 澳元 AUD",
    "cost.html#food": "吃飯省錢 吃什麼 泡麵 煮飯 超市 便宜 食材 省錢 伙食費 Coles Woolworths",
    "cost.html#car": "買車 賣車 買二手車 二手車 付款前 PPSR VIN 查車 過戶 rego 車況 查貸款 贓車 開車 駕照 強制險 CTP 車子 買車要注意什麼 NAATI 國際駕照 买车",
    "cost.html#exchange": "換匯 匯款 匯回台灣 匯回國 電匯 Wise 匯率 外幣帳戶",
    "cost.html#tax": "扣稅 稅率 退休金 super 養老金 backpacker tax 打工度假稅",
    # housing.html
    "housing.html#book": "短住 今晚住哪 沒地方住 落腳處 Airbnb 青旅 hostel 背包客棧 backpacker YHA 訂房 過渡住宿 短租 民宿",
    "housing.html#find": "share house 合租 分租 雅房 群租 合租房 sharehouse 整租 lease 租屋 租房 找房 租整間 室友",
    "housing.html#rental-brief": "租屋含不含bills 包bills 包帳單 包水電 入住日 家具 傢俱 找房條件 含網路",
    "housing.html#bond": "押金 bond 保證金 deposit 訂金 誠意金 先付押金 押金先給嗎 押金安全嗎 退押金",
    "housing.html#contract": "租約 agreement 合約看不懂 租金 修繕 退租 二房東 sublet 轉租 head tenant",
    # market.html
    "market.html#market-tool-title": "出清 賣東西 離澳出清 補齊生活用品 刊登草稿 二手交換 跳蚤 二手買賣",
    "market.html#platforms-title": "Gumtree Marketplace 二手平台 買二手 哪裡買二手 二手網站",
    "market.html#safety-title": "多匯一筆 先付訂金 交易詐騙 退款 假買家 溢付",
    # work.html
    "work.html#channels": "哪裡找工作 找不到工作 找工 求職平台 Seek Indeed 投履歷 工作去哪找 找工作 沒工作",
    "work.html#commute": "沒車找工 沒車怎麼找工 無車工作 早班公車 晚班回家 通勤 雇主接送 交通費 找工沒車",
    "work.html#payslip-help": "工資有問題 薪資有問題 沒薪資單 沒payslip 拿不到薪資單 薪資單有問題 現金領薪 領現金 工時證據",
    "work.html#verify": "雇主合法嗎 這工合法嗎 這份工作合法嗎 查雇主 ABN 查核 offer 假工作 正規嗎 白工 合法工",
    "work.html#seasons": "這個月有什麼工作 採收季 季節 農場 採果 picking packing 包裝廠 果園 肉廠 meat works abattoir working hostel",
    "work.html#injury": "工作受傷 職災 工傷 現場不安全 workers compensation 受傷了",
    "work.html#certs": "證照 RSA 白卡 white card RSG forklift 堆高機 先考什麼",
    "work.html#resume": "履歷 resume CV cover letter 推薦人 reference 澳式履歷",
    # scam.html
    "scam.html#scam-first-action": "催匯款 催我匯款 催簽名 交證件 扣護照 先付錢 一直催",
    "scam.html#help": "已經匯款 匯款了 被騙了 被騙 資料外洩 帳號外洩 Scamwatch 通報 報案 檢舉詐騙 被騙怎麼辦",
    "scam.html#job": "黑工 現金工 cash job cash in hand 沒payslip 沒薪資單 先付費 繳押金 ABN領薪 假承攬 sham contracting 無薪試工 試工 unpaid trial 介紹費 黑中介",
    "scam.html#rent": "假房東 租屋詐騙 rental scam 看不到房 不讓看房 房東在國外 寄鑰匙 先付bond",
    "scam.html#chinese": "假移民局 假使館 公檢法 公检法 包裹詐騙 安全帳戶 假電話 冒充",
    # english.html
    "english.html#reality": "英文不好 英文很爛 英文差 英文不好可以去嗎 不會英文 英語不夠用 英文很差 英文爛",
    "english.html#before": "出發前練英文 練什麼 自我介紹 電話應答 時間不多 面試英文",
    "english.html#work-english": "工作要多少英文 英文程度 需要多少英文 英文要求 聽說讀寫",
    "english.html#after": "免費練英文 語言交換 圖書館 會話 語言學校 ELICOS 遊學 半工半讀",
    # health.html
    "health.html#emergency": "000 緊急電話 報警 救護車 生命危險 嚴重受傷 急診電話 緊急 出事",
    "health.html#health-first-action": "保險怎麼選 保險買哪邊 買保險 OVHC 旅平險 海外保險 打工度假保險",
    "health.html#insurance": "保險 OVHC Bupa Medibank 旅平險 意外險 台灣保險 保險買哪邊 保險買哪家 當地保險",
    "health.html#doctor": "看醫生 生病 GP 家庭醫生 診所 急診 urgent care healthdirect 掛號 bulk billing 生病看哪裡 看病",
    "health.html#mental": "心理 撐不住 憂鬱 焦慮 壓力 想家 崩潰 危機支援 Lifeline 孤單 想回家",
    "health.html#medicare": "Medicare 健保 澳洲健保 停保 公醫",
    "health.html#women": "女生獨旅 女性安全 一個人旅行 獨旅安全 被跟蹤 1800RESPECT",
    # leave.html
    "leave.html#tax": "退稅 報稅 tax return myTax 報税 退税 財政年度 要不要報稅 ATO 退稅季",
    "leave.html#super": "super帳戶 好幾個super 整理super 退休金帳戶 合併 養老金 公積金",
    "leave.html#dasp": "DASP 領回退休金 super退款 離澳退休金 退養老金 super領回 領回super",
    "leave.html#checklist": "離澳清單 退租 關帳戶 離開澳洲 回台灣前 回台 收尾 回國",
    # pr.html
    "pr.html#overview": "PR 永居 綠卡 移民 留下來 拿身分 永久居留 留澳 公開路徑",
    "pr.html#employer": "雇主擔保 482 186 sponsor 提名 擔保簽證 老闆擔保",
    "pr.html#points": "技術移民 分數 EOI 189 190 491 州提名 skills assessment 偏遠地區 regional",
    "pr.html#reality": "找誰問 移民代理 OMARA RMA 律師 代辦",
    # news.html: 官方原文人工核對的提醒。
    "news.html#ausalert-update": "AusAlert 緊急警報 手機警報 澳洲警報",
    "news.html#daylight-saving-update": "夏令時間 daylight saving 冬令時間 時差 調時鐘 10月4日",
    "news.html#vic-rental-update": "VIC租屋新制 維州租屋改革 租屋申請費 押金求償 10月13日",
    "news.html#investment-scam-update": "投資群組詐騙 假新聞投資 保證獲利 提領費",
    # index.html
    "index.html#communities-title": "社團 群組 群 LINE群 微信群 討論 同鄉會 伯斯 珀斯 Perth 墨爾本 墨尔本 Melbourne 布里斯本 布里斯班 Brisbane 雪梨 悉尼 Sydney 阿德雷德 阿德莱德 Adelaide 達爾文 达尔文 Darwin 荷巴特 霍巴特 Hobart 坎培拉 堪培拉 Canberra 黃金海岸 Gold Coast 凱恩斯 Cairns 塔斯 Tasmania",
    "visa.html#whm-transition": "12/1 登記 二簽登記 三簽登記 二簽新制 三簽新制 邀請 過渡期",
    "lang/en/visa/#whm-transition": "WHM registration invitation second visa third visa transition 120 days",
    "lang/en/visa/#counting": "counting specified work 88 days 120 days 179 days",
    # lang/en/visa/
    "lang/en/visa/#choose": "462 抽籤 抽签 EOI ballot 名額 5000 中國護照 大陸 Work and Holiday 462抽籤 学历 學歷 Functional English 462签",
}


def compact(value: str) -> str:
    return re.sub(r"\s+", " ", value).strip()


def find_inactive_states(value: str) -> list[str]:
    return sorted(sentinel for sentinel in INACTIVE_UI_SENTINELS if sentinel in value)


def is_hub(href: str) -> bool:
    return bool(re.search(r"#(?:quick-answers|[a-z]+-first-action|exit-[a-z-]+)$", href))


class PageParser(HTMLParser):
    SKIP_TAGS = {"script", "style", "svg", "nav", "footer", "noscript"}
    VOID_TAGS = {"area", "base", "br", "col", "embed", "hr", "img", "input", "link", "meta", "param", "source", "track", "wbr"}

    def __init__(self, page: str) -> None:
        super().__init__(convert_charrefs=True)
        self.page = page
        self.in_main = 0
        self.skip_depth = 0
        self.has_exit_safety = False
        self.heading: dict[str, object] | None = None
        self.h1 = ""
        self.preface: list[str] = []
        self.sections: list[dict[str, object]] = []
        self.current: dict[str, object] | None = None
        self.entry: dict[str, object] | None = None
        self.entries: list[dict[str, object]] = []

    def handle_starttag(self, tag: str, attrs: list[tuple[str, str | None]]) -> None:
        attrs_dict = dict(attrs)
        if tag == "main":
            self.in_main += 1
            return
        if not self.in_main:
            return
        if self.skip_depth:
            if tag not in self.VOID_TAGS:
                self.skip_depth += 1
            return
        # The homepage repeats the same safety notice on every exit card.
        if attrs_dict.get("class") == "clarifier-exit-safety":
            if self.has_exit_safety:
                self.skip_depth = 1
                return
            self.has_exit_safety = True
        # Use a concise local-search synopsis for long cross-linked policy notices.
        if "data-search-summary" in attrs_dict:
            self.handle_data(str(attrs_dict["data-search-summary"] or ""))
            if tag not in self.VOID_TAGS:
                self.skip_depth = 1
            return
        if tag in self.SKIP_TAGS or "data-search-ui" in attrs_dict or "hidden" in attrs_dict:
            if tag not in self.VOID_TAGS:
                self.skip_depth = 1
            return
        if self.entry is not None:
            if tag not in self.VOID_TAGS:
                self.entry["depth"] += 1
            return
        spec = attrs_dict.get("data-search-entry")
        if spec is not None:
            title, sep, anchor = str(spec).partition("|")
            title = compact(title)
            if not sep or not title or not anchor.startswith("#") or attrs_dict.get("id") != anchor[1:]:
                raise ValueError(f'{self.page}: data-search-entry must be "標題|#id" and the element must carry that id: {spec!r}')
            self.entry = {"title": title, "id": anchor[1:], "parts": [], "depth": 1}
            return
        if tag in {"h1", "h2"}:
            if tag == "h2":
                self.finish_section()
            self.heading = {"tag": tag, "id": attrs_dict.get("id", ""), "parts": []}

    def handle_endtag(self, tag: str) -> None:
        if not self.in_main:
            return
        if self.skip_depth:
            self.skip_depth -= 1
            return
        if self.entry is not None:
            self.entry["depth"] -= 1
            if self.entry["depth"] == 0:
                self.entries.append({
                    "title": str(self.entry["title"]),
                    "id": str(self.entry["id"]),
                    "text": compact(" ".join(self.entry["parts"])),
                })
                self.entry = None
            return
        if self.heading and tag == self.heading["tag"]:
            title = compact(" ".join(self.heading["parts"]))
            if tag == "h1":
                self.h1 = title
            elif title:
                self.current = {"title": title, "id": self.heading["id"], "parts": []}
            self.heading = None
        if tag == "main":
            self.finish_section()
            self.in_main -= 1

    def handle_data(self, data: str) -> None:
        if not self.in_main or self.skip_depth:
            return
        text = compact(data)
        if not text:
            return
        if self.entry is not None:
            self.entry["parts"].append(text)
        elif self.heading is not None:
            self.heading["parts"].append(text)
        elif self.current is not None:
            self.current["parts"].append(text)
        else:
            self.preface.append(text)

    def finish_section(self) -> None:
        if self.current is None:
            return
        parts = self.current["parts"]
        # Keep one copy of identical labels and notices within each card list.
        if (self.page, self.current["id"]) in {
            ("communities.html", "community-results-title"),
            ("kangaroo.html", "parks"),
            ("work.html", "seasons"),
            ("scam.html", "job"),
            ("news.html", "news-important-title"),
        }:
            parts = dict.fromkeys(parts)
        text = compact(" ".join(parts))
        if self.page == "index.html" and self.current["id"] == "communities-title":
            # Each regional link ends with the same public discussion disclaimer.
            notice = "公開在地討論・非 WHV 專屬・無合作關係"
            first, separator, rest = text.partition(notice)
            text = first + separator + rest.replace(" " + notice, "")
        self.sections.append({"title": self.current["title"], "id": self.current["id"], "text": text})
        self.current = None


def meta_value(source: str, pattern: str, page: str) -> str:
    match = re.search(pattern, source, re.IGNORECASE | re.DOTALL)
    if not match:
        raise ValueError(f"{page}: missing metadata")
    return compact(match.group(1))


def make_entry(page: str, page_title: str, title: str, href: str, text: str, keywords: str) -> dict[str, object]:
    entry: dict[str, object] = {
        "page": page,
        "pageTitle": page_title,
        "title": title,
        "href": href,
        "text": text[:4000],
        "keywords": " ".join(word for word in dict.fromkeys(keywords.split())
                             if word not in page_title and word not in title and word not in text[:4000]),
    }
    if href in TASK_BY_HREF:
        entry["answer"] = search_answer(TASK_BY_HREF[href], TASK_DATA["sources"])
    synonyms = INTENT_SYNONYMS.get(href, "")
    if synonyms:
        entry["synonyms"] = synonyms
    if is_hub(href):
        entry["hub"] = 1
    return entry


def entries_for(page: str) -> list[dict[str, object]]:
    source = (ROOT / page).read_text(encoding="utf-8")
    parser = PageParser(page)
    parser.feed(source)
    parser.finish_section()
    title_tag = meta_value(source, r"<title>(.*?)</title>", page)
    description = meta_value(source, r'<meta name="description" content="(.*?)">', page)
    extra = EXTRA_PAGES.get(page)
    base_href = extra["href"] if extra else page
    page_title = extra["pageTitle"] if extra else (parser.h1 or re.sub(r"[｜|].*$", "", title_tag).strip())
    # Use descriptions alone where prefaces repeat navigation, instructions or filter labels.
    if page in JOB_GUIDES:
        overview = compact(" ".join(parser.preface))
    elif page in {"visa-days.html", "rules-2027.html", "index.html", "faq.html"}:
        preface = compact(" ".join(parser.preface))
        overview = preface if preface.startswith(description) else compact(description + " " + preface)
    else:
        overview = description
    output = [
        make_entry(page, page_title, "本頁總覽", base_href, overview, ALIASES[page]),
    ]
    seen_text = set()
    for section in parser.sections:
        anchor = f"#{section['id']}" if section["id"] else ""
        # Map sections repeat controls and navigation. Index their headings,
        # and only include identical section bodies once per page.
        text = str(section["text"])
        # Community cards repeat the same warnings. Keep the first copy of
        # each sentence so later destinations also fit the section limit.
        if page == "communities.html":
            text = "。".join(dict.fromkeys(part.strip() for part in text.split("。")))
        body = "" if page == "map.html" or text in seen_text else text
        seen_text.add(text)
        output.append(make_entry(page, page_title, str(section["title"]), base_href + anchor, body, ""))
    for item in parser.entries:
        output.append(make_entry(page, page_title, str(item["title"]), base_href + "#" + str(item["id"]), str(item["text"]), ""))
    return output


def build_payload() -> dict[str, object]:
    entries = []
    for page in ALL_PAGES:
        entries.extend(entries_for(page))
    return {"version": VERSION, "entries": entries}


def render_payload(payload: dict[str, object]) -> str:
    """Pack common fields and deduplicate page metadata; preserve entry order, all fields and input values."""
    if "pages" in payload:
        raise ValueError("pages is reserved for encoded page metadata")
    pages: list[list[str]] = []
    page_ids: dict[tuple[str, str], int] = {}
    entries = []
    for entry in payload["entries"]:
        pair = (entry["page"], entry["pageTitle"])
        if not all(isinstance(value, str) for value in pair):
            raise ValueError("page metadata must contain strings")
        if pair not in page_ids:
            page_ids[pair] = len(pages)
            pages.append(list(pair))
        encoded = dict(entry)
        encoded["page"] = page_ids[pair]
        del encoded["pageTitle"]
        fields = ("title", "href", "text", "keywords")
        if "f" in encoded:
            raise ValueError("f is reserved for packed search fields")
        if all(isinstance(encoded.get(k), str) for k in fields) and encoded["title"] and encoded["href"] and not encoded["href"].startswith("#"):
            title, href, text, keywords = (encoded.pop(k) for k in fields)
            # Omit repeated overview labels and page URLs already stored in pages.
            if title == "本頁總覽":
                title = ""
            if href == pair[0]:
                href = ""
            elif href.startswith(pair[0] + "#"):
                href = href[len(pair[0]):]
            encoded["f"] = [title, href, text] + ([keywords] if keywords else [])
        entries.append(encoded)
    encoded_payload = {**payload, "pages": pages, "entries": entries}
    return INDEX_PREFIX + json.dumps(encoded_payload, ensure_ascii=False, separators=(",", ":")) + INDEX_SUFFIX


def parse_index(source: str) -> dict[str, object]:
    """Decode the exact JSON prefix/suffix contract; never interpret JavaScript."""
    if not source.startswith(INDEX_PREFIX) or not source.endswith(INDEX_SUFFIX):
        raise ValueError("invalid search index wrapper")
    encoded = json.loads(source[len(INDEX_PREFIX):-len(INDEX_SUFFIX)])
    if not isinstance(encoded, dict) or not isinstance(encoded.get("entries"), list):
        raise ValueError("invalid search index payload")
    pages = encoded.get("pages")
    if not isinstance(pages, list) or not all(
        isinstance(pair, list) and len(pair) == 2 and all(isinstance(value, str) for value in pair)
        for pair in pages
    ):
        raise ValueError("invalid search page metadata")
    entries = []
    for entry in encoded["entries"]:
        if not isinstance(entry, dict) or "pageTitle" in entry:
            raise ValueError("invalid encoded search entry")
        page_id = entry.get("page")
        if type(page_id) is not int or not 0 <= page_id < len(pages):
            raise ValueError("invalid search page id")
        restored = dict(entry)
        restored["page"], restored["pageTitle"] = pages[page_id]
        if "f" in restored:
            values = restored.pop("f")
            if not isinstance(values, list) or len(values) not in (3, 4) or not all(isinstance(v, str) for v in values):
                raise ValueError("invalid packed search fields")
            title, href, text = values[:3]
            if href.startswith("#"):
                href = restored["page"] + href
            restored.update(title=title or "本頁總覽", href=href or restored["page"], text=text, keywords=values[3] if len(values) == 4 else "")
        entries.append(restored)
    return {key: entries if key == "entries" else value for key, value in encoded.items() if key != "pages"}


def render() -> str:
    return render_payload(build_payload())


def check(current: str | None, expected: str) -> int:
    if current != expected:
        print("STALE SEARCH INDEX: run python scripts/build_search.py", file=sys.stderr)
        return 1
    payload = parse_index(current)
    entries = payload["entries"]
    pages = {entry["page"] for entry in entries}
    if pages != set(ALL_PAGES) or len(entries) < 100:
        print("INVALID SEARCH INDEX COVERAGE", file=sys.stderr)
        return 1
    shallow = [entry["href"] for entry in entries if entry["title"] != "本頁總覽" and "#" not in entry["href"]]
    if shallow:
        print("SEARCH SECTIONS MISSING ANCHORS: " + ", ".join(shallow), file=sys.stderr)
        return 1
    hrefs = {entry["href"] for entry in entries}
    unresolved = sorted(href for href in INTENT_SYNONYMS if href not in hrefs)
    if unresolved:
        print("INTENT SYNONYMS POINT TO MISSING ENTRIES: " + ", ".join(unresolved), file=sys.stderr)
        return 1
    if not all(entry.get("synonyms") for entry in entries if entry["href"] in INTENT_SYNONYMS):
        print("INTENT SYNONYMS NOT WRITTEN INTO INDEX", file=sys.stderr)
        return 1
    if len(INTENT_SYNONYMS) < 48:
        print("INTENT SYNONYMS TABLE SHORTER THAN 48 QUICK-ANSWER QUESTIONS", file=sys.stderr)
        return 1
    exits = [entry for entry in entries if entry["href"].startswith("index.html#exit-")]
    if len(exits) != 21 or not all(entry.get("hub") == 1 for entry in exits):
        print(f"CLARIFIER EXITS NOT INDEXED AS 21 HUB ENTRIES (found {len(exits)})", file=sys.stderr)
        return 1
    english = [entry for entry in entries if entry["page"] == "lang/en/visa/index.html"]
    if not english or english[0]["href"] != "lang/en/visa/" or english[0]["pageTitle"] != "462 Work and Holiday（英文）":
        print("ENGLISH 462 PAGE NOT INDEXED WITH FIXED PAGE TITLE", file=sys.stderr)
        return 1
    if "lang/en/visa/#choose" not in hrefs:
        print("ENGLISH 462 PAGE MISSING #choose ANCHOR", file=sys.stderr)
        return 1
    size = len(current.encode("utf-8"))
    if size > MAX_INDEX_BYTES:
        print(f"SEARCH INDEX TOO LARGE: {size} bytes > {MAX_INDEX_BYTES}", file=sys.stderr)
        return 1
    indexed_text = " ".join(
        f"{entry['pageTitle']} {entry['title']} {entry['text']} {entry.get('synonyms', '')}"
        for entry in entries
    )
    if find_inactive_states("prefix 情境載入中 suffix") != ["情境載入中"]:
        print("SEARCH INACTIVE-STATE SELF-TEST FAILED", file=sys.stderr)
        return 1
    leaked_states = find_inactive_states(indexed_text)
    if leaked_states:
        print("SEARCH INDEX CONTAINS INACTIVE UI: " + ", ".join(leaked_states), file=sys.stderr)
        return 1
    print(f"SEARCH INDEX CURRENT ({len(entries)} entries, {size} bytes)")
    return 0


def main() -> int:
    parser = argparse.ArgumentParser()
    parser.add_argument("--check", action="store_true")
    args = parser.parse_args()
    expected = render()
    current = OUTPUT.read_text(encoding="utf-8") if OUTPUT.exists() else None
    if args.check:
        return check(current, expected)
    OUTPUT.write_text(expected, encoding="utf-8", newline="\n")
    count = len(parse_index(expected)["entries"])
    print(f"SEARCH INDEX BUILT ({count} entries, {len(expected.encode('utf-8'))} bytes)")
    return 0


if __name__ == "__main__":
    raise SystemExit(main())
