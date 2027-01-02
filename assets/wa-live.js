(() => {
  "use strict";
  const hour = 3600000,
    day = 24 * hour,
    offset = 8 * hour,
    missing = "未提供";
  const dateAt = (t) => new Date(t + offset).toISOString().slice(0, 10);
  const parse = (s) =>
    typeof s !== "string"
      ? NaN
      : Date.parse(s.length === 10 ? s + "T00:00:00+08:00" : s);
  function format(s) {
    if (!Number.isFinite(parse(s))) return missing;
    return s.length === 10
      ? s
      : new Date(parse(s) + offset)
          .toISOString()
          .slice(0, 16)
          .replace("T", " ") + " AWST";
  }
  function endWindow(now, span) {
    const d = new Date(parse(dateAt(now)) + offset);
    if (span === "week") return +d - offset + 7 * day;
    const last = new Date(
      Date.UTC(d.getUTCFullYear(), d.getUTCMonth() + Number(span) + 1, 0),
    );
    last.setUTCDate(Math.min(d.getUTCDate(), last.getUTCDate()));
    return +last - offset;
  }
  function events(rows, span, now = Date.now()) {
    const seen = new Set();
    return rows
      .map((e) => ({
        ...e,
        from: parse(e.start),
        until: parse(e.end) + (e.end?.length === 10 ? day : 0),
      }))
      .filter((e) => {
        const key = [
          e.id || e.name.trim().toLowerCase() + e.venue,
          e.start,
        ].join("/");
        if (
          seen.has(key) ||
          !(e.until > now && e.from < endWindow(now, span) && e.until > e.from)
        )
          return false;
        seen.add(key);
        return true;
      })
      .map((e) => ({
        ...e,
        ongoing: e.from <= now,
        warn:
          e.from < endWindow(now, "week") && !(now - parse(e.checkedAt) <= day),
        cancelled: e.status === "cancelled",
      }))
      .sort(
        (a, b) =>
          Number(b.ongoing) - Number(a.ongoing) ||
          a.from - b.from ||
          a.region.localeCompare(b.region),
      );
  }
  const seasons = {
    春: [9, 10, 11],
    夏: [12, 1, 2],
    秋: [3, 4, 5],
    冬: [6, 7, 8],
  };
  function places(rows, f) {
    return rows.filter(
      (r) =>
        (!f.season || seasons[f.season].some((m) => r.months.includes(m))) &&
        ["region", "days", "transport"].every(
          (k) => !f[k] || String(r[k]) === String(f[k]),
        ),
    );
  }
  const categories = {
    farm: "農場與採收",
    meat: "肉品加工",
    factory: "工廠與倉儲",
    hospitality: "餐旅",
    cleaning: "清潔與房務",
    construction: "營建",
  };
  function jobs(rows, type, seen = new Set()) {
    if (!["eligible", "not"].includes(type)) return [];
    return rows.slice(0, 12).filter((j) => {
      if (
        j.state !== "WA" ||
        j.eligibility !== type ||
        !j.id ||
        seen.has(String(j.id))
      )
        return false;
      seen.add(String(j.id));
      return true;
    });
  }
  const postcode = (j) =>
    j.postcode
      ? (j.reason?.startsWith("依地點推估") ? "推估 " : "") + j.postcode
      : missing;
  const dailyLimit = 26 * hour;
  function dailyDelayed(row, now = Date.now()) {
    const age = now - parse(row.checkedAt);
    return row.failures > 0 || !(age >= 0 && age <= dailyLimit);
  }
  const openToday = (place, now = Date.now()) =>
    place.openStatus === "open" && place.openStatusDate === dateAt(now);
  const staleJobs = (s, now = Date.now()) => now - parse(s) > 72 * hour;
  const safe = (url) => typeof url === "string" && /^https:\/\//i.test(url);
  const blockedNews = [];
  function news(rows, blocked = blockedNews) {
    const seen = new Set(blocked);
    return rows.filter((r) => {
      if (
        !safe(r.url) ||
        seen.has(r.url) ||
        r.source?.id !== "jobs-skills-au" ||
        r.jurisdiction !== "AU" ||
        !Array.isArray(r.topics) ||
        !r.topics.some((t) => t === "visa" || t === "work") ||
        !Number.isFinite(parse(r.verification?.checkedAt))
      )
        return false;
      seen.add(r.url);
      return true;
    });
  }
  const pending = new Map();
  function request(url, opts = {}) {
    if (!pending.has(url))
      pending.set(
        url,
        fetch(url, { ...opts, signal: AbortSignal.timeout(15000) })
          .then((r) => {
            if (!r.ok) throw r;
            return r.json();
          })
          .finally(() => pending.delete(url)),
      );
    return pending.get(url);
  }
  function weatherClient(get = request, clock = Date.now) {
    const cache = new Map();
    let retry = 0;
    return async (city) => {
      const old = cache.get(city.name);
      if (old && clock() - old.at < hour / 2) return old;
      if (clock() < retry) throw Error("限流");
      const params = new URLSearchParams({
        latitude: city.latitude,
        longitude: city.longitude,
        timezone: "Australia/Perth",
        current: "temperature_2m,weather_code,wind_speed_10m",
        daily:
          "temperature_2m_max,temperature_2m_min,precipitation_probability_max",
        forecast_days: 7,
      });
      try {
        const data = await get(
          "https://api.open-meteo.com/v1/forecast?" + params,
        );
        if (!data.current?.time || !data.daily?.time?.length) throw Error();
        const result = { data, at: clock() };
        cache.set(city.name, result);
        return result;
      } catch (e) {
        if (e.status === 429) {
          const value = e.headers.get("Retry-After") || "60";
          retry = /^\d+$/.test(value)
            ? clock() + Number(value) * 1000
            : Date.parse(value) || clock() + 60000;
          throw Error("限流");
        }
        throw e;
      }
    };
  }
  const staleModel = (s, now = Date.now()) =>
    !(Math.abs(now - parse(s + "+08:00")) <= 2 * hour);
  function condition(code) {
    return (
      [
        [[0], "晴朗"],
        [[1], "大致晴朗"],
        [[2], "局部多雲"],
        [[3], "陰天"],
        [[45, 48], "有霧"],
        [[51, 53, 55], "毛毛雨"],
        [[56, 57, 66, 67], "凍雨"],
        [[61, 63, 65], "降雨"],
        [[71, 73, 75, 77], "降雪"],
        [[80, 81, 82], "陣雨"],
        [[85, 86], "陣雪"],
        [[95], "雷雨"],
        [[96, 99], "雷雨伴冰雹"],
      ].find(([codes]) => codes.includes(code))?.[1] || missing
    );
  }
  if (typeof module !== "undefined")
    module.exports = {
      jobs,
      postcode,
      news,
      staleJobs,
      dailyDelayed,
      openToday,
      events,
      places,
      endWindow,
      weatherClient,
      staleModel,
      request,
      format,
      categories,
      condition,
    };
  if (typeof document === "undefined") return;

  const $ = (id) => document.getElementById(id);
  const api = "https://api.aussiewhvcompass.com/api/";
  let latest = 0;
  function updated(s) {
    if (parse(s) > latest && parse(s) <= Date.now()) latest = parse(s);
    $("clock").textContent =
      "伯斯 " +
      dateAt(Date.now()) +
      " · 最近成功更新 " +
      (latest ? format(new Date(latest).toISOString()) : "待查") +
      " · 各欄更新時間不同";
  }
  updated();
  function add(parent, tag, text = "", cls = "") {
    const el = document.createElement(tag);
    el.textContent = text;
    el.className = cls;
    parent.append(el);
    return el;
  }
  function link(parent, title, url) {
    if (!safe(url)) return add(parent, "span", missing);
    const el = add(parent, "a", title || missing);
    el.href = url;
    el.target = "_blank";
    el.rel = "noopener nofollow";
    return el;
  }
  function button(parent, label, fn) {
    const b = add(parent, "button", label);
    b.type = "button";
    b.onclick = fn;
    return b;
  }
  function selector(parent, label, values) {
    const box = add(parent, "label", label + " ");
    const select = add(box, "select");
    for (const [value, name] of values) select.add(new Option(name, value));
    return select;
  }
  function failure(el, fn, message = "載入失敗，請稍後再試") {
    el.replaceChildren();
    add(el, "p", message, "warning");
    button(el, "重試", fn);
  }
  function tabs(id, panels, index = 0) {
    const bar = $(id),
      buttons = [...bar.children];
    function show(n) {
      panels.forEach((p, i) => {
        p.hidden = i !== n;
        buttons[i].setAttribute("aria-pressed", i === n);
      });
    }
    buttons.forEach((b, i) => {
      b.onclick = () => show(i);
      b.onkeydown = (e) => {
        const n = {
          ArrowRight: (i + 1) % buttons.length,
          ArrowLeft: (i + buttons.length - 1) % buttons.length,
          Home: 0,
          End: buttons.length - 1,
        }[e.key];
        if (n !== undefined) {
          e.preventDefault();
          show(n);
          buttons[n].focus();
        }
      };
    });
    bar.hidden = false;
    show(index);
    return show;
  }
  tabs("student-tabs", [$("prepare"), $("applied")]);
  tabs("policy-tabs", [
    ...$("policy-tabs").parentNode.querySelectorAll("article"),
  ]);
  const mobile = matchMedia("(max-width:760px)");
  const columns = [$("eligible").parentNode, $("outside").parentNode];
  const choose = tabs("job-tabs", columns);
  function layout() {
    $("job-tabs").hidden = !mobile.matches;
    if (mobile.matches) choose(location.hash === "#outside" ? 1 : 0);
    else columns.forEach((c) => (c.hidden = false));
  }
  layout();
  mobile.addEventListener("change", layout);
  addEventListener("hashchange", () => {
    if (["#outside", "#eligible"].includes(location.hash)) {
      layout();
      $(location.hash.slice(1)).scrollIntoView();
    }
  });
  document.querySelector(".wa-links").addEventListener("click", (e) => {
    if (mobile.matches && ["#outside", "#eligible"].includes(e.target.hash))
      choose(e.target.hash === "#outside" ? 1 : 0);
  });
  function visible(el, fn, once = true) {
    if (!window.IntersectionObserver) return fn();
    const o = new IntersectionObserver((entries) => {
      if (entries.some((e) => e.isIntersecting)) {
        if (once) o.disconnect();
        fn();
      }
    });
    o.observe(el);
  }
  // Keep active cards readable when official 417 rules need review.
  let workApproved = false;
  function workState(approved) {
    workApproved = approved;
    columns.forEach((panel, i) => {
      const label = approved
        ? ["初步符合與待確認", "初篩不符"][i]
        : ["待複核 A", "待複核 B"][i];
      panel.querySelector("h2").textContent = "417 職缺｜" + label;
      panel.querySelector(".wa-dynamic > p").hidden = !approved;
      $("job-tabs").children[i].textContent = label;
      document.querySelector(".wa-links").children[i].textContent = label;
      panel
        .querySelectorAll(".wa-verdict")
        .forEach((el) => (el.hidden = !approved));
    });
  }
  workState(false);
  function card(parent, j) {
    const a = add(parent, "article");
    add(a, "h3", j.title || missing);
    add(
      a,
      "p",
      [
        j.company || missing,
        j.location || missing,
        postcode(j),
        categories[j.category] || missing,
      ].join(" · "),
    );
    add(
      a,
      "p",
      (j.eligibility === "eligible" ? "初步符合" : "初篩不符") +
        "｜" +
        (j.reason || missing),
      "wa-verdict",
    ).hidden = !workApproved;
    add(
      a,
      "small",
      "刊登 " +
        format(j.posted_at) +
        " · 清單 " +
        format(j.list_date) +
        " · 最後看見 " +
        format(j.last_seen),
    );
    add(a, "p", "來源 " + (j.source || missing));
    link(a, "查看原職缺", j.redirect_url);
    add(a, "p").append(
      parent
        .closest("section")
        .querySelector('a[href="https://www.adzuna.com.au/"]')
        .cloneNode(true),
    );
  }
  function jobColumn(id, type) {
    const list = $(id === "eligible" ? "eligible-api" : id + "-list"),
      seen = new Set();
    let count = 0;
    async function page(n) {
      const controls = add(list, "div", "載入中…");
      async function load() {
        controls.textContent = "載入中…";
        try {
          const data = await request(
            api + "jobs?state=WA&eligibility=" + type + "&page=" + n,
            { cache: "no-store" },
          );
          if (
            !Number.isFinite(parse(data.lastSuccess)) ||
            data.page !== n ||
            !Array.isArray(data.jobs)
          )
            throw Error();
          const rows = jobs(data.jobs, type, seen);
          updated(data.lastSuccess);
          controls.remove();
          if (n === 1) list.replaceChildren();
          const stale = staleJobs(data.lastSuccess);
          add(
            list,
            "small",
            "全庫上次成功 " +
              format(data.lastSuccess) +
              (stale ? " · 已超過 72 小時，請確認是否仍在徵才" : ""),
            stale ? "warning" : "",
          );
          count += rows.length;
          if (!count) add(list, "p", "本次查無符合職缺");
          const more = () => {
            if (data.hasMore)
              button(list, "下一頁", (e) => {
                e.target.remove();
                page(n + 1);
              });
          };
          rows.slice(0, 3).forEach((j) => card(list, j));
          if (rows.length > 3)
            button(list, "展開本頁職缺", (e) => {
              e.target.remove();
              rows.slice(3).forEach((j) => card(list, j));
              more();
            });
          else more();
        } catch {
          failure(controls, load, "職缺更新時間未提供或讀取失敗");
          const a = add(controls, "a", "前往職缺頁");
          a.href = "jobs.html";
        }
      }
      await load();
    }
    visible(list.closest("section"), () => page(1));
  }
  jobColumn("eligible", "eligible");
  jobColumn("outside", "not");
  async function official() {
    const el = $("official");
    el.textContent = "查核狀態載入中…";
    try {
      const { sources, sections } = await request("data/wa/latest.json", {
        cache: "no-store",
      });
      const plan = sections.student.items.find((item) => item.id === "npl2027");
      const planVerified =
        plan?.sources[0].contentHash === sources.N.contentHash &&
        plan?.facts[0].value === "295,000";
      document.querySelectorAll("[data-source]").forEach((node) => {
        const key = node.dataset.source,
          row = sources[key];
        const pending =
          row.reviewState !== "approved" || (key === "N" && !planVerified);
        const expires = parse(row.checkedAt) + dailyLimit + 1;
        const delayed = dailyDelayed(row);
        node.classList.toggle("warning", pending || delayed);
        node.textContent =
          (pending ? "待複核 · " : "") +
          (delayed ? "更新延遲 · " : "") +
          "頁面查核 " +
          format(row.checkedAt) +
          " · 審閱 " +
          format(row.reviewedAt);
        updated(row.checkedAt);
        const rule = document.querySelector('[data-rule="' + key + '"]');
        if (key === "J") workState(!pending && !delayed);
        if (rule) rule.hidden = pending || delayed;
        if (!delayed)
          setTimeout(() => {
            node.classList.add("warning");
            node.prepend("更新延遲 · ");
            if (rule) rule.hidden = true;
            if (key === "J") workState(false);
          }, expires - Date.now());
      });
      el.textContent =
        "步驟與工具入口查核 2027-01-02。統計僅查核索引，不含附件。";
    } catch {
      failure(el, official, "待核查，請查官方原文");
    }
  }
  official();
  async function feed() {
    const el = $("news-feed"),
      empty = "暫無可顯示的官方消息";
    el.textContent = "載入中…";
    try {
      const rows = news((await request(api + "news?window=recent")).items);
      el.replaceChildren();
      if (!rows.length) el.textContent = empty;
      for (const row of rows) {
        const a = add(el, "article");
        link(a, row.title, row.url);
        updated(row.verification.checkedAt);
        add(
          a,
          "small",
          "全澳 · 發布 " +
            format(row.publishedAt) +
            " · 核對 " +
            format(row.verification.checkedAt),
        );
      }
    } catch {
      failure(el, feed, empty);
    }
  }
  feed();
  function dataset(id, name, render) {
    const el = $(id);
    async function load() {
      el.textContent = "載入中…";
      try {
        const data = await request("data/wa/" + name + ".json");
        el.replaceChildren();
        render(el, data);
      } catch {
        failure(el, load);
      }
    }
    load();
  }
  const forecast = weatherClient();
  dataset("forecast", "weather-cities", (el, cities) => {
    const city = selector(
      el,
      "城市",
      cities.map((c) => [c.name, c.name]),
    );
    const result = add(el, "div");
    result.setAttribute("aria-live", "polite");
    let seq = 0;
    async function show() {
      const token = ++seq;
      result.textContent = "載入中…";
      try {
        const { data, at } = await forecast(cities[city.selectedIndex]);
        if (token !== seq) return;
        const { current: c, daily: d, current_units: u, daily_units: v } = data;
        const time = new Date(at).toISOString();
        updated(time);
        result.replaceChildren();
        add(
          result,
          "small",
          "模型 " + format(c.time + "+08:00") + " · 擷取 " + format(time),
        );
        const value = (val, unit) =>
          Number.isFinite(val) ? val + (unit || "") : missing;
        if (staleModel(c.time))
          add(result, "p", "模型時間過期，已隱藏即時估計。", "warning");
        else {
          const current = add(
            result,
            "p",
            value(c.temperature_2m, u.temperature_2m) +
              " " +
              condition(c.weather_code) +
              " · 風速 " +
              value(c.wind_speed_10m, u.wind_speed_10m),
            "temp",
          );
          setTimeout(
            () => {
              if (token !== seq) return;
              current.className = "warning";
              current.textContent = "模型時間過期，已隱藏即時估計。";
            },
            parse(c.time + "+08:00") + 2 * hour - Date.now() + 1,
          );
        }
        function daily(i) {
          return (
            "低溫 " +
            value(d.temperature_2m_min[i], v.temperature_2m_min) +
            " · 高溫 " +
            value(d.temperature_2m_max[i], v.temperature_2m_max) +
            " · 最高降雨機率 " +
            value(
              d.precipitation_probability_max[i],
              v.precipitation_probability_max,
            )
          );
        }
        const today = d.time.indexOf(dateAt(Date.now()));
        if (today >= 0) add(result, "p", "今日 " + daily(today));
        const details = add(result, "details");
        add(details, "summary", "展開 7 日預報");
        d.time.forEach((date, i) => add(details, "p", date + " · " + daily(i)));
      } catch (e) {
        if (token === seq)
          failure(
            result,
            show,
            e.message === "限流"
              ? "查詢受限，請稍後重試"
              : "天氣資料暫時無法取得",
          );
      }
    }
    city.onchange = show;
    visible(el, show, false);
  });
  function collectionDate(el, rows, days) {
    const dates = rows
      .map((row) => row.checkedAt)
      .filter((s) => Number.isFinite(parse(s)))
      .sort();
    if (!dates.length) {
      add(el, "small", "尚無查核資料");
      return;
    }
    const delayed = Date.now() - parse(dates[0]) > days * day;
    add(
      el,
      "small",
      "清單查核 " +
        format(dates[0]) +
        (delayed ? " · 更新延遲，請回官方確認" : ""),
      delayed ? "warning" : "",
    );
    updated(dates[dates.length - 1]);
  }
  dataset("calendar", "events", (el, data) => {
    collectionDate(el, data.events, 7);
    const period = selector(el, "期間", [
      ["week", "未來 7 天"],
      ["1", "未來 1 個月"],
      ["6", "未來 6 個月"],
      ["12", "未來 1 年"],
    ]);
    const list = add(el, "div");
    list.setAttribute("aria-live", "polite");
    function render() {
      list.replaceChildren();
      const rows = events(data.events, period.value);
      if (!rows.some((r) => !r.cancelled))
        add(list, "p", "此期間尚無可核實活動");
      for (const cancelled of [false, true]) {
        const group = rows.filter((r) => r.cancelled === cancelled);
        if (cancelled && group.length) add(list, "h3", "活動異動");
        for (const e of group) {
          const a = add(list, "article");
          add(
            a,
            "h3",
            (cancelled ? "已取消 · " : e.ongoing ? "進行中 · " : "") + e.name,
          );
          add(a, "p", e.region + " · " + e.venue);
          if (e.status === "postponed")
            add(a, "p", "延期 · 原訂 " + format(e.originalStart) + " → 新日期");
          add(
            a,
            "p",
            format(e.start) +
              (e.start === e.end ? "" : " 至 " + format(e.end)) +
              "（伯斯時間）",
          );
          add(a, "p", e.reason);
          if (!cancelled) {
            add(a, "p", e.tickets);
            if (e.warn) add(a, "strong", "出發前請再確認", "warning");
          }
          link(a, "官方公告", e.url);
          add(a, "small", "查核 " + format(e.checkedAt));
          updated(e.checkedAt);
        }
      }
      for (const e of data.events.filter((r) => !r.start)) {
        const status =
          e.status === "cancelled"
            ? "已取消"
            : e.status === "postponed"
              ? "延期，原訂 " + format(e.originalStart) + "，新日期待定"
              : "日期待定";
        link(add(list, "p"), status + " · " + e.name, e.url);
      }
    }
    period.onchange = render;
    render();
  });
  dataset("routes", "places", (el, rows) => {
    collectionDate(el, rows, 92);
    const controls = {};
    for (const [key, label] of Object.entries({
      region: "地區",
      season: "季節",
      days: "停留天數",
      transport: "交通方式",
    })) {
      const values =
        key === "season"
          ? Object.keys(seasons)
          : [...new Set(rows.map((r) => r[key]))];
      controls[key] = selector(el, label, [
        ["", "全部"],
        ...values.map((v) => [v, v]),
      ]);
      controls[key].onchange = render;
    }
    const list = add(el, "div");
    list.setAttribute("aria-live", "polite");
    function render() {
      list.replaceChildren();
      const matches = places(
        rows,
        Object.fromEntries(
          Object.entries(controls).map(([k, v]) => [k, v.value]),
        ),
      );
      if (!matches.length) add(list, "p", "查無符合景點，請放寬條件");
      for (const p of matches) {
        const a = add(list, "article");
        add(a, "h3", p.name);
        add(
          a,
          "p",
          p.region + " · 鄰近城鎮 " + p.town + " · " + p.days + " 天",
        );
        add(a, "p", p.months.join("、") + " 月｜" + p.why);
        add(a, "p", p.transport + " · " + p.booking);
        add(a, "p", "限制｜" + p.limits);
        const open = openToday(p);
        if (!open) add(a, "p", "開放狀態未驗證", "warning");
        p.sources.forEach((url, i) =>
          link(a, "官方查詢 " + (i + 1) + "　", url),
        );
        link(a, "DBCA 警報　", "https://alerts.dbca.wa.gov.au/");
        link(a, "地圖", p.map);
        add(a, "small", "查核 " + p.checkedAt);
        const itinerary = open ? a : add(a, "details");
        if (!open)
          add(
            itinerary,
            "summary",
            "參考順序（出發前須先向管理單位確認開放狀態）",
          );
        p.route.forEach((stop, i) =>
          add(itinerary, "p", "第 " + (i + 1) + " 天｜" + stop),
        );
        add(itinerary, "p", "備案｜" + p.alternative);
        updated(p.checkedAt);
      }
    }
    function refreshDaily() {
      render();
      const now = Date.now();
      const today = dateAt(now);
      if (rows.some((p) => p.openStatus === "open" && p.openStatusDate >= today))
        setTimeout(refreshDaily, day - ((now + offset) % day));
    }
    refreshDaily();
  });
})();
