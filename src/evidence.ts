import type { Project } from "./model.ts";

export interface Source {
  id: string;
  title: string;
  reference: string;
  notes: string;
}

export const ratings = ["Documentada", "Inferida", "Contestada", "Não avaliada", "Sem fonte"] as const;
export type Target =
  | ["person" | "birth" | "death" | "family", string]
  | ["personEvent" | "familyEvent" | "partner" | "child", string, string];

export interface Citation {
  id: string;
  target: Target;
  sourceId: string | null;
  rating: typeof ratings[number];
  locator: string;
  notes: string;
}

// IDs de eventos são locais ao titular. A ordem de exibição nunca integra a chave.
export function targets(project: Project): Map<string, string> {
  const labels = new Map<string, string>();
  const names = new Map<string, string>();
  function add(target: Target, label: string) {
    labels.set(JSON.stringify(target), label);
  }
  for (const p of project.people) {
    const name = [p.givenNames, p.surname, p.birthDate, p.id.slice(0, 8)].filter(Boolean).join(" ");
    names.set(p.id, name);
    add(["person", p.id], "Pessoa · " + name);
    add(["birth", p.id], "Nascimento · " + name);
    add(["death", p.id], "Falecimento · " + name);
    for (const e of p.events ?? []) {
      add(["personEvent", p.id, e.id], [e.title, e.date, e.place, name, e.id.slice(0, 8)].filter(Boolean).join(" · "));
    }
  }
  for (const f of project.families) {
    const family = [f.label, f.partners.map(id => names.get(id)).join(" + "), f.id.slice(0, 8)].filter(Boolean).join(" · ");
    add(["family", f.id], "União · " + family);
    for (const e of f.events ?? []) {
      add(["familyEvent", f.id, e.id], [e.title, e.date, e.place, family, e.id.slice(0, 8)].filter(Boolean).join(" · "));
    }
    for (const id of f.partners) add(["partner", f.id, id], "Parceiro(a) · " + names.get(id) + " · " + family);
    for (const child of f.children) {
      add(["child", f.id, child.personId], "Filiação · " + names.get(child.personId) + " · " + family);
    }
  }
  return labels;
}

export function validateEvidence(project: Project): string[] {
  const { sources = [], citations = [] } = project;
  if (!Array.isArray(sources) || !Array.isArray(citations)) return ["Listas de fontes ou citações inválidas."];
  const sourceIds = new Set<string>();
  const citationIds = new Set<string>();
  for (const s of sources) {
    if (!s || typeof s.id !== "string" || !s.id.trim() || sourceIds.has(s.id) ||
        typeof s.title !== "string" || !s.title.trim() ||
        typeof s.reference !== "string" || typeof s.notes !== "string") {
      return ["Fonte inválida ou identificador repetido."];
    }
    sourceIds.add(s.id);
  }
  if (!citations.length) return [];
  const valid = targets(project);
  for (const c of citations) {
    if (!c || typeof c.id !== "string" || !c.id.trim() || citationIds.has(c.id) ||
        !ratings.includes(c.rating) || typeof c.locator !== "string" || typeof c.notes !== "string") {
      return ["Citação inválida ou identificador repetido."];
    }
    citationIds.add(c.id);
    if (c.rating === "Sem fonte" ? c.sourceId !== null : !c.sourceId || !sourceIds.has(c.sourceId)) {
      return ["Fonte ausente ou incompatível com a avaliação. Revise as citações em Fontes."];
    }
    if (!valid.has(JSON.stringify(c.target))) {
      return ["Uma citação ficaria sem vínculo. Em Fontes, edite ou remova a citação antes de excluir ou desvincular o registro."];
    }
  }
  return [];
}
