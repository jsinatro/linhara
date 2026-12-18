import assert from "node:assert/strict";
import test from "node:test";
import { readFileSync } from "node:fs";
import { importGedcom } from "../src/gedcom/import.ts";
import { exportGedcom } from "../src/gedcom/export.ts";
import { parseBackup } from "../src/model.ts";

const input = readFileSync(new URL("fixtures/sintetico.ged", import.meta.url), "utf8");
const read = (text = input) => importGedcom(new TextEncoder().encode(text));

test("5.5.1: nomes, notas compartilhadas, fontes, eventos, duas uniões e três tipos de filiação", () => {
  const { project: p, report } = read();
  assert.deepEqual(report.errors, []);
  assert.ok(p);
  assert.equal(p.people.length, 4);
  assert.equal(p.families.length, 2);
  assert.deepEqual(p.people[0].alternateNames, ["João /Alternativo/"]);
  assert.equal(p.people[0].notes, "contato@exemplo.invalid\nsegunda linha");
  assert.equal(p.people[0].birthDate, "ABT 1870");
  assert.equal(p.people[0].birthNotes, "Registro incompleto");
  assert.equal(p.people[0].deathRecorded, true);
  assert.equal(p.people[2].events![1].notes, "Duas\nlinhas");
  assert.equal(p.families[0].events![0].place, "Lugar B");
  assert.equal(p.families[0].partners[0], p.families[1].partners[0]);
  assert.deepEqual(p.families.flatMap(f => f.children.map(c => c.relationship)), ["adoptive","biological","unknown"]);
  assert.equal(p.sources![0].title, "Livro de\nregistros");
  assert.equal(p.citations!.length, 5);
  assert.ok(p.citations!.every(c => c.rating === "Não avaliada" && c.sourceId === p.sources![0].id));
  assert.deepEqual(parseBackup(JSON.stringify(p)), p);
});

test("ida e volta com extensões, notas longas e destinos de citação", () => {
  const p = read().project!;
  p.people[0].notes = "Árvore @ 🌳 ".repeat(120) + "\n\nFim";
  p.families[0].label = "União 1";
  p.citations!.push(
    { id:"c", target:["child","@F1@","@I3@"], sourceId:null, notes:"Pendente", locator:"", rating:"Sem fonte" },
    { id:"d", target:["partner","@F1@","@I1@"], sourceId:"@S1@", notes:"Trecho", locator:"p. 11", rating:"Contestada" });
  const result = exportGedcom(p);
  assert.ok(result.text);
  assert.ok(result.text.split("\r\n").every(line => line.length <= 253));
  const { project: back, report } = read(result.text);
  assert.deepEqual(report.errors, []);
  assert.ok(back);
  assert.equal(back.people[0].notes, p.people[0].notes);
  assert.equal(back.families[0].label, "União 1");
  assert.deepEqual(back.families[0].children, p.families[0].children);
  assert.equal(back.citations!.length, 7);
  assert.equal(back.citations!.find(c => c.target[0] === "partner")?.rating, "Contestada");
  assert.equal(back.citations!.find(c => c.target[0] === "child")?.sourceId, null);
  assert.equal(exportGedcom(back).text, result.text);
});

test("codificação estrita, BOM e versões fora do escopo", () => {
  assert.ok(read("\uFEFF" + input).project);
  assert.ok(importGedcom(Buffer.from("\uFEFF" + input.replace("UTF-8","UNICODE"), "utf16le")).project);
  assert.ok(read(input.normalize("NFD").replace(/[^\x00-\x7f]/g,"").replace("UTF-8","ASCII")).project);
  for (const ver of ["7.0", "5.5"]) {
    const blocked = read(input.replace("5.5.1", ver));
    assert.equal(blocked.report.version, ver);
    assert.equal(blocked.project, undefined);
  }
  for (const enc of ["ANSEL","ASCII","ANSI","UNICODE"]) {
    assert.ok(read(input.replace("UTF-8", enc)).report.errors.length);
  }
  assert.equal(importGedcom(Buffer.concat([Buffer.from(input), Buffer.from([255])])).project, undefined);
});

test("referências ausentes, duplicadas, de tipo errado, ciclos e truncamentos bloqueiam toda a importação", () => {
  for (const text of [
    input.replace("0 TRLR",""), input.replace("0 @I2@", "0 @I1@"),
    input.replace("CHIL @I3@", "CHIL @S1@"), input.replace("SOUR @S1@", "SOUR @X@"),
    input.replace("FAMS @F1@", "FAMS @X@"), input.replace("NOTE @N1@", "NOTE @X@"),
    input.replace("1 CHIL @I3@", "1 CHIL @I1@"), input.replace("1 BIRT","6 BIRT"),
    input.replace("DEAT Y","DEAT N"), input.replace("FAMC @F1@", "FAMC inválido"),
  ]) {
    const result = read(text);
    assert.ok(result.report.errors.length);
    assert.equal(result.project, undefined);
  }
});

test("relata estruturas não incorporadas com linha e evita truncar campos na saída", () => {
  const { report, project } = read(input.replace("1 SEX M","1 SEX M\n1 _EXTRA teste\n2 SUB teste").replace("PEDI birth","PEDI foster"));
  assert.ok(report.warnings.some(s => /Linha \d+ · _EXTRA/.test(s)));
  assert.ok(report.warnings.some(s => s.includes("SUB:")));
  assert.ok(report.warnings.some(s => s.includes("PEDI")));
  assert.ok(project);
  project.people[0].birthPlace = "x".repeat(300);
  assert.equal(exportGedcom(project).text, undefined);
});

test("preserva descritor EVEN e avisa sobre parceiros sem sexo declarado", () => {
  const p = read(input.replace("1 EVEN\n2 TYPE Visita", "1 EVEN Passeio").replace("1 SEX M","1 SEX U")).project!;
  assert.equal(p.people[2].events![1].title, "Passeio");
  const output = exportGedcom(p);
  assert.ok(output.report.warnings.some(w => w.includes("_LPARENT")));
  assert.deepEqual(read(output.text!).project!.families[0].partners, p.families[0].partners);
  assert.equal(read(input.replace("NOTE @N1@", "NOTE @N1")).project, undefined);
});
