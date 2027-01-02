(() => {
  "use strict";
  const byId = (id) => document.getElementById("job-" + id);
  const form = byId("filter"),
    list = byId("list"),
    status = byId("status");
  const labels = Object.fromEntries(
    Array.from(form.elements.eligibility.options, (o) => [o.value, o.text]),
  );
  // Keep the six card labels in sync with the filter.
  const categories = new Map(
    Array.from(form.elements.category.options, (o) => [o.value, o.text]),
  );
  let map,
    markers,
    request,
    filters,
    page = 1;
  function add(parent, tag, text) {
    const element = document.createElement(tag);
    element.textContent = text;
    parent.append(element);
    return element;
  }
  function card(job) {
    const article = add(list, "article", "");
    add(
      article,
      "small",
      [categories.get(job.category), job.posted_at?.slice(0, 10), job.salary].filter(Boolean).join(" · "),
    );
    const link = add(add(article, "h2", ""), "a", job.title + " ↗");
    link.href = job.redirect_url;
    link.rel = "noopener nofollow";
    link.target = "_blank";
    add(
      article,
      "p",
      [
        job.company,
        job.location || job.state,
        job.postcode && !job.location.includes(job.postcode) ? (job.reason?.startsWith("依地點推估") ? "推估 " : "") + job.postcode : "",
      ]
        .filter(Boolean)
        .join(" · "),
    );
    if (job.snippet) add(article, "p", job.snippet);
    const reason = add(article, "p", "");
    add(reason, "strong", "417 " + labels[job.eligibility]).className = job.eligibility;
    reason.append(" " + job.reason);
    const credit = add(
      article,
      "small",
      "清單 " + job.list_date + " · 最後看見 " + job.last_seen.slice(0, 10) + " · ",
    );
    add(credit, "a", "Jobs by Adzuna").href = "https://www.adzuna.com.au/";
    return article;
  }
  function render(jobs) {
    const points = [];
    for (const job of jobs) {
      const article = card(job);
      if (window.L && Number.isFinite(job.lat) && Number.isFinite(job.lng))
        points.push({ job, article });
    }
    byId("geo").hidden = !points.length;
    if (!points.length) return;
    if (!map) {
      map = L.map("job-map", { scrollWheelZoom: false });
      L.tileLayer("https://tile.openstreetmap.org/{z}/{x}/{y}.png", {
        attribution: '&copy; <a href="https://www.openstreetmap.org/copyright">OpenStreetMap</a>',
      }).addTo(map);
      markers = L.featureGroup().addTo(map);
    }
    markers.clearLayers();
    for (const { job, article } of points) {
      const button = document.createElement("button");
      button.type = "button";
      button.textContent = job.title;
      button.onclick = () => article.querySelector("a").focus();
      L.circleMarker([job.lat, job.lng], {
        radius: 9,
        color: "#315e50",
        fillColor: "#ffd65d",
        fillOpacity: 1,
      })
        .bindPopup(button)
        .addTo(markers);
    }
    map.invalidateSize().fitBounds(markers.getBounds(), { maxZoom: 9, padding: [24, 24] });
  }
  async function load(next) {
    request?.abort();
    request = new AbortController();
    const signal = request.signal;
    byId("pages").hidden = byId("geo").hidden = true;
    list.replaceChildren();
    status.textContent = "正在載入職缺…";
    const url = new URL("/api/jobs", window.WHV_API_CONFIG.apiBaseUrl);
    url.search = new URLSearchParams(filters);
    url.searchParams.set("page", next);
    try {
      const response = await fetch(url, { signal });
      if (!response.ok) throw Error();
      const data = await response.json();
      if (signal.aborted) return;
      page = next;
      status.textContent = data.lastSuccess
        ? "上次成功更新 " + new Date(data.lastSuccess).toLocaleString("zh-TW")
        : "尚無成功同步紀錄";
      if (Date.now() - Date.parse(data.lastSuccess) > 3 * 86400000)
        status.append(" · 已超過 3 天未更新，同步可能已暫停。應徵前請到原站確認職缺仍開放。");
      if (!data.jobs.length) status.append(" · 目前沒有符合條件的職缺，請調整篩選或稍後再試。");
      render(data.jobs);
      byId("pages").hidden = page === 1 && !data.hasMore;
      byId("prev").disabled = page === 1;
      byId("next").disabled = !data.hasMore;
    } catch {
      if (!signal.aborted) status.textContent = "暫時無法載入職缺，請按「查詢職缺」重試。";
    }
  }
  function search() {
    filters = new FormData(form);
    load(1);
  }
  form.onsubmit = (e) => {
    e.preventDefault();
    search();
  };
  byId("prev").onclick = () => {
    load(page - 1);
    form.scrollIntoView();
  };
  byId("next").onclick = () => {
    load(page + 1);
    form.scrollIntoView();
  };
  const params = new URLSearchParams(location.search);
  for (const name of ["category", "state"]) {
    const select = form.elements[name];
    const value = params.get(name);
    if (value && Array.from(select.options).some((option) => option.value === value))
      select.value = value;
  }
  search();
})();
