import { esc } from "./html.ts";
import type { Project } from "./model.ts";
import type { AuditReport, AuditSeverity } from "./audit.ts";

export function renderAudit(project:Project,report?:AuditReport):string{
 return `<section class="panel audit-panel">
  <div class="section-heading"><div><p class="eyebrow">INTEGRIDADE E QUALIDADE DOS DADOS</p><h3>Auditoria genealógica</h3><p class="muted">Examina inconsistências e lacunas documentais sem modificar registros.</p></div></div>
  <div class="notice notice-info"><strong>Auditoria não destrutiva</strong><span>Nenhuma ficha, filiação, fonte, data ou registro será corrigido, removido ou mesclado. Alertas são hipóteses para revisão humana.</span></div>
  <div class="audit-controls"><button class="button button-primary" data-audit-run>Executar auditoria</button><span class="muted">${project.people.length} pessoas · ${project.families.length} famílias</span></div>
  <div id="audit-results" aria-live="polite" aria-busy="false">${report?renderAuditResults(report):'<p class="empty-state">Execute a auditoria para gerar o relatório deste projeto.</p>'}</div>
 </section>`;
}
export function renderAuditResults(report:AuditReport,filter:AuditSeverity|"all"="all"):string{
 const issues=filter==="all"?report.issues:report.issues.filter(i=>i.severity===filter);
 const label=(s:AuditSeverity)=>s==="critical"?"Crítica":s==="warning"?"Atenção":"Informativa";
 const rows=issues.map(i=>{
  const p=i.entityType==="person"&&i.entityId?`<button class="audit-open" data-audit-open-person="${esc(i.entityId)}">Abrir pessoa</button>`:"";
  const f=i.entityType==="family"&&i.entityId?`<button class="audit-open" data-audit-open-family="${esc(i.entityId)}">Abrir família</button>`:"";
  return `<article class="audit-issue audit-${i.severity}"><div class="audit-issue-head"><span class="audit-severity">${label(i.severity)}</span><strong>${esc(i.title)}</strong></div><p>${esc(i.description)}</p><div class="audit-issue-meta"><code>${esc(i.code)}</code>${p}${f}</div></article>`;
 }).join("");
 return `<div class="audit-summary" aria-label="Resumo da auditoria">
  <div><strong>${report.counts.critical}</strong><span>Críticas</span></div><div><strong>${report.counts.warning}</strong><span>Atenção</span></div><div><strong>${report.counts.info}</strong><span>Informativas</span></div></div>
  <dl class="details-list audit-metrics"><div><dt>Pessoas examinadas</dt><dd>${report.peopleChecked}</dd></div><div><dt>Famílias examinadas</dt><dd>${report.familiesChecked}</dd></div><div><dt>Relações examinadas</dt><dd>${report.relationshipsChecked}</dd></div><div><dt>Datas interpretadas / examinadas</dt><dd>${report.datesChecked-report.datesNotInterpreted} / ${report.datesChecked}</dd></div><div><dt>Datas não interpretadas</dt><dd>${report.datesNotInterpreted}</dd></div><div><dt>Tempo de execução</dt><dd>${report.elapsedMs} ms</dd></div></dl>
  <div class="audit-filters" role="group" aria-label="Filtrar alertas por gravidade">
   <button class="button ${filter==="all"?"button-primary":"button-secondary"}" data-audit-filter="all" aria-pressed="${filter==="all"}">Todos (${report.issues.length})</button>
   <button class="button ${filter==="critical"?"button-primary":"button-secondary"}" data-audit-filter="critical" aria-pressed="${filter==="critical"}">Críticos (${report.counts.critical})</button>
   <button class="button ${filter==="warning"?"button-primary":"button-secondary"}" data-audit-filter="warning" aria-pressed="${filter==="warning"}">Atenção (${report.counts.warning})</button>
   <button class="button ${filter==="info"?"button-primary":"button-secondary"}" data-audit-filter="info" aria-pressed="${filter==="info"}">Informativos (${report.counts.info})</button>
  </div><p class="muted" role="status">${issues.length} alerta(s) exibido(s). A lista não corrige registros.</p><div class="audit-issues">${rows||'<p class="empty-state">Nenhum alerta nesta categoria.</p>'}</div>
  <div class="notice notice-warning"><strong>Limitações</strong><p>Datas livres são interpretadas apenas em formatos reconhecidos (ano, data ISO, GEDCOM em inglês e intervalos comuns). Datas não reconhecidas são contabilizadas, mas não comparadas.</p><p>Duplicatas são candidatas com nome normalizado e nascimento coincidente. Homônimos e datas imprecisas podem gerar falsos positivos; duplicatas reais podem não ser detectadas.</p><p>A auditoria não confirma a verdade histórica de documentos, identidades, parentescos ou localidades. A ausência de citação é uma lacuna do cadastro, não prova que o fato seja falso.</p></div>`;
}
