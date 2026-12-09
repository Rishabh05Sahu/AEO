import { describe, expect, it } from "vitest";
import { isSlackWebhookUrl, slackMessage } from "./slack";

describe("Slack alerts (A12)", () => {
  it("formats an event as a Slack message with a link back", () => {
    expect(
      slackMessage({
        type: "lead.received",
        data: {
          title: "New lead from ChatGPT",
          body: "Priya at Example SaaS",
          url: "https://aeo.statwide.com/o/acme/x",
        },
      }),
    ).toEqual({
      text: "*New lead from ChatGPT*\nPriya at Example SaaS\n<https://aeo.statwide.com/o/acme/x|Open in Statwide>",
    });
  });

  it("escapes text so visitors cannot inject mentions or links, and drops non-https links", () => {
    const { text } = slackMessage({
      data: { title: "<!channel> & <https://evil.test|click>", body: "a > b", url: "http://evil.test" },
    });
    expect(text).toBe("*&lt;!channel&gt; &amp; &lt;https://evil.test|click&gt;*\na &gt; b");
    expect(slackMessage(null).text).toBe("*Statwide alert*");
  });

  it("accepts only Slack incoming-webhook URLs", () => {
    expect(isSlackWebhookUrl("https://hooks.slack.com/services/T0/B0/x")).toBe(true);
    expect(isSlackWebhookUrl("http://hooks.slack.com/services/x")).toBe(false);
    expect(isSlackWebhookUrl("https://hooks.slack.com.evil.test/x")).toBe(false);
    expect(isSlackWebhookUrl("not a url")).toBe(false);
  });
});
