const test = require("node:test");
const assert = require("node:assert/strict");
const { roles, generate } = require("../assets/resume-builder.js");
test("all roles require explicit experience", () => {
  assert.equal(roles.length, 12);
  roles.forEach(([, title, , , skill], role) => {
    const blank = generate({ role });
    assert.ok(blank.resume.endsWith(title));
    assert.ok(!blank.email.includes(skill));
    const filled = generate({
      role,
      trained: true,
      shift1: true,
      person: "<b>A</b>",
      history: "Cafe\n2025",
    });
    assert.ok(filled.email.includes(skill));
    assert.ok(filled.resume.includes("weekends"));
    assert.ok(filled.resume.includes("<b>A</b>"));
    assert.ok(filled.resume.includes("Cafe\n2025"));
  });
});
