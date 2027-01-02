(() => {
  "use strict";

  // Reconstruct titles from public listing attributes. Free text can include contacts.
  const suburbs = new Set([
    "Bunbury", "Bunbury CBD", "East Bunbury", "South Bunbury", "Glen Iris",
    "Carey Park", "Withers", "Eaton", "Australind", "Dalyellup", "Capel",
    "Burekup", "Usher", "College Grove", "Pelican Point", "Davenport",
    "Vittoria", "Picton", "Millbridge", "Treendale", "Leschenault", "Gelorup",
  ]);
  const platforms = new Set([
    "Flatmates", "Facebook 社團", "Facebook Marketplace", "Facebook",
    "Gumtree", "Carsales", "carsales", "Domain", "realestate.com.au",
  ]);
  const roomTypes = /主臥雙人房|雙人床房|雙人房|情侶房＋車庫位|情侶房|私人衛浴房|Queen 房|單人房|私人房|套房|雅房|整租|合租/;
  const vehicle = /^(?:(?:19\d{2}|20\d{2}) )?(?:Mazda|Nissan|Honda|Holden|Hyundai|Toyota|Ford|Kia|Mitsubishi|Subaru|Suzuki|Volkswagen|BMW|Audi|Jeep|Mercedes-Benz|Lexus|Isuzu)\b(?: (?:3|6|CX-[3579]|Micra|Civic|EK1|Commodore|VE|Omega|Series II|Elantra|Pulsar|Corolla|Camry|Yaris|RAV4|Hilux|Accord|Jazz|Focus|Fiesta|Territory|Falcon|Swift|Outback|Forester|Impreza|Lancer|Getz|i30|Golf|Hatchback|Sedan|Wagon|SUV)\b)*/i;

  function timestamp(value) {
    if (typeof value !== "string") return "";
    return /^\d{4}-\d{2}-\d{2}(?:[ T]\d{2}:\d{2}(?::\d{2}(?:\.\d{1,3})?)?(?: AWST|Z|[+-]\d{2}:\d{2})?)?$/.test(value)
      ? value.replace(/T(?=\d)/, " ") : "";
  }

  function card(item, rental) {
    if (!item || (item.status && item.status !== "available")) return;
    if (typeof item.location !== "string") return;
    const place = item.location.replace(/（Bunbury 一帶）$/, "");
    if (!suburbs.has(place) || !platforms.has(item.source)) return;
    if (typeof item.url !== "string" || !/^https?:\/\//i.test(item.url)) return;
    let url;
    try {
      url = new URL(item.url);
    } catch {
      return;
    }
    if (url.username || url.password) return;

    const title = typeof item.title === "string" ? item.title : "";
    const label = rental ? title.match(roomTypes)?.[0] || "出租房源"
      : title.match(vehicle)?.[0] || "二手車";
    const price = typeof item.price === "number" ? item.price : NaN;
    const amount = price > 0 && price < (rental ? 10000 : 1000000)
      ? "A$" + price.toLocaleString("en-AU") + (rental ? "／週" : "") : "價格請見原站";
    const link = document.createElement("a");
    link.className = "card";
    link.href = url.href;
    link.rel = "noopener noreferrer";
    function line(tag, text) {
      const child = document.createElement(tag);
      child.textContent = text;
      link.append(child);
    }
    line("strong", amount);
    line("h3", rental ? place + " " + label : label);
    if (!rental) line("p", place);
    const checked = timestamp(item.checked);
    if (checked) line("p", "查核 " + checked);
    line("span", item.source + " · 查看原刊登 ↗");
    return link;
  }

  async function load(key, endpoint) {
    const section = document.getElementById(key).closest("section");
    const status = section.querySelector('[role="status"]');
    const grid = section.querySelector(".card-grid");
    status.textContent = "正在讀取刊登…";
    const controller = new AbortController();
    const timer = setTimeout(() => controller.abort(), 10000);
    try {
      const response = await fetch(endpoint, {
        credentials: "omit", cache: "no-store", referrerPolicy: "no-referrer",
        signal: controller.signal,
      });
      if (!response.ok) throw new Error();
      const data = await response.json();
      if (!Array.isArray(data[key])) throw new Error();
      for (const item of data[key]) {
        const link = card(item, key === "rooms");
        if (link) grid.append(link);
        if (grid.childElementCount === 6) break;
      }
      const updated = timestamp(data.updated) || timestamp(data.updated_at);
      status.textContent = (updated ? "資料更新 " + updated : "未提供更新時間") +
        (grid.childElementCount ? " · 顯示 " + grid.childElementCount + " 筆" : " · 暫無符合的刊登，請至下方來源查看。");
    } catch {
      status.textContent = "暫時無法讀取，請用下方連結到來源網站查看。";
    } finally {
      clearTimeout(timer);
    }
  }

  load("rooms", "https://rent.easyknowai.com/data.json");
  load("cars", "https://cars.easyknowai.com/data.json");
})();
