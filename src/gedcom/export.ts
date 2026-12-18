import { validateProject, type Project, type LifeEvent } from "../model.ts";
import { type Citation, type Target } from "../evidence.ts";
import { personal, unions, summary, type Report } from "./format.ts";

export function exportGedcom(p: Project): { report: Report; text?: string } {
  const report: Report = { version: "5.5.1", encoding: "UTF-8", summary: summary(p),
    warnings: ["Identificadores de intercâmbio são gerados novamente. Nome e histórico do projeto ficam no backup JSON.",
      "Datas e lugares são textuais. A sintaxe de datas livres não é validada. Outros programas podem ignorar extensões _L."],
    errors: validateProject(p) };
  if (!p.people.length && !p.families.length && !p.sources?.length) report.errors.push("Projeto vazio.");
  if (report.errors.length) return { report };
  const lines: string[] = [];
  const extensions = new Set<string>();
  function line(prefix: string, text = "") {
    if (/[\r\n\0]/.test(text) || (prefix + " " + text).length > 253) {
      report.errors.push(`Linha de saída ${lines.length+1} (${prefix}): valor longo ou multilinha não suportado. Use o backup JSON.`);
    }
    lines.push(text ? prefix + " " + text : prefix);
  }
  function field(level: number, tag: string, text = "") {
    if (!text) return;
    if (text.includes("\0")) {
      report.errors.push(`Caractere nulo inválido em ${tag}.`);
      return;
    }
    if (tag.startsWith("_L")) extensions.add(tag);
    const escaped = text.replaceAll("@", "@@");
    if (!["NOTE","TITL","PUBL"].includes(tag)) return line(`${level} ${tag}`, escaped);
    if (escaped.includes("\r")) report.warnings.push(`${tag}: quebras de linha normalizadas.`);
    const parts = escaped.split(/\r\n|\r|\n/);
    parts.forEach((part, i) => {
      let prefix = i ? `${level+1} CONT` : `${level} ${tag}`;
      let chunk = "";
      for (const char of part.match(/@@|./gu) ?? []) {
        if (chunk.length + char.length > 220) {
          line(prefix, chunk);
          prefix = `${level+1} CONC`;
          chunk = "";
        }
        chunk += char;
      }
      line(prefix, chunk);
    });
  }
  const people = new Map(p.people.map((x,i) => [x.id, `@I${i+1}@`]));
  const families = new Map(p.families.map((x,i) => [x.id, `@F${i+1}@`]));
  const sources = new Map((p.sources ?? []).map((x,i) => [x.id, `@S${i+1}@`]));
  const byTarget = new Map<string, Citation[]>();
  for (const c of p.citations ?? []) {
    const key = JSON.stringify(c.target);
    const list = byTarget.get(key) ?? [];
    list.push(c);
    byTarget.set(key, list);
  }
  const citations = (t: Target) => byTarget.get(JSON.stringify(t)) ?? [];
  function cite(level: number, target: Target) {
    for (const c of citations(target)) {
      if (c.sourceId) line(`${level} SOUR`, sources.get(c.sourceId));
      else { line(`${level} _LNONE`); extensions.add("_LNONE"); }
      field(level+1, "PAGE", c.locator);
      field(level+1, "NOTE", c.notes);
      if (c.rating !== "Não avaliada" && c.rating !== "Sem fonte") field(level+1, "_LRATING", c.rating);
      if (target[0] === "child" || target[0] === "partner") {
        const tag = target[0] === "child" ? "_LCHILD" : "_LPART";
        extensions.add(tag);
        line(`${level+1} ${tag}`, people.get(target[2]));
      }
    }
  }
  function events(id: string, list: LifeEvent[] = [], family = false) {
    const tags = family ? unions : personal;
    for (const e of list) {
      const tag = Array.from(tags).find(([, title]) => title === e.title)?.[0];
      line("1 " + (tag ?? "EVEN"), tag && !e.date && !e.place && ["MARR","CHR"].includes(tag) ? "Y" : "");
      if (!tag) field(2, "TYPE", e.title);
      field(2, "DATE", e.date);
      field(2, "PLAC", e.place);
      field(2, "NOTE", e.notes);
      cite(2, [family ? "familyEvent" : "personEvent", id, e.id]);
    }
  }
  lines.push("0 HEAD", "1 SOUR Linhara", "1 SUBM @U1@", "1 GEDC", "2 VERS 5.5.1",
    "2 FORM LINEAGE-LINKED", "1 CHAR UTF-8", "0 @U1@ SUBM", "1 NAME Linhara");
  const links = new Map(p.people.map(person => [person.id, [] as string[]]));
  for (const f of p.families) {
    for (const id of f.partners) links.get(id)!.push("1 FAMS " + families.get(f.id));
    for (const child of f.children) {
      const list = links.get(child.personId)!;
      list.push("1 FAMC " + families.get(f.id));
      if (child.relationship !== "unknown") list.push("2 PEDI " + (child.relationship === "adoptive" ? "adopted" : "birth"));
    }
  }
  for (const person of p.people) {
    const ref = people.get(person.id)!;
    line(`0 ${ref} INDI`);
    if (person.givenNames.includes("/") || person.surname.includes("/")) {
      report.errors.push(ref + ": nome principal contém barra reservada. Revise os campos ou use JSON.");
    }
    const full = [person.givenNames, person.surname && `/${person.surname}/`].filter(Boolean).join(" ");
    if (!full && person.alternateNames?.length) report.errors.push(ref + ": falta nome principal antes das variantes.");
    field(1, "NAME", full);
    for (const alias of person.alternateNames ?? []) field(1, "NAME", alias);
    line("1 SEX", person.sex === "male" ? "M" : person.sex === "female" ? "F" : "U");
    for (const kind of ["birth","death"] as const) {
      const date = person[`${kind}Date`], place = person[`${kind}Place`], notes = person[`${kind}Notes`];
      const target: Target = [kind, person.id];
      if (!date && !place && !notes && !person[`${kind}Recorded`] && !citations(target).length) continue;
      line(kind === "birth" ? "1 BIRT" : "1 DEAT", !date && !place && person[`${kind}Recorded`] ? "Y" : "");
      field(2, "DATE", date);
      field(2, "PLAC", place);
      field(2, "NOTE", notes);
      cite(2, target);
    }
    events(person.id, person.events);
    for (const link of links.get(person.id)!) line(link);
    field(1, "NOTE", person.notes);
    cite(1, ["person", person.id]);
  }
  const sexes = new Map(p.people.map(x => [x.id, x.sex]));
  for (const f of p.families) {
    const ref = families.get(f.id)!;
    line(`0 ${ref} FAM`);
    field(1, "_LLABEL", f.label);
    events(f.id, f.events, true);
    const used = new Set<string>();
    for (const id of f.partners) {
      const sex = sexes.get(id);
      const role = sex === "male" ? "HUSB" : sex === "female" ? "WIFE" : "";
      if (!role || used.has(role)) {
        extensions.add("_LPARENT");
        report.warnings.push(`${ref}: parceiro ${people.get(id)} sem papel HUSB/WIFE inequívoco. Usa _LPARENT e FAMS.`);
        line("1 _LPARENT", people.get(id));
      } else {
        used.add(role);
        line("1 " + role, people.get(id));
      }
    }
    for (const c of f.children) line("1 CHIL", people.get(c.personId));
    field(1, "NOTE", f.notes);
    cite(1, ["family", f.id]);
    for (const id of f.partners) cite(1, ["partner", f.id, id]);
    for (const child of f.children) cite(1, ["child", f.id, child.personId]);
  }
  for (const s of p.sources ?? []) {
    line(`0 ${sources.get(s.id)} SOUR`);
    field(1, "TITL", s.title);
    field(1, "PUBL", s.reference);
    field(1, "NOTE", s.notes);
  }
  if (extensions.has("_LCHILD") || extensions.has("_LPART")) {
    report.warnings.push("Citações de parceiros e filhos são gravadas na família. Sem as extensões de destino, outros leitores podem exibi-las como citações da união.");
  }
  if (extensions.size) report.warnings.push("Extensões utilizadas: " + Array.from(extensions).join(", "));
  line("0 TRLR");
  return report.errors.length ? { report } : { report, text: lines.join("\r\n") + "\r\n" };
}
