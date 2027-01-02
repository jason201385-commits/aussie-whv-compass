(() => {
  "use strict";

  function initFilters(form) {
    const rows = Array.from(document.querySelectorAll("#guide-table tbody tr"));
    const cards = document.querySelectorAll("#guide-cards .card");
    const columns = { effort: 1, entry: 4, v417: 5, v462: 6 };
    // Include the original visa cell text in free-text searches from saved URLs.
    const searchText = rows.map((row, i) => {
      const legacyCells = Array.from(row.querySelectorAll("[data-legacy-text]"),
        (cell) => cell.dataset.legacyText);
      return [row.textContent, cards[i].textContent, ...legacyCells].join(" ").toLowerCase();
    });
    const fields = ["q", ...Object.keys(columns)];
    const url = new URL(location.href);
    for (const name of fields) {
      form.elements[name].value = url.searchParams.get(name) || "";
    }

    function filter() {
      const query = form.elements.q.value.trim().toLowerCase();
      let count = 0;
      rows.forEach((row, i) => {
        const match =
          searchText[i].includes(query) &&
          Object.entries(columns).every(([name, col]) => {
            const value = form.elements[name].value;
            const cell = row.cells[col];
            return !value || (cell.dataset.status ?? cell.textContent.trim()) === value;
          });
        row.hidden = cards[i].hidden = !match;
        if (match) count++;
      });
      form.querySelector("output").textContent = count
        ? `符合 ${count} / ${rows.length} 種工作`
        : "沒有符合的工作，請調整篩選。";
    }

    function update() {
      filter();
      const current = new URL(location.href);
      for (const name of fields) {
        const value = form.elements[name].value.trim();
        if (value) current.searchParams.set(name, value);
        else current.searchParams.delete(name);
      }
      try {
        history.replaceState(history.state, "", current);
      } catch {
        // Local files and restricted browsers may disallow URL updates.
      }
    }
    form.addEventListener("input", update);
    form.addEventListener("submit", (event) => event.preventDefault());
    form.addEventListener("reset", (event) => {
      event.preventDefault();
      for (const name of fields) form.elements[name].value = "";
      update();
    });
    form.hidden = false;
    filter();
  }

  function initChecklist(list) {
    const key = "whv:job-guide:" + list.dataset.job;
    const progress = document.getElementById("guide-progress");
    let saved;
    try {
      saved = JSON.parse(localStorage.getItem(key));
    } catch {
      // Start empty if storage is unavailable or corrupt.
    }
    const boxes = Array.from(list.children, (item, i) => {
      const label = document.createElement("label");
      const box = document.createElement("input");
      box.type = "checkbox";
      box.checked = Array.isArray(saved) && saved[i] === true;
      label.append(box, item.textContent);
      item.replaceChildren(label);
      return box;
    });

    function showCount(warning = "") {
      const count = boxes.filter((box) => box.checked).length;
      progress.querySelector("output").textContent =
        `已勾選 ${count} / ${boxes.length}${warning}`;
    }

    function save() {
      try {
        const values = boxes.map((box) => box.checked);
        if (values.includes(true))
          localStorage.setItem(key, JSON.stringify(values));
        else localStorage.removeItem(key);
        showCount();
      } catch {
        showCount("（瀏覽器無法儲存變更）");
      }
    }
    list.addEventListener("change", save);
    progress.querySelector("button").addEventListener("click", () => {
      boxes.forEach((box) => {
        box.checked = false;
      });
      save();
    });
    showCount();
    progress.hidden = false;
  }

  const form = document.getElementById("guide-filters");
  const list = document.querySelector("ul[data-job]");
  if (form) initFilters(form);
  if (list) initChecklist(list);
})();
