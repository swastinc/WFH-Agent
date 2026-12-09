import { test } from "node:test";
import assert from "node:assert/strict";
import { hierarchy, graphClient, readStatus } from "./graph.mjs";
import { createClassifier, enforceResult } from "./classifier.mjs";
// Isolated test fixtures only; never imported by the API or browser.
const person = (id, enabled = true) => ({
  "@odata.type": "#microsoft.graph.user",
  id,
  accountEnabled: enabled,
});
test("hierarchy follows only descendants, paginates, excludes disabled accounts and stops cycles", async () => {
  const calls = [];
  const graph = async (path) => {
    calls.push(path);
    if (path.startsWith("/users/root/"))
      return {
        value: [person("child"), person("disabled", false)],
        "@odata.nextLink": "https://graph.microsoft.com/v1.0/next",
      };
    if (path.endsWith("/next")) return { value: [person("second")] };
    if (path.startsWith("/users/child/"))
      return { value: [person("grandchild"), person("root")] };
    return { value: [] };
  };
  const rows = await hierarchy(graph, "root");
  assert.deepEqual(
    rows.map((e) => e.id),
    ["child", "second", "grandchild"],
  );
  assert.equal(rows[2].reportingManagerId, "child");
  assert.ok(!calls.some((x) => x.includes("disabled/")));
  assert.ok(!calls.includes("/users"));
  assert.deepEqual(
    (await hierarchy(graph, "root", false)).map((e) => e.id),
    ["child", "second"],
  );
});
test("missing account state fails closed", async () => {
  await assert.rejects(
    () =>
      hierarchy(
        async () => ({ value: [{ ...person("child"), accountEnabled: null }] }),
        "root",
      ),
    /accountEnabled/,
  );
});
test("Graph pagination cannot send bearer tokens to another host", async () => {
  const client = graphClient("sensitive");
  await assert.rejects(
    () => client("https://example.com/v1.0/next"),
    /pagination/,
  );
});
test("omitted status property is unavailable, explicit null is no message", () => {
  assert.equal(readStatus({}).state, "unavailable");
  assert.equal(readStatus({ statusMessage: null }).state, "missing");
});
test("expired and missing messages never call the AI", async () => {
  let calls = 0;
  const classifier = createClassifier({}, async () => {
    calls++;
    throw Error();
  });
  assert.equal(
    (await classifier.classify({ state: "missing" }, "2026-12-07"))
      .classification,
    "NO_STATUS_MESSAGE",
  );
  const result = await classifier.classify(
    {
      state: "available",
      message: "WFH",
      expiry: { dateTime: "2020-01-01T00:00:00", timeZone: "UTC" },
    },
    "2026-12-07",
  );
  assert.equal(result.is_wfh_today, false);
  assert.equal(calls, 0);
});
const output = {
  classification: "WFH_CONFIRMED",
  confidence: 0.98,
  is_wfh_today: true,
  detected_start_date: null,
  detected_end_date: null,
  reason: "An explicit remote-work declaration.",
};
test("relative today is not grounded when publication time is missing", () => {
  assert.equal(
    enforceResult(output, {
      today: "2026-12-07",
      message: "WFH today",
      published: null,
    }).is_wfh_today,
    null,
  );
});
test("future, low confidence and non-WFH responses cannot mark WFH today", () => {
  const ctx = {
    today: "2026-12-07",
    published: "2026-12-07T09:00:00Z",
    message: "remote tomorrow",
  };
  assert.equal(
    enforceResult({ ...output, detected_start_date: "2026-12-08" }, ctx)
      .is_wfh_today,
    false,
  );
  assert.equal(
    enforceResult({ ...output, confidence: 0.5 }, ctx).classification,
    "UNCLEAR",
  );
  assert.equal(
    enforceResult({ ...output, classification: "NOT_WFH" }, ctx).is_wfh_today,
    false,
  );
});
test("malformed AI JSON is rejected", () => {
  assert.throws(() => enforceResult({ ...output, confidence: 2 }, {}));
  assert.throws(() =>
    enforceResult({ ...output, detected_start_date: "2026-02-31" }, {}),
  );
});
test("provider failure is explicit, never mock success", async () => {
  const classifier = createClassifier(
    {
      apiKey: "test",
      model: "test",
      provider: "openai",
      endpoint: "https://api.openai.com/v1/chat/completions",
    },
    async () => {
      throw Error("offline");
    },
  );
  assert.equal(
    (
      await classifier.classify(
        { state: "available", message: "WFH", published: null, expiry: null },
        "2026-12-07",
      )
    ).classification,
    "CLASSIFICATION_UNAVAILABLE",
  );
});
