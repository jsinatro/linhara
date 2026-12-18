import "fake-indexeddb/auto";
import assert from "node:assert/strict";
import { beforeEach, test } from "node:test";
import {
  addPerson,
  addFamily,
  parseBackup,
  updatePerson,
  createProject,
  type PersonFields,
} from "../src/model.ts";
import { loadProject, saveProject } from "../src/storage.ts";

const fields: PersonFields = {
  givenNames: "Pessoa sintética",
  surname: "Teste",
  sex: "unknown",
  birthDate: "por volta de 1900",
  birthPlace: "Local fictício",
  deathDate: "",
  deathPlace: "",
  notes: "",
};

function clearDatabase(): Promise<void> {
  return new Promise((resolve, reject) => {
    const request = indexedDB.deleteDatabase("linhara-local");
    request.onsuccess = () => resolve();
    request.onerror = () => reject(request.error);
    request.onblocked = () => reject(new Error("Banco de teste bloqueado."));
  });
}

beforeEach(clearDatabase);

test("salva e recupera o projeto sem alterar seu identificador", async () => {
  let project = createProject("Persistência sintética");
  project = addPerson(project, fields);
  await saveProject(project, undefined);

  const restored = await loadProject();
  assert.deepEqual(restored, project);
});

test("retorna vazio quando ainda não existe projeto local", async () => {
  assert.equal(await loadProject(), undefined);
});

test("restauração inválida ou aba desatualizada não sobrescreve dados", async () => {
  const original = createProject("Original");
  await saveProject(original, undefined);
  const next = addPerson(original, fields);
  await saveProject(next, original);
  await assert.rejects(saveProject(original, original), /outra aba/);
  await assert.rejects(saveProject(original, undefined), /outra aba/);
  await assert.rejects(saveProject({ ...original, name: "" }, next), /Nome/);
  assert.deepEqual(await loadProject(), next);
  await saveProject(original, next);
  assert.deepEqual(await loadProject(), original);
});

test("abre v1 sem eventos, edita e restaura detalhes e identificadores", async () => {
  const legacy = addPerson(createProject("Antigo"), fields);
  await saveProject(legacy, undefined);
  const before = (await loadProject())!;
  const event = { id: "e1", title: "Batismo", date: "cerca de 1901", place: "Vila", notes: "Estimativa" };
  const person = updatePerson(before, before.people[0].id, {
    ...fields, alternateNames: ["Outro nome"], events: [event],
  });
  const next = addFamily(person, "União", [before.people[0].id], {
    events: [{ ...event, id: "e2", title: "Casamento", date: "antes de 1930" }], notes: "Hipótese",
  });
  await saveProject(parseBackup(JSON.stringify(next)), before);
  assert.deepEqual(await loadProject(), next);
  assert.equal(next.people[0].id, legacy.people[0].id);
  next.people[0].events!.push(event);
  assert.throws(() => parseBackup(JSON.stringify(next)), /Eventos pessoais/);
  next.families[0].events = [null as never];
  assert.throws(() => parseBackup(JSON.stringify(next)), /Eventos familiares/);
  await saveProject(parseBackup(JSON.stringify(legacy)), await loadProject());
  assert.deepEqual(await loadProject(), legacy);
});
