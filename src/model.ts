import { validateEvidence, type Citation, type Source } from "./evidence.ts";

export type ChildRelationship = "biological" | "adoptive" | "unknown";
export type PersonSex = "female" | "male" | "unknown";

export interface LifeEvent {
  id: string;
  title: string;
  date: string;
  place: string;
  notes: string;
}

export interface Person {
  birthNotes?: string;
  deathNotes?: string;
  birthRecorded?: boolean;
  deathRecorded?: boolean;
  alternateNames?: string[];
  events?: LifeEvent[];
  id: string;
  givenNames: string;
  surname: string;
  sex: PersonSex;
  birthDate: string;
  birthPlace: string;
  deathDate: string;
  deathPlace: string;
  notes: string;
}

export interface ChildLink {
  personId: string;
  relationship: ChildRelationship;
}

export interface Family {
  notes?: string;
  events?: LifeEvent[];
  id: string;
  label: string;
  partners: string[];
  children: ChildLink[];
}

export interface Project {
  sources?: Source[];
  citations?: Citation[];
  schemaVersion: 1;
  id: string;
  name: string;
  createdAt: string;
  updatedAt: string;
  people: Person[];
  families: Family[];
}

export type PersonFields = Omit<Person, "id">;

const makeId = (): string => globalThis.crypto.randomUUID();

export function createProject(name: string): Project {
  const timestamp = new Date().toISOString();
  return {
    schemaVersion: 1,
    id: makeId(),
    name: name.trim() || "Minha genealogia",
    createdAt: timestamp,
    updatedAt: timestamp,
    people: [],
    families: [],
  };
}

function touch(project: Project, changes: Partial<Project>): Project {
  return { ...project, ...changes, updatedAt: new Date().toISOString() };
}

function requireName(fields: PersonFields): void {
  if (!fields.givenNames.trim()) throw new Error("Informe os nomes próprios.");
}

export function addPerson(project: Project, fields: PersonFields): Project {
  requireName(fields);
  const person = { ...fields, id: makeId() };
  const next = touch(project, { people: [...project.people, person] });
  assertValidProject(next);
  return next;
}

export function updatePerson(
  project: Project,
  personId: string,
  fields: PersonFields,
): Project {
  if (!project.people.some((person) => person.id === personId)) {
    throw new Error("Pessoa não encontrada.");
  }
  requireName(fields);
  const next = touch(project, {
    people: project.people.map((person) =>
      person.id === personId ? { ...person, ...fields, id: personId } : person,
    ),
  });
  assertValidProject(next);
  return next;
}

export function removePerson(project: Project, personId: string): Project {
  if (!project.people.some((person) => person.id === personId)) {
    throw new Error("Pessoa não encontrada.");
  }
  const next = touch(project, {
    people: project.people.filter((person) => person.id !== personId),
    families: project.families.map((family) => ({
      ...family,
      partners: family.partners.filter((id) => id !== personId),
      children: family.children.filter((child) => child.personId !== personId),
    })),
  });
  assertValidProject(next);
  return next;
}

export function addFamily(
  project: Project,
  label: string,
  partners: string[],
  details: Pick<Family, "notes" | "events"> = {},
): Project {
  const family: Family = {
    ...details,
    id: makeId(),
    label: label.trim(),
    partners: partners.filter(Boolean),
    children: [],
  };
  const next = touch(project, { families: [...project.families, family] });
  assertValidProject(next);
  return next;
}

export function updateFamily(project: Project, family: Family): Project {
  if (!project.families.some(item => item.id === family.id)) {
    throw new Error("Família não encontrada.");
  }
  const next = touch(project, {
    families: project.families.map(item => item.id === family.id ? family : item),
  });
  assertValidProject(next);
  return next;
}

export function removeFamily(project: Project, id: string): Project {
  if (!project.families.some(item => item.id === id)) throw new Error("Família não encontrada.");
  const next = touch(project, { families: project.families.filter(item => item.id !== id) });
  assertValidProject(next);
  return next;
}

export function addChild(
  project: Project,
  familyId: string,
  personId: string,
  relationship: ChildRelationship,
): Project {
  const family = project.families.find((item) => item.id === familyId);
  if (!family) throw new Error("Família não encontrada.");
  if (!project.people.some((person) => person.id === personId)) {
    throw new Error("Pessoa não encontrada.");
  }
  if (family.partners.includes(personId)) {
    throw new Error("Um parceiro não pode ser filho da mesma família.");
  }
  if (family.children.some((child) => child.personId === personId)) {
    throw new Error("Essa pessoa já está vinculada à família.");
  }
  const next = touch(project, {
    families: project.families.map((item) =>
      item.id === familyId
        ? { ...item, children: [...item.children, { personId, relationship }] }
        : item,
    ),
  });
  assertValidProject(next);
  return next;
}

export function unlinkPersonFromFamily(
  project: Project,
  familyId: string,
  personId: string,
  role: "partner" | "child",
): Project {
  const family = project.families.find((item) => item.id === familyId);
  if (!family) throw new Error("Família não encontrada.");
  const isLinked =
    role === "partner"
      ? family.partners.includes(personId)
      : family.children.some((child) => child.personId === personId);
  if (!isLinked) throw new Error("Esse vínculo não existe.");
  const next = touch(project, {
    families: project.families.map((item) =>
      item.id !== familyId
        ? item
        : role === "partner"
          ? {
              ...item,
              partners: item.partners.filter((id) => id !== personId),
            }
          : {
              ...item,
              children: item.children.filter(
                (child) => child.personId !== personId,
              ),
            },
    ),
  });
  assertValidProject(next);
  return next;
}

export function renameProject(project: Project, name: string): Project {
  const cleanName = name.trim();
  if (!cleanName) throw new Error("O projeto precisa de um nome.");
  return touch(project, { name: cleanName });
}

export function personName(person: Person): string {
  return [person.givenNames, person.surname].filter(Boolean).join(" ") || "Sem nome";
}

function validEvents(events: LifeEvent[] | undefined): boolean {
  if (events === undefined) return true; // Projetos v1 anteriores ao editor.
  if (!Array.isArray(events)) return false;
  const ids = new Set<string>();
  for (const event of events) {
    if (!event || typeof event.id !== "string" || !event.id.trim() || ids.has(event.id) ||
        typeof event.title !== "string" || !event.title.trim() ||
        typeof event.date !== "string" || typeof event.place !== "string" ||
        typeof event.notes !== "string") return false;
    ids.add(event.id);
  }
  return true;
}

export function validateProject(value: unknown): string[] {
  if (!value || typeof value !== "object") return ["O arquivo não contém um projeto."];
  const project = value as Partial<Project>;
  const errors: string[] = [];

  if (project.schemaVersion !== 1) errors.push("Versão de esquema não suportada.");
  if (typeof project.id !== "string" || !project.id) errors.push("ID do projeto inválido.");
  if (typeof project.name !== "string" || !project.name.trim()) errors.push("Nome do projeto inválido.");
  if (typeof project.createdAt !== "string" || typeof project.updatedAt !== "string") {
    errors.push("Datas de criação ou alteração do projeto inválidas.");
  }
  if (!Array.isArray(project.people)) errors.push("Lista de pessoas inválida.");
  if (!Array.isArray(project.families)) errors.push("Lista de famílias inválida.");
  if (errors.length) return errors;

  const people = project.people as Person[];
  const families = project.families as Family[];
  const personIds = new Set<string>();
  const familyIds = new Set<string>();

  for (const person of people) {
    if (!person || typeof person.id !== "string" || !person.id) {
      errors.push("Pessoa sem identificador estável.");
      continue;
    }
    if (personIds.has(person.id)) {
      errors.push(`ID de pessoa duplicado: ${person.id}.`);
    }
    personIds.add(person.id);
    if (person.alternateNames !== undefined && (!Array.isArray(person.alternateNames) ||
        person.alternateNames.some(name => typeof name !== "string" || !name.trim()))) {
      errors.push("Nomes alternativos inválidos.");
    }
    if (!validEvents(person.events)) errors.push("Eventos pessoais inválidos ou repetidos.");
    if (
      (person.birthNotes !== undefined && typeof person.birthNotes !== "string") ||
      (person.deathNotes !== undefined && typeof person.deathNotes !== "string") ||
      (person.birthRecorded !== undefined && typeof person.birthRecorded !== "boolean") ||
      (person.deathRecorded !== undefined && typeof person.deathRecorded !== "boolean") ||
      typeof person.givenNames !== "string" ||
      typeof person.surname !== "string" ||
      typeof person.sex !== "string" ||
      typeof person.birthDate !== "string" ||
      typeof person.birthPlace !== "string" ||
      typeof person.deathDate !== "string" ||
      typeof person.deathPlace !== "string" ||
      typeof person.notes !== "string"
    ) {
      errors.push(`Nome inválido para a pessoa ${person.id}.`);
    }
    if (!["female", "male", "unknown"].includes(person.sex)) {
      errors.push(`Sexo não reconhecido para a pessoa ${person.id}.`);
    }
  }

  const parentToChildren = new Map<string, string[]>();
  for (const family of families) {
    if (!family || typeof family.id !== "string" || !family.id) {
      errors.push("Família sem identificador estável.");
      continue;
    }
    if (familyIds.has(family.id)) errors.push(`ID de família duplicado: ${family.id}.`);
    familyIds.add(family.id);
    if (!validEvents(family.events)) errors.push("Eventos familiares inválidos ou repetidos.");
    if (family.notes !== undefined && typeof family.notes !== "string") errors.push("Notas familiares inválidas.");
    if (
      typeof family.label !== "string" ||
      !Array.isArray(family.partners) ||
      !Array.isArray(family.children) ||
      family.partners.some((partnerId) => typeof partnerId !== "string")
    ) {
      errors.push(`Estrutura inválida na família ${family.id}.`);
      continue;
    }
    if (new Set(family.partners).size !== family.partners.length) {
      errors.push(`Parceiro duplicado na família ${family.id}.`);
    }
    for (const parentId of family.partners) {
      if (!personIds.has(parentId)) errors.push(`Referência de parceiro inexistente: ${parentId}.`);
    }
    const childIds = new Set<string>();
    for (const child of family.children) {
      if (
        !child ||
        typeof child.personId !== "string" ||
        !personIds.has(child.personId)
      ) {
        errors.push(`Referência de filho inexistente: ${child?.personId ?? "desconhecida"}.`);
        continue;
      }
      if (childIds.has(child.personId)) errors.push(`Filho duplicado na família ${family.id}.`);
      childIds.add(child.personId);
      if (!["biological", "adoptive", "unknown"].includes(child.relationship)) {
        errors.push(`Tipo de filiação inválido na família ${family.id}.`);
      }
      for (const parentId of family.partners) {
        const children = parentToChildren.get(parentId) ?? [];
        children.push(child.personId);
        parentToChildren.set(parentId, children);
      }
    }
  }

  if (
    hasAncestryCycle(
      people
        .filter((person): person is Person => Boolean(person && typeof person.id === "string"))
        .map((person) => person.id),
      parentToChildren,
    )
  ) {
    errors.push("Ciclo ancestral inválido.");
  }
  return errors.length ? errors : validateEvidence(project as Project);
}

function hasAncestryCycle(
  personIds: string[],
  parentToChildren: Map<string, string[]>,
): boolean {
  const state = new Map<string, "active" | "complete">();
  for (const startId of personIds) {
    if (state.has(startId)) continue;
    state.set(startId, "active");
    const stack = [{ id: startId, nextChild: 0 }];
    while (stack.length) {
      const current = stack[stack.length - 1];
      const children = parentToChildren.get(current.id) ?? [];
      if (current.nextChild >= children.length) {
        state.set(current.id, "complete");
        stack.pop();
        continue;
      }
      const childId = children[current.nextChild++];
      const childState = state.get(childId);
      if (childState === "active") return true;
      if (childState === "complete") continue;
      state.set(childId, "active");
      stack.push({ id: childId, nextChild: 0 });
    }
  }
  return false;
}

export function assertValidProject(value: unknown): asserts value is Project {
  const errors = validateProject(value);
  if (errors.length) throw new Error(errors.join(" "));
}

export function parseBackup(text: string): Project {
  let value: unknown;
  try {
    value = JSON.parse(text.replace(/^\uFEFF/, ""));
  } catch {
    throw new Error("O arquivo não contém JSON válido.");
  }
  assertValidProject(value);
  return value;
}

export function saveEvidence(project: Project, changes: Pick<Project, "sources" | "citations">): Project {
  const next = touch(project, changes);
  assertValidProject(next);
  return next;
}
