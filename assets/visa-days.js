(function () {
  "use strict";
  const DAY = 86400000;
  const cutoff = Date.parse("2027-03-01T00:00:00+11:00");
  const targets = [88, 120, 179];

  function countdown(now) {
    const minutes = Math.ceil((cutoff - now) / 60000);
    if (minutes <= 0) return "過渡期已結束，二簽請改看 120 天。";
    return "距過渡期結束還有 " + Math.floor(minutes / 1440) + " 天 " +
      Math.floor(minutes / 60) % 24 + " 小時 " + minutes % 60 + " 分鐘";
  }

  function day(value) {
    const ms = Date.parse(value + "T00:00:00Z");
    if (!Number.isFinite(ms) || new Date(ms).toISOString().slice(0, 10) !== value)
      throw Error("請填寫有效日期。");
    return ms / DAY;
  }

  const lastTransitionDay = day("2027-02-28");
  function localDate() {
    const now = new Date();
    return new Date(now.getTime() - now.getTimezoneOffset() * 60000).toISOString().slice(0, 10);
  }

  function calculate(periods, target, today = localDate()) {
    const asOf = day(today);
    if (!targets.includes(target)) throw Error("請選擇集簽目標。");
    const rows = periods.map((p, index) => {
      const start = day(p.start), end = day(p.end);
      const span = end - start + 1;
      if (span < 1) throw Error("結束日不可早於開始日。");
      if (!["full", "actual"].includes(p.mode) || !Number.isInteger(p.days) ||
          p.days < 1 || (p.mode === "full" && p.days > 7))
        throw Error("請填寫正確的出勤天數。");
      const credit = p.mode === "full" ? span : Math.min(span, p.days);
      return { start, end, span, credit, index };
    });
    // Minimum union of dated shifts consistent with each interval's count.
    // Earlier deadlines first, placing required days as late as possible so
    // later intervals can reuse the maximum number of already marked days.
    const used = new Set();
    let total = 0, projected = 0, excluded = 0;
    for (const row of [...rows].sort((a, b) => a.end - b.end)) {
      let needed = row.credit;
      for (let d = row.start; d <= row.end; d++) if (used.has(d)) needed--;
      row.added = row.projected = row.excluded = 0;
      for (let d = row.end; needed > 0; d--) {
        if (used.has(d)) continue;
        used.add(d);
        needed--;
        if (target === 88 && d > lastTransitionDay) row.excluded++;
        else if (d > asOf) row.projected++;
        else row.added++;
      }
      total += row.added;
      projected += row.projected;
      excluded += row.excluded;
    }
    return { rows, total, projected, excluded, remaining: Math.max(0, target - total) };
  }

  if (typeof module !== "undefined") module.exports = { calculate, countdown };
  if (typeof document === "undefined") return;
  const el = id => document.getElementById(id);
  const form = el("period"), fields = form.elements;
  const checks = [...document.querySelectorAll("#evidence input")];
  const key = "whv.visa-days.v1";
  let periods = [], editing = -1;
  function reset() {
    form.reset();
    editing = -1;
    el("save-period").textContent = "新增紀錄";
    el("cancel-edit").hidden = true;
    el("error").textContent = "";
    mode();
  }
  function mode() {
    const full = fields.mode.value === "full";
    el("days-label").textContent = full ? "該職務正常全職天數／週" : "期間實際出勤天數";
    fields.days.max = full ? 7 : 99999;
    fields.days.value = full ? 5 : "";
  }
  function save() {
    render();
    try {
      localStorage.setItem(key, JSON.stringify({
        periods, target: el("target").value, visa: el("visa").value,
        checks: checks.map(c => c.checked)
      }));
      el("storage").textContent = "已儲存在此瀏覽器。";
    } catch { el("storage").textContent = "無法儲存，關閉前請匯出摘要。"; }
  }
  let renderedDate;
  function render() {
    renderedDate = localDate();
    const target = Number(el("target").value);
    const { total, projected, excluded, rows, remaining } = calculate(periods, target, renderedDate);
    el("late").hidden = !excluded;
    el("meter").max = target;
    el("meter").value = Math.min(total, target);
    el("progress-text").textContent = "截至 " + renderedDate + "（本機日期）估計已完成 " +
      total + " / " + target + " 天 · " +
      (remaining ? "還差 " + remaining + " 天" : "已達估算目標，請核對申請資格") +
      " · 預計 " + projected + " 天（未計入進度）" +
      (excluded ? " · 超過 2027-02-28 截止日，已排除 " + excluded + " 天" : "");
    el("history").replaceChildren();
    rows.forEach(({ index, span, added, projected, excluded }) => {
      const p = periods[index];
      const item = document.createElement("li");
      const text = document.createElement("p");
      const shifts = p.mode === "full" ? "全職等值，每週 " + p.days + " 天" : "填報出勤 " + p.days + " 天";
      text.textContent = [p.employer, p.note, p.start + " 至 " + p.end, shifts,
        "日曆 " + span + " 天，扣重疊後估計新增已完成 " + added + " 天，預計 " + projected + " 天",
        excluded && "逾期排除 " + excluded + " 天"].filter(Boolean).join(" · ");
      item.append(text);
      function action(label, fn) {
        const button = document.createElement("button");
        button.className = "btn";
        button.type = "button";
        button.textContent = label;
        button.onclick = fn;
        item.append(button);
      }
      action("編輯", () => {
        editing = index;
        fields.mode.value = p.mode;
        mode();
        for (const k of ["employer", "note", "start", "end", "days"]) fields[k].value = p[k];
        el("save-period").textContent = "更新紀錄";
        el("cancel-edit").hidden = false;
        fields.employer.focus();
      });
      action("刪除", () => {
        if (!confirm("刪除這段工作紀錄？")) return;
        periods.splice(index, 1);
        if (editing === index) reset();
        else if (editing > index) editing--;
        save();
      });
      el("history").append(item);
    });
  }
  function tick() {
    if (renderedDate !== localDate()) render();
    el("countdown").textContent = countdown(Date.now());
    el("expired").hidden = Date.now() < cutoff || el("target").value !== "88";
  }
  function defaults() {
    el("target").value = Date.now() < cutoff ? "88" : "120";
    el("visa").value = "417";
    checks.forEach(c => c.checked = false);
    periods = [];
    reset();
  }
  defaults();
  try {
    const state = JSON.parse(localStorage.getItem(key));
    if (state) {
      calculate(state.periods, Number(state.target));
      el("target").value = state.target;
      el("visa").value = state.visa;
      checks.forEach((c, i) => c.checked = !!state.checks[i]);
      periods = state.periods;
    }
  } catch { el("storage").textContent = "無法讀取本機紀錄。"; }
  tick();
  setInterval(tick, 1000);
  fields.mode.onchange = mode;
  el("cancel-edit").onclick = reset;
  for (const input of [el("visa"), el("target"), ...checks]) input.onchange = () => { tick(); save(); };
  form.onsubmit = event => {
    event.preventDefault();
    const p = Object.fromEntries(new FormData(form));
    p.days = Number(p.days);
    try {
      const { rows } = calculate([p], Number(el("target").value));
      if (p.mode === "actual" && p.days > rows[0].span) throw Error("出勤天數不可超過期間日曆天數。");
      if (!p.employer.trim()) throw Error("請填寫雇主名稱。");
    } catch (e) { el("error").textContent = e.message; return; }
    periods[editing < 0 ? periods.length : editing] = p;
    reset();
    save();
  };
  el("save-period").disabled = false;
  el("download").onclick = () => {
    tick();
    const lines = ["WHM " + el("visa").value, el("target").selectedOptions[0].textContent,
      el("progress-text").textContent, el("countdown").textContent,
      ...[...el("history").querySelectorAll("p")].map(p => p.textContent),
      ...checks.map(c => (c.checked ? "[x] " : "[ ] ") + c.parentNode.textContent.trim()),
      "僅供估算，請依內政部規則核對。", ...[...el("sources").querySelectorAll("a")].map(a => a.href)];
    const a = document.createElement("a");
    a.href = URL.createObjectURL(new Blob([lines.join("\n")], { type: "text/plain;charset=utf-8" }));
    a.download = "whm-summary.txt";
    a.click();
    setTimeout(() => URL.revokeObjectURL(a.href), 1000);
  };
  el("erase").onclick = () => {
    if (!confirm("清除本機所有集簽紀錄和證據勾選？")) return;
    defaults();
    render();
    tick();
    try { localStorage.removeItem(key); el("storage").textContent = "已清除本機紀錄。"; }
    catch { el("storage").textContent = "無法清除，請檢查瀏覽器儲存設定。"; }
  };
})();
