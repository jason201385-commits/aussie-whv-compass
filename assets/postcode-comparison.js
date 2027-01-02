// The 417 layer selector only filters the map. Compare all six tables independently.
window.compareWorkAreas = function (raw, data) {
  if (!/^\d{4}$/.test(raw) || !data.subclass462) return "";
  // Only statewide ALL rows need an approximate postal region. Scan explicit
  // ranges across state lines (e.g. NSW 2618 and WA 0872).
  const region = raw === "2899" ? "NORFOLK" : /^0[89]/.test(raw) ? "NT"
    : /^5/.test(raw) ? "SA" : /^7/.test(raw) ? "TAS"
    : /^(26[01]\d|29[01]\d|2920)$/.test(raw) && raw !== "2619" ? "ACT" : "";
  function matches(rows) {
    return Object.keys(rows).filter(state => {
      const list = rows[state];
      if (list === "ALL") return state === region;
      return Array.isArray(list) && list.some(token => {
        const [from, to = from] = token.split("-");
        return raw >= from && raw <= to;
      });
    });
  }
  const tourism = data.northern_remote_tourism;
  const tables417 = [
    { name: "Table 1: Remote and Very Remote Australia", industries: "觀光餐旅", postcodes: tourism.remote_very_remote },
    { name: "Table 2: Remote and Very Remote Australia", industries: "觀光餐旅追加區號", postcodes: tourism.extra_postcodes },
    { name: "Table 3: Northern Australia", industries: "觀光餐旅", postcodes: tourism.northern_australia },
    { name: "Table 4: Regional Australia", industries: "動植物栽培、漁業採珠、植林伐木、採礦、營建", postcodes: data.regional },
    { name: "Table 5: Bushfire declared areas", industries: "叢林火災復原", postcodes: data.bushfire.postcodes },
    { name: "Table 6: Natural disaster declared areas", industries: "天然災害復原", postcodes: data.disaster.postcodes }
  ];
  function escapeHtml(value) {
    const entities = { "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;", "'": "&#39;" };
    return String(value).replace(/[&<>"']/g, character => entities[character]);
  }
  function report(visa, date, tables) {
    // Keep the link destination independent of the dataset.
    const source = "https://immi.homeaffairs.gov.au/what-we-do/whm-program/specified-work-conditions/specified-work-" + visa;
    const hits = tables.map(({name, industries, postcodes}) => {
      const states = matches(postcodes);
      return states.length ? '<li>' + escapeHtml(industries) + '（' + states.map(escapeHtml).join('、') + '） · ' + escapeHtml(name) + '</li>' : '';
    }).join('');
    return '<p><strong>' + visa + (hits ? ' ｜符合區號的工作類別' : ' ｜六表均未命中') +
      '</strong></p>' + (hits ? '<ul>' + hits + '</ul>' : '') +
      '<p class="fact-meta"><a rel="noopener" href="' + source + '">內政部 ' + visa +
      ' 表 1–6</a> · 抓取 ' + escapeHtml(date) + ' · 核對 2027-01-02</p>';
  }
  const other = data.subclass462;
  return report("417", data.retrieved, tables417) +
    report("462", other.retrieved, other.tables) +
    '<p>462 漁業採珠、植林伐木限北澳，採礦未列入。全州適用時依區號推估州別，跨州請核對地址。觀光餐旅追加區號適用於 2021-06-22 起的工作及 2022-07-01 起的申請。災後復原另有日期與工作限制。請逐項核對職務、日期、薪資及證據，區號無法判定簽證資格。</p>';
};
