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
  const rows417 = [tourism.remote_very_remote, tourism.extra_postcodes, tourism.northern_australia,
    data.regional, data.bushfire.postcodes, data.disaster.postcodes];
  const industries417 = ["觀光餐旅", "觀光餐旅追加區號", "觀光餐旅",
    "動植物栽培、漁業採珠、植林伐木、採礦、營建", "叢林火災復原", "天然災害復原"];
  function report(visa, source, date, tables) {
    const hits = tables.map(({name, industries, postcodes}) => {
      const states = matches(postcodes);
      return states.length ? '<li>' + industries + '（' + states.join('、') + '） · ' + name + '</li>' : '';
    }).join('');
    return '<p><strong>' + visa + (hits ? ' ｜符合區號的工作類別' : ' ｜六表均未命中') +
      '</strong></p>' + (hits ? '<ul>' + hits + '</ul>' : '') +
      '<p class="fact-meta"><a rel="noopener" href="' + source + '">內政部 ' + visa +
      ' 表 1–6</a> · 抓取 ' + date + ' · 核對 2027-01-02</p>';
  }
  const other = data.subclass462;
  const tables417 = rows417.map((postcodes, i) => ({
    postcodes, industries: industries417[i], name: other.tables[i].name
  }));
  return report("417", "https://immi.homeaffairs.gov.au/what-we-do/whm-program/specified-work-conditions/specified-work-417", data.retrieved, tables417) +
    report("462", other.source, other.retrieved, other.tables) +
    '<p>462 漁業採珠、植林伐木限北澳，採礦未列入。全州適用時依區號推估州別，跨州請核對地址。觀光餐旅追加區號適用於 2021-06-22 起的工作及 2022-07-01 起的申請。災後復原另有日期與工作限制。請逐項核對職務、日期、薪資及證據，區號無法判定簽證資格。</p>';
};
