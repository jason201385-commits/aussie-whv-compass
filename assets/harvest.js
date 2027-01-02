(() => {
  const month = document.getElementById("harvest-month");
  const results = document.getElementById("harvest-results");
  const data = window.WHV_SEASONS;
  if (!data) {
    results.textContent = "未能載入採收資料，請重新整理。";
    return;
  }
  for (let i = 1; i <= 12; i++) month.add(new Option(i + " 月", i));
  month.value = new Date().getMonth() + 1;

  function render() {
    results.replaceChildren();
    for (const code of ["WA", "VIC", "TAS", "NT"]) {
      const state = data.states.find((s) => s.code === code);
      const entries = state.entries.filter((e) =>
        e.months.includes(Number(month.value)),
      );
      const card = document.createElement("article");
      card.className = "season-state";
      const heading = document.createElement("h4");
      heading.textContent =
        state.name + " " + code + (code === "NT" ? "（僅供應期）" : "");
      const list = document.createElement("ul");
      const regions = new Map();
      for (const { region, crop } of entries) {
        if (!regions.has(region)) regions.set(region, []);
        regions.get(region).push(crop);
      }
      for (const [region, crops] of regions) {
        const item = document.createElement("li");
        const label = document.createElement("strong");
        label.textContent = region;
        item.append(label, " " + crops.join("、"));
        list.append(item);
      }
      if (!entries.length)
        list.append(
          Object.assign(document.createElement("li"), {
            textContent: "本月待確認",
          }),
        );
      card.append(heading, list);
      for (const key of new Set(entries.map((e) => e.source))) {
        const source = data.sources[key];
        const link = document.createElement("a");
        link.href = source.url;
        link.textContent = (code === "WA" ? source.name : code + " 來源")
          + (source.licence ? " · " + source.licence : "")
          + " · " + (source.checked || data.retrieved) + " 查核";
        const citation = document.createElement("p");
        citation.className = "fact-meta";
        citation.append(link);
        card.append(citation);
      }
      results.append(card);
    }
  }
  month.addEventListener("change", render);
  render();
})();
