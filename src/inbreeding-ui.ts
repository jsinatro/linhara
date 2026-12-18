import { esc } from "./html.ts";
import { personName, type Project } from "./model.ts";
import type { InbreedingResult } from "./inbreeding.ts";

export function renderInbreeding(project: Project): string {
  const people = [...project.people].sort((a, b) => personName(a).localeCompare(personName(b), "pt-BR"));
  const options = people.map(person => \`<option value="\${esc(person.id)}">\${esc(personName(person))} · \${esc(person.id)}</option>\`).join("");
  return \`<section class="panel narrow-panel">
    <div class="section-heading"><div><p class="eyebrow">ANÁLISE MATEMÁTICA DE PARENTESCO</p><h3>Endogamia genealógica</h3>
      <p class="muted">Estima o coeficiente de endogamia de uma pessoa a partir dos dois genitores biológicos registrados.</p></div></div>
    \${people.length ? \`<form id="inbreeding-form" class="form-grid">
      <label class="field field-wide"><span>Pessoa analisada</span><select name="rootId" required>\${options}</select></label>
      <label class="field"><span>Profundidade máxima</span><select name="maxDepth"><option>3</option><option>5</option><option value="8" selected>8</option><option>10</option><option>12</option></select></label>
      <div class="form-actions field-wide"><button class="button button-primary" type="submit">Calcular coeficiente</button></div>
    </form>\` : '<p class="empty-state">Cadastre pessoas e filiações biológicas para iniciar a análise.</p>'}
    <div id="inbreeding-results" aria-live="polite"></div>
  </section>\`;
}

export function renderInbreedingResults(result: InbreedingResult): string {
  const labels: Record<string, string> = {
    "two-biological-parents-required": "Não há exatamente dois genitores biológicos identificados para a pessoa analisada.",
    "ambiguous-root-parentage": "Há mais de dois possíveis genitores biológicos para a pessoa analisada.",
    "ambiguous-ancestral-parentage": "Um ancestral possui mais de dois possíveis genitores biológicos; o pedigree não define um par único.",
    "depth-limit": "A profundidade escolhida não alcança todos os ancestrais necessários.",
    "people-limit": "O limite de pessoas analisadas foi atingido.",
    "time-limit": "O tempo máximo foi atingido.",
    "ancestry-cycle": "Foi detectado um ciclo no grafo ancestral.",
    "ancestral-order-error": "Não foi possível ordenar os vínculos ancestrais sem ambiguidade.",
    "cancelled": "O cálculo foi cancelado.",
    "founders-unrelated-assumption": "Fundadores sem ascendência registrada são presumidos não aparentados e não endogâmicos. O resultado depende dessa hipótese.",
  };
  const coefficient = result.coefficient;
  const number = coefficient === null ? "Não calculável" : coefficient.toFixed(6);
  const percent = coefficient === null ? "" : \` · \${(coefficient * 100).toFixed(4)}%\`;
  const warning = result.reasons.map(reason => \`<li>\${esc(labels[reason] ?? reason)}</li>\`).join("");
  return \`<section class="inbreeding-result">
    <p><strong>\${esc(result.rootName)}</strong> · ID: <code>\${esc(result.rootId)}</code></p>
    <div class="inbreeding-value"><span>Coeficiente genealógico F</span><strong>\${number}\${percent}</strong></div>
    \${coefficient === null ? \`<div class="notice notice-warning"><strong>Dados insuficientes — sem estimativa</strong><ul>\${warning}</ul></div>\` : \`<div class="notice notice-warning"><strong>Estimativa condicional, não definitiva</strong><ul>\${warning}</ul></div>\`}
    <h4>Escopo e cobertura</h4>
    <dl class="details-list inbreeding-metrics">
      <div><dt>Ancestrais incluídos</dt><dd>\${result.ancestorsIncluded}</dd></div>
      <div><dt>Profundidade alcançada</dt><dd>\${result.maxDepthReached} gerações</dd></div>
      <div><dt>Vínculos biológicos únicos</dt><dd>\${result.biologicalParentLinks}</dd></div>
      <div><dt>Fundadores presumidos não aparentados</dt><dd>\${result.foundersAssumedUnrelated}</dd></div>
      <div><dt>Indivíduos com um genitor conhecido</dt><dd>\${result.missingBiologicalParentSlots}</dd></div>
      <div><dt>Vínculos adotivos/desconhecidos ignorados</dt><dd>\${result.nonBiologicalLinksIgnored}</dd></div>
    </dl>
    <p class="muted">Tempo de cálculo: \${result.elapsedMs} ms · Método: matriz de parentesco.</p>
    <div class="notice notice-info inbreeding-method">
      <strong>Interpretação e limites</strong>
      <p>F representa a probabilidade genealógica teórica de os dois alelos homólogos de um locus serem idênticos por descendência, sob as hipóteses do modelo. Não é teste, porcentagem medida nem previsão individual de DNA.</p>
      <p>Somente filiações marcadas como biológicas entram no cálculo. Adoção e filiação desconhecida são ignoradas como vínculos genéticos e contabilizadas como lacunas. Pais repetidos em famílias diferentes são deduplicados por ID.</p>
      <p>O método matricial incorpora ancestrais endogâmicos e múltiplos caminhos sem enumerar loops manualmente. Fundadores são presumidos mutuamente não aparentados e não endogâmicos; um único genitor conhecido recebe um segundo genitor fundador presumido não aparentado. Por isso qualquer número é condicional à qualidade e à completude do pedigree.</p>
      <p>O resultado não mede parentesco genético real, mutações, recombinação, ancestralidade populacional ou segmentos compartilhados. Relações biológicas não documentadas, adoção informal, paternidade/maternidade incorreta e genealogias incompletas podem alterar o valor.</p>
    </div>
  </section>\`;
}
