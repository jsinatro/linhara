import "fake-indexeddb/auto";
import assert from "node:assert/strict";
import test from "node:test";
import { addChild, addFamily, addPerson, createProject, parseBackup, removeFamily,
  removePerson, saveEvidence, unlinkPersonFromFamily, updatePerson } from "../src/model.ts";
import { loadProject, saveProject } from "../src/storage.ts";
import { type Citation, type Source } from "../src/evidence.ts";

const event = { id: "e", title: "Registro", date: "1900", place: "Vila", notes: "" };
const fields = { givenNames: "Pessoa A", surname: "", sex: "unknown" as const,
  birthDate: "", birthPlace: "", deathDate: "", deathPlace: "", notes: "", events: [event] };
let old = addPerson(createProject("Sintético"), fields);
old = addPerson(old, { ...fields, givenNames: "Pessoa B" });
const [a, b] = old.people;
old = addFamily(old, "União", [a.id], { events: [event] });
const f = old.families[0].id;
old = addChild(old, f, b.id, "biological");
const source: Source = { id: "s", title: "Livro A", reference: "Arquivo", notes: "" };
const c: Citation = { id: "1", sourceId: "s", rating: "Documentada", target: ["person", a.id], locator: "p. 2", notes: "Nota" };
const citations: Citation[] = [c,
  { ...c, id: "2", target: ["child", f, b.id], rating: "Contestada" },
  { ...c, id: "3", target: ["personEvent", a.id, "e"], rating: "Inferida" },
  { ...c, id: "4", target: ["familyEvent", f, "e"], rating: "Sem fonte", sourceId: null },
  { ...c, id: "5", target: ["partner", f, a.id] },
];
const project = saveEvidence(old, { sources: [source], citations });

test("abre v1 anterior, adiciona evidências, exporta e restaura no IndexedDB", async () => {
  await saveProject(old, undefined);
  const loaded = (await loadProject())!;
  assert.deepEqual(loaded, old);
  await saveProject(saveEvidence(loaded, { sources: [source], citations }), loaded);
  const backup = JSON.stringify(await loadProject());
  await saveProject(old, await loadProject());
  await saveProject(parseBackup(backup), old);
  assert.deepEqual(await loadProject(), parseBackup(backup));
  assert.deepEqual((await loadProject())?.citations, citations);
});

test("protege dependências inclusive eventos com mesmo ID em outros registros", () => {
  assert.throws(() => removePerson(project, a.id), /citação/);
  assert.throws(() => removeFamily(project, f), /citação/);
  assert.throws(() => updatePerson(project, a.id, { ...fields, events: [] }), /citação/);
  assert.throws(() => unlinkPersonFromFamily(project, f, b.id, "child"), /citação/);
  assert.throws(() => saveEvidence(project, { sources: [] }), /Fonte/);
  const renamed = saveEvidence(project, { sources: [{ ...source, title: "Livro B" }] });
  assert.deepEqual(renamed.citations, citations);
  assert.deepEqual(saveEvidence(renamed, { citations: [], sources: [] }).people, old.people);
});

test("rejeita backup com referências quebradas, tipos incorretos ou IDs repetidos", () => {
  for (const bad of [
    { sources: null }, { sources: [source, source] }, { citations: [c, c] },
    ...[{ sourceId: "x" }, { rating: "Sem fonte" }, { rating: "outra" }, { notes: 1 },
      { target: ["child", f, a.id] }, { target: ["personEvent", a.id, "x"] },
      { target: ["family", "x"] }].map(change => ({ citations: [{ ...c, ...change }] })),
  ]) assert.throws(() => parseBackup(JSON.stringify({ ...project, ...bad })));
});
