import { test } from "node:test";
import assert from "node:assert/strict";
import { presenceSpans } from "./presence-spans.mjs";
import { readStatus } from "./graph.mjs";
const p = (minute, presence) => ({
  observedAt: `2026-12-08T04:${String(minute).padStart(2, "0")}:00Z`,
  presence,
});
test("away transitions count entries once, not repeated checks or BeRightBack changes", () => {
  const r = presenceSpans(
    [
      p(0, "Available"),
      p(1, "Away"),
      p(2, "BeRightBack"),
      p(3, "Away"),
      p(4, "Available"),
      p(5, "Away"),
      p(6, "Away"),
    ],
    "Asia/Kolkata",
    Date.parse("2026-12-08T04:06:10Z"),
  );
  assert.equal(r.awayCount, 2);
  assert.equal(r.currentInactiveSeconds, 60);
  assert.equal(r.currentInactiveStatus, "Away");
});
test("initial away and long gaps do not invent transitions or long inactive durations", () => {
  const r = presenceSpans(
    [
      p(0, "Away"),
      p(1, "Available"),
      p(15, "Away"),
      p(16, "Offline"),
      p(17, "Offline"),
    ],
    "Asia/Kolkata",
    Date.parse("2026-12-08T04:17:10Z"),
  );
  assert.equal(r.awayCount, 0);
  assert.equal(r.currentInactiveSeconds, 60);
  assert.equal(r.currentInactiveStatus, "Offline");
});
test("new calendar day excludes yesterday transitions and clips current duration", () => {
  const r = presenceSpans(
    [
      { observedAt: "2026-12-07T18:28:00Z", presence: "Available" },
      { observedAt: "2026-12-07T18:29:00Z", presence: "Away" },
      { observedAt: "2026-12-07T18:31:00Z", presence: "Away" },
    ],
    "Asia/Kolkata",
    Date.parse("2026-12-07T18:31:10Z"),
  );
  assert.equal(r.awayCount, 0);
  assert.equal(r.currentInactiveSeconds, 60);
});
test("status messages convert HTML to plain text without executing or keeping tags", () => {
  for (const contentType of ["html", "text"]) {
    const r = readStatus({
      statusMessage: {
        message: {
          contentType,
          content:
            '<p>WFH &amp; available</p><script>steal()</script><img src="https://example.com/x" />',
        },
      },
    });
    assert.equal(r.message, "WFH & available");
    assert.equal(r.state, "available");
  }
  assert.equal(
    readStatus({
      statusMessage: { message: { contentType: "html", content: "<p></p>" } },
    }).state,
    "missing",
  );
});
