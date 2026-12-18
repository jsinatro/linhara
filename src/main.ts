import { GenealogyNavigator } from "./navigator.ts";
import { gedcomPanel, previewImport, previewExport } from "./gedcom/panel.ts";
import { esc } from "./html.ts";
import { renderSources, readEvidence, deleteEvidence } from "./sources.ts";
import { findCommonAncestors } from "./kinship.ts";
import { renderKinship, renderKinshipResults } from "./kinship-ui.ts";
import { analyzePedigree } from "./pedigree.ts";
import { renderPedigree, renderPedigreeResults } from "./pedigree-ui.ts";
import { calculateInbreeding } from "./inbreeding.ts";
import { runAuditInWorker, type AuditReport, type AuditSeverity } from "./audit.ts";
import { renderAudit, renderAuditResults } from "./audit-ui.ts";
import { searchPeople } from "./search.ts";
import { renderInbreeding, renderInbreedingResults } from "./inbreeding-ui.ts";
import {
  addChild,
  addFamily,
  addPerson,
  createProject,
  parseBackup,
  personName,
  removePerson,
  renameProject,
  unlinkPersonFromFamily,
  updateFamily,
  removeFamily,
  type Family,
  type LifeEvent,
  updatePerson,
  type ChildRelationship,
  type Person,
  type PersonFields,
  type Project,
} from "./model.ts";
import { loadProject, saveProject } from "./storage.ts";
import "./style.css";

type View =
  | "home"
  | "people"
  | "families"
  | "tree"
  | "kinship"
  | "pedigree"
  | "sources"
  | "search"
  | "endogamy"
  | "audit"
  | "backup"
  | "settings";

const navigation: { id: View; label: string; icon: string }[] = [
  { id: "home", label: "Início", icon: "⌂" },
  { id: "people", label: "Pessoas", icon: "◉" },
  { id: "families", label: "Famílias", icon: "⌘" },
  { id: "tree", label: "Árvore", icon: "⌁" },
  { id: "kinship", label: "Ancestrais comuns", icon: "⇄" },
  { id: "pedigree", label: "Colapso de pedigree", icon: "⌘" },
  { id: "sources", label: "Fontes", icon: "▤" },
  { id: "search", label: "Pesquisa", icon: "⌕" },
  { id: "endogamy", label: "Endogamia", icon: "◈" },
  { id: "audit", label: "Auditoria", icon: "✓" },
  { id: "backup", label: "Importar e Exportar", icon: "⇧" },
  { id: "settings", label: "Configurações", icon: "⚙" },
];

const root = document.querySelector<HTMLDivElement>("#app");
if (!root) throw new Error("Elemento principal da aplicação não encontrado.");

let project: Project | undefined;
const genealogy = new GenealogyNavigator();
let view: View = "home";
let query = "";
let saveState = "Carregando dados locais…";
let saving = false;
let kinshipController: AbortController | undefined;
let pedigreeController: AbortController | undefined;
let inbreedingController: AbortController | undefined;
let auditReport: AuditReport | undefined;

function notify(message: string, isError = false): void {
  const status = document.querySelector<HTMLElement>("#status");
  if (!status) return;
  status.textContent = message;
  status.dataset.error = String(isError);
}

async function commitProject(next: Project, destination = view): Promise<boolean> {
  if (saving) return false;
  saving = true;
  root!.inert = true;
  const indicator = document.querySelector(".save-indicator");
  if (indicator) indicator.textContent = "Salvando…";
  try {
    await saveProject(next, project);
  } catch (error) {
    if (indicator) indicator.textContent = saveState;
    notify("Alteração não salva. " + (error instanceof Error ? error.message : "Verifique o armazenamento local."), true);
    return false;
  } finally {
    saving = false;
    root!.inert = false;
  }
  project = next;
  auditReport = undefined;
  view = destination;
  query = "";
  saveState = "Salvo localmente às " + new Date().toLocaleTimeString("pt-BR");
  render();
  return true;
}

window.addEventListener("beforeunload", (event) => {
  if (saving) {
    event.preventDefault();
    event.returnValue = true;
  }
});

function fullName(personId: string): string {
  const person = project?.people.find((item) => item.id === personId);
  return person ? personName(person) : "Pessoa não encontrada";
}

function renderHome(): string {
  const childCount =
    project?.families.reduce((sum, family) => sum + family.children.length, 0) ?? 0;
  return `<section class="welcome">
    <div><p class="eyebrow">SEU ARQUIVO, NO SEU DISPOSITIVO</p>
    <h2>Uma história familiar começa com uma pessoa.</h2>
    <p>Registre relações com cuidado. Seus dados permanecem neste navegador.</p></div>
    <button class="button button-primary" data-go="people">Adicionar pessoa <span aria-hidden="true">＋</span></button>
  </section>
  <section class="stats" aria-label="Resumo do projeto">
    <article class="stat-card"><span>Pessoas</span><strong>${project?.people.length ?? 0}</strong><small>registros únicos</small></article>
    <article class="stat-card"><span>Famílias</span><strong>${project?.families.length ?? 0}</strong><small>uniões e núcleos</small></article>
    <article class="stat-card"><span>Filiações registradas</span><strong>${childCount}</strong><small>vínculos de filiação</small></article>
  </section>
  <section class="panel"><div class="section-heading"><div><p class="eyebrow">COMECE POR AQUI</p><h3>Construa sua genealogia</h3></div></div>
    <div class="quick-actions">
      <button class="quick-action" data-go="people"><span class="action-icon">◉</span><span><b>Cadastre pessoas</b><small>Nome, datas e localidades</small></span><span aria-hidden="true">→</span></button>
      <button class="quick-action" data-go="families"><span class="action-icon">⌘</span><span><b>Conecte uma família</b><small>Uniões e vínculos de filiação</small></span><span aria-hidden="true">→</span></button>
      <button class="quick-action" data-go="backup"><span class="action-icon">⇧</span><span><b>Faça um backup</b><small>Exporte uma cópia JSON local</small></span><span aria-hidden="true">→</span></button>
    </div>
  </section>`;
}

function eventRow(event?: LifeEvent): string {
  return `<fieldset class="form-grid event-row" data-event-id="${esc(event?.id ?? crypto.randomUUID())}">
    <legend>Evento</legend>
    <label class="field"><span>Tipo ou título</span><input name="title" required placeholder="Batismo, casamento…" value="${esc(event?.title ?? "")}"></label>
    <label class="field"><span>Data exata ou aproximada</span><input name="date" placeholder="antes de 1920" value="${esc(event?.date ?? "")}"></label>
    <label class="field field-wide"><span>Lugar</span><input name="place" value="${esc(event?.place ?? "")}"></label>
    <label class="field field-wide"><span>Notas do evento</span><textarea name="eventNotes">${esc(event?.notes ?? "")}</textarea></label>
    <button type="button" class="icon-button danger field-wide" data-remove-event>Remover evento</button>
  </fieldset>`;
}

function eventEditor(events: LifeEvent[] = []): string {
  return `<div class="field-wide events">${events.map(eventRow).join("")}
    <button type="button" class="button button-secondary" data-add-event>+ Adicionar evento</button></div>`;
}

function readEvents(form: HTMLFormElement): LifeEvent[] {
  return Array.from(form.querySelectorAll<HTMLElement>("[data-event-id]"), row => {
    const field = (name: string) =>
      row.querySelector<HTMLInputElement | HTMLTextAreaElement>(`[name="${name}"]`)!.value.trim();
    return { id: row.dataset.eventId!, title: field("title"), date: field("date"),
      place: field("place"), notes: field("eventNotes") };
  });
}

function personForm(person?: Person): string {
  const value = (key: keyof Person) =>
    esc((person?.[key] as string | undefined) ?? "");
  const selected = (sex: string) =>
    person?.sex === sex ? "selected" : "";
  return `<form id="person-form" class="form-grid">
    <input type="hidden" name="personId" value="${value("id")}" />
    <label class="field"><span>Nomes próprios <b aria-hidden="true">*</b></span><input name="givenNames" required maxlength="120" value="${value("givenNames")}" autocomplete="given-name" /></label>
    <label class="field"><span>Sobrenome</span><input name="surname" maxlength="120" value="${value("surname")}" autocomplete="family-name" /></label>
    <label class="field field-wide"><span>Nomes alternativos (um por linha)</span><textarea name="alternateNames" rows="2">${esc(person?.alternateNames?.join("\n") ?? "")}</textarea></label>
    <label class="field"><span>Sexo</span><select name="sex"><option value="unknown" ${selected("unknown")}>Não informado</option><option value="female" ${selected("female")}>Feminino</option><option value="male" ${selected("male")}>Masculino</option></select></label>
    <label class="field"><span>Nascimento — data ou texto aproximado</span><input name="birthDate" maxlength="120" placeholder="ex.: cerca de 1900" value="${value("birthDate")}" /></label>
    <label class="field"><span>Nascimento — localidade</span><input name="birthPlace" maxlength="160" value="${value("birthPlace")}" /></label>
    <label class="field"><span>Falecimento — data ou texto aproximado</span><input name="deathDate" maxlength="120" value="${value("deathDate")}" /></label>
    <label class="field"><span>Falecimento — localidade</span><input name="deathPlace" maxlength="160" value="${value("deathPlace")}" /></label>
    ${person?.birthNotes || person?.birthRecorded ? `<label class="field field-wide"><span>Nascimento · notas do registro${person.birthRecorded ? " (informado no GEDCOM)" : ""}</span><textarea name="birthNotes">${value("birthNotes")}</textarea></label>` : ""}
    ${person?.deathNotes || person?.deathRecorded ? `<label class="field field-wide"><span>Falecimento · notas do registro${person.deathRecorded ? " (informado no GEDCOM)" : ""}</span><textarea name="deathNotes">${value("deathNotes")}</textarea></label>` : ""}
    <label class="field field-wide"><span>Notas</span><textarea name="notes" rows="3" maxlength="4000">${value("notes")}</textarea></label>
    ${eventEditor(person?.events)}
    <div class="form-actions field-wide"><button class="button button-primary" type="submit">${person ? "Salvar alterações" : "Adicionar pessoa"}</button>${person ? `<button class="button button-secondary" type="button" data-cancel-edit>Cancelar</button>` : ""}</div>
  </form>`;
}

function renderPeople(): string {
  const people = project?.people ?? [];
  const term = query.trim().toLocaleLowerCase("pt-BR");
  const filteredPeople = project ? searchPeople(project, term) : [];
  return `<section class="split-layout"><div class="panel">
    <div class="section-heading"><div><p class="eyebrow">REGISTRO INDIVIDUAL</p><h3>Adicionar pessoa</h3></div></div>
    ${personForm()}
  </div><div class="panel">
    <div class="section-heading"><div><p class="eyebrow">${people.length} REGISTROS</p><h3>Pessoas</h3></div></div>
    <label class="field search-field"><span>Filtrar por nome, identificador ou localidade</span><input data-person-filter type="search" value="${esc(query)}" placeholder="Digite para pesquisar" /></label>
    <div class="person-list">${filteredPeople.length ? filteredPeople.map((person) => `<article class="person-row">
      <div class="avatar" aria-hidden="true">${esc((person.givenNames[0] ?? "?").toLocaleUpperCase("pt-BR"))}</div>
      <div class="person-summary"><strong><button class="kin-link" data-open-person="${esc(person.id)}">${esc(personName(person))}</button></strong><small>${esc([person.birthDate, person.birthPlace].filter(Boolean).join(" · ") || "Sem dados de nascimento")}</small>${person.alternateNames?.length ? `<small>${esc(person.alternateNames.join(" · "))}</small>` : ""}<small class="id-text">${esc(person.id)}</small></div>
      <button class="icon-button" data-edit-person="${esc(person.id)}" aria-label="Editar ${esc(personName(person))}">Editar</button>
      <button class="icon-button danger" data-delete-person="${esc(person.id)}" aria-label="Excluir ${esc(personName(person))}">Excluir</button>
    </article>`).join("") : `<p class="empty-state">${query ? "Nenhuma pessoa corresponde à pesquisa." : "Nenhuma pessoa cadastrada ainda. Comece pelo formulário ao lado."}</p>`}</div>
  </div></section>`;
}

function personOptions(selected?: string): string {
  return `<option value="">Selecione uma pessoa</option>${(project?.people ?? [])
    .map(person => `<option value="${esc(person.id)}" ${selected === person.id ? "selected" : ""}>${esc([personName(person), person.birthDate, person.id.slice(0, 8)].filter(Boolean).join(" · "))}</option>`)
    .join("")}`;
}

function familyForm(family?: Family): string {
  const slots = Math.max(2, family?.partners.length ?? 0);
  return `<form id="family-form" class="form-grid" data-id="${esc(family?.id ?? "")}">
    <label class="field field-wide"><span>Descrição da união ou família</span><input name="label" maxlength="120" value="${esc(family?.label ?? "")}" placeholder="ex.: família de Ana"></label>
    ${Array.from({ length: slots }, (_, i) => `<label class="field"><span>Parceiro(a) ${i+1}</span><select data-partner name="partner${i+1}">${personOptions(family?.partners[i])}</select></label>`).join("")}
    ${family?.children.map(child => `<label class="field field-wide"><span>Filiação de ${esc(fullName(child.personId))}</span>
      <select name="childType">${(["biological", "adoptive", "unknown"] as const).map(type =>
        `<option value="${type}" ${child.relationship === type ? "selected" : ""}>${relationshipLabel(type)}</option>`).join("")}</select></label>`).join("") ?? ""}
    <label class="field field-wide"><span>Notas da família</span><textarea name="notes">${esc(family?.notes ?? "")}</textarea></label>
    ${eventEditor(family?.events)}
    <div class="form-actions field-wide"><button class="button button-primary" type="submit">${family ? "Salvar família" : "Criar família"}</button>
      ${family ? '<button type="button" class="button button-secondary" data-cancel-edit>Cancelar</button>' : ""}</div>
  </form>`;
}

function renderFamilies(editing?: Family): string {
  const families = project?.families ?? [];
  return `<section class="split-layout"><div class="panel">
    <div class="section-heading"><div><p class="eyebrow">UNIÕES E NÚCLEOS</p><h3>${editing ? "Editar família" : "Criar família"}</h3></div></div>
    ${!project?.people.length && !editing ? '<p class="empty-state">Cadastre ao menos uma pessoa para criar uma família.</p>' : familyForm(editing)}
    ${editing ? "" : `    <hr class="divider" />
    <h3 class="subheading">Adicionar filiação</h3>
    ${families.length && project?.people.length ? `<form id="child-form" class="form-grid">
      <label class="field field-wide"><span>Família</span><select name="familyId" required>${families.map((family, i) => `<option value="${esc(family.id)}">${i + 1}. ${esc(family.label || family.partners.map(fullName).join(" + ") || "Família sem parceiros")}</option>`).join("")}</select></label>
      <label class="field"><span>Filho(a)</span><select name="personId" required>${personOptions()}</select></label>
      <label class="field"><span>Tipo de filiação</span><select name="relationship"><option value="biological">Biológica</option><option value="adoptive">Adotiva</option><option value="unknown">Desconhecida</option></select></label>
      <div class="form-actions field-wide"><button class="button button-secondary" type="submit">Vincular filho(a)</button></div>
    </form>` : `<p class="muted">Crie uma família e cadastre pessoas para registrar filhos.</p>`}`}
  </div><div class="panel">
    <div class="section-heading"><div><p class="eyebrow">${families.length} REGISTROS</p><h3>Famílias</h3></div></div>
    <div class="family-list">${families.length ? families.map((family, i) => `<article class="family-card">
      <div class="family-heading"><span class="action-icon">⌘</span><div><h4>${i + 1}. ${esc(family.label || "Família")}</h4><div class="family-links">${family.partners.length ? family.partners.map((id) => `<span>${esc(fullName(id))}<button class="unlink-button" data-unlink-role="partner" data-family-id="${esc(family.id)}" data-person-id="${esc(id)}" aria-label="Desvincular ${esc(fullName(id))} desta família">×</button></span>`).join("") : `<small>Sem parceiros vinculados</small>`}</div></div></div>
      <div class="family-children"><span>Filhos e filiação</span>${family.children.length ? `<ul>${family.children.map((child) => `<li>${esc(fullName(child.personId))}<small>${relationshipLabel(child.relationship)}</small><button class="unlink-button" data-unlink-role="child" data-family-id="${esc(family.id)}" data-person-id="${esc(child.personId)}" aria-label="Desvincular ${esc(fullName(child.personId))} desta família">×</button></li>`).join("")}</ul>` : `<p>Nenhum filho vinculado.</p>`}</div>
      ${family.events?.map(e => `<p class="muted">${esc([e.title, e.date, e.place].filter(Boolean).join(" · "))}</p>`).join("") ?? ""}
      <div class="form-actions">
        <button class="icon-button" data-edit-family="${esc(family.id)}">Editar família</button>
        <button class="icon-button danger" data-delete-family="${esc(family.id)}">Excluir família</button>
      </div>
    </article>`).join("") : `<p class="empty-state">Ainda não há famílias. Crie uma família acima.</p>`}</div>
  </div></section>`;
}

function relationshipLabel(relationship: ChildRelationship): string {
  if (relationship === "biological") return "Biológica";
  if (relationship === "adoptive") return "Adotiva";
  return "Desconhecida";
}

function renderTree(): string {
  return genealogy.render(project!);
}

function renderSearch(): string {
  const term = query.trim().toLocaleLowerCase("pt-BR");
  const results = project ? searchPeople(project, term) : [];
  return `<section class="panel">
    <div class="section-heading"><div><p class="eyebrow">PESQUISA LOCAL</p><h3>Encontre uma pessoa</h3><p class="muted">Busque por nome, nome alternativo, identificador, evento pessoal ou lugar.</p></div></div>
    <label class="field"><span>Termo de pesquisa</span><input data-search type="search" value="${esc(query)}" placeholder="ex.: Oliveira, Recife ou ID" /></label>
    <p class="result-count">${term ? `${results.length} resultado(s)` : `${project?.people.length ?? 0} pessoas no projeto`}</p>
    <div class="person-list">${results.map((person) => `<article class="person-row"><div class="avatar" aria-hidden="true">${esc((person.givenNames[0] ?? "?").toLocaleUpperCase("pt-BR"))}</div><div class="person-summary"><strong><button class="kin-link" data-open-person="${esc(person.id)}">${esc(personName(person))}</button></strong><small>${esc([person.birthDate, person.birthPlace].filter(Boolean).join(" · ") || "Sem dados de nascimento")}</small>${person.alternateNames?.length ? `<small>${esc(person.alternateNames.join(" · "))}</small>` : ""}<small class="id-text">${esc(person.id)}</small></div><button class="icon-button" data-edit-person="${esc(person.id)}" aria-label="Editar ${esc(personName(person))}">Editar</button></article>`).join("") || `<p class="empty-state">${term ? "Nenhuma pessoa corresponde à pesquisa." : "Cadastre pessoas para pesquisá-las."}</p>`}</div>
  </section>`;
}

function renderBackup(): string {
  return `<section class="panel narrow-panel">
    <div class="section-heading"><div><p class="eyebrow">CÓPIA DE SEGURANÇA</p><h3>Importar e exportar</h3><p class="muted">Backups completos em JSON permanecem sob seu controle.</p></div></div>
    <div class="notice notice-info"><strong>Este arquivo pode conter dados pessoais.</strong><span>Guarde-o em local seguro. Nenhum dado é enviado a um servidor.</span></div>
    <div class="backup-actions"><button class="button button-primary" data-export>Exportar backup JSON</button>
      <label class="button button-secondary file-button">Restaurar backup JSON<input id="restore-file" type="file" accept="application/json,.json" /></label></div>
    <p class="muted">A restauração substitui o projeto aberto somente após validação e confirmação.</p>
    ${gedcomPanel(true)}
  </section>`;
}

function renderSettings(): string {
  return `<section class="split-layout"><div class="panel">
    <div class="section-heading"><div><p class="eyebrow">IDENTIDADE DO ARQUIVO</p><h3>Projeto genealógico</h3></div></div>
    <form id="project-form" class="form-grid"><label class="field field-wide"><span>Nome do projeto</span><input name="name" required maxlength="120" value="${esc(project?.name ?? "")}" /></label><div class="form-actions field-wide"><button class="button button-primary" type="submit">Salvar nome</button></div></form>
    <dl class="details-list"><div><dt>Pessoas registradas</dt><dd>${project?.people.length ?? 0}</dd></div><div><dt>Famílias registradas</dt><dd>${project?.families.length ?? 0}</dd></div><div><dt>Armazenamento</dt><dd>IndexedDB neste navegador</dd></div><div><dt>Última alteração</dt><dd>${project ? new Date(project.updatedAt).toLocaleString("pt-BR") : "—"}</dd></div></dl>
  </div><div class="panel">
    <div class="section-heading"><div><p class="eyebrow">PRIVACIDADE</p><h3>Dados sob seu controle</h3></div></div>
    <p>O Linhara não usa conta, backend, telemetria ou sincronização remota. Os dados permanecem no navegador deste dispositivo.</p>
    <div class="notice notice-warning"><strong>Proteja seu trabalho</strong><span>Limpar os dados do navegador pode apagar seu projeto. Exporte backups regularmente antes de migrar ou trocar de dispositivo.</span></div>
    <button class="button button-secondary" data-new-project>Criar projeto vazio…</button>
  </div></section>`;
}

function renderPlaceholder(title: string, description: string): string {
  return `<section class="panel narrow-panel development-panel"><span class="development-mark" aria-hidden="true">◌</span><p class="eyebrow">EM DESENVOLVIMENTO</p><h3>${title}</h3><p>${description}</p><p class="muted">Esta tela não analisa nem altera seus registros nesta versão.</p></section>`;
}

function content(): string {
  switch (view) {
    case "home":
      return renderHome();
    case "people":
      return renderPeople();
    case "families":
      return renderFamilies();
    case "tree":
      return renderTree();
    case "kinship":
      return renderKinship(project!);
    case "pedigree":
      return renderPedigree(project!);
    case "search":
      return renderSearch();
    case "backup":
      return renderBackup();
    case "settings":
      return renderSettings();
    case "sources":
      return renderSources(project!);
    case "endogamy":
      return renderInbreeding(project!);
    case "audit":
      return renderAudit(project!, auditReport);
  }
}

function render(): void {
  if (!project) {
    root!.innerHTML = `<main class="setup-screen"><div id="status" class="status-message" role="alert"></div><section class="panel setup-panel"><p class="eyebrow">LINHARA · PRIMEIRO PROJETO</p><h1>Comece sua genealogia</h1><p>Seu projeto será salvo apenas neste navegador.</p><form id="first-project-form"><label class="field"><span>Nome do projeto</span><input name="name" required maxlength="120" value="Minha genealogia" /></label><button class="button button-primary" type="submit">Criar projeto</button></form>
    <label class="button button-secondary file-button">Restaurar backup JSON<input id="restore-file" type="file" accept="application/json,.json" /></label>${gedcomPanel(false)}</section></main>`;
    return;
  }
  const active = navigation.find((item) => item.id === view)!;
  root!.innerHTML = `<div class="app-shell">
    <aside class="sidebar">
      <a class="brand" href="#inicio" data-go="home" aria-label="Linhara, início"><span class="brand-mark">L</span><span>Linhara<small>histórias conectadas</small></span></a>
      <p class="nav-caption">SEU PROJETO</p>
      <nav aria-label="Navegação principal">${navigation.map((item) => `<button class="nav-item ${item.id === view ? "active" : ""}" data-view="${item.id}" ${item.id === view ? 'aria-current="page"' : ""}><span class="nav-icon" aria-hidden="true">${item.icon}</span>${item.label}</button>`).join("")}</nav>
      <div class="sidebar-bottom"><span class="privacy-dot"></span><span>Dados locais e privados</span><small>${esc(project.name)}</small></div>
    </aside>
    <main class="main-content" id="main-content"><a class="skip-link" href="#page-title">Pular para o conteúdo</a><header class="topbar"><div><p class="breadcrumb">Projeto <span>/</span> ${active.label}</p><h1 id="page-title" tabindex="-1">${active.label}</h1></div><div class="topbar-actions"><span class="save-indicator" role="status"><i></i>${esc(saveState)}</span><button class="theme-button" data-theme-toggle aria-label="Alternar tema claro ou escuro" title="Alternar tema"><span aria-hidden="true">◐</span></button></div></header>
      <div id="status" class="status-message" role="status" aria-live="polite"></div><div class="page-content">${content()}</div>
    </main></div>`;
  if (view === "tree") genealogy.bind(root!, project, render);
  const input = document.querySelector<HTMLInputElement>("[data-person-filter], [data-search]");
  input?.addEventListener("input", () => {
    query = input.value;
    const template = document.createElement("template");
    template.innerHTML = view === "people" ? renderPeople() : renderSearch();
    for (const selector of [".person-list", ".result-count"]) {
      const replacement = template.content.querySelector(selector);
      if (replacement) root!.querySelector(selector)?.replaceWith(replacement);
    }
  });
}

function readPersonForm(form: HTMLFormElement): { id: string; fields: PersonFields } {
  const data = new FormData(form);
  return {
    id: String(data.get("personId") ?? ""),
    fields: {
      alternateNames: String(data.get("alternateNames") ?? "").split("\n").map(name => name.trim()).filter(Boolean),
      events: readEvents(form),
      givenNames: String(data.get("givenNames") ?? "").trim(),
      surname: String(data.get("surname") ?? "").trim(),
      sex: String(data.get("sex") ?? "unknown") as Person["sex"],
      birthNotes: String(data.get("birthNotes") ?? ""),
      deathNotes: String(data.get("deathNotes") ?? ""),
      birthDate: String(data.get("birthDate") ?? "").trim(),
      birthPlace: String(data.get("birthPlace") ?? "").trim(),
      deathDate: String(data.get("deathDate") ?? "").trim(),
      deathPlace: String(data.get("deathPlace") ?? "").trim(),
      notes: String(data.get("notes") ?? "").trim(),
    },
  };
}

root.addEventListener("input", event => {
  const field = event.target as HTMLInputElement;
  if (field.matches("[data-filter-evidence]")) {
    root.querySelector<HTMLButtonElement>("[data-clear-filter]")!.hidden = true;
    const term = field.value.trim().toLocaleLowerCase("pt-BR");
    root.querySelectorAll<HTMLElement>("[data-citation]").forEach(row => {
      row.hidden = !row.textContent?.toLocaleLowerCase("pt-BR").includes(term);
    });
  }
});

root.addEventListener("click", event => {
  try {
    handleClick(event);
  } catch (error) {
    notify(error instanceof Error ? error.message : "Não foi possível concluir a alteração.", true);
  }
});

function handleClick(event: Event): void {
  const target = event.target as HTMLElement;
  const go = target.closest<HTMLElement>("[data-go]")?.dataset.go as
    | View
    | undefined;
  const viewId = target.closest<HTMLElement>("[data-view]")?.dataset.view as
    | View
    | undefined;
  if (go || viewId) {
    view = go ?? viewId!;
    query = "";
    render();
    document.querySelector<HTMLElement>("h1")?.focus();
    return;
  }
  const auditFilter = target.closest<HTMLElement>("[data-audit-filter]")?.dataset.auditFilter as AuditSeverity | "all" | undefined;
  if (auditReport && auditFilter) {
    const panel = document.querySelector<HTMLElement>("#audit-results");
    if (panel) panel.innerHTML = renderAuditResults(auditReport, auditFilter);
    return;
  }
  if (target.closest("[data-audit-run]") && project) {
    const snapshot = project;
    const panel = document.querySelector<HTMLElement>("#audit-results");
    if (panel) { panel.setAttribute("aria-busy", "true"); panel.innerHTML = '<p class="muted" role="status">Examinando registros sem modificá-los…</p>'; }
    void runAuditInWorker(snapshot).then(report => {
      if (project !== snapshot || view !== "audit") return;
      auditReport = report;
      const current = document.querySelector<HTMLElement>("#audit-results");
      if (current) { current.innerHTML = renderAuditResults(report); current.setAttribute("aria-busy", "false"); }
    });
    return;
  }
  const auditPerson = target.closest<HTMLElement>("[data-audit-open-person]")?.dataset.auditOpenPerson;
  if (project && auditPerson && project.people.some(p => p.id === auditPerson)) {
    genealogy.open(auditPerson, project);
    view = "tree"; render();
    document.querySelector<HTMLElement>("h1")?.focus();
    return;
  }
  const auditFamily = target.closest<HTMLElement>("[data-audit-open-family]")?.dataset.auditOpenFamily;
  if (project && auditFamily) {
    const family = project.families.find(f => f.id === auditFamily);
    if (family) { view = "families"; render(); document.querySelector(".page-content")!.innerHTML = renderFamilies(family); document.querySelector<HTMLInputElement>("#family-form input")?.focus(); }
    return;
  }
  const openPerson = target.closest<HTMLElement>("[data-open-person]")?.dataset.openPerson;
  if (project && openPerson && project.people.some(p => p.id === openPerson)) {
    genealogy.open(openPerson, project);
    view = "tree";
    render();
    document.querySelector<HTMLElement>("h1")?.focus();
    return;
  }
  const editFamilyFromTree = target.closest<HTMLElement>("[data-kin-edit-family]")?.dataset.kinEditFamily;
  if (project && editFamilyFromTree) {
    const family = project.families.find(f => f.id === editFamilyFromTree);
    if (family) {
      view = "families";
      render();
      document.querySelector(".page-content")!.innerHTML = renderFamilies(family);
      document.querySelector<HTMLInputElement>("#family-form input")?.focus();
    }
    return;
  }
  const usage = target.closest<HTMLElement>("[data-usage], [data-clear-filter]");
  if (usage) {
    const id = usage.dataset.usage;
    const filter = document.querySelector<HTMLInputElement>("[data-filter-evidence]")!;
    filter.value = "";
    document.querySelector<HTMLButtonElement>("[data-clear-filter]")!.hidden = !id;
    document.querySelectorAll<HTMLElement>("[data-citation]").forEach(row => {
      row.hidden = Boolean(id && row.dataset.citation !== id);
    });
    filter.focus();
    return;
  }
  const editor = target.closest<HTMLElement>("button[data-mode]");
  if (project && editor) {
    const { mode, id, chosen } = editor.dataset;
    notify("");
    document.querySelector(".page-content")!.innerHTML = renderSources(project, mode, id, chosen);
    document.querySelector<HTMLElement>("#evidence-form :is(input, select)")?.focus();
    return;
  }
  const remove = target.closest<HTMLElement>("[data-remove-source], [data-remove-citation]");
  if (project && remove) {
    const next = deleteEvidence(project, remove);
    if (next) void commitProject(next);
    return;
  }
  const addEvent = target.closest("[data-add-event]");
  if (addEvent) {
    addEvent.insertAdjacentHTML("beforebegin", eventRow());
    addEvent.previousElementSibling?.querySelector("input")?.focus();
    return;
  }
  const row = target.closest("[data-remove-event]")?.closest("[data-event-id]");
  if (row) {
    if (window.confirm("Remover este evento e suas notas ao salvar?")) row.remove();
    return;
  }
  const action = target.closest<HTMLElement>("[data-edit-family], [data-delete-family]")?.dataset;
  if (action && project) {
    const family = project.families.find(f => f.id === (action.editFamily ?? action.deleteFamily));
    if (!family) return;
    if (action.editFamily) {
      document.querySelector(".page-content")!.innerHTML = renderFamilies(family);
      document.querySelector<HTMLInputElement>("#family-form input")?.focus();
    } else if (window.confirm("Excluir esta família, vínculos, notas e eventos? As pessoas serão mantidas.")) {
      void commitProject(removeFamily(project, family.id));
    }
    return;
  }
  const editId = target.closest<HTMLElement>("[data-edit-person]")?.dataset
    .editPerson;
  if (editId && project) {
    view = "people";
    render();
    const person = project.people.find((item) => item.id === editId);
    const formContainer = document.querySelector("#person-form");
    if (person && formContainer) {
      document.querySelector(".section-heading h3")!.textContent = "Editar pessoa";
      formContainer.outerHTML = personForm(person);
      document.querySelector<HTMLInputElement>("[name=givenNames]")?.focus();
      document
        .querySelector("#person-form")
        ?.scrollIntoView({ behavior: "smooth", block: "start" });
    }
    return;
  }
  if (target.closest("[data-cancel-edit]")) {
    render();
    return;
  }
  const deleteId = target.closest<HTMLElement>("[data-delete-person]")?.dataset
    .deletePerson;
  if (deleteId && project) {
    const person = project.people.find((item) => item.id === deleteId);
    if (
      person &&
      window.confirm(
        `Excluir ${personName(person)}? Os vínculos familiares dessa pessoa também serão removidos. Esta ação não pode ser desfeita.`,
      )
    ) {
      void commitProject(removePerson(project, deleteId));
    }
    return;
  }
  const unlinkButton = target.closest<HTMLElement>("[data-unlink-role]");
  if (unlinkButton && project) {
    const familyId = unlinkButton.dataset.familyId ?? "";
    const personId = unlinkButton.dataset.personId ?? "";
    const role = unlinkButton.dataset.unlinkRole as "partner" | "child";
    if (
      window.confirm(
        `Desvincular ${fullName(personId)} desta família? O registro da pessoa será mantido.`,
      )
    ) {
      void commitProject(unlinkPersonFromFamily(project, familyId, personId, role));
    }
    return;
  }
  if (target.closest("[data-pedigree-cancel]")) {
    pedigreeController?.abort();
    notify("Solicitação de cancelamento enviada.");
    return;
  }
  if (target.closest("[data-kin-cancel]")) {
    kinshipController?.abort();
    notify("Solicitação de cancelamento enviada.");
    return;
  }
  if (target.closest("[data-theme-toggle]")) {
    const next =
      document.documentElement.dataset.theme === "dark" ? "light" : "dark";
    document.documentElement.dataset.theme = next;
    try { localStorage.setItem("linhara-theme", next); } catch { notify("Tema aplicado somente nesta aba."); }
    return;
  }
  if (target.closest("[data-ged-export]") && project) {
    previewExport(project);
    return;
  }
  if (target.closest("[data-export]") && project) {
    const blob = new Blob([JSON.stringify(project, null, 2)], {
      type: "application/json",
    });
    const url = URL.createObjectURL(blob);
    const link = document.createElement("a");
    link.href = url;
    link.download = `${project.name.replace(/[^a-z0-9-_]+/gi, "-").toLowerCase() || "linhara"}.json`;
    link.click();
    window.setTimeout(() => URL.revokeObjectURL(url), 30_000);
    notify("Download solicitado. Confira o arquivo JSON em Downloads.");
    return;
  }
  if (
    target.closest("[data-new-project]") &&
    window.confirm(
      "Criar um projeto vazio? O projeto atual será substituído. Exporte um backup antes de continuar.",
    )
  ) {
    const name = window.prompt("Nome do novo projeto", "Minha genealogia");
    if (name?.trim()) {
      void commitProject(createProject(name), "home");
    }
  }
}

root.addEventListener("submit", async (event) => {
  event.preventDefault();
  const form = event.target as HTMLFormElement;
  try {
    if (form.id === "first-project-form") {
      const name = new FormData(form).get("name");
      if (!String(name ?? "").trim()) throw new Error("Informe o nome do projeto.");
      await commitProject(createProject(String(name)), "home");
      return;
    }
    if (!project) return;
    if (form.id === "kinship-form") {
      kinshipController?.abort();
      const controller = new AbortController();
      kinshipController = controller;
      const data = new FormData(form);
      const resultPanel = document.querySelector<HTMLElement>("#kinship-results");
      const cancel = form.querySelector<HTMLButtonElement>("[data-kin-cancel]");
      if (resultPanel) resultPanel.innerHTML = '<p class="muted" role="status">Percorrendo os vínculos registrados…</p>';
      if (cancel) cancel.disabled = false;
      try {
        const result = await findCommonAncestors(project, String(data.get("personA") ?? ""), String(data.get("personB") ?? ""), { maxDepth: Number(data.get("maxDepth")), maxResults: Number(data.get("maxResults")), signal: controller.signal });
        if (kinshipController !== controller) return;
        if (resultPanel) resultPanel.innerHTML = renderKinshipResults(project, result);
      } finally { if (kinshipController === controller) { kinshipController = undefined; if (cancel) cancel.disabled = true; } }
      return;
    }
    if (form.id === "pedigree-form") {
      pedigreeController?.abort();
      const controller = new AbortController();
      pedigreeController = controller;
      const data = new FormData(form);
      const panel = document.querySelector<HTMLElement>("#pedigree-results");
      const cancel = form.querySelector<HTMLButtonElement>("[data-pedigree-cancel]");
      if (panel) panel.innerHTML = '<p class="muted" role="status">Contando posições ancestrais…</p>';
      if (cancel) cancel.disabled = false;
      try {
        const result = await analyzePedigree(project, String(data.get("rootId") ?? ""), { maxDepth: Number(data.get("maxDepth")), signal: controller.signal });
        if (pedigreeController !== controller) return;
        if (panel) panel.innerHTML = renderPedigreeResults(result);
      } finally {
        if (pedigreeController === controller) { pedigreeController = undefined; if (cancel) cancel.disabled = true; }
      }
      return;
    }
    if (form.id === "inbreeding-form") {
      inbreedingController?.abort();
      const controller = new AbortController();
      inbreedingController = controller;
      const data = new FormData(form);
      const panel = document.querySelector<HTMLElement>("#inbreeding-results");
      if (panel) panel.innerHTML = '<p class="muted" role="status">Calculando coeficiente genealógico…</p>';
      try {
        const result = await calculateInbreeding(project, String(data.get("rootId") ?? ""), { maxDepth: Number(data.get("maxDepth")), signal: controller.signal });
        if (inbreedingController !== controller) return;
        if (panel) panel.innerHTML = renderInbreedingResults(result);
      } finally {
        if (inbreedingController === controller) inbreedingController = undefined;
      }
      return;
    }
    if (form.id === "evidence-form") {
      await commitProject(readEvidence(project, form));
      return;
    }
    if (form.id === "person-form") {
      const { id, fields } = readPersonForm(form);
      if (await commitProject(id ? updatePerson(project, id, fields) : addPerson(project, fields))) {
        document.querySelector<HTMLInputElement>("[name=givenNames]")?.focus();
      }
      return;
    }
    if (form.id === "family-form") {
      const data = new FormData(form);
      const partners = Array.from(form.querySelectorAll<HTMLSelectElement>("[data-partner]"),
        select => select.value).filter(Boolean);
      const label = String(data.get("label") ?? "").trim();
      const details = { notes: String(data.get("notes") ?? "").trim(), events: readEvents(form) };
      const family = project.families.find(item => item.id === form.dataset.id);
      if (!family) {
        await commitProject(addFamily(project, label, partners, details));
        return;
      }
      const types = data.getAll("childType");
      const children = family.children.map((child, i) => ({
        ...child, relationship: types[i] as ChildRelationship,
      }));
      const next = updateFamily(project, { ...family, ...details, label, partners, children });
      if ((family.partners.some(id => !partners.includes(id)) ||
          (children.length && partners.some(id => !family.partners.includes(id))) ||
          children.some((child, i) => child.relationship !== family.children[i].relationship)) &&
          !window.confirm("Alterar os vínculos desta família? Os parceiros se aplicam a todos os filhos. As pessoas serão mantidas.")) return;
      await commitProject(next);
      return;
    }
    if (form.id === "child-form") {
      const data = new FormData(form);
      await commitProject(addChild(
        project,
        String(data.get("familyId") ?? ""),
        String(data.get("personId") ?? ""),
        String(data.get("relationship") ?? "unknown") as ChildRelationship,
      ));
      return;
    }
    if (form.id === "project-form") {
      await commitProject(renameProject(
        project,
        String(new FormData(form).get("name") ?? ""),
      ));
    }
  } catch (error) {
    notify(
      error instanceof Error
        ? error.message
        : "Não foi possível aplicar a alteração.",
      true,
    );
  }
});

root.addEventListener("change", async (event) => {
  const input = event.target as HTMLInputElement;
  if (input.matches("#evidence-form [name=rating]")) {
    document.querySelector<HTMLSelectElement>("#evidence-form [name=sourceId]")!.disabled = input.value === "Sem fonte";
    return;
  }
  if (input.id === "ged-file" && input.files?.[0] && !saving) {
    const file = input.files[0];
    input.value = "";
    await previewImport(file, project, async next => {
      if (await commitProject(next, "home")) notify("GEDCOM importado e salvo neste navegador.");
    });
    return;
  }
  if (input.id !== "restore-file" || !input.files?.[0] || saving) return;
  try {
    const text = await input.files[0].text();
    if (!input.isConnected) return;
    const restored = parseBackup(text);
    if (
      !window.confirm(
        `Restaurar "${restored.name}" com ${restored.people.length} pessoas e ${restored.families.length} famílias?${project ? " O projeto atual será substituído." : ""}`,
      )
    ) {
      return;
    }
    if (await commitProject(restored)) notify("Backup validado e restaurado localmente.");
  } catch (error) {
    notify(
      error instanceof Error
        ? error.message
        : "Não foi possível restaurar o backup.",
      true,
    );
  } finally {
    input.value = "";
  }
});

async function start(): Promise<void> {
  try {
    document.documentElement.dataset.theme =
      localStorage.getItem("linhara-theme") === "dark" ? "dark" : "light";
  } catch { /* A preferência de tema é opcional. */ }
  try {
    project = await loadProject();
  } catch (error) {
    root!.innerHTML = `<main class="setup-screen"><section class="panel setup-panel">
      <h1>Não foi possível abrir os dados locais</h1>
      <p role="alert">${esc(error instanceof Error ? error.message : "Erro de leitura.")}</p>
      <p>Para proteger o projeto, a edição está bloqueada. Verifique as permissões do navegador sem apagar os dados.</p>
      <button class="button button-primary" id="retry">Tentar novamente</button></section></main>`;
    document.querySelector("#retry")?.addEventListener("click", () => void start(), { once: true });
    return;
  }
  saveState = project ? "Dados locais carregados" : "Nenhum projeto local";
  render();
}

void start();
