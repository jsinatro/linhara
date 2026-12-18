import test from "node:test";
import assert from "node:assert/strict";
import { createProject, type Project, type Person, type Family, type ChildRelationship } from "../src/model.ts";
import { calculateInbreeding } from "../src/inbreeding.ts";

const person = (id: string): Person => ({ id, givenNames: id, surname: "Teste", sex: "unknown", birthDate: "", birthPlace: "", deathDate: "", deathPlace: "", notes: "" });
const family = (id: string, partners: string[], children: [string, ChildRelationship][]): Family => ({ id, label: id, partners, children: children.map(([personId, relationship]) => ({ personId, relationship })) });
const project = (ids: string[], families: Family[]): Project => ({ ...createProject("Teste sintético"), people: ids.map(person), families });

function cousinParents(degree: 1 | 2): Project {
  const ids = ["root", "P", "Q", "Psp", "Qsp", "S1", "S2", "G1", "G2", "A1", "B1", "C1", "D1"];
  const f: Family[] = [];
  if (degree === 1) {
    f.push(family("grandparents", ["G1", "G2"], [["S1", "biological"], ["S2", "biological"]]));
    f.push(family("p-parents", ["S1", "A1"], [["P", "biological"]]));
    f.push(family("q-parents", ["S2", "B1"], [["Q", "biological"]]));
  } else {
    f.push(family("shared-great-grandparents", ["G1", "G2"], [["A1", "biological"], ["B1", "biological"]]));
    f.push(family("branch-1", ["A1", "S1"], [["C1", "biological"]]));
    f.push(family("branch-2", ["B1", "S2"], [["D1", "biological"]]));
    f.push(family("cousin-generation-1", ["C1", "Psp"], [["P", "biological"]]));
    f.push(family("cousin-generation-2", ["D1", "Qsp"], [["Q", "biological"]]));
  }
  f.push(family("root", ["P", "Q"], [["root", "biological"]]));
  return project(ids, f);
}

test("primos de primeiro grau: F = 1/16", async () => {
  const result = await calculateInbreeding(cousinParents(1), "root", { maxDepth: 8 });
  assert.ok(result.coefficient !== null);
  assert.ok(Math.abs(result.coefficient - 1 / 16) < 1e-12, String(result.coefficient));
});

test("primos de segundo grau: F = 1/64", async () => {
  const result = await calculateInbreeding(cousinParents(2), "root", { maxDepth: 8 });
  assert.ok(result.coefficient !== null);
  assert.ok(Math.abs(result.coefficient - 1 / 64) < 1e-12, String(result.coefficient));
});

test("ancestral já endogâmico entra no cálculo por A[i,i]", async () => {
  const ids = ["root", "P", "Q", "X", "S1", "S2", "M1", "M2", "G1", "G2", "A", "B", "SA", "SB"];
  const families = [
    family("shared-grandparents", ["G1", "G2"], [["A", "biological"], ["B", "biological"]]),
    family("cousin-branch-a", ["A", "SA"], [["S1", "biological"]]),
    family("cousin-branch-b", ["B", "SB"], [["S2", "biological"]]),
    family("cousin-union", ["S1", "S2"], [["X", "biological"]]),
    family("x-child-1", ["X", "M1"], [["P", "biological"]]),
    family("x-child-2", ["X", "M2"], [["Q", "biological"]]),
    family("root-union", ["P", "Q"], [["root", "biological"]]),
  ];
  const result = await calculateInbreeding(project(ids, families), "root");
  assert.ok(result.coefficient !== null);
  assert.ok(Math.abs(result.coefficient - 17 / 128) < 1e-12, String(result.coefficient));
});

test("fundadores presumidos não aparentados produzem F zero condicional", async () => {
  const p = project(["root", "p", "q"], [family("r", ["p", "q"], [["root", "biological"]])]);
  const result = await calculateInbreeding(p, "root");
  assert.equal(result.coefficient, 0);
  assert.equal(result.status, "conditional");
  assert.equal(result.foundersAssumedUnrelated, 2);
});

test("sem dois genitores biológicos, não há coeficiente", async () => {
  const p = project(["root", "p", "adopter"], [
    family("r", ["p"], [["root", "biological"]]),
    family("adopt", ["adopter"], [["root", "adoptive"]]),
  ]);
  const result = await calculateInbreeding(p, "root");
  assert.equal(result.coefficient, null);
  assert.ok(result.reasons.includes("two-biological-parents-required"));
  assert.equal(result.nonBiologicalLinksIgnored, 1);
});

test("mais de dois possíveis genitores biológicos torna o caso ambíguo", async () => {
  const p = project(["root", "a", "b", "c"], [family("r", ["a", "b", "c"], [["root", "biological"]])]);
  const result = await calculateInbreeding(p, "root");
  assert.equal(result.coefficient, null);
  assert.ok(result.reasons.includes("ambiguous-root-parentage"));
});

test("pais repetidos em núcleos distintos são deduplicados por ID", async () => {
  const p = project(["root", "a", "b"], [
    family("r1", ["a", "b"], [["root", "biological"]]),
    family("r2", ["a", "b"], [["root", "biological"]]),
  ]);
  const result = await calculateInbreeding(p, "root");
  assert.equal(result.coefficient, 0);
  assert.equal(result.biologicalParentLinks, 2);
});

test("limite de profundidade impede coeficiente incompleto", async () => {
  const result = await calculateInbreeding(cousinParents(1), "root", { maxDepth: 1 });
  assert.equal(result.coefficient, null);
  assert.ok(result.reasons.includes("depth-limit"));
});

test("vínculos adotivos e desconhecidos não entram na matriz", async () => {
  const p = project(["root", "p", "q", "adoptive", "unknown"], [
    family("bio", ["p", "q"], [["root", "biological"]]),
    family("adopt", ["adoptive"], [["p", "adoptive"]]),
    family("unknown", ["unknown"], [["q", "unknown"]]),
  ]);
  const result = await calculateInbreeding(p, "root");
  assert.equal(result.coefficient, 0);
  assert.equal(result.nonBiologicalLinksIgnored, 2);
});

test("referência inexistente é rejeitada e cancelamento é informado", async () => {
  const p = project(["root", "p", "q"], [family("r", ["p", "q"], [["root", "biological"]])]);
  await assert.rejects(calculateInbreeding(p, "missing"), /existente/);
  const controller = new AbortController();
  controller.abort();
  const result = await calculateInbreeding(p, "root", { signal: controller.signal });
  assert.equal(result.coefficient, null);
  assert.ok(result.reasons.includes("cancelled"));
});

test("ciclo ancestral interrompe o cálculo sem coeficiente", async () => {
  const p = project(["root", "p", "q", "x"], [
    family("root", ["p", "q"], [["root", "biological"]]),
    family("cycle", ["root", "x"], [["p", "biological"]]),
  ]);
  const result = await calculateInbreeding(p, "root");
  assert.equal(result.coefficient, null);
  assert.ok(result.reasons.includes("ancestry-cycle"));
});

test("ambiguidade em ancestral também bloqueia o coeficiente", async () => {
  const p = project(["root", "p", "q", "a", "b", "c"], [
    family("root", ["p", "q"], [["root", "biological"]]),
    family("p", ["a", "b", "c"], [["p", "biological"]]),
  ]);
  const result = await calculateInbreeding(p, "root");
  assert.equal(result.coefficient, null);
  assert.ok(result.reasons.includes("ambiguous-ancestral-parentage"));
});

test("um ancestral com apenas um genitor conhecido é uma hipótese explícita", async () => {
  const p = project(["root", "p", "q", "a"], [
    family("root", ["p", "q"], [["root", "biological"]]),
    family("partial", ["a"], [["p", "biological"]]),
  ]);
  const result = await calculateInbreeding(p, "root");
  assert.equal(result.coefficient, 0);
  assert.equal(result.missingBiologicalParentSlots, 1);
  assert.equal(result.status, "conditional");
});
