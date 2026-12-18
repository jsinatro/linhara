import type { Project, Person, Family, ChildRelationship } from "./model.ts";
import { personName } from "./model.ts";
import type { Target } from "./evidence.ts";

export type AuditSeverity = "critical" | "warning" | "info";
export interface AuditIssue {
  id: string; code: string; severity: AuditSeverity; title: string; description: string;
  entityType: "person" | "family" | "project"; entityId?: string; relatedIds: string[];
}
export interface AuditReport {
  issues: AuditIssue[]; counts: Record<AuditSeverity, number>;
  peopleChecked: number; familiesChecked: number; relationshipsChecked: number;
  datesChecked: number; datesNotInterpreted: number; elapsedMs: number; readOnly: true;
}
interface DateRange { min: number; max: number; kind: "year" | "exact" | "range" }
const DAY = 86400000;
const MONTHS: Record<string, number> = { JAN:0,FEB:1,MAR:2,APR:3,MAY:4,JUN:5,JUL:6,AUG:7,SEP:8,OCT:9,NOV:10,DEC:11 };
const day = (y:number,m=0,d=1) => Date.UTC(y,m,d)/DAY;
const yearRange = (y:number):DateRange => ({min:day(y),max:day(y+1)-1,kind:"year"});

export function parseGenealogicalDate(value:string):DateRange|null {
  const text=value.trim().toUpperCase().replace(/[.,]/g," ").replace(/\s+/g," ");
  if(!text)return null;
  let m=text.match(/^(\d{4})-(\d{2})-(\d{2})$/);
  if(m){const y=+m[1],mo=+m[2],d=+m[3],t=Date.UTC(y,mo-1,d),v=new Date(t);if(v.getUTCFullYear()!==y||v.getUTCMonth()!==mo-1||v.getUTCDate()!==d)return null;return {min:t/DAY,max:t/DAY,kind:"exact"};}
  m=text.match(/^(\d{4})$/); if(m)return yearRange(+m[1]);
  m=text.match(/^(?:ABT|ABOUT|CIRCA|CA|C|CERCA DE|APROX)\s+(\d{4})$/); if(m)return yearRange(+m[1]);
  m=text.match(/^(?:BEF|BEFORE|ANTES DE)\s+(\d{4})$/); if(m)return {min:day(1),max:day(+m[1])-1,kind:"range"};
  m=text.match(/^(?:AFT|AFTER|DEPOIS DE)\s+(\d{4})$/); if(m)return {min:day(+m[1]+1),max:day(9999,11,31),kind:"range"};
  m=text.match(/^(?:BET|BETWEEN|ENTRE)\s+(\d{4})\s+(?:AND|TO|E)\s+(\d{4})$/);
  if(m){const a=+m[1],b=+m[2];return a<=b?{min:day(a),max:day(b+1)-1,kind:"range"}:null;}
  m=text.match(/^(\d{1,2})\s+(JAN|FEB|MAR|APR|MAY|JUN|JUL|AUG|SEP|OCT|NOV|DEC)\s+(\d{4})$/);
  if(m){const d=+m[1],mo=MONTHS[m[2]],y=+m[3],t=Date.UTC(y,mo,d),v=new Date(t);if(v.getUTCFullYear()!==y||v.getUTCMonth()!==mo||v.getUTCDate()!==d)return null;return {min:t/DAY,max:t/DAY,kind:"exact"};}
  return null;
}
function normalize(s:string):string{return s.normalize("NFD").replace(/[\u0300-\u036f]/g,"").toLocaleLowerCase("pt-BR").replace(/[^a-z0-9]+/g," ").trim();}
function issueId(code:string,type:string,id:string,related:string[]):string{return [code,type,id,...related].join(":");}

export function auditProject(project:Project):AuditReport {
  const started=Date.now(), issues:AuditIssue[]=[];
  const add=(x:Omit<AuditIssue,"id">)=>issues.push({...x,relatedIds:[...new Set(x.relatedIds)],id:issueId(x.code,x.entityType,x.entityId??"",x.relatedIds)});
  const people=Array.isArray(project.people)?project.people:[],families=Array.isArray(project.families)?project.families:[];
  const personById=new Map<string,Person>(),familyIds=new Set<string>();
  for(const p of people)if(p&&typeof p.id==="string"){if(personById.has(p.id))add({code:"duplicate-person-id",severity:"critical",title:"Identificador de pessoa duplicado",description:"Duas fichas usam o mesmo identificador.",entityType:"person",entityId:p.id,relatedIds:[p.id]});else personById.set(p.id,p);}
  for(const f of families)if(f&&typeof f.id==="string"){if(familyIds.has(f.id))add({code:"duplicate-family-id",severity:"critical",title:"Identificador de família duplicado",description:"Duas famílias usam o mesmo identificador.",entityType:"family",entityId:f.id,relatedIds:[f.id]});familyIds.add(f.id);}

  const parents=new Map<string,Map<string,Set<ChildRelationship>>>(),children=new Map<string,Set<string>>();
  let relationshipsChecked=0;
  for(const f of families){
    if(!f||typeof f.id!=="string")continue;
    const partners=Array.isArray(f.partners)?f.partners:[],kids=Array.isArray(f.children)?f.children:[];
    const seenP=new Set<string>(),seenC=new Set<string>();
    for(const pid of partners){if(seenP.has(pid))add({code:"duplicate-partner-link",severity:"warning",title:"Parceiro repetido na família",description:"O identificador aparece mais de uma vez.",entityType:"family",entityId:f.id,relatedIds:[pid]});seenP.add(pid);if(!personById.has(pid))add({code:"broken-partner-reference",severity:"critical",title:"Referência de parceiro inexistente",description:"A família aponta para uma pessoa ausente do projeto.",entityType:"family",entityId:f.id,relatedIds:[pid]});}
    for(const child of kids){
      relationshipsChecked++;
      if(!child||typeof child.personId!=="string"){add({code:"malformed-child-link",severity:"critical",title:"Filiação inválida",description:"O vínculo não contém identificador de filho.",entityType:"family",entityId:f.id,relatedIds:[]});continue;}
      const cid=child.personId;
      if(seenC.has(cid))add({code:"duplicate-child-link",severity:"warning",title:"Filho repetido na família",description:"A pessoa aparece mais de uma vez como filho.",entityType:"family",entityId:f.id,relatedIds:[cid]});seenC.add(cid);
      if(!personById.has(cid)){add({code:"broken-child-reference",severity:"critical",title:"Referência de filho inexistente",description:"A família aponta para uma pessoa ausente do projeto.",entityType:"family",entityId:f.id,relatedIds:[cid]});continue;}
      if(partners.includes(cid))add({code:"person-partner-and-child",severity:"critical",title:"Pessoa é parceira e filha na mesma família",description:"A mesma pessoa aparece nos dois papéis no mesmo núcleo.",entityType:"family",entityId:f.id,relatedIds:[cid]});
      if(!["biological","adoptive","unknown"].includes(child.relationship))add({code:"invalid-child-relationship",severity:"critical",title:"Tipo de filiação inválido",description:"A classificação não é reconhecida pelo modelo.",entityType:"family",entityId:f.id,relatedIds:[cid]});
      const byParent=parents.get(cid)??new Map<string,Set<ChildRelationship>>();
      for(const pid of partners){if(!personById.has(pid))continue;const types=byParent.get(pid)??new Set<ChildRelationship>();types.add(child.relationship);byParent.set(pid,types);const list=children.get(pid)??new Set<string>();list.add(cid);children.set(pid,list);}
      parents.set(cid,byParent);
    }
  }
  for(const [cid,byParent] of parents){
    const bio=[...byParent].filter(([,types])=>types.has("biological")).map(([id])=>id);
    if(bio.length>2)add({code:"too-many-biological-parents",severity:"warning",title:"Mais de dois genitores biológicos",description:"Há mais de dois genitores biológicos distintos. Confirme se os vínculos são intencionais ou conflitantes.",entityType:"person",entityId:cid,relatedIds:bio});
    for(const [pid,types] of byParent)if(types.size>1)add({code:"conflicting-parentage-type",severity:"warning",title:"Classificação de filiação conflitante",description:"O mesmo par pessoa-genitor aparece com tipos de filiação diferentes.",entityType:"person",entityId:cid,relatedIds:[pid]});
  }

  const state=new Map<string,number>();
  for(const start of personById.keys()){
    if(state.has(start))continue;
    state.set(start,1);
    const stack=[{id:start,list:[...(children.get(start)??[])],cursor:0}];
    while(stack.length){
      const top=stack[stack.length-1];
      if(top.cursor>=top.list.length){state.set(top.id,2);stack.pop();continue;}
      const cid=top.list[top.cursor++],status=state.get(cid)??0;
      if(status===1)add({code:"ancestry-cycle",severity:"critical",title:"Ciclo no grafo de parentesco",description:"Um caminho de filiação retorna a uma pessoa já ativa no percurso. Nenhum vínculo foi alterado.",entityType:"person",entityId:cid,relatedIds:[top.id,cid]});
      else if(status===0){state.set(cid,1);stack.push({id:cid,list:[...(children.get(cid)??[])],cursor:0});}
    }
  }

  let datesChecked=0,datesNotInterpreted=0;
  const dateMap=new Map<string,{birth:DateRange|null;death:DateRange|null}>();
  const parse=(raw:string|undefined):DateRange|null=>{if(!raw?.trim())return null;datesChecked++;const d=parseGenealogicalDate(raw);if(!d)datesNotInterpreted++;return d;};
  for(const p of people){
    if(!p||typeof p.id!=="string")continue;
    const birth=parse(p.birthDate),death=parse(p.deathDate);dateMap.set(p.id,{birth,death});
    if(birth&&death&&birth.min>death.max)add({code:"birth-after-death",severity:"critical",title:"Nascimento posterior ao falecimento",description:"Os intervalos informados colocam o nascimento depois do falecimento.",entityType:"person",entityId:p.id,relatedIds:[]});
    for(const e of p.events??[]){const d=parse(e.date);if(!d)continue;if(birth&&d.max<birth.min)add({code:"event-before-birth",severity:"warning",title:"Evento anterior ao nascimento",description:"O evento "+e.title+" está datado antes do nascimento informado.",entityType:"person",entityId:p.id,relatedIds:[e.id]});if(death&&d.min>death.max)add({code:"event-after-death",severity:"warning",title:"Evento posterior ao falecimento",description:"O evento "+e.title+" está datado depois do falecimento informado.",entityType:"person",entityId:p.id,relatedIds:[e.id]});}
  }
  for(const [cid,byParent] of parents){const childBirth=dateMap.get(cid)?.birth;if(!childBirth)continue;for(const [pid,types] of byParent){if(!types.has("biological"))continue;const pd=dateMap.get(pid);if(!pd)continue;if(pd.birth&&pd.birth.min>childBirth.max)add({code:"parent-born-after-child",severity:"critical",title:"Genitor nasceu depois do filho",description:"As datas registradas tornam impossível a ordem cronológica entre genitor e filho.",entityType:"person",entityId:cid,relatedIds:[pid]});if(pd.death&&pd.death.max<childBirth.min)add({code:"parent-died-before-child",severity:"critical",title:"Genitor faleceu antes do nascimento do filho",description:"O falecimento antecede integralmente o nascimento informado do filho.",entityType:"person",entityId:cid,relatedIds:[pid]});}}

  const duplicateGroups=new Map<string,Person[]>();
  for(const p of people){if(!p||typeof p.id!=="string")continue;const name=normalize(personName(p)),raw=p.birthDate??"",birth=parseGenealogicalDate(raw);if(!name||name==="sem nome"||!birth)continue;const place=normalize(p.birthPlace??"");const key=birth.kind==="exact"?name+"|exact:"+birth.min:place?name+"|year:"+new Date(birth.min*DAY).getUTCFullYear()+"|"+place:"";if(key){const group=duplicateGroups.get(key)??[];group.push(p);duplicateGroups.set(key,group);}}
  for(const group of duplicateGroups.values())if(group.length>1){const ids=group.map(p=>p.id);add({code:"probable-duplicate",severity:"warning",title:"Possíveis fichas duplicadas",description:"Nome normalizado e nascimento coincidem em "+group.length+" fichas. É uma pista para revisão, não uma identificação automática.",entityType:"person",entityId:ids[0],relatedIds:ids});}

  const citations=new Map<string,{found:boolean;explicit:boolean}>(),sourceIds=new Set<string>();
  for(const source of project.sources??[]){if(sourceIds.has(source.id))add({code:"duplicate-source-id",severity:"critical",title:"Identificador de fonte duplicado",description:"Duas fontes usam o mesmo identificador.",entityType:"project",relatedIds:[source.id]});sourceIds.add(source.id);}
  const citationIds=new Set<string>();
  for(const c of project.citations??[]){if(!c||!Array.isArray(c.target))continue;if(citationIds.has(c.id))add({code:"duplicate-citation-id",severity:"critical",title:"Identificador de citação duplicado",description:"Duas citações usam o mesmo identificador.",entityType:"project",relatedIds:[c.id]});citationIds.add(c.id);const key=JSON.stringify(c.target),v=citations.get(key)??{found:false,explicit:false};v.found=true;if(c.rating==="Sem fonte"||c.sourceId===null)v.explicit=true;citations.set(key,v);if(c.sourceId&&!sourceIds.has(c.sourceId))add({code:"citation-source-broken",severity:"critical",title:"Citação aponta para fonte inexistente",description:"O identificador da fonte não existe no projeto.",entityType:"project",relatedIds:[c.id,c.sourceId]});}
  const expected:Array<{target:Target;type:"person"|"family";id:string;label:string}>=[];
  for(const p of people){if(!p)continue;expected.push({target:["person",p.id],type:"person",id:p.id,label:"identificação"});if(p.birthDate||p.birthPlace)expected.push({target:["birth",p.id],type:"person",id:p.id,label:"nascimento"});if(p.deathDate||p.deathPlace)expected.push({target:["death",p.id],type:"person",id:p.id,label:"falecimento"});for(const e of p.events??[])expected.push({target:["personEvent",p.id,e.id],type:"person",id:p.id,label:"evento "+e.title});}
  for(const f of families){if(!f)continue;expected.push({target:["family",f.id],type:"family",id:f.id,label:"identificação da família"});for(const pid of f.partners??[])expected.push({target:["partner",f.id,pid],type:"family",id:f.id,label:"parceiro "+pid});for(const c of f.children??[])expected.push({target:["child",f.id,c.personId],type:"family",id:f.id,label:"filiação "+c.personId});for(const e of f.events??[])expected.push({target:["familyEvent",f.id,e.id],type:"family",id:f.id,label:"evento "+e.title});}
  const expectedKeys=new Set(expected.map(x=>JSON.stringify(x.target)));
  for(const citation of project.citations??[]){if(citation&&Array.isArray(citation.target)&&!expectedKeys.has(JSON.stringify(citation.target)))add({code:"citation-target-broken",severity:"critical",title:"Citação sem fato correspondente",description:"A citação aponta para uma pessoa, família, evento ou vínculo que não existe mais no projeto.",entityType:"project",relatedIds:[citation.id]});}
  const missing=new Map<string,{type:"person"|"family";id:string;none:string[];uncited:string[]}>();
  for(const x of expected){const c=citations.get(JSON.stringify(x.target));if(c?.found&&!c.explicit)continue;const k=x.type+":"+x.id,g=missing.get(k)??{type:x.type,id:x.id,none:[],uncited:[]};(c?.explicit?g.none:g.uncited).push(x.label);missing.set(k,g);}
  for(const g of missing.values()){if(g.uncited.length)add({code:"missing-citation",severity:"info",title:"Fatos sem citação vinculada",description:"Sem citação: "+g.uncited.join("; ")+". A ausência de citação não prova que o fato seja falso.",entityType:g.type,entityId:g.id,relatedIds:[]});if(g.none.length)add({code:"explicit-no-source",severity:"warning",title:"Fatos marcados como sem fonte",description:"Avaliação “Sem fonte” em: "+g.none.join("; ")+".",entityType:g.type,entityId:g.id,relatedIds:[]});}

  const counts:Record<AuditSeverity,number>={critical:0,warning:0,info:0};for(const i of issues)counts[i.severity]++;
  const order:Record<AuditSeverity,number>={critical:0,warning:1,info:2};
  issues.sort((a,b)=>order[a.severity]-order[b.severity]||a.title.localeCompare(b.title,"pt-BR"));
  return {issues,counts,peopleChecked:people.length,familiesChecked:families.length,relationshipsChecked,datesChecked,datesNotInterpreted,elapsedMs:Date.now()-started,readOnly:true};
}

export async function runAuditInWorker(project:Project):Promise<AuditReport>{
  if(typeof Worker==="undefined")return auditProject(project);
  return new Promise(resolve=>{let worker:Worker;try{worker=new Worker(new URL("./audit.worker.ts",import.meta.url),{type:"module"});}catch{resolve(auditProject(project));return;}worker.onmessage=(event:MessageEvent<AuditReport>)=>{worker.terminate();resolve(event.data);};worker.onerror=()=>{worker.terminate();resolve(auditProject(project));};worker.postMessage(project);});
}
