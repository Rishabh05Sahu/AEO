import type { Tx } from "@acknowleg/db";
import { clusterPrompts, type Anchor } from "./cluster";
import { matchExistingTopics, nameTopic } from "./topic-names";

/**
 * Regroups a brand's prompts inside one tenant transaction. Pinned prompts never move; topics
 * holding pinned prompts act as anchors; other topics keep their id (and a person's name) when
 * most of their members stay together; topics left empty are removed.
 */
export async function applyGrouping(
  tx: Tx,
  organizationId: string,
  brandId: string,
  vectors: ReadonlyMap<string, number[]>,
  threshold: number,
): Promise<{ topics: number; ungrouped: number }> {
  const [brand, prompts, topics] = await Promise.all([
    tx.brand.findFirstOrThrow({
      where: { id: brandId, organizationId },
      select: { name: true, aliases: true, competitors: { select: { name: true, aliases: true } } },
    }),
    tx.prompt.findMany({
      where: { brandId },
      // Fixed order: topic names depend on which prompt uses a word first.
      orderBy: [{ createdAt: "asc" }, { id: "asc" }],
      select: { id: true, text: true, topicId: true, topicPinned: true },
    }),
    tx.promptTopic.findMany({ where: { brandId }, select: { id: true, nameSource: true } }),
  ]);
  const companyNames = [brand.name, ...brand.aliases, ...brand.competitors.flatMap((c) => [c.name, ...c.aliases])];
  const pinned = prompts.filter((p) => p.topicPinned);
  const anchorIds = new Set(pinned.flatMap((p) => (p.topicId ? [p.topicId] : [])));
  const anchors: Anchor[] = [...anchorIds].map((topicId) => ({
    topicId,
    vectors: pinned.filter((p) => p.topicId === topicId && vectors.has(p.id)).map((p) => vectors.get(p.id)!),
  }));
  const free = prompts.filter((p) => !p.topicPinned && vectors.has(p.id));
  const result = clusterPrompts(
    free.map((p) => ({ id: p.id, vector: vectors.get(p.id)! })),
    anchors.filter((a) => a.vectors.length > 0),
    threshold,
  );

  // Match new groups to existing topics (curated ones too) by their current automatic members,
  // so a renamed topic keeps the prompts that still belong together.
  const existing = topics.map((t) => ({
    id: t.id,
    members: free.filter((p) => p.topicId === t.id).map((p) => p.id),
  }));
  const matched = matchExistingTopics(result.groups, existing);

  const assignment = new Map<string, string | null>(free.map((p) => [p.id, null]));
  for (const [promptId, topicId] of result.anchored) assignment.set(promptId, topicId);
  for (const [index, group] of result.groups.entries()) {
    const topicId =
      matched.get(index) ??
      (await tx.promptTopic.create({ data: { organizationId, brandId, name: "…" }, select: { id: true } })).id;
    for (const promptId of group) assignment.set(promptId, topicId);
  }

  const byTopic = new Map<string | null, string[]>();
  for (const [promptId, topicId] of assignment) byTopic.set(topicId, [...(byTopic.get(topicId) ?? []), promptId]);
  for (const [topicId, ids] of byTopic) {
    await tx.prompt.updateMany({ where: { id: { in: ids }, brandId, topicPinned: false }, data: { topicId } });
  }

  // Rename automatic topics after their final members; remove topics nothing belongs to.
  const final = await tx.prompt.groupBy({ by: ["topicId"], where: { brandId, topicId: { not: null } }, _count: true });
  const live = new Set(final.map((row) => row.topicId!));
  await tx.promptTopic.deleteMany({ where: { brandId, id: { notIn: [...live] } } });
  const autoTopics = await tx.promptTopic.findMany({ where: { brandId, nameSource: "auto" }, select: { id: true } });
  for (const topic of autoTopics) {
    const topicOf = (p: (typeof prompts)[number]) => (assignment.has(p.id) ? assignment.get(p.id) : p.topicId);
    const texts = prompts.filter((p) => topicOf(p) === topic.id).map((p) => p.text);
    await tx.promptTopic.update({ where: { id: topic.id }, data: { name: nameTopic(texts, companyNames) } });
  }
  return { topics: live.size, ungrouped: [...assignment.values()].filter((t) => t === null).length };
}
