import { ratings, targets, type Citation, type Source } from "./evidence.ts";
import { saveEvidence, type Project } from "./model.ts";
import { esc } from "./html.ts";

function option(value: string, label: string, selected?: string | null): string {
  return `<option value="${esc(value)}" ${value === selected ? "selected" : ""}>${esc(label)}</option>`;
}

function sourceFields(s?: Source): string {
  return `<label class="field">Título da fonte<input name="title" required placeholder="Livro de batismos, 1890–1900" value="${esc(s?.title ?? "")}"></label>
    <label class="field">Arquivo, coleção ou referência<input name="reference" value="${esc(s?.reference ?? "")}"></label>`;
}

function citationFields(p: Project, labels: Map<string, string>, c?: Citation, chosen?: string): string {
  const rating = c?.rating ?? (p.sources?.length ? "Documentada" : "Sem fonte");
  return `<label class="field">Vincular a
      <select required name="target"><option value="">Selecione pessoa, evento ou relação</option>
        ${Array.from(labels, ([key, label]) => option(key, label, JSON.stringify(c?.target))).join("")}
      </select></label>
    ${!p.sources?.length ? '<p class="muted">Para usar outra avaliação, cadastre uma fonte primeiro.</p>' : ""}
    <label class="field">Avaliação da evidência<select name="rating">
      ${ratings.filter(r => p.sources?.length || r === "Sem fonte").map(r => option(r, r, rating)).join("")}</select></label>
    <label class="field">Fonte<select name="sourceId" required ${rating === "Sem fonte" ? "disabled" : ""}>
      <option value="">Selecione uma fonte</option>
      ${(p.sources ?? []).map(s => option(s.id, [s.title, s.reference, s.id.slice(0, 8)].filter(Boolean).join(" · "), c?.sourceId ?? chosen)).join("")}
    </select></label>
    <label class="field">Página, folha ou termo<input name="locator" value="${esc(c?.locator ?? "")}"></label>`;
}

export function renderSources(p: Project, mode = "source", id?: string, chosen?: string): string {
  const { sources = [], citations = [] } = p;
  const labels = targets(p);
  const citing = mode === "citation";
  const source = sources.find(s => s.id === id);
  const citation = citations.find(c => c.id === id);
  const current = citing ? citation : source;
  const usage = new Map<string, number>();
  const titles = new Map(sources.map(s => [s.id, s.title]));
  for (const c of citations) {
    if (c.sourceId) usage.set(c.sourceId, (usage.get(c.sourceId) ?? 0) + 1);
  }
  return `<section class="split-layout evidence">
    <div class="panel">
      <p class="eyebrow">PESQUISA LOCAL</p>
      <h3>${current ? "Editar" : "Nova"} ${citing ? "citação" : "fonte"}</h3>
      <p class="muted">${citing ? "Avalie cada vínculo separadamente. Use “Sem fonte” para uma afirmação sem referência." : "Cadastre uma vez e cite em vários registros. As referências ficam neste navegador."}</p>
      <form id="evidence-form" data-mode="${mode}" data-id="${esc(current?.id ?? "")}">
        ${citing ? citationFields(p, labels, citation, chosen) : sourceFields(source)}
        <label class="field">Notas<textarea name="notes" placeholder="${citing ? "Trecho, justificativa ou divergência" : "Descrição do acervo"}">${esc(current?.notes ?? "")}</textarea></label>
        <div class="form-actions"><button class="button button-primary" type="submit">Salvar ${citing ? "citação" : "fonte"}</button>
        ${current || citing ? '<button type="button" class="button button-secondary" data-cancel-edit>Cancelar</button>' : ""}</div>
      </form>
    </div>
    <div class="panel">
      <div class="section-heading"><h3>Fontes (${sources.length})</h3>
        <button class="button button-secondary" data-mode="source">Nova fonte</button></div>
      ${sources.map(s => `<article class="evidence-item"><strong>${esc(s.title)}</strong>
        <small>${esc(s.reference)} · ${esc(s.id.slice(0, 8))}</small>
        <p>${esc(s.notes)}</p>
        ${usage.has(s.id) ? `<button class="icon-button" data-usage="${esc(s.id)}">Ver citações (${usage.get(s.id)})</button>` : '<span>Sem citações</span>'}
        <div class="form-actions">
          <button class="icon-button" data-mode="citation" data-chosen="${esc(s.id)}">Citar</button>
          <button class="icon-button" data-mode="source" data-id="${esc(s.id)}">Editar fonte</button>
          <button class="icon-button danger" data-remove-source="${esc(s.id)}">Excluir fonte</button>
        </div></article>`).join("") || '<p class="muted">Nenhuma fonte cadastrada.</p>'}
      <hr class="divider">
      <div class="section-heading"><h3>Citações (${citations.length})</h3>
        <button class="button button-secondary" data-mode="citation">Nova citação</button></div>
      ${!labels.size ? '<p class="muted">Cadastre uma pessoa para vincular citações.</p>' : ""}
      <label class="field">Filtrar por fonte, vínculo ou avaliação<input type="search" data-filter-evidence></label>
      <button class="icon-button" data-clear-filter hidden>Mostrar todas</button>
      ${citations.map(c => `<article class="evidence-item" data-citation="${esc(c.sourceId ?? "")}">
        <strong>${esc(labels.get(JSON.stringify(c.target))!)}</strong>
        <span>${esc(c.rating)}</span>
        <small>${esc([c.sourceId && titles.get(c.sourceId), c.sourceId?.slice(0, 8), c.locator].filter(Boolean).join(" · "))}</small>
        <p>${esc(c.notes)}</p><div class="form-actions">
          <button class="icon-button" data-mode="citation" data-id="${esc(c.id)}">Editar citação</button>
          <button class="icon-button danger" data-remove-citation="${esc(c.id)}">Excluir citação</button>
        </div></article>`).join("")}
    </div></section>`;
}

export function readEvidence(p: Project, form: HTMLFormElement): Project {
  const data = new FormData(form);
  const value = (key: string) => String(data.get(key) ?? "");
  const editing = form.dataset.id;
  const id = editing || crypto.randomUUID();
  const notes = value("notes").trim();
  if (form.dataset.mode === "source") {
    const sources = p.sources ?? [];
    const next = { id, title: value("title").trim(), reference: value("reference").trim(), notes };
    return saveEvidence(p, { sources: editing ? sources.map(s => s.id === id ? next : s) : [...sources, next] });
  }
  const citations = p.citations ?? [];
  const next: Citation = { id, notes, locator: value("locator").trim(), sourceId: value("sourceId") || null,
    rating: value("rating") as Citation["rating"], target: JSON.parse(value("target")) };
  return saveEvidence(p, { citations: editing ? citations.map(c => c.id === id ? next : c) : [...citations, next] });
}

export function deleteEvidence(p: Project, button: HTMLElement): Project | undefined {
  const { removeSource, removeCitation } = button.dataset;
  if (removeSource) {
    const count = p.citations?.filter(c => c.sourceId === removeSource).length;
    if (count) throw new Error(`Fonte em uso em ${count} citação(ões). Edite ou exclua essas citações primeiro.`);
    if (window.confirm("Excluir esta fonte e suas notas?")) {
      return saveEvidence(p, { sources: p.sources?.filter(s => s.id !== removeSource) });
    }
  } else if (removeCitation && window.confirm("Excluir esta citação e suas notas? A fonte e os registros serão mantidos.")) {
    return saveEvidence(p, { citations: p.citations?.filter(c => c.id !== removeCitation) });
  }
}
