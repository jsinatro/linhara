import type { Citation, Source } from "./evidence.ts";
import type { Project, Family, ChildRelationship } from "./model.ts";
import { personName } from "./model.ts";

export const KINSHIP_LIMITS = { maxDepth: 12, maxResults: 100, maxPaths: 2000, maxNodes: 10000, budgetMs: 1500 } as const;
export interface KinshipOptions { maxDepth?: number; maxResults?: number; maxPaths?: number; maxNodes?: number; budgetMs?: number; signal?: AbortSignal }
export interface KinshipEdge { childId: string; parentId: string; familyId: string; relationship: ChildRelationship }
export interface AncestorPath { personIds: string[]; edges: KinshipEdge[]; depth: number }
export interface KinshipEvidence { rating: Citation["rating"]; sourceTitle?: string; reference?: string; locator: string; notes: string; target: string }
export interface CommonAncestorPath { ancestorId: string; ancestorName: string; degreeA: number; degreeB: number; pathA: AncestorPath; pathB: AncestorPath; evidenceA: KinshipEvidence[]; evidenceB: KinshipEvidence[] }
export interface KinshipResult { personAId: string; personBId: string; commonAncestors: CommonAncestorPath[]; truncated: boolean; reasons: string[]; expandedNodes: number; pathsExamined: number; cyclesSkipped: number; elapsedMs: number; cancelled: boolean }

function indexes(project: Project) {
 const people=new Map(project.people.map(p=>[p.id,p])), origins=new Map<string,Family[]>();
 for(const f of project.families) for(const c of f.children){const a=origins.get(c.personId)??[];a.push(f);origins.set(c.personId,a);}
 return {people,origins};
}
function evidence(project:Project,path:AncestorPath):KinshipEvidence[]{
 const sources=new Map((project.sources??[]).map(s=>[s.id,s])); const out:KinshipEvidence[]=[];
 for(const e of path.edges) for(const c of project.citations??[]){
  const t=c.target; if(!((t[0]==="child"&&t[1]===e.familyId&&t[2]===e.childId)||(t[0]==="partner"&&t[1]===e.familyId&&t[2]===e.parentId)||(t[0]==="family"&&t[1]===e.familyId)))continue;
  const s:Source|undefined=c.sourceId?sources.get(c.sourceId):undefined;
  out.push({rating:c.rating,...(s?{sourceTitle:s.title,reference:s.reference}:{}),locator:c.locator,notes:c.notes,target:t[0]==="child"?"Filiação":t[0]==="partner"?"Responsável":"Família"});
 }
 return out;
}
interface Walk { paths:Map<string,AncestorPath[]>; expanded:number; examined:number; cycles:number; reasons:string[]; cancelled:boolean }
async function walk(project:Project,root:string,depth:number,maxPaths:number,maxNodes:number,budget:number,signal:AbortSignal|undefined,start:number):Promise<Walk>{
 const {people,origins}=indexes(project), rootPath={personIds:[root],edges:[],depth:0} as AncestorPath;
 const queue=[rootPath],paths=new Map<string,AncestorPath[]>(),reasons:string[]=[];
 const add=(p:AncestorPath)=>{const id=p.personIds.at(-1)!;const a=paths.get(id)??[];a.push(p);paths.set(id,a);};
 add(rootPath);let cursor=0,expanded=0,examined=0,cycles=0,cancelled=false;
 while(cursor<queue.length){
  if(signal?.aborted){cancelled=true;reasons.push("cancelled");break;}
  if(Date.now()-start>=budget){reasons.push("time-limit");break;}
  if(expanded>=maxNodes){reasons.push("node-limit");break;}
  const p=queue[cursor++],id=p.personIds.at(-1)!;expanded++;
  if(p.depth>=depth){if((origins.get(id)??[]).length)reasons.push("depth-limit");continue;}
  for(const f of origins.get(id)??[]){
   const link=f.children.find(c=>c.personId===id);if(!link)continue;
   for(const parentId of f.partners){
    if(signal?.aborted){cancelled=true;reasons.push("cancelled");break;}
    if(Date.now()-start>=budget){reasons.push("time-limit");break;}
    examined++;if(!people.has(parentId))continue;
    if(p.personIds.includes(parentId)){cycles++;continue;}
    if(queue.length>=maxPaths){reasons.push("path-limit");break;}
    const next:AncestorPath={personIds:[...p.personIds,parentId],edges:[...p.edges,{childId:id,parentId,familyId:f.id,relationship:link.relationship}],depth:p.depth+1};
    add(next);queue.push(next);
   }
   if(reasons.some(x=>["cancelled","time-limit","path-limit"].includes(x)))break;
  }
  if(expanded%64===0)await new Promise<void>(resolve=>setTimeout(resolve,0));
  if(reasons.some(x=>["cancelled","time-limit","path-limit"].includes(x)))break;
 }
 return {paths,expanded,examined,cycles,reasons:[...new Set(reasons)],cancelled};
}
export async function findCommonAncestors(project:Project,aId:string,bId:string,options:KinshipOptions={}):Promise<KinshipResult>{
 const start=Date.now(),people=new Map(project.people.map(p=>[p.id,p]));
 if(!people.has(aId)||!people.has(bId))throw new Error("Selecione duas pessoas existentes no projeto.");
 if(aId===bId)throw new Error("Selecione duas pessoas diferentes.");
 const depth=Math.max(0,Math.min(12,Math.floor(options.maxDepth??8))),limit=Math.max(1,Math.min(100,Math.floor(options.maxResults??50)));
 const maxPaths=Math.max(1,Math.min(2000,Math.floor(options.maxPaths??2000))),maxNodes=Math.max(1,Math.min(10000,Math.floor(options.maxNodes??10000)));
 const budget=Math.max(1,Math.min(1500,Math.floor(options.budgetMs??1500)));
 const empty={personAId:aId,personBId:bId,commonAncestors:[] as CommonAncestorPath[],truncated:false,reasons:[] as string[],expandedNodes:0,pathsExamined:0,cyclesSkipped:0,elapsedMs:0,cancelled:false};
 if(options.signal?.aborted)return {...empty,truncated:true,reasons:["cancelled"],cancelled:true,elapsedMs:Date.now()-start};
 const a=await walk(project,aId,depth,maxPaths,maxNodes,budget,options.signal,start);
 if(a.cancelled||a.reasons.includes("time-limit"))return {...empty,truncated:true,reasons:a.reasons,expandedNodes:a.expanded,pathsExamined:a.examined,cyclesSkipped:a.cycles,elapsedMs:Date.now()-start,cancelled:a.cancelled};
 const b=await walk(project,bId,depth,maxPaths,maxNodes,budget,options.signal,start),common:CommonAncestorPath[]=[];
 outer:for(const [id,pa] of a.paths){const pb=b.paths.get(id),ancestor=people.get(id);if(!pb||!ancestor)continue;
 for(const x of pa)for(const y of pb){if(common.length>=limit)break outer;common.push({ancestorId:id,ancestorName:personName(ancestor),degreeA:x.depth,degreeB:y.depth,pathA:x,pathB:y,evidenceA:evidence(project,x),evidenceB:evidence(project,y)});}
 }
 common.sort((x,y)=>x.degreeA+x.degreeB-y.degreeA-y.degreeB||x.degreeA-y.degreeA||x.ancestorId.localeCompare(y.ancestorId));
 const reasons=[...new Set([...a.reasons,...b.reasons,...(common.length>=limit?["result-limit"]:[])])];
 return {...empty,commonAncestors:common,truncated:reasons.length>0,reasons,expandedNodes:a.expanded+b.expanded,pathsExamined:a.examined+b.examined,cyclesSkipped:a.cycles+b.cycles,elapsedMs:Date.now()-start,cancelled:b.cancelled};
}
export function describePath(project:Project,path:AncestorPath):string[]{
 const people=new Map(project.people.map(p=>[p.id,p]));
 return path.edges.map(e=>{const c=people.get(e.childId),p=people.get(e.parentId),f=project.families.find(x=>x.id===e.familyId);const type=e.relationship==="biological"?"biológica":e.relationship==="adoptive"?"adotiva":"desconhecida";return `${c?personName(c):e.childId} → ${p?personName(p):e.parentId} · filiação ${type} · ${f?.label||"família "+e.familyId}`;});
}
