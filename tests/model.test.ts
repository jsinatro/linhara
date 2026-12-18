import assert from "node:assert/strict";
import test from "node:test";
import {
  addChild,
  addFamily,
  addPerson,
  createProject,
  parseBackup,
  removePerson,
  unlinkPersonFromFamily,
  updatePerson,
  updateFamily,
  removeFamily,
  validateProject,
  type PersonFields,
} from "../src/model.ts";

const fields = (givenNames: string): PersonFields => ({
  givenNames,
  surname: "Exemplo",
  sex: "unknown",
  birthDate: "",
  birthPlace: "",
  deathDate: "",
  deathPlace: "",
  notes: "",
});

test("mantém o mesmo indivíduo único em famílias diferentes", () => {
  let project = createProject("Teste sintético");
  project = addPerson(project, fields("Pessoa A"));
  project = addPerson(project, fields("Pessoa B"));
  project = addPerson(project, fields("Pessoa C"));
  const [a, b, c] = project.people;
  project = addFamily(project, "União 1", [a.id, b.id]);
  project = addFamily(project, "União 2", [a.id, c.id]);
  assert.equal(project.people.length, 3);
  assert.equal(project.families.length, 2);
  assert.equal(validateProject(project).length, 0);
});

test("aceita filiação biológica, adotiva e desconhecida", () => {
  let project = createProject("Filiação sintética");
  for (const name of ["Responsável", "Biológico", "Adotiva", "Não classificado"]) {
    project = addPerson(project, fields(name));
  }
  const [parent, biological, adoptive, unknown] = project.people;
  project = addFamily(project, "", [parent.id]);
  const familyId = project.families[0].id;
  project = addChild(project, familyId, biological.id, "biological");
  project = addChild(project, familyId, adoptive.id, "adoptive");
  project = addChild(project, familyId, unknown.id, "unknown");
  assert.deepEqual(project.families[0].children.map((child) => child.relationship), [
    "biological", "adoptive", "unknown",
  ]);
});

test("rejeita referências quebradas e ciclos ancestrais", () => {
  const project = createProject("Integridade sintética");
  const broken = {
    ...project,
    people: [{ ...fields("Filho"), id: "p1" }],
    families: [{ id: "f1", label: "", partners: ["missing"], children: [{ personId: "p1", relationship: "unknown" as const }] }],
  };
  assert.ok(validateProject(broken).some((error) => error.includes("Referência de parceiro")));
  const cycle = {
    ...project,
    people: [{ ...fields("A"), id: "a" }, { ...fields("B"), id: "b" }],
    families: [
      { id: "f1", label: "", partners: ["a"], children: [{ personId: "b", relationship: "biological" as const }] },
      { id: "f2", label: "", partners: ["b"], children: [{ personId: "a", relationship: "biological" as const }] },
    ],
  };
  assert.ok(validateProject(cycle).includes("Ciclo ancestral inválido."));
});

test("valida registros malformados e grafos profundos sem recursão", () => {
  const project = createProject("Validação sintética");
  assert.ok(validateProject({ ...project, people: [null] }).length > 0);

  const size = 12_000;
  const people = Array.from({ length: size }, (_, index) => ({
    ...fields(`Pessoa ${index}`),
    id: `p${index}`,
  }));
  const families = Array.from({ length: size }, (_, index) => ({
    id: `f${index}`,
    label: "",
    partners: [`p${index}`],
    children: [
      {
        personId: `p${(index + 1) % size}`,
        relationship: "unknown" as const,
      },
    ],
  }));
  assert.ok(
    validateProject({
      ...project,
      people,
      families,
    }).includes("Ciclo ancestral inválido."),
  );
});

test("valida backup e rejeita dados corrompidos", () => {
  const project = createProject("Backup sintético");
  assert.deepEqual(parseBackup(JSON.stringify(project)), project);
  assert.throws(() => parseBackup("{ inválido"), /JSON válido/);
  assert.throws(() => parseBackup(JSON.stringify({ schemaVersion: 99 })), /Versão de esquema/);
});

test("edita pessoa mantendo ID e remove vínculos ao excluir", () => {
  let project = createProject("Editar sintético");
  project = addPerson(project, fields("Pessoa"));
  const personId = project.people[0].id;
  project = updatePerson(project, personId, fields("Nome atualizado"));
  assert.equal(project.people[0].id, personId);
  assert.equal(project.people[0].givenNames, "Nome atualizado");
  project = addFamily(project, "", [personId]);
  project = removePerson(project, personId);
  assert.equal(project.people.length, 0);
  assert.equal(project.families[0].partners.length, 0);
});

test("desvincula uma pessoa sem excluir seu registro", () => {
  let project = createProject("Desvincular sintético");
  project = addPerson(project, fields("Responsável"));
  project = addPerson(project, fields("Filho"));
  const [parent, child] = project.people;
  project = addFamily(project, "", [parent.id]);
  const familyId = project.families[0].id;
  project = addChild(project, familyId, child.id, "unknown");
  project = unlinkPersonFromFamily(project, familyId, child.id, "child");
  assert.equal(project.people.length, 2);
  assert.equal(project.families[0].children.length, 0);
  project = unlinkPersonFromFamily(project, familyId, parent.id, "partner");
  assert.equal(project.families[0].partners.length, 0);
});

test("não aceita pessoa repetida na mesma família", () => {
  let project = createProject("Teste sintético");
  project = addPerson(project, fields("Pessoa"));
  project = addFamily(project, "", []);
  project = addChild(project, project.families[0].id, project.people[0].id, "unknown");
  assert.throws(
    () => addChild(project, project.families[0].id, project.people[0].id, "biological"),
    /já está vinculada/,
  );
});

test("recusa nomes em branco e papéis incompatíveis sem perder registros antigos", () => {
  const project = addPerson(createProject("Teste"), fields("Ana"));
  const id = project.people[0].id;
  assert.throws(() => addPerson(project, fields("  ")), /nomes próprios/);
  assert.throws(() => updatePerson(project, id, fields(" ")), /nomes próprios/);
  assert.throws(() => addFamily(project, "", [id, id]), /duplicado/);
  const family = addFamily(project, "", [id]);
  assert.throws(() => addChild(family, family.families[0].id, id, "unknown"), /parceiro/);
  project.people[0].givenNames = "";
  assert.deepEqual(parseBackup(JSON.stringify(project)), project);
});

test("backup com BOM preserva IDs, acentos e vínculos de múltiplas origens", () => {
  let project = createProject("Cópia");
  for (const name of ["A", "B", "C"]) project = addPerson(project, fields(name));
  const [a, b, c] = project.people;
  project = addFamily(project, "Um", [a.id]);
  project = addFamily(project, "Dois", [b.id]);
  project = addChild(project, project.families[0].id, c.id, "biological");
  project = addChild(project, project.families[1].id, c.id, "adoptive");
  assert.deepEqual(parseBackup("\uFEFF" + JSON.stringify(project)), project);
  project.families[0].children[0].personId = "ausente";
  assert.throws(() => parseBackup(JSON.stringify(project)), /inexistente/);
});

test("edita uniões e filiações sem duplicar o ancestral comum nem aceitar ciclos", () => {
  let p = createProject("Ramos");
  for (const name of ["Raiz", "A", "B", "C"]) p = addPerson(p, fields(name));
  const [root, a, b, c] = p.people;
  for (const [parents, child] of [
    [[root.id], a.id], [[root.id], b.id], [[a.id, b.id], c.id],
  ] as const) {
    p = addFamily(p, "", [...parents]);
    p = addChild(p, p.families.at(-1)!.id, child, "biological");
  }
  const family = p.families[0];
  assert.throws(() => updateFamily(p, { ...family, partners: [c.id] }), /Ciclo/);
  assert.throws(() => updateFamily(p, { ...family, partners: ["ausente"] }), /inexistente/);
  p = updateFamily(p, { ...family, label: "União", notes: "Teste",
    children: [{ personId: a.id, relationship: "adoptive" }] });
  assert.equal(p.families[0].id, family.id);
  assert.equal(p.families[0].children[0].relationship, "adoptive");
  assert.deepEqual(parseBackup(JSON.stringify(p)), p);
  const next = removeFamily(p, family.id);
  assert.deepEqual(next.people, p.people);
  assert.deepEqual(next.families, p.families.slice(1));
});
