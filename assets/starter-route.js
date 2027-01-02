(() => {
  const key = "starter-route:v1";
  const boxes = [...document.querySelectorAll(".route-list input")];
  const controls = document.getElementById("route-controls");
  const meter = controls.querySelector("progress");
  const reset = document.getElementById("route-reset");
  const storage = document.getElementById("route-storage");
  const message = storage.textContent;

  function unavailable() {
    storage.textContent =
      "無法存取瀏覽器儲存空間。仍可勾選，重新載入後可能無法保留變更。";
  }

  function render() {
    meter.max = boxes.length;
    meter.value = boxes.filter((box) => box.checked).length;
    document.getElementById("route-count").textContent =
      `整體進度　${meter.value} / ${meter.max}`;
    for (const stage of document.querySelectorAll(".route-stage")) {
      const done = stage.querySelectorAll("input:checked").length;
      stage.querySelector(".route-done").textContent =
        `${done} / ${stage.querySelectorAll("input").length}`;
    }
  }

  function save() {
    render();
    const checked = boxes.filter((box) => box.checked).map((box) => box.value);
    try {
      if (checked.length) localStorage.setItem(key, JSON.stringify(checked));
      else localStorage.removeItem(key);
      storage.textContent = message;
    } catch {
      unavailable();
    }
  }

  let saved = [];
  try {
    const data = JSON.parse(localStorage.getItem(key));
    if (Array.isArray(data)) saved = data;
  } catch {
    unavailable();
  }
  for (const box of boxes) {
    box.checked = saved.includes(box.value);
    box.disabled = false;
    box.addEventListener("change", save);
  }
  reset.addEventListener("click", () => {
    if (!confirm("清除四個階段的勾選進度？")) return;
    for (const box of boxes) box.checked = false;
    save();
  });
  render();
  controls.hidden = false;
})();
