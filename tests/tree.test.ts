import test from "node:test";
import assert from "node:assert/strict";
import { createProject, type Project, type Person, type ChildRelationship } from "../src/model.ts";
import { buildTree, indexProject, MAX_NODES } from "../src/tree.ts";

const person = (id: string): Person => ({id,givenNames:id,surname:"Sintético",sex:"unknown",birthDate:"",birthPlace:"",deathDate:"",deathPlace:"",notes:""});
const family = (id:string,partners:string[], children:[string,ChildRelationship][]) => ({id,label:id,partners,children:children.map(([personId,relationship])=>({personId,relationship}))});
function project(): Project {
  return {...createProject("Teste"),people:["a","b","c","d","e","f","g"].map(person),families:[
    family("f1",["a","b"],[["c","biological"],["d","adoptive"]]),
    family("f2",["c","d"],[["e","unknown"]]),
    family("f3",["a","g"],[["f","biological"]]),
  ]};
}
test("ascendência preserva caminhos, IDs, filiação e orientação vertical",()=>{
  const p=project(), before=JSON.stringify(p);
  const graph=buildTree(indexProject(p),"e","ancestors",3);
  assert.equal(graph.nodes.filter(n=>n.person.id==="a").length,2);
  assert.equal(graph.nodes.filter(n=>n.person.id==="a"&&n.repeated).length,1);
  for(const n of graph.nodes.filter(n=>n.parent!==null)) assert.ok(n.y<graph.nodes[n.parent!].y);
  assert.equal(JSON.stringify(p),before);
});
test("descendência inclui múltiplas uniões e filtra vínculos sem inferir tipos",()=>{
  const index=indexProject(project());
  const all=buildTree(index,"a","descendants",3);
  assert.deepEqual(all.nodes.filter(n=>n.depth===1).map(n=>n.person.id),["c","d","f"]);
  assert.ok(all.nodes.filter(n=>n.parent!==null).every(n=>n.y>all.nodes[n.parent!].y));
  const bio=buildTree(index,"a","descendants",3,"biological");
  assert.deepEqual(bio.nodes.map(n=>n.person.id),["a","c","f"]);
  assert.equal(index.unions.get("a")?.length,2);
});
test("limita nós, níveis e continua em lotes sem emitir referências inválidas",()=>{
  const p={...createProject("Largo"),people:Array.from({length:501},(_,i)=>person("p"+i)),families:[family("f",["p0"],Array.from({length:500},(_,i)=>["p"+(i+1),"biological"]))]};
  const index=indexProject(p);
  const a=buildTree(index,"p0","descendants",2), b=buildTree(index,"p0","descendants",2,"all",80), c=buildTree(index,"p0","descendants",2,"all",999);
  assert.deepEqual([a.nodes.length,b.nodes.length,c.nodes.length],[40,80,MAX_NODES]);
  assert.ok(a.truncated&&b.truncated&&c.truncated);
  assert.deepEqual(a.nodes.map(n=>n.person.id),b.nodes.slice(0,40).map(n=>n.person.id));
  assert.equal(buildTree(index,"p0","descendants",0).deeper,true);
});
test("ciclo defensivo encerra ramo, sem recursão infinita",()=>{
  const p={...createProject("Ciclo"),people:["a","b"].map(person),families:[family("1",["a"],[["b","unknown"]]),family("2",["b"],[["a","unknown"]])]};
  const graph=buildTree(indexProject(p),"a","ancestors",10);
  assert.equal(graph.nodes.length,3);
  assert.equal(graph.nodes[2].cycle,true);
});
