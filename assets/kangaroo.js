(async () => {
  const panel = document.getElementById("roo-map");
  const parks = [...document.querySelectorAll("[data-park]")];
  const points = parks.map(park => park.dataset.park.split(",").map(Number));
  const list = document.getElementById("roo-list");
  let map;
  if (window.L) {
    panel.replaceChildren();
    map = L.map(panel, { scrollWheelZoom: false });
    L.tileLayer("https://tile.openstreetmap.org/{z}/{x}/{y}.png", {
      attribution: '&copy; <a href="https://www.openstreetmap.org/copyright">OpenStreetMap</a> contributors',
      maxZoom: 19
    }).addTo(map);
    const fit = bounds => map.fitBounds(bounds, { padding: [24, 44], maxZoom: 10 });
    function control(parent, label, action, name) {
      const button = document.createElement("button");
      button.type = "button";
      button.className = "chip";
      button.textContent = label;
      if (name) button.setAttribute("aria-label", label + " " + name);
      button.onclick = action;
      parent.append(" ", button);
    }
    const tools = document.getElementById("roo-tools");
    const perth = points.filter(([lat]) => lat > -33 && lat < -31);
    fit(perth);
    control(tools, "Perth", () => fit(perth));
    control(tools, "Bunbury・西南區", () => fit(points.filter(([lat, lon]) => lat < -33 && lon < 117)));
    control(tools, "全部景點", () => fit(points));
    parks.forEach((park, i) => {
      const title = park.querySelector("h3").textContent;
      const icon = L.divIcon({ className: "roo-pin", html: String(i + 1), iconSize: [30, 30] });
      const marker = L.marker(points[i], { icon, title }).addTo(map).bindPopup(title);
      control(park, "看地圖", () => {
        panel.focus();
        map.setView(points[i], 11, { animate: false });
        marker.openPopup();
      }, title);
    });
  } else {
    panel.textContent = "地圖無法載入，請改看下方景點和網格清單。";
  }
  try {
    const response = await fetch("data/kangaroo/grid.json");
    if (!response.ok) throw Error();
    const { cells } = await response.json();
    const names = { "Macropus fuliginosus": "西部灰袋鼠", "Osphranter rufus": "紅袋鼠" };
    for (const { lat, lon, observations } of cells) {
      const info = observations.map(o => names[o.species] + " " + o.count + " 筆（" + o.first + " 至 " + o.last + "）").join("、");
      const li = document.createElement("li");
      li.textContent = lat + "°, " + lon + "° · " + info;
      list.append(li);
      if (map) {
        L.rectangle([[lat - .05, lon - .05], [lat + .05, lon + .05]], {
          color: "#00635c", weight: 1, fillOpacity: .32
        }).addTo(map).bindPopup(info);
      }
    }
    if (map) {
      const button = document.createElement("button");
      button.className = "chip";
      button.textContent = "全州紀錄";
      button.onclick = () => map.fitBounds(cells.map(c => [c.lat, c.lon]), { padding: [16, 16] });
      document.getElementById("roo-tools").append(button);
    }
  } catch {
    list.textContent = "網格資料暫時無法讀取，請稍後再試。";
  }
})();
