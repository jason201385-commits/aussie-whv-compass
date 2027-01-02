(() => {
  const filters = document.querySelector("#guide-filters");
  const state = filters.querySelector("#state");
  const type = filters.querySelector("#type");
  const groups = document.querySelectorAll("#guide-cards section");

  function update() {
    let count = 0;
    for (const group of groups) {
      const before = count;
      for (const card of group.querySelectorAll("article")) {
        card.hidden = (state.value && !card.dataset.state.split(" ").includes(state.value)) ||
          (type.value && card.dataset.type !== type.value);
        if (!card.hidden) count++;
      }
      group.hidden = count === before;
    }
    filters.querySelector("output").value = count
      ? `符合條件的資料共 ${count} 筆`
      : "這個州暫無收錄此類工廠。請更換州別或清除篩選。";
  }

  filters.addEventListener("change", update);
  filters.querySelector("button").addEventListener("click", () => {
    state.value = type.value = "";
    update();
  });
  filters.hidden = false;
  update();
})();
