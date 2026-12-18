import { createProject, validateProject, type Project, type Family, type Person, type ChildRelationship } from "../model.ts";
import { ratings, type Target, type Citation, type Source } from "../evidence.ts";
import { decode, parseRows, personal, unions, summary, type Report, type Row } from "./format.ts";

export function importGedcom(bytes: Uint8Array, name = "Genealogia"): { report: Report; project?: Project } {
  const report: Report = { version: "", encoding: "", errors: [], warnings: [], summary: "" };
  try {
    const text = decode(bytes, report);
    if (report.errors.length) return { report };
    const tree = parseRows(text, report);
    if (report.errors.length) return { report };
    const project = convert(tree, name, report);
    report.errors.push(...validateProject(project));
    report.summary = summary(project);
    if (!report.errors.length) return { project, report };
  } catch (error) {
    report.errors.push(error instanceof Error ? error.message : "Falha na leitura.");
  }
  return { report };
}

function convert({ roots, rows, ids }: ReturnType<typeof parseRows>, name: string, report: Report): Project {
  const project = createProject(name);
  const sources: Source[] = [], citations: Citation[] = [];
  project.sources = sources;
  project.citations = citations;
  const warn = (r: Row, reason: string) => report.warnings.push(`Linha ${r.line} · ${r.tag}: ${reason}`);
  function use(r: Row) { r.used = true; return r; }
  function many(r: Row, tag: string) { return r.children.filter(x => x.tag === tag).map(use); }
  function first(r: Row, tag: string) {
    const node = r.children.find(x => x.tag === tag);
    return node && use(node);
  }
  function value(r?: Row): string {
    if (!r) return "";
    let text = r.value;
    for (const c of r.children) {
      if (c.tag === "CONC" || c.tag === "CONT") text += (c.tag === "CONT" ? "\n" : "") + use(c).value;
    }
    return text.replaceAll("@@", "@");
  }
  function notes(r: Row) {
    const list = many(r, "NOTE");
    if (list.length > 1) warn(r, "notas reunidas em um texto, separadas por quebra de linha.");
    return list.map(n => {
      const linked = ids.get(n.value);
      if (!linked) return value(n);
      warn(n, "nota compartilhada copiada como texto local.");
      return value(use(linked));
    }).join("\n");
  }
  const head = use(roots[0]);
  use(roots.at(-1)!);
  const ged = first(head, "GEDC");
  if (!ged || value(first(ged, "VERS")) !== "5.5.1" || many(head, "CHAR").length !== 1 ||
      head.children.filter(r => r.tag === "GEDC").length !== 1 || many(ged, "VERS").length !== 1) {
    throw new Error("Cabeçalho ambíguo ou inválido.");
  }
  const form = value(first(ged, "FORM"));
  if (form && form !== "LINEAGE-LINKED") throw new Error("FORM diferente de LINEAGE-LINKED.");
  if (!form) warn(ged, "FORM ausente. Leitura como LINEAGE-LINKED.");
  const producer = value(first(head, "SOUR"));
  if (producer !== "Linhara") warn(head, "metadados do gerador e do remetente não são incorporados ao projeto.");
  const submitter = first(head, "SUBM");
  if (!submitter) warn(head, "SUBM ausente.");
  else if (ids.get(submitter.value)?.tag !== "SUBM") throw new Error("SUBM inválido.");
  else if (producer === "Linhara" && ids.get(submitter.value)?.children.find(c => c.tag === "NAME")?.value === "Linhara") {
    first(use(ids.get(submitter.value)!), "NAME");
  }
  function cite(r: Row, target: Target) {
    for (const s of r.children.filter(c => c.tag === "SOUR" || c.tag === "_LNONE")) {
      use(s);
      let sourceId: string | null = null;
      if (s.tag === "SOUR") {
        sourceId = s.value;
        if (!ids.has(s.value)) {
          if (s.value.startsWith("@") && !s.value.startsWith("@@")) throw new Error(`Linha ${s.line}: ponteiro SOUR inválido.`);
          sourceId = crypto.randomUUID();
          sources.push({ id: sourceId, title: value(s), reference: "", notes: "" });
          warn(s, "descrição de fonte avulsa convertida em fonte reutilizável.");
        }
      }
      let link = target;
      if (target[0] === "family") {
        const child = first(s, "_LCHILD");
        const partner = first(s, "_LPART");
        if (child && partner) throw new Error(`Linha ${s.line}: dois destinos para uma citação.`);
        if (child || partner) link = [child ? "child" : "partner", target[1], (child ?? partner)!.value];
      }
      const raw = value(first(s, "_LRATING"));
      const rating = ratings.find(x => x === raw);
      if (raw && !rating) warn(s, "avaliação desconhecida ignorada.");
      citations.push({ id: crypto.randomUUID(), sourceId, target: link, rating: rating ?? (sourceId ? "Não avaliada" : "Sem fonte"),
        locator: value(first(s, "PAGE")), notes: notes(s) });
    }
  }
  function events(r: Row, p?: Person) {
    const tags = p ? personal : unions;
    const list = [];
    for (const e of r.children) {
      const vital = p && (e.tag === "BIRT" || e.tag === "DEAT");
      if (!vital && e.tag !== "EVEN" && !tags.has(e.tag)) continue;
      use(e);
      const date = value(first(e, "DATE")), place = value(first(e, "PLAC"));
      const memo = notes(e);
      if (e.value && e.value !== "Y" && e.tag !== "EVEN") warn(e, "valor na linha do evento não incorporado.");
      if (p && vital) {
        const key = e.tag === "BIRT" ? "birth" : "death";
        if (p[`${key}Recorded`] === undefined) {
          if (e.value && e.value !== "Y") throw new Error(`Linha ${e.line}: valor de ${e.tag} ambíguo. Revise o original.`);
          p[`${key}Recorded`] = e.value === "Y";
          if (!date && !place && !memo && !e.value && !e.children.length) warn(e, "evento vazio sem dados a incorporar.");
          p[`${key}Date`] = date;
          p[`${key}Place`] = place;
          p[`${key}Notes`] = memo;
          cite(e, [key, r.id]);
          continue;
        }
        warn(e, "ocorrência adicional importada como evento genérico.");
      }
      const title = tags.get(e.tag) ?? value(first(e, "TYPE"));
      const descriptor = e.tag === "EVEN" ? value(e) : "";
      if (descriptor && title && descriptor !== title) warn(e, "descritor diferente de TYPE preservado nas notas.");
      if (e.tag === "EVEN" && Array.from(tags.values()).includes(title || descriptor)) warn(e, "tipo genérico será exportado como evento específico.");
      const id = crypto.randomUUID();
      list.push({ id, date, place, title: title || descriptor || e.tag,
        notes: descriptor && title && descriptor !== title ? [descriptor, memo].filter(Boolean).join("\n") : memo });
      cite(e, [p ? "personEvent" : "familyEvent", r.id, id]);
    }
    return list;
  }
  const families = new Map<string, Family>();
  const reverse = new Set<string>();
  const key = (f: string, role: string, person: string) => JSON.stringify([f,role,person]);
  for (const r of roots) {
    if (r.tag === "SOUR") {
      use(r);
      const title = value(first(r, "TITL"));
      if (!title) warn(r, "sem TITL. Identificador usado como título.");
      sources.push({ id: r.id, title: title || r.id, reference: value(first(r, "PUBL")), notes: notes(r) });
    }
    if (r.tag !== "FAM") continue;
    use(r);
    const partners = r.children.filter(c => ["HUSB","WIFE","_LPARENT"].includes(c.tag)).map(c => use(c).value);
    if (["HUSB","WIFE"].some(tag => r.children.filter(c => c.tag === tag).length > 1)) {
      warn(r, "papel de parceiro repetido. Vínculos mantidos, papéis não preservados.");
    }
    const children = many(r, "CHIL").map(c => ({ personId: c.value, relationship: "unknown" as ChildRelationship }));
    const family = { id: r.id, partners, children, label: value(first(r, "_LLABEL")), events: events(r), notes: notes(r) };
    families.set(r.id, family);
    project.families.push(family);
    cite(r, ["family", r.id]);
  }
  for (const r of roots.filter(r => r.tag === "INDI")) {
    use(r);
    const [primary, ...others] = many(r, "NAME");
    const full = value(primary);
    const parts = /^(.*?)\/([^/]*)\/(.*)$/.exec(full);
    const given = primary && value(first(primary, "GIVN"));
    const surname = primary && value(first(primary, "SURN"));
    const givenNames = parts ? parts[1].trim() || given || "" : given && surname && full === given + " " + surname ? given : full.trim() || given || "";
    if (full && !parts && surname && givenNames === full) warn(primary, "NAME sem barras. Texto mantido como prenome e SURN como sobrenome.");
    const lastName = parts?.[2].trim() || surname || "";
    if (parts?.[3].trim() || (given && given !== givenNames) || (surname && surname !== lastName)) {
      warn(primary, "sufixo ou componentes divergentes. Nome original mantido entre os alternativos.");
      others.unshift(primary);
    }
    if (!givenNames) warn(r, "sem prenome. Preencha ao editar.");
    if (others.length) warn(r, "nomes alternativos mantidos como texto.");
    const sex = value(first(r, "SEX")).toUpperCase();
    if (sex && !["M","F","U"].includes(sex)) warn(r, "SEX não reconhecido. Sexo não informado.");
    const p: Person = { id: r.id, givenNames, surname: lastName, alternateNames: others.map(n => value(n)),
      birthDate: "", birthPlace: "", deathDate: "", deathPlace: "", notes: notes(r),
      sex: sex === "F" ? "female" : sex === "M" ? "male" : "unknown" };
    p.events = events(r, p);
    project.people.push(p);
    cite(r, ["person", r.id]);
    for (const link of r.children.filter(x => x.tag === "FAMC" || x.tag === "FAMS")) {
      use(link);
      const f = families.get(link.value)!;
      const k = key(f.id, link.tag, p.id);
      if (reverse.has(k)) throw new Error(`Linha ${link.line}: vínculo repetido.`);
      reverse.add(k);
      if (link.tag === "FAMS") {
        if (!f.partners.includes(p.id)) {
          warn(link, "parceiro sem vínculo recíproco. Adicionado à família.");
          f.partners.push(p.id);
        }
      } else {
        const pedigree = value(first(link, "PEDI")).toLowerCase();
        if (pedigree && !["birth","adopted"].includes(pedigree)) warn(link, "PEDI fora do subconjunto. Filiação desconhecida.");
        const relationship = pedigree === "birth" ? "biological" : pedigree === "adopted" ? "adoptive" : "unknown";
        const child = f.children.find(x => x.personId === r.id);
        if (child) child.relationship = relationship;
        else {
          warn(link, "filho sem CHIL recíproco. Adicionado à família.");
          f.children.push({ personId: p.id, relationship });
        }
      }
    }
  }
  const sexes = new Map(project.people.map(p => [p.id, p.sex]));
  for (const f of families.values()) {
    const row = ids.get(f.id)!;
    for (const c of row.children) {
      if ((c.tag === "HUSB" && sexes.get(c.value) !== "male") || (c.tag === "WIFE" && sexes.get(c.value) !== "female")) {
        warn(c, "papel incompatível com SEX ou sexo ausente. Preservado o vínculo de parceiro sem atribuir sexo. O papel original não é armazenado.");
      }
    }
    for (const id of f.partners) if (!reverse.has(key(f.id, "FAMS", id))) warn(row, "FAMS ausente. Vínculo mantido.");
    for (const c of f.children) if (!reverse.has(key(f.id, "FAMC", c.personId))) warn(row, "FAMC ausente. Filiação desconhecida.");
  }
  for (const r of rows) {
    if (!r.used) warn(r, "estrutura não incorporada (desconhecida, repetida ou fora do subconjunto).");
    else if (r.value && (["HEAD","TRLR","INDI","FAM","GEDC","_LNONE"].includes(r.tag) ||
      (r.id && ["SOUR","SUBM"].includes(r.tag)))) warn(r, "valor inesperado na linha não incorporado.");
  }
  if (!project.people.length && !families.size && !sources.length) report.errors.push("Nenhum registro compatível.");
  return project;
}
