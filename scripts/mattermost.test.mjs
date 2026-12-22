import test from "node:test";
import assert from "node:assert/strict";
import { normalizeMattermostUsername, createSeatLossMessage, getMattermostWebhook, postMattermostWebhook } from "../utils/mattermost.ts";

test("Mattermost usernames normalize, clear and reject mass mentions", () => {
  assert.equal(normalizeMattermostUsername(" @Student.One "), "student.one");
  assert.equal(normalizeMattermostUsername(""), null);
  assert.equal(normalizeMattermostUsername("@"), null);
  for (const value of ["@channel", "here", "all", "everyone", "ab", "9student", "홍길동", "user name", "user\n@here", "a".repeat(23)]) {
    assert.throws(() => normalizeMattermostUsername(value));
  }
});

const payload = {
  generation: 17, class_number: 2, class_id: 42, seat_code: "A",
  actor: "공격자 @channel", previous_group: "이전 @here", next_group: "다음 **조**", bid_price: 3500,
  recipients: [
    { user_id: 1, username: "one", mattermost_username: "student.one" },
    { user_id: 2, username: "two", mattermost_username: "@Student.One" },
    { user_id: 3, username: "three", mattermost_username: null },
    { user_id: 4, username: "four", mattermost_username: "channel" },
  ],
};

test("only validated displaced users become mentions, without duplicates", () => {
  const text = createSeatLossMessage(payload, "https://seatbeat.example");
  assert.ok(text.includes("17기 2반"));
  assert.equal(text.match(/@student\.one/g).length, 1);
  assert.ok(!text.includes("@channel"));
  assert.ok(!text.includes("@here"));
  assert.ok(text.includes("3,500원"));
  assert.ok(text.includes("https://seatbeat.example/seats?classId=42"));
  assert.equal(createSeatLossMessage({ ...payload, recipients: [] }), null);
});

test("webhook routing is class-specific and rejects malformed or unsafe config", () => {
  const config = JSON.stringify({ 1: "https://mm.example/hooks/first", 2: "https://mm.example/hooks/second" });
  assert.equal(getMattermostWebhook(2, config), "https://mm.example/hooks/second");
  assert.equal(getMattermostWebhook(3, config), null);
  assert.equal(getMattermostWebhook(1, undefined), null);
  for (const invalid of ["bad-json", "[]", '{"1":42}', '{"1":"http://mm.example/hooks/secret"}', '{"1":"https://mm.example/not-a-hook"}']) {
    assert.throws(() => getMattermostWebhook(1, invalid));
  }
});

test("webhook POST is tested without sending actual messages", async () => {
  let calls = 0;
  await postMattermostWebhook("https://mm.example/hooks/test", "@student.one test", async (url, options) => {
    calls++;
    assert.equal(url, "https://mm.example/hooks/test");
    assert.equal(options.method, "POST");
    assert.equal(options.redirect, "error");
    assert.deepEqual(JSON.parse(options.body), { text: "@student.one test" });
    return new Response("ok", { status: 200 });
  });
  assert.equal(calls, 1);
  await assert.rejects(postMattermostWebhook("https://mm.example/hooks/test", "test", async () => new Response("secret response", { status: 500 })), /HTTP 500/);
});
