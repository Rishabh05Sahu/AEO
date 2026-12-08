import { describe, expect, it } from "vitest";
import { parseDelimited, toCsv } from "./csv";

describe("csv", () => {
  it("parses CSV and TSV with quotes, embedded commas, newlines and a byte-order mark", () => {
    const bom = String.fromCharCode(0xfeff);
    expect(parseDelimited(`${bom}Topic,Audience\n"analytics, for teams","CTOs ""and"" VPs"\r\nseo,\n\n`)).toEqual([
      ["Topic", "Audience"],
      ["analytics, for teams", 'CTOs "and" VPs'],
      ["seo", ""],
    ]);
    expect(parseDelimited("Topic\tAudience\nA, B\tC")).toEqual([
      ["Topic", "Audience"],
      ["A, B", "C"],
    ]);
    expect(parseDelimited('Topic\n"line one\nline two"')).toEqual([["Topic"], ["line one\nline two"]]);
  });

  it("writes CSV that spreadsheets will not execute as formulas", () => {
    expect(
      toCsv(
        ["a", "b"],
        [
          ['=HYPERLINK("http://x")', "+1"],
          ["plain, text", "-2 @x"],
        ],
      ),
    ).toBe('a,b\r\n"\'=HYPERLINK(""http://x"")",\'+1\r\n"plain, text",\'-2 @x\r\n');
  });
});
