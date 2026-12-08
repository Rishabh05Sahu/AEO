import type { getBattlecard } from "@acknowleg/domain/competitors";
import type { Route } from "next";
import Link from "next/link";
import { Badge } from "@/shared/components/ui/badge";
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from "@/shared/components/ui/card";

type BattlecardData = NonNullable<Awaited<ReturnType<typeof getBattlecard>>["card"]>;

const SECTION_TITLES: Record<string, string> = {
  summary: "Summary",
  strengths: "Where they are strong",
  weaknesses: "Where they are weak",
  pricing: "Pricing",
  recent_moves: "Recent moves",
  talk_track: "Talk track",
};

const href = (orgSlug: string, link: string | null) =>
  !link ? null : /^https?:\/\//.test(link) ? link : `/o/${orgSlug}/${link}`;

/** Verified bullets by section; each citation links to its evidence item below. */
export function BattlecardView({ card, orgSlug }: { card: BattlecardData; orgSlug: string }) {
  const droppedTotal = Object.values(card.dropped).reduce((sum, n) => sum + n, 0);
  return (
    <div className="space-y-6">
      {card.sections.map((section) => (
        <Card key={section.section}>
          <CardHeader>
            <CardTitle className="text-base">{SECTION_TITLES[section.section] ?? section.section}</CardTitle>
          </CardHeader>
          <CardContent>
            <ul className="list-disc space-y-2 pl-5 text-sm" aria-label={SECTION_TITLES[section.section]}>
              {section.bullets.map((bullet) => (
                <li key={bullet.text}>
                  {bullet.text}{" "}
                  {bullet.cites.map((id) => (
                    <a key={id} href={`#${id}`} className="ml-1 align-super text-xs text-muted-foreground underline">
                      {id}
                    </a>
                  ))}
                </li>
              ))}
            </ul>
          </CardContent>
        </Card>
      ))}
      <Card>
        <CardHeader>
          <CardTitle className="text-base">Evidence</CardTitle>
          <CardDescription>
            Facts written by the platform from stored AI answers and watched competitor pages; the bullets above may
            only use these.
            {droppedTotal > 0
              ? ` ${droppedTotal} drafted bullet(s) were removed because their citations or numbers did not check out.`
              : ""}
          </CardDescription>
        </CardHeader>
        <CardContent>
          <ol className="space-y-2 text-sm" aria-label="Evidence">
            {card.evidence.map((item) => {
              const target = href(orgSlug, item.link);
              return (
                <li key={item.id} id={item.id} className="flex gap-2">
                  <Badge variant="outline">{item.id}</Badge>
                  <span>
                    {item.text}{" "}
                    {target ? (
                      target.startsWith("/") ? (
                        <Link href={target as Route} className="text-xs underline">
                          source
                        </Link>
                      ) : (
                        <a href={target} target="_blank" rel="noreferrer noopener" className="text-xs underline">
                          source
                        </a>
                      )
                    ) : null}
                  </span>
                </li>
              );
            })}
          </ol>
        </CardContent>
      </Card>
    </div>
  );
}
