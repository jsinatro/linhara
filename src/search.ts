import type { Project, Person } from "./model.ts";
import { personName } from "./model.ts";

interface SearchEntry { person: Person; normalized: string }
const indexes = new WeakMap<Project, SearchEntry[]>();

export function normalizeSearchTerm(value: string): string {
  return value.normalize("NFD").replace(/[\\u0300-\\u036f]/g, "").toLocaleLowerCase("pt-BR").trim();
}
function indexProject(project: Project): SearchEntry[] {
  const cached = indexes.get(project);
  if (cached) return cached;
  const entries = project.people.map(person => {
    const values = [personName(person), person.id, person.givenNames, person.surname,
      person.birthDate, person.birthPlace, person.deathDate, person.deathPlace,
      ...(person.alternateNames ?? []),
      ...(person.events ?? []).flatMap(event => [event.title, event.date, event.place])];
    return { person, normalized: normalizeSearchTerm(values.join(" ")) };
  });
  indexes.set(project, entries);
  return entries;
}
export function searchPeople(project: Project, term: string): Person[] {
  const query = normalizeSearchTerm(term);
  if (!query) return project.people.slice();
  return indexProject(project).filter(entry => entry.normalized.includes(query)).map(entry => entry.person);
}
