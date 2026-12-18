import test from "node:test";
import assert from "node:assert/strict";
import {
  createProject, addPerson, addFamily, addChild, updatePerson, updateFamily,
  parseBackup, type PersonFields,
} from "../src/model.ts";
import { exportGedcom } from "../src/gedcom/export.ts";
import { importGedcom } from "../src/gedcom/import.ts";
import { calculateInbreeding } from "../src/inbreeding.ts";

const fields=(givenNames:string):PersonFields=>({
  givenNames,surname:"Regressão",sex:"unknown",birthDate:"",birthPlace:"",
  deathDate:"",deathPlace:"",notes:"",
});

test("edição, backup JSON, GEDCOM ida-e-volta e endogamia continuam compatíveis",async()=>{
  let p=createProject("Regressão etapa 9");
  p=addPerson(p,fields("Genitor A"));
  const a=p.people[0];
  p=addPerson(p,fields("Genitor B"));
  const b=p.people[1];
  p=addPerson(p,fields("Pessoa de referência"));
  const root=p.people[2];
  p=addFamily(p,"União dos genitores",[a.id,b.id]);
  const family=p.families[0];
  p=addChild(p,family.id,root.id,"biological");
  p=updatePerson(p,a.id,{...fields("Genitor A editado"),notes:"Edição preservada"});
  p=updateFamily(p,{...p.families[0],notes:"Família revisada"});
  const backup=parseBackup(JSON.stringify(p));
  assert.equal(backup.people.find(x=>x.id===a.id)?.notes,"Edição preservada");
  assert.equal(backup.families[0].notes,"Família revisada");
  const exported=exportGedcom(backup);
  assert.ok(exported.text);
  const imported=importGedcom(new TextEncoder().encode(exported.text!));
  assert.deepEqual(imported.report.errors,[]);
  assert.ok(imported.project);
  assert.equal(imported.project.people.length,3);
  assert.equal(imported.project.families[0].children.length,1);
  const coefficient=await calculateInbreeding(backup,root.id);
  assert.equal(coefficient.coefficient,0);
  assert.equal(coefficient.status,"conditional");
});
