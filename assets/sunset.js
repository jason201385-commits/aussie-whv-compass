// NOAA solar calculator (Meeus), https://gml.noaa.gov/grad/solcalc/calcdetails.html
// AWST minutes after midnight. East longitudes are positive.
(function () {
  "use strict";
  const rad = Math.PI / 180;
  const { sin, cos, asin, acos, tan } = Math;
  const perthDate = (now = Date.now()) => new Date(now + 8 * 3600000).toISOString().slice(0, 10);

  function evening(date, latitude, longitude) {
    const midnight = Date.parse(date + "T00:00:00Z");
    if (!Number.isFinite(midnight) || new Date(midnight).toISOString().slice(0, 10) !== date ||
        date < "1901-01-01" || date > "2099-12-31") return null;
    // Evaluate solar terms near 18:00 AWST (10 UTC) for all four crossings.
    const t = (midnight / 86400000 + 10 / 24 + 2440587.5 - 2451545) / 36525;
    const mean = rad * (280.46646 + t * (36000.76983 + 0.0003032 * t));
    const anomaly = rad * (357.52911 + t * (35999.05029 - 0.0001537 * t));
    const e = 0.016708634 - t * (0.000042037 + 0.0000001267 * t);
    const center = sin(anomaly) * (1.914602 - t * (0.004817 + 0.000014 * t))
      + sin(2 * anomaly) * (0.019993 - 0.000101 * t) + sin(3 * anomaly) * 0.000289;
    const omega = rad * (125.04 - 1934.136 * t);
    const apparent = mean + rad * (center - 0.00569 - 0.00478 * sin(omega));
    const tilt = rad * (23.439291 - 0.0130042 * t + 0.00256 * cos(omega));
    const declination = asin(sin(tilt) * sin(apparent));
    const y = tan(tilt / 2) ** 2;
    const equation = 4 / rad * (y * sin(2 * mean) - 2 * e * sin(anomaly)
      + 4 * e * y * sin(anomaly) * cos(2 * mean) - 0.5 * y * y * sin(4 * mean)
      - 1.25 * e * e * sin(2 * anomaly));
    const lat = latitude * rad;
    function crossing(altitude) {
      const angle = acos((sin(altitude * rad) - sin(lat) * sin(declination))
        / (cos(lat) * cos(declination)));
      return 720 + 480 - 4 * longitude - equation + 4 * angle / rad;
    }
    return { start: crossing(6), sunset: crossing(-0.833), end: crossing(-4), twilight: crossing(-6) };
  }

  if (typeof module !== "undefined") module.exports = { evening, perthDate };
  if (typeof document === "undefined") return;
  const spots = [...document.querySelectorAll("[data-lat]")];
  const input = document.querySelector("#sun-date");
  const clock = minutes => {
    const m = Math.round(minutes);
    return Math.floor(m / 60) + ":" + String(m % 60).padStart(2, "0");
  };
  function update() {
    const date = input.value;
    const valid = evening(date, -32, 116);
    document.querySelector("#sun-status").textContent = valid
      ? (date === perthDate() ? "今天 " : "") + date + " · 珀斯時間"
      : "請選擇有效日期（1901 至 2099 年），或按「今天」。";
    for (const spot of spots) {
      const row = spot.querySelector("dl");
      row.hidden = !valid;
      if (!valid) continue;
      const times = evening(date, +spot.dataset.lat, +spot.dataset.lon);
      const [sunset, golden, twilight] = row.querySelectorAll("dd");
      sunset.textContent = clock(times.sunset);
      golden.textContent = clock(times.start) + "–" + clock(times.end);
      twilight.textContent = clock(times.twilight);
    }
  }
  function today() {
    input.value = perthDate();
    update();
  }
  input.addEventListener("input", update);
  document.querySelector("#sun-today").onclick = today;
  today();
  document.querySelector("#sun-controls").hidden = false;

  // Only contact the map provider after a request. Keep times and links independent.
  const button = document.querySelector("#sun-map-button");
  button.onclick = async () => {
    const panel = document.querySelector("#sun-map");
    const message = document.querySelector("#map-status");
    button.disabled = true;
    message.textContent = "正在載入地圖…";
    try {
      await Promise.all(["link", "script"].map(tag => new Promise((resolve, reject) => {
        const el = document.createElement(tag);
        const base = "https://unpkg.com/leaflet@1.9.4/dist/leaflet.";
        if (tag === "link") {
          el.rel = "stylesheet";
          el.href = base + "css";
          el.integrity = "sha256-p4NxAoJBhIIN+hmNHrzRCf9tD/miZyoHS5obTRR9BMY=";
        } else {
          el.src = base + "js";
          el.integrity = "sha256-20nQCchB9co0qIjJZRGuk2/Z9VM+kNiyxNV1lvTlZBo=";
        }
        el.crossOrigin = "anonymous";
        el.onload = resolve;
        el.onerror = reject;
        document.head.append(el);
      })));
      panel.hidden = false;
      const map = L.map(panel, { scrollWheelZoom: false });
      L.tileLayer("https://tile.openstreetmap.org/{z}/{x}/{y}.png", {
        attribution: '&copy; <a href="https://www.openstreetmap.org/copyright">OpenStreetMap</a> contributors',
        maxZoom: 19
      }).on("tileerror", () => { message.textContent = "部分底圖無法載入，請參考下方清單。"; }).addTo(map);
      const points = spots.map(spot => {
        const point = [+spot.dataset.lat, +spot.dataset.lon];
        const link = document.createElement("a");
        link.href = "#" + spot.id;
        link.textContent = spot.querySelector("h3").textContent;
        L.circleMarker(point, { radius: 8, color: "#813816", fillColor: "#ffbd55", fillOpacity: 1 })
          .addTo(map).bindPopup(link);
        return point;
      });
      map.fitBounds(points, { padding: [20, 20] });
      message.textContent = "放大地圖可分辨鄰近景點，點選圓點再點地名可跳到清單。";
    } catch {
      button.disabled = false;
      panel.hidden = true;
      message.textContent = "無法載入地圖，仍可使用下方清單與官方連結。";
    }
  };
})();
