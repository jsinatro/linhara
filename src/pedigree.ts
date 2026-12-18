import type { Project, Family } from "./model.ts";
import { personName } from "./model.ts";

export const PEDIGREE_LIMITS = { maxDepth: 12, maxPositions: 8192, budgetMs: 1500 } as const;
export interface PedigreeOptions { maxDepth?: number; maxPositions?: number; budgetMs?: number; signal?: AbortSignal }
export interface RepeatedAncestor { personId: string; name: string; positions: number }
export interface PedigreeGeneration {
  generation: number; totalPositions: number; documentedPositions: number; distinctPeople: number;
  repeatedPositions: number; unknownPositions: number; binaryReference: number; extraPositions: number;
  repeatedAncestors: RepeatedAncestor[];
}
export interface PedigreeResult {
  rootId: string; rootName: string; generations: PedigreeGeneration[]; depthReached: number;
  truncated: boolean; reasons: string[]; cyclesSkipped: number; elapsedMs: number; cancelled: boolean;
}
interface Position { personId: string | null; path: string[] }
function buildOrigins(project: Project): Map<string, Family[]> {
  const origins = new Map<string, Family[]>();
  for (const family of project.families) for (const child of family.children) {
    const list = origins.get(child.personId) ?? []; list.push(family); origins.set(child.personId, list);
  }
  return origins;
}
function summarize(generation: number, positions: Position[], people: Map<string, Project["people"][number]>): PedigreeGeneration {
  const counts = new Map<string, number>(); let unknown = 0;
  for (const position of positions) {
    if (position.personId === null) unknown++;
    else counts.set(position.personId, (counts.get(position.personId) ?? 0) + 1);
  }
  const repeatedAncestors = [...counts].filter(([, count]) => count > 1).map(([personId, count]) => ({
    personId, name: personName(people.get(personId)!), positions: count,
  })).sort((a, b) => b.positions - a.positions || a.name.localeCompare(b.name, "pt-BR"));
  const documented = positions.length - unknown, distinct = counts.size, binaryReference = 2 ** generation;
  return { generation, totalPositions: positions.length, documentedPositions: documented, distinctPeople: distinct,
    repeatedPositions: documented - distinct, unknownPositions: unknown, binaryReference,
    extraPositions: Math.max(0, positions.length - binaryReference), repeatedAncestors };
}
/** Counts each documented path separately. Unknown positions propagate without inventing identities. */
export async function analyzePedigree(project: Project, rootId: string, options: PedigreeOptions = {}): Promise<PedigreeResult> {
  const started = Date.now(), people = new Map(project.people.map(person => [person.id, person])), root = people.get(rootId);
  if (!root) throw new Error("Selecione uma pessoa existente no projeto.");
  const maxDepth = Math.max(0, Math.min(12, Math.floor(options.maxDepth ?? 8)));
  const maxPositions = Math.max(1, Math.min(8192, Math.floor(options.maxPositions ?? 8192)));
  const budgetMs = Math.max(1, Math.min(1500, Math.floor(options.budgetMs ?? 1500)));
  const origins = buildOrigins(project);
  const generations = [summarize(0, [{ personId: rootId, path: [rootId] }], people)];
  let frontier: Position[] = [{ personId: rootId, path: [rootId] }], cyclesSkipped = 0, cancelled = false;
  const reasons: string[] = [];
  for (let generation = 1; generation <= maxDepth; generation++) {
    if (options.signal?.aborted) { cancelled = true; reasons.push("cancelled"); break; }
    if (Date.now() - started >= budgetMs) { reasons.push("time-limit"); break; }
    const next: Position[] = []; let stop = false, processed = 0;
    for (const position of frontier) {
      if (options.signal?.aborted) { cancelled = true; reasons.push("cancelled"); stop = true; break; }
      if (Date.now() - started >= budgetMs) { reasons.push("time-limit"); stop = true; break; }
      processed++;
      if (processed % 128 === 0) { await new Promise<void>(resolve => setTimeout(resolve, 0)); if (options.signal?.aborted) { cancelled = true; reasons.push("cancelled"); stop = true; break; } }
      const parentIds = position.personId === null ? [] : [...new Set(
        (origins.get(position.personId) ?? []).flatMap(family => family.partners.filter(id => people.has(id))),
      )];
      let added = 0;
      for (const parentId of parentIds) {
        if (position.path.includes(parentId)) { cyclesSkipped++; continue; }
        if (next.length >= maxPositions) { reasons.push("position-limit"); stop = true; break; }
        next.push({ personId: parentId, path: [...position.path, parentId] }); added++;
      }
      const missing = Math.max(0, 2 - parentIds.length) + (parentIds.length - added);
      for (let i = 0; i < missing; i++) {
        if (next.length >= maxPositions) { reasons.push("position-limit"); stop = true; break; }
        next.push({ personId: null, path: position.path });
      }
      if (stop) break;
    }
    if (stop && next.length === 0) break;
    generations.push(summarize(generation, next, people)); frontier = next;
    if (generation % 2 === 0) await new Promise<void>(resolve => setTimeout(resolve, 0));
    if (stop || frontier.length === 0) break;
  }
  if (maxDepth === 0 && (origins.get(rootId) ?? []).length) reasons.push("depth-limit");
  else if (generations.length - 1 === maxDepth && frontier.some(p => p.personId !== null && (origins.get(p.personId!) ?? []).length)) reasons.push("depth-limit");
  const uniqueReasons = [...new Set(reasons)];
  return { rootId, rootName: personName(root), generations, depthReached: generations.length - 1,
    truncated: uniqueReasons.length > 0, reasons: uniqueReasons, cyclesSkipped, elapsedMs: Date.now() - started, cancelled };
}
