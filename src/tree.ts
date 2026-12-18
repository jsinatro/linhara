import type { Project, Family, Person, ChildRelationship } from "./model.ts";

export const PAGE_NODES = 40;
export const MAX_NODES = 120;
export const MAX_DEPTH = 10;
export type Direction = "ancestors" | "descendants";
export type RelationFilter = "all" | ChildRelationship;
export const relationLabels: Record<ChildRelationship, string> = {
  biological: "Biológica", adoptive: "Adotiva", unknown: "Desconhecida",
};

export function indexProject(project: Project) {
  const people = new Map(project.people.map(p => [p.id, p]));
  const origins = new Map<string, Family[]>();
  const unions = new Map<string, Family[]>();
  function append(map: Map<string, Family[]>, id: string, family: Family) {
    if (!map.has(id)) map.set(id, []);
    map.get(id)!.push(family);
  }
  for (const f of project.families) {
    for (const id of f.partners) append(unions, id, f);
    for (const child of f.children) append(origins, child.personId, f);
  }
  return { people, origins, unions };
}
export type GenealogyIndex = ReturnType<typeof indexProject>;
export interface TreeNode {
  key: number;
  person: Person;
  parent: number | null;
  depth: number;
  relationship?: ChildRelationship;
  familyId?: string;
  cycle: boolean;
  repeated: boolean;
  x: number;
  y: number;
}

function* neighbors(index: GenealogyIndex, id: string, direction: Direction, filter: RelationFilter) {
  const families = (direction === "ancestors" ? index.origins : index.unions).get(id) ?? [];
  for (const family of families) {
    if (direction === "ancestors") {
      const link = family.children.find(c => c.personId === id);
      if (!link || (filter !== "all" && link.relationship !== filter)) continue;
      for (const partner of family.partners) yield { id: partner, relationship: link.relationship, familyId: family.id };
    } else {
      for (const child of family.children) {
        if (filter === "all" || child.relationship === filter) yield { id: child.personId, relationship: child.relationship, familyId: family.id };
      }
    }
  }
}

// Cada ocorrência representa um caminho documentado. Não cria pessoas no projeto.
export function buildTree(index: GenealogyIndex, rootId: string, direction: Direction,
  depth: number, filter: RelationFilter = "all", limit = PAGE_NODES) {
  const nodes: TreeNode[] = [];
  const root = index.people.get(rootId);
  if (!root) return { nodes, truncated: false, deeper: false, width: 0, height: 0 };
  const cap = Math.max(1, Math.min(MAX_NODES, Math.floor(limit)));
  const levels = Math.max(0, Math.min(MAX_DEPTH, Math.floor(depth)));
  const seen = new Set([rootId]);
  nodes.push({ key: 0, person: root, parent: null, depth: 0, cycle: false, repeated: false, x: 0, y: 0 });
  let truncated = false, deeper = false;
  scan: for (let cursor = 0; cursor < nodes.length; cursor++) {
    const node = nodes[cursor];
    if (node.cycle) continue;
    for (const edge of neighbors(index, node.person.id, direction, filter)) {
      const person = index.people.get(edge.id);
      if (!person) continue;
      if (node.depth >= levels) { deeper = true; break; }
      if (nodes.length >= cap) { truncated = true; break scan; }
      let ancestor: TreeNode | undefined = node;
      let cycle = false;
      while (ancestor) {
        if (ancestor.person.id === person.id) { cycle = true; break; }
        ancestor = ancestor.parent === null ? undefined : nodes[ancestor.parent];
      }
      nodes.push({ key: nodes.length, person, parent: node.key, depth: node.depth + 1,
        relationship: edge.relationship, familyId: edge.familyId, cycle, repeated: seen.has(person.id), x: 0, y: 0 });
      seen.add(person.id);
    }
  }
  const branches = nodes.map(() => [] as TreeNode[]);
  for (const n of nodes) if (n.parent !== null) branches[n.parent].push(n);
  let leaf = 0;
  const lastDepth = Math.max(...nodes.map(n => n.depth));
  function place(node: TreeNode): void {
    const children = branches[node.key];
    children.forEach(place);
    node.x = children.length ? (children[0].x + children[children.length - 1].x) / 2 : 112 + leaf++ * 224;
    node.y = 66 + (direction === "ancestors" ? lastDepth - node.depth : node.depth) * 132;
  }
  place(nodes[0]);
  return { nodes, truncated, deeper, width: leaf * 224, height: lastDepth * 132 + 132 };
}
