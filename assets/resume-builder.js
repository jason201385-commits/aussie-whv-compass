(function () {
  "use strict";
  // Job interests are separate from experience. No skill is selected by default.
  const roles = [
    [
      "農場採果",
      "Fruit Picker",
      "fruit picking",
      "挑選成熟果實",
      "selecting ripe fruit",
      "picking",
    ],
    [
      "包裝場",
      "Packing Shed Hand",
      "produce packing",
      "分級與裝箱",
      "grading and packing produce",
      "packing-shed",
    ],
    [
      "肉品工廠",
      "Meat Process Worker",
      "meat processing",
      "食品分裝",
      "portioning food",
      "meat-works",
    ],
    [
      "餐廳外場",
      "Food and Beverage Attendant",
      "front-of-house service",
      "點餐與送餐",
      "taking orders and serving meals",
      "front-of-house",
    ],
    [
      "咖啡師",
      "Barista",
      "coffee service",
      "操作義式咖啡機",
      "operating an espresso machine",
      "barista",
    ],
    [
      "廚房助手",
      "Kitchen Hand",
      "kitchen support",
      "備料與洗碗",
      "preparing ingredients and washing dishes",
      "kitchen",
    ],
    [
      "房務",
      "Room Attendant",
      "hotel housekeeping",
      "換床單與整理客房",
      "changing linen and servicing guest rooms",
      "housekeeping",
    ],
    [
      "清潔",
      "Cleaner",
      "cleaning services",
      "清潔地板與公共空間",
      "cleaning floors and common areas",
      "cleaning",
    ],
    [
      "營建",
      "Construction Labourer",
      "construction site work",
      "搬運建材",
      "moving building materials",
      "construction",
    ],
    [
      "倉儲",
      "Warehouse Assistant",
      "warehouse operations",
      "揀貨與盤點",
      "picking orders and counting stock",
      "warehouse",
    ],
    [
      "零售",
      "Retail Assistant",
      "retail sales",
      "收銀與補貨",
      "operating a till and restocking shelves",
      "retail",
    ],
    [
      "照護",
      "Care Assistant",
      "care support",
      "協助日常生活",
      "assisting with daily activities",
      "care",
    ],
  ];
  const shifts = [
    ["平日", "weekdays"],
    ["週末", "weekends"],
    ["早班", "morning shifts"],
    ["晚班", "evening shifts"],
  ];
  function generate(data) {
    const [, title, interest, , skill] = roles[data.role] || roles[0];
    const contact = [data.email, data.phone, data.city]
      .filter(Boolean)
      .join(" | ");
    const available = [
      data.start && "from " + data.start,
      ...shifts.filter((_, i) => data["shift" + i]).map((s) => s[1]),
    ]
      .filter(Boolean)
      .join(", ");
    const skills = [data.trained && skill, data.skills]
      .filter(Boolean)
      .join("\n");
    const resume = [
      [data.person, contact].filter(Boolean).join("\n"),
      "Position sought\n" + title,
      available && "Availability\n" + available,
      skills && "Skills\n" + skills,
      data.history && "Work experience\n" + data.history,
      data.education && "Education and qualifications\n" + data.education,
    ]
      .filter(Boolean)
      .join("\n\n");
    const email = [
      "Subject: " +
        title +
        " application" +
        (data.person ? " – " + data.person : ""),
      "Dear Hiring Manager,",
      "I am writing to apply for the " +
        title +
        " position" +
        (data.company ? " at " + data.company : "") +
        ". I am interested in " +
        interest +
        "." +
        (data.trained ? " I have experience " + skill + "." : ""),
      data.message,
      available && "Availability: " + available,
      "Could you please let me know the expected start date and typical weekly hours? Thank you for considering my application.",
      ["Kind regards,", data.person, contact].filter(Boolean).join("\n"),
    ]
      .filter(Boolean)
      .join("\n\n");
    return { resume, email };
  }
  if (typeof module !== "undefined") {
    module.exports = { generate, roles };
    return;
  }
  const byId = (id) => document.getElementById(id);
  const box = byId("application-fields");
  const role = byId("role");
  roles.forEach(([label, title], i) =>
    role.add(new Option(label + " · " + title, i)),
  );
  shifts.forEach(([label], i) => {
    const wrapper = document.createElement("label");
    const input = document.createElement("input");
    input.type = "checkbox";
    input.id = "shift" + i;
    wrapper.append(input, " " + label + " ");
    byId("shifts").append(wrapper);
  });
  const fields = [...box.querySelectorAll("input,textarea,select")];
  const key = "whv.application.v1";
  const status = byId("draft-status");
  function render() {
    const data = Object.fromEntries(
      fields.map((f) => [
        f.id,
        f.type === "checkbox" ? f.checked : f.value.trim(),
      ]),
    );
    const current = roles[role.value];
    byId("skill-label").textContent = "我做過這項工作：" + current[3];
    byId("role-guide").href = "job-guide-" + current[5] + ".html";
    const output = generate(data);
    for (const id of ["resume", "email"])
      byId(id + "-text").textContent = output[id];
    return data;
  }
  box.addEventListener("input", (e) => {
    if (e.target === role) byId("trained").checked = false;
    status.textContent = "";
    render();
  });
  byId("save-draft").onclick = () => {
    try {
      localStorage.setItem(key, JSON.stringify(render()));
      status.textContent = "已儲存在此瀏覽器。";
    } catch {
      status.textContent = "無法儲存，請檢查瀏覽器設定。";
    }
  };
  byId("clear-draft").onclick = () => {
    if (!confirm("清空所有欄位並刪除此瀏覽器的履歷草稿？")) return;
    for (const f of fields) {
      if (f.type === "checkbox") f.checked = false;
      else f.value = f === role ? "0" : "";
    }
    render();
    try {
      localStorage.removeItem(key);
      status.textContent = "已清除。";
    } catch {
      status.textContent = "無法刪除草稿，請清除網站資料。";
    }
  };
  try {
    const draft = JSON.parse(localStorage.getItem(key));
    if (draft && roles.some((_, i) => String(i) === draft.role)) {
      for (const f of fields) {
        if (f.type === "checkbox") f.checked = draft[f.id] === true;
        else if (typeof draft[f.id] === "string") f.value = draft[f.id];
      }
      status.textContent = "已載入上次儲存的草稿。";
    }
  } catch {
    status.textContent = "無法讀取草稿，仍可填寫及列印。";
  }
  for (const id of ["resume", "email"]) {
    byId("print-" + id).onclick = () => {
      document.body.dataset.print = id;
      window.print();
    };
  }
  window.addEventListener(
    "afterprint",
    () => delete document.body.dataset.print,
  );
  render();
})();
