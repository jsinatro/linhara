import test from "node:test";
import assert from "node:assert/strict";
import { createProject, type Person, type Project } from "../src/model.ts";
import { searchPeople, normalizeSearchTerm } from "../src/search.ts";
const person=(id:string,name:string,date:string,place:string):Person=>({id,givenNames:name,surname:"Sousa",sex:"unknown",birthDate:date,birthPlace:place,deathDate:"",deathPlace:"",notes:""});
test("busca sem acentos por nomes, datas, locais e identificadores",()=>{const p:Project={...createProject("Busca"),people:[person("id-1","João","1840","Barbalha"),{...person("id-2","Maria","1900","Crato"),events:[{id:"e1",title:"Batismo",date:"1901",place:"Juazeiro",notes:""}]}]};assert.equal(searchPeople(p,"joao")[0].id,"id-1");assert.equal(searchPeople(p,"1840")[0].id,"id-1");assert.equal(searchPeople(p,"juazeiro")[0].id,"id-2");assert.equal(searchPeople(p,"id-2")[0].id,"id-2");assert.equal(normalizeSearchTerm("AÇÃO"),"acao");});
test("índice de busca reutilizável não altera o projeto",()=>{const p:Project={...createProject("Busca"),people:[person("id-1","João","1840","Barbalha")]};const before=JSON.stringify(p);assert.equal(searchPeople(p,"joao").length,1);assert.equal(searchPeople(p,"barbalha").length,1);assert.equal(JSON.stringify(p),before);});
