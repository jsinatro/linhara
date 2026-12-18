import { esc } from "../html.ts";
import type { Project } from "../model.ts";
import type { Report } from "./format.ts";
import { exportGedcom } from "./export.ts";
import { importGedcom } from "./import.ts";

export function gedcomPanel(hasProject: boolean): string {
  return `<section class="ged-panel"><hr class="divider"><h3>GEDCOM 5.5.1</h3>
    <p class="muted">Intercâmbio parcial de pessoas, famílias, eventos, notas e fontes. Leia o relatório antes de continuar. Guarde o original e o backup JSON.</p>
    <div class="backup-actions"><label class="button button-secondary file-button">Importar GEDCOM<input id="ged-file" type="file" accept=".ged,.gedcom"></label>
    ${hasProject ? '<button class="button button-secondary" data-ged-export>Exportar GEDCOM</button>' : ""}</div>
    <div id="ged-report" tabindex="-1" aria-live="polite"></div></section>`;
}

function download(name: string, text: string) {
  const link = document.createElement("a");
  link.href = URL.createObjectURL(new Blob([text], { type: "text/plain;charset=utf-8" }));
  link.download = name;
  link.click();
  window.setTimeout(() => URL.revokeObjectURL(link.href), 30000);
}

export function describe(operation: string, report: Report) {
  return [`Linhara · ${operation} GEDCOM`, `Versão ${report.version} · ${report.encoding}`, report.summary,
    `Erros (${report.errors.length})`, ...report.errors, `Avisos (${report.warnings.length})`, ...report.warnings,
    "Subconjunto 5.5.1. Mantenha o original e o backup JSON."].join("\n");
}

function show(box: HTMLElement, operation: string, report: Report, action: string, run: () => void) {
  const text = describe(operation, report);
  box.innerHTML = `<h4>${operation} · ${report.errors.length ? "Operação bloqueada" : "Prévia"}</h4>
    <p>${esc(report.summary)}</p><p>Erros (${report.errors.length}) · Avisos (${report.warnings.length})</p>
    <pre tabindex="0">${esc(text)}</pre><div class="backup-actions">
    <button class="button button-secondary" data-report>Baixar relatório</button>
    ${report.errors.length ? "" : `<button class="button button-primary" data-apply>${action}</button>`}
    <button class="button button-secondary" data-close>Fechar</button></div>`;
  box.querySelector("[data-report]")!.addEventListener("click", () => download("linhara-relatorio.txt", text));
  box.querySelector("[data-apply]")?.addEventListener("click", run);
  box.querySelector("[data-close]")!.addEventListener("click", () => box.replaceChildren());
  box.focus();
}

export function previewExport(project: Project) {
  const { report, text } = exportGedcom(project);
  show(document.getElementById("ged-report")!, "Exportação", report, "Baixar GEDCOM", () => {
    if (text) download("linhara.ged", text);
  });
}

export async function previewImport(file: File, current: Project | undefined, apply: (next: Project) => void) {
  const box = document.getElementById("ged-report")!;
  const busy = document.createElement("p");
  busy.textContent = "Lendo arquivo local…";
  box.replaceChildren(busy);
  try {
    const data = await file.arrayBuffer();
    if (!busy.isConnected) return;
    const { project, report } = importGedcom(new Uint8Array(data), file.name.replace(/\.ged(com)?$/i, ""));
    show(box, "Importação", report, current ? "Substituir projeto" : "Criar projeto", () => {
      const message = current ? "O projeto atual será substituído, sem mesclagem. Salve um backup JSON antes de continuar." : "Criar projeto a partir do GEDCOM?";
      if (project && window.confirm(`${message}\n${report.summary}\nAvisos (${report.warnings.length}). Dados fora do subconjunto não serão incorporados. Confirmar?`)) apply(project);
    });
  } catch {
    busy.textContent = "Não foi possível ler o arquivo. O projeto permanece intacto.";
  }
}
