import { describe, expect, it } from "vitest";
import { classifyPage } from "./classify-page";
import { isOnSite, parseSitemap, sitemapsFromRobots } from "./sitemap";

describe("parseSitemap", () => {
  it("reads a urlset with entities, CDATA and optional lastmod", () => {
    const xml = `<?xml version="1.0"?>
      <urlset xmlns="http://www.sitemaps.org/schemas/sitemap/0.9">
        <url><loc>https://acme.com/a?x=1&amp;y=2</loc><lastmod>2026-11-02</lastmod></url>
        <url><loc><![CDATA[https://acme.com/b]]></loc><lastmod>not a date</lastmod></url>
        <url><loc>/relative</loc></url>
      </urlset>`;
    expect(parseSitemap(xml)).toEqual({
      kind: "urlset",
      entries: [
        { loc: "https://acme.com/a?x=1&y=2", lastmod: new Date("2026-11-02") },
        { loc: "https://acme.com/b", lastmod: null },
      ],
    });
  });

  it("reads a namespaced sitemap index and rejects non-sitemaps", () => {
    const index = `<sm:sitemapindex xmlns:sm="x"><sm:sitemap><sm:loc>https://acme.com/s1.xml</sm:loc></sm:sitemap></sm:sitemapindex>`;
    expect(parseSitemap(index)).toEqual({
      kind: "index",
      entries: [{ loc: "https://acme.com/s1.xml", lastmod: null }],
    });
    expect(parseSitemap("<html><body>Not found</body></html>")).toEqual({ kind: "unknown", entries: [] });
  });
});

describe("sitemapsFromRobots / isOnSite", () => {
  it("collects absolute Sitemap lines once", () => {
    const robots =
      "User-agent: *\nDisallow: /x\nSitemap: https://acme.com/s.xml\nsitemap:https://acme.com/s.xml\nSitemap: /rel.xml";
    expect(sitemapsFromRobots(robots)).toEqual(["https://acme.com/s.xml"]);
  });

  it("accepts the domain and its subdomains only", () => {
    expect(isOnSite("https://www.acme.com/x", "acme.com")).toBe(true);
    expect(isOnSite("https://acme.com/x", "acme.com")).toBe(true);
    expect(isOnSite("https://notacme.com/x", "acme.com")).toBe(false);
    expect(isOnSite("nonsense", "acme.com")).toBe(false);
  });
});

describe("classifyPage", () => {
  it.each([
    ["https://acme.com/", "homepage"],
    ["https://www.acme.com/en-us/", "homepage"],
    ["https://acme.com/pricing", "pricing"],
    ["https://acme.com/de/pricing/", "pricing"],
    ["https://acme.com/compare/acme-vs-rival", "comparison"],
    ["https://acme.com/acme-vs-rival", "comparison"],
    ["https://acme.com/blog/rival-alternatives", "alternatives"],
    ["https://acme.com/blog/how-to-track-funnels", "blog"],
    ["https://blog.acme.com/anything", "blog"],
    ["https://acme.com/research/scaling", "blog"],
    ["https://acme.com/docs/sdk/js", "docs"],
    ["https://help.acme.com/", "docs"],
    ["https://acme.com/customers/bigco", "case_study"],
    ["https://acme.com/integrations/slack", "integration"],
    ["https://acme.com/solutions/marketing", "solution"],
    ["https://acme.com/for-startups", "solution"],
    ["https://acme.com/features/funnels", "product"],
    ["https://acme.com/careers", "company"],
    ["https://acme.com/privacy-policy", "legal"],
    ["https://acme.com/changelog/2026", "changelog"],
    ["https://acme.com/webinars/q4", "resource"],
    ["https://acme.com/vsphere-monitoring", "other"],
    ["https://acme.com/random-page", "other"],
    ["https://acme.com/ai", "other"],
    ["https://acme.com/zh-hans/pricing", "pricing"],
  ])("%s → %s", (url, type) => {
    expect(classifyPage(url, "acme.com")).toBe(type);
  });
});
