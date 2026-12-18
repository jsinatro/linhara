import { esc } from "./html.ts";
import { personName, type Project, type Person, type Family } from "./model.ts";
import { buildTree, indexProject, relationLabels, MAX_DEPTH, MAX_NODES, PAGE_NODES, type GenealogyIndex, type RelationFilter } from "./tree.ts";

type Mode = "profile" | "family" | "ancestors" | "descendants" | "all";
const modes: [Mode, string][] = [["profile", "Ficha"], ["family", "Família"], ["ancestors", "Ascendência"], ["descendants", "Descendência"], ["all", "Todos os núcleos"]];
const normalize = (s: string) => s.normalize("NFD").replace(/\p{Diacritic}/gu, "").toLocaleLowerCase("pt-BR");
const personTitle = (p: Person) => [personName(p), p.birthDate, p.id].filter(Boolean).join(" · ");
const nameButton = (p: Person) => `<button class="kin-link" data-open-person="${esc(p.id)}" title="${esc(personTitle(p))}">${esc(personName(p))}</button>`;
const datePlace = (date: string, place: string) => [date, place].filter(Boolean).join(" · ") || "Não informado";

export class GenealogyNavigator {
  private rootId = "";
  private projectId = "";
  private mode: Mode = "family";
  private depth = 2;
  private filter: RelationFilter = "all";
  private limit = PAGE_NODES;
  private familyLimit = 8;
  private cached?: Project;
  private indexed?: GenealogyIndex;
  private tree?: ReturnType<typeof buildTree>;

  open(id: string, project: Project) {
    this.projectId = project.id;
    this.rootId = id;
    this.mode = "profile";
    this.resetLimits();
  }
  private resetLimits() { this.limit = PAGE_NODES; this.familyLimit = 8; }
  private index(project: Project) {
    if (this.cached !== project) { this.cached = project; this.indexed = indexProject(project); }
    return this.indexed!;
  }
  render(project: Project): string {
    const index = this.index(project);
    if (this.projectId !== project.id) {
      this.projectId = project.id; this.rootId = ""; this.resetLimits();
    }
    const person = index.people.get(this.rootId) ?? project.people[0];
    if (!person) return '<section class="panel"><p class="empty-state">Cadastre ou importe pessoas para navegar pela genealogia.</p><button class="button button-primary" data-go="people">Cadastrar pessoa</button></section>';
    this.rootId = person.id;
    return `<section class="panel genealogy">
      <div class="kin-heading"><div><p class="eyebrow">PESSOA DE REFERÊNCIA</p><h2>${esc(personName(person))}</h2><p class="muted">${esc(datePlace(person.birthDate, person.birthPlace))} · ID: ${esc(person.id)}</p></div>
      <button class="button button-secondary" data-edit-person="${esc(person.id)}">Editar pessoa</button></div>
      <label class="field"><span>Trocar pessoa · nome, nome alternativo ou ID</span><input type="search" data-kin-search placeholder="Pesquisar pessoa" autocomplete="off"></label>
      <div class="kin-results" hidden></div>
      <div class="kin-tabs" role="group" aria-label="Visualização">${modes.map(([id, label]) => `<button class="button button-secondary" data-kin-mode="${id}" aria-pressed="${this.mode === id}">${label}</button>`).join("")}</div>
      <div class="kin-content">${this.body(project, index, person)}</div>
    </section>`;
  }

  private profile(project: Project, p: Person): string {
    const details = [
      ["Nascimento", datePlace(p.birthDate, p.birthPlace)], ["Falecimento", datePlace(p.deathDate, p.deathPlace)],
      ["Sexo", { female: "Feminino", male: "Masculino", unknown: "Não informado" }[p.sex]],
      ["Nomes alternativos", p.alternateNames?.join(" · ") || "Não informados"],
    ];
    const events = (p.events ?? []).map(e => `<article class="kin-event"><strong>${esc(e.title)}</strong><span>${esc(datePlace(e.date, e.place))}</span>${e.notes ? `<p>${esc(e.notes)}</p>` : ""}</article>`).join("");
    const citations = (project.citations ?? []).filter(c => ["person", "birth", "death", "personEvent"].includes(c.target[0]) && c.target[1] === p.id);
    const sources = new Map((project.sources ?? []).map(s => [s.id, s]));
    return `<div class="kin-profile"><div><h3>Dados vitais</h3><dl class="kin-details">${details.map(([k,v]) => `<div><dt>${k}</dt><dd>${esc(v)}</dd></div>`).join("")}</dl>
      ${[["Notas de nascimento", p.birthNotes], ["Notas de falecimento", p.deathNotes], ["Notas", p.notes]].filter(([,v]) => v).map(([k,v]) => `<h4>${k}</h4><p class="kin-note">${esc(v!)}</p>`).join("")}</div>
      <div><h3>Eventos</h3>${events || '<p class="muted">Sem eventos adicionais.</p>'}
      <h3>Citações (${citations.length})</h3>${citations.slice(0,20).map(c => `<article class="kin-event"><strong>${esc(c.sourceId ? sources.get(c.sourceId)?.title ?? "Fonte não encontrada" : "Sem fonte")}</strong><span>${esc(c.rating)} · ${esc(c.locator || "Sem referência")}</span></article>`).join("") || '<p class="muted">Sem citações registradas.</p>'}
      <button class="button button-secondary" data-go="sources">Consultar fontes e citações</button></div></div>`;
  }

  private familyCard(index: GenealogyIndex, f: Family, rootId: string): string {
    const member = (id: string) => { const p = index.people.get(id); return p ? nameButton(p) : "Pessoa não encontrada"; };
    return `<article class="kin-family-card"><h4>${esc(f.label || "Núcleo familiar")}</h4>
      <div class="kin-family-members"><span>Parceiros / responsáveis</span>${f.partners.map(member).join("") || '<p class="muted">Não informados</p>'}</div>
      <div class="kin-family-members"><span>Filhos registrados (${f.children.length})</span>${f.children.slice(0,40).map(c => `<div>${member(c.personId)} <small>${relationLabels[c.relationship]}${c.personId === rootId ? " · referência" : ""}</small></div>`).join("") || '<p class="muted">Nenhuma filiação registrada</p>'}
      ${f.children.length > 40 ? '<p class="muted">Primeiros 40 filhos; consulte a família completa em Famílias.</p>' : ""}</div>
      ${f.events?.map(e => `<p class="muted">${esc(e.title)} · ${esc(datePlace(e.date, e.place))}</p>`).join("") ?? ""}
      ${f.notes ? `<p class="kin-note">${esc(f.notes)}</p>` : ""}
      <button class="button button-secondary" data-kin-edit-family="${esc(f.id)}">Editar família</button></article>`;
  }

  private body(project: Project, index: GenealogyIndex, p: Person): string {
    this.tree = undefined;
    if (this.mode === "profile") return this.profile(project, p);
    if (this.mode === "family" || this.mode === "all") {
      const origins = index.origins.get(p.id) ?? [], unions = index.unions.get(p.id) ?? [];
      const groups: [string, Family[]][] = this.mode === "all" ? [["Todos os núcleos", project.families]] : [["Famílias de origem", origins], ["Uniões e filhos", unions]];
      return groups.map(([label, families]) => `<h3 class="kin-section-title">${label} · ${families.length}</h3><div class="kin-family-grid">${families.slice(0,this.familyLimit).map(f => this.familyCard(index, f, p.id)).join("") || '<p class="muted">Nenhum núcleo registrado.</p>'}</div>`).join("") + (groups.some(([,f]) => f.length > this.familyLimit) ? '<button class="button button-secondary kin-more" data-kin-more>Mostrar mais núcleos</button>' : "");
    }
    const graph = this.tree = buildTree(index, p.id, this.mode, this.depth, this.filter, this.limit);
    const positions = graph.nodes;
    return `<div class="kin-controls">
      <label class="field"><span>Gerações</span><select data-kin-depth>${Array.from({length:MAX_DEPTH},(_,i)=>`<option ${i+1===this.depth?"selected":""}>${i+1}</option>`).join("")}</select></label>
      <label class="field"><span>Filiação</span><select data-kin-filter>${Object.entries({all:"Todas",...relationLabels}).map(([k,v])=>`<option value="${k}" ${this.filter===k?"selected":""}>${v}</option>`).join("")}</select></label>
      <div class="kin-tools" role="group" aria-label="Controles da árvore"><button class="button button-secondary" data-kin-zoom="-1" aria-label="Diminuir zoom">−</button><output data-kin-scale>100%</output><button class="button button-secondary" data-kin-zoom="1" aria-label="Aumentar zoom">+</button><button class="button button-secondary" data-kin-center>Centralizar</button></div>
    </div>
    <p class="muted kin-count" role="status">${positions.length} nós · ${new Set(positions.map(n => n.person.id)).size} pessoas únicas. ${graph.truncated ? (this.limit < MAX_NODES ? "Mais vínculos disponíveis." : "Limite de 120 nós; escolha outro ramo ou reduza as gerações.") : graph.deeper ? "Há vínculos além das gerações exibidas." : positions.length===1 ? "Nenhum vínculo correspondente ao filtro." : ""}</p>
    <div class="kin-viewport" tabindex="0" aria-label="Árvore navegável. Arraste para mover, use setas e mais ou menos para zoom. Selecione uma pessoa para abrir a ficha.">
      <div class="kin-canvas" style="width:${graph.width}px;height:${graph.height}px">
      <svg width="${graph.width}" height="${graph.height}" aria-hidden="true">${positions.filter(n=>n.parent!==null).map(n=>{ const a=positions[n.parent!]; const mid=(a.y+n.y)/2; return `<path class="kin-edge ${n.relationship}" d="M${a.x} ${a.y} V${mid} H${n.x} V${n.y}"/>`; }).join("")}</svg>
      ${positions.map(n=>`<button class="kin-node ${n.key===0?"kin-root":""}" style="left:${n.x}px;top:${n.y}px" data-open-person="${esc(n.person.id)}" title="${esc(personTitle(n.person))}"><strong>${esc(personName(n.person))}</strong><span>${esc([n.person.birthDate,n.person.deathDate].filter(Boolean).join(" — ") || "Datas não informadas")}</span><small>${n.key===0?"Referência":relationLabels[n.relationship!]}${n.cycle?" · ciclo interrompido":n.repeated?" · outro caminho":""}</small></button>`).join("")}
      </div></div>
    <p class="muted kin-help">Arraste para mover · selecione um cartão para abrir a ficha · linhas tracejadas: filiação não biológica ou desconhecida.</p>
    ${graph.truncated && this.limit<MAX_NODES?'<button class="button button-secondary" data-kin-more>Carregar mais 40 nós</button>':""}`;
  }

  bind(container: HTMLElement, project: Project, redraw: () => void): void {
    const index = this.index(project);
    const panel = container.querySelector<HTMLElement>(".genealogy");
    if (!panel) return;
    const search = panel.querySelector<HTMLInputElement>("[data-kin-search]")!;
    const results = panel.querySelector<HTMLElement>(".kin-results")!;
    search.addEventListener("input", () => {
      const term = normalize(search.value.trim());
      results.hidden = !term;
      if (!term) return;
      const found = project.people.filter(p=>normalize([personName(p),p.id,...(p.alternateNames??[])].join(" ")).includes(term));
      results.innerHTML = found.slice(0,20).map(p=>`<button class="kin-search-item" data-kin-select="${esc(p.id)}"><strong>${esc(personName(p))}</strong><small>${esc([p.birthDate,p.birthPlace,p.id].filter(Boolean).join(" · "))}</small></button>`).join("") + `<p class="muted">${found.length} resultado(s)${found.length>20?" · refine a busca para ver outros":""}</p>`;
    });
    panel.addEventListener("click", e => {
      const target = (e.target as Element).closest<HTMLElement>("[data-kin-mode], [data-kin-select], [data-kin-more]");
      if (!target) return;
      if (target.dataset.kinMode) { this.mode=target.dataset.kinMode as Mode; this.resetLimits(); }
      if (target.dataset.kinSelect && index.people.has(target.dataset.kinSelect)) { this.rootId=target.dataset.kinSelect; this.resetLimits(); }
      if (target.hasAttribute("data-kin-more")) { this.limit=Math.min(MAX_NODES,this.limit+PAGE_NODES); this.familyLimit+=8; }
      redraw();
    });
    panel.addEventListener("change", e=>{
      const t=e.target as HTMLSelectElement;
      if(t.matches("[data-kin-depth]")) this.depth=Number(t.value);
      else if(t.matches("[data-kin-filter]")) this.filter=t.value as RelationFilter;
      else return;
      this.resetLimits(); redraw();
    });
    const viewport=panel.querySelector<HTMLElement>(".kin-viewport");
    const canvas=panel.querySelector<HTMLElement>(".kin-canvas");
    if (!viewport || !canvas || !this.tree) return;
    const position=this.tree.nodes[0];
    let scale=1, x=0, y=0;
    const apply=()=>{ canvas.style.transform=`translate(${x}px,${y}px) scale(${scale})`; panel.querySelector("[data-kin-scale]")!.textContent=Math.round(scale*100)+"%"; };
    const center=()=>{ x=viewport.clientWidth/2-position.x*scale; y=viewport.clientHeight/2-position.y*scale; apply(); };
    const zoom=(factor:number,cx=viewport.clientWidth/2,cy=viewport.clientHeight/2)=>{ const next=Math.min(2,Math.max(.3,scale*factor)); x=cx-(cx-x)*next/scale;y=cy-(cy-y)*next/scale;scale=next;apply(); };
    const graphWidth = this.tree.width, graphHeight = this.tree.height;
    const fit = Math.min(1, (viewport.clientWidth-16)/graphWidth, (viewport.clientHeight-16)/graphHeight);
    if (fit >= .65) {
      scale=fit; x=(viewport.clientWidth-graphWidth*scale)/2; y=(viewport.clientHeight-graphHeight*scale)/2; apply();
    } else {
      scale=viewport.clientWidth<450?.8:1;
      x=viewport.clientWidth/2-position.x*scale;
      y=(this.mode==="ancestors"?viewport.clientHeight-60:60)-position.y*scale;
      apply();
    }
    panel.querySelector("[data-kin-center]")!.addEventListener("click",center);
    panel.querySelectorAll<HTMLElement>("[data-kin-zoom]").forEach(b=>b.addEventListener("click",()=>zoom(Number(b.dataset.kinZoom)>0?1.2:1/1.2)));
    viewport.addEventListener("wheel",e=>{e.preventDefault();const r=viewport.getBoundingClientRect();zoom(e.deltaY<0?1.12:1/1.12,e.clientX-r.left,e.clientY-r.top);},{passive:false});
    let drag: {id:number; sx:number; sy:number; x:number; y:number; moved:boolean}|undefined;
    let suppressClick=false;
    viewport.addEventListener("pointerdown",e=>{if(e.button!==0||drag)return;drag={id:e.pointerId,sx:e.clientX,sy:e.clientY,x,y,moved:false};suppressClick=false;});
    viewport.addEventListener("pointermove",e=>{if(!drag||drag.id!==e.pointerId)return;const dx=e.clientX-drag.sx,dy=e.clientY-drag.sy;if(!drag.moved&&Math.hypot(dx,dy)>5){drag.moved=true;viewport.setPointerCapture(e.pointerId);}if(drag.moved){x=drag.x+dx;y=drag.y+dy;apply();}});
    const end=(e:PointerEvent)=>{if(drag?.id!==e.pointerId)return;suppressClick=drag.moved;drag=undefined;};
    viewport.addEventListener("pointerup",end);viewport.addEventListener("pointercancel",end);viewport.addEventListener("lostpointercapture",end);
    viewport.addEventListener("pointerleave",()=>{if(drag&&!drag.moved)drag=undefined;});
    viewport.addEventListener("click",e=>{if(suppressClick){e.preventDefault();e.stopPropagation();suppressClick=false;}},true);
    viewport.addEventListener("keydown",e=>{if(e.target!==viewport)return;const offsets:Record<string,[number,number]>={ArrowLeft:[40,0],ArrowRight:[-40,0],ArrowUp:[0,40],ArrowDown:[0,-40]};if(offsets[e.key]){e.preventDefault();x+=offsets[e.key][0];y+=offsets[e.key][1];apply();}else if(["+","=","-"].includes(e.key)){e.preventDefault();zoom(e.key==="-"?1/1.2:1.2);}else if(e.key==="Home"){e.preventDefault();center();}});
    viewport.addEventListener("focusin",e=>{if(!(e.target as HTMLElement).matches(".kin-node"))return;const r=(e.target as HTMLElement).getBoundingClientRect(),v=viewport.getBoundingClientRect();if(r.left<v.left||r.right>v.right||r.top<v.top||r.bottom>v.bottom){x+=v.left+v.width/2-r.left-r.width/2;y+=v.top+v.height/2-r.top-r.height/2;apply();}});
  }
}
