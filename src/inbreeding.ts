import type { Project } from "./model.ts";
import { personName } from "./model.ts";

export const INBREEDING_LIMITS = { maxDepth: 12, maxPeople: 600, budgetMs: 1500 } as const;
export interface InbreedingOptions { maxDepth?: number; maxPeople?: number; budgetMs?: number; signal?: AbortSignal }
export type InbreedingStatus = "conditional" | "unavailable";
export interface InbreedingResult {
  rootId: string; rootName: string; coefficient: number | null; status: InbreedingStatus;
  reasons: string[]; maxDepthReached: number; ancestorsIncluded: number; biologicalParentLinks: number;
  foundersAssumedUnrelated: number; missingBiologicalParentSlots: number; nonBiologicalLinksIgnored: number;
  elapsedMs: number; method: "numerator-relationship-matrix";
}
interface ParentInfo { biological: string[]; nonBiological: Set<string> }

/**
 * Wright's pedigree inbreeding coefficient, computed through the numerator
 * relationship matrix A. For individual i with two known biological parents:
 * F_i = A[p1,p2]/2 and A[i,i] = 1 + F_i.
 * For each individual after its ancestors: A[i,j] = (A[p1,j] + A[p2,j])/2.
 * The matrix incorporates ancestral inbreeding and multiple paths without
 * manually enumerating loops, avoiding duplicate counting of overlapping paths.
 *
 * Founders are assumed mutually unrelated and non-inbred. One known biological
 * parent is completed with an unrelated, unrecorded founder. Numeric results
 * are therefore conditional, never a DNA measurement or definitive fact.
 */
export async function calculateInbreeding(project: Project, rootId: string, options: InbreedingOptions = {}): Promise<InbreedingResult> {
  const started = Date.now();
  const people = new Map(project.people.map(person => [person.id, person]));
  const root = people.get(rootId);
  if (!root) throw new Error("Selecione uma pessoa existente no projeto.");

  const maxDepth = Math.max(0, Math.min(INBREEDING_LIMITS.maxDepth, Math.floor(options.maxDepth ?? 8)));
  const maxPeople = Math.max(2, Math.min(INBREEDING_LIMITS.maxPeople, Math.floor(options.maxPeople ?? INBREEDING_LIMITS.maxPeople)));
  const budgetMs = Math.max(1, Math.min(INBREEDING_LIMITS.budgetMs, Math.floor(options.budgetMs ?? INBREEDING_LIMITS.budgetMs)));
  const parentInfo = new Map<string, ParentInfo>();
  for (const person of project.people) parentInfo.set(person.id, { biological: [], nonBiological: new Set() });

  for (const family of project.families) for (const child of family.children) {
    const info = parentInfo.get(child.personId);
    if (!info) continue;
    for (const parentId of family.partners) {
      if (!people.has(parentId) || parentId === child.personId) continue;
      if (child.relationship === "biological") info.biological.push(parentId);
      else info.nonBiological.add(parentId);
    }
  }
  for (const info of parentInfo.values()) info.biological = [...new Set(info.biological)];

  const rootParents = parentInfo.get(rootId)!.biological;
  const base: InbreedingResult = {
    rootId, rootName: personName(root), coefficient: null, status: "unavailable", reasons: [],
    maxDepthReached: 0, ancestorsIncluded: 0, biologicalParentLinks: 0, foundersAssumedUnrelated: 0,
    missingBiologicalParentSlots: 0, nonBiologicalLinksIgnored: 0, elapsedMs: 0,
    method: "numerator-relationship-matrix",
  };
  const finish = (changes: Partial<InbreedingResult>): InbreedingResult => ({ ...base, ...changes, elapsedMs: Date.now() - started });
  if (options.signal?.aborted) return finish({ reasons: ["cancelled"] });
  if (rootParents.length !== 2) {
    return finish({
      reasons: [rootParents.length > 2 ? "ambiguous-root-parentage" : "two-biological-parents-required"],
      nonBiologicalLinksIgnored: parentInfo.get(rootId)!.nonBiological.size,
    });
  }

  const order: string[] = [];
  const visited = new Set<string>();
  const active = new Set<string>();
  let maxDepthReached = 0;
  let failure = "";
  let nonBiologicalLinksIgnored = 0;

  const visit = async (id: string, depth: number): Promise<void> => {
    if (failure || visited.has(id)) return;
    if (options.signal?.aborted) { failure = "cancelled"; return; }
    if (Date.now() - started >= budgetMs) { failure = "time-limit"; return; }
    if (active.has(id)) { failure = "ancestry-cycle"; return; }
    if (depth > maxDepth) { failure = "depth-limit"; return; }
    if (visited.size >= maxPeople) { failure = "people-limit"; return; }
    active.add(id);
    maxDepthReached = Math.max(maxDepthReached, depth);
    const info = parentInfo.get(id)!;
    nonBiologicalLinksIgnored += info.nonBiological.size;
    if (info.biological.length > 2) { failure = id === rootId ? "ambiguous-root-parentage" : "ambiguous-ancestral-parentage"; active.delete(id); return; }
    if (depth === maxDepth && info.biological.length > 0) { failure = "depth-limit"; active.delete(id); return; }
    for (const parentId of info.biological) {
      await visit(parentId, depth + 1);
      if (failure) break;
    }
    active.delete(id);
    if (!failure) {
      visited.add(id);
      order.push(id);
      if (visited.size % 64 === 0) await new Promise<void>(resolve => setTimeout(resolve, 0));
    }
  };

  await visit(rootId, 0);
  if (failure) {
    const included = new Set([...visited, ...active]);
    let biologicalParentLinks = 0, foundersAssumedUnrelated = 0, missingBiologicalParentSlots = 0;
    let ignoredLinks = 0;
    for (const id of included) {
      const info = parentInfo.get(id)!;
      biologicalParentLinks += info.biological.length;
      if (info.biological.length === 0) foundersAssumedUnrelated++;
      if (info.biological.length === 1) missingBiologicalParentSlots++;
      ignoredLinks += info.nonBiological.size;
    }
    return finish({
      reasons: [failure], maxDepthReached, ancestorsIncluded: Math.max(0, included.size - 1),
      biologicalParentLinks, foundersAssumedUnrelated, missingBiologicalParentSlots,
      nonBiologicalLinksIgnored: Math.max(nonBiologicalLinksIgnored, ignoredLinks),
    });
  }

  const index = new Map(order.map((id, i) => [id, i]));
  const n = order.length;
  const matrix = new Float64Array(n * n);
  let biologicalParentLinks = 0;
  let foundersAssumedUnrelated = 0;
  let missingBiologicalParentSlots = 0;

  for (let i = 0; i < n; i++) {
    const parents = parentInfo.get(order[i])!.biological;
    biologicalParentLinks += parents.length;
    if (parents.length === 0) foundersAssumedUnrelated++;
    if (parents.length === 1) missingBiologicalParentSlots++;
    const p1 = parents.length >= 1 ? index.get(parents[0])! : -1;
    const p2 = parents.length === 2 ? index.get(parents[1])! : -1;
    if (p1 >= i || p2 >= i) return finish({
      reasons: ["ancestral-order-error"], maxDepthReached, ancestorsIncluded: n - 1,
      biologicalParentLinks, foundersAssumedUnrelated, missingBiologicalParentSlots, nonBiologicalLinksIgnored,
    });
    for (let j = 0; j < i; j++) {
      const fromFirst = p1 >= 0 ? matrix[p1 * n + j] : 0;
      const fromSecond = p2 >= 0 ? matrix[p2 * n + j] : 0;
      const value = (fromFirst + fromSecond) / 2;
      matrix[i * n + j] = value;
      matrix[j * n + i] = value;
    }
    const inbreeding = p1 >= 0 && p2 >= 0 ? matrix[p1 * n + p2] / 2 : 0;
    matrix[i * n + i] = 1 + inbreeding;
  }

  const rootIndex = index.get(rootId)!;
  const coefficient = Math.max(0, Math.min(1, matrix[rootIndex * n + rootIndex] - 1));
  return finish({
    coefficient, status: "conditional", reasons: ["founders-unrelated-assumption"], maxDepthReached,
    ancestorsIncluded: Math.max(0, n - 1), biologicalParentLinks, foundersAssumedUnrelated,
    missingBiologicalParentSlots, nonBiologicalLinksIgnored,
  });
}
