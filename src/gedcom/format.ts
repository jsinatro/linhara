import type { Project } from "../model.ts";

export interface Report {
  version: string;
  encoding: string;
  warnings: string[];
  errors: string[];
  summary: string;
}

export function summary(p: Project): string {
  const children = p.families.reduce((n, f) => n + f.children.length, 0);
  const events = [...p.people, ...p.families].reduce((n, item) => n + (item.events?.length ?? 0), 0);
  const count = (n: number, one: string, many = one + "s") => n + " " + (n === 1 ? one : many);
  return [count(p.people.length, "pessoa"), count(p.families.length, "família"),
    count(children, "filiação", "filiações"), count(events, "evento adicional", "eventos adicionais"),
    count(p.sources?.length ?? 0, "fonte"), count(p.citations?.length ?? 0, "citação", "citações")].join(" · ");
}

export const personal = new Map(Object.entries({
  BAPM: "Batismo", CHR: "Batismo cristão", BURI: "Sepultamento", CREM: "Cremação",
  ADOP: "Adoção", RESI: "Residência", EMIG: "Emigração", IMMI: "Imigração", CENS: "Censo",
}));
export const unions = new Map(Object.entries({
  MARR: "Casamento", DIV: "Divórcio", ENGA: "Noivado", ANUL: "Anulação", MARB: "Proclamas",
}));

export interface Row {
  tag: string;
  value: string;
  id: string;
  line: number;
  children: Row[];
  used: boolean;
}

export function decode(bytes: Uint8Array, report: Report): string {
  const bom = bytes[0] === 255 && bytes[1] === 254 ? "utf-16le" :
    bytes[0] === 254 && bytes[1] === 255 ? "utf-16be" :
    bytes[0] === 239 && bytes[1] === 187 && bytes[2] === 191 ? "utf-8" : "";
  const charset = bom || "utf-8";
  // Leia só as declarações ASCII antes da decodificação estrita do arquivo.
  const header = new TextDecoder(charset).decode(bytes.subarray(0, 65536)).split(/[\r\n]+0 /)[0];
  report.encoding = /^1 CHAR +([^\s]+)/im.exec(header)?.[1].toUpperCase() ?? "ausente";
  report.version = /^1 GEDC *[\r\n]+2 VERS +([^\s]+)/im.exec(header)?.[1] ?? "ausente";
  if (report.version !== "5.5.1") report.errors.push("Somente GEDCOM 5.5.1 é aceito. Converta uma cópia do original.");
  if (bom.startsWith("utf-16")) {
    if (report.encoding !== "UNICODE") report.errors.push("BOM UTF-16 incompatível com CHAR.");
    report.encoding += " (" + bom.toUpperCase() + ")";
  } else if (report.encoding === "ASCII") {
    if (bytes.some(byte => byte > 127)) report.errors.push("Há bytes fora de ASCII.");
  } else if (report.encoding !== "UTF-8") {
    report.errors.push("Codificação ausente ou não suportada. Use UTF-8, ASCII ou UNICODE com BOM UTF-16.");
  }
  if (report.errors.length) return "";
  try {
    const text = new TextDecoder(charset, { fatal: true }).decode(bytes);
    if (!text.includes("\0")) return text;
  } catch { /* Não substituir bytes inválidos por caracteres de reposição. */ }
  throw new Error("Bytes inválidos para a codificação declarada.");
}

export function parseRows(text: string, report: Report) {
  const roots: Row[] = [], stack: Row[] = [], rows: Row[] = [];
  const ids = new Map<string, Row>();
  const lines = text.split(/\r\n|\r|\n/);
  for (const [i, raw] of lines.entries()) {
    if (!raw.trim()) continue;
    const match = /^(\d{1,2}) +(?:(@[^@\s]+@) +)?([a-zA-Z0-9_]+)(?: (.*))?$/u.exec(raw);
    if (!match || +match[1] > stack.length) throw new Error(`Linha ${i+1}: sintaxe ou nível inválido.`);
    const level = +match[1];
    const row: Row = { tag: match[3].toUpperCase(), value: match[4] ?? "", id: match[2] ?? "",
      line: i + 1, children: [], used: false };
    if (row.id) {
      if (level || ids.has(row.id)) throw new Error(`Linha ${row.line}: identificador duplicado ou fora do nível zero.`);
      ids.set(row.id, row);
    }
    if (level === 0 && ["INDI", "FAM", "SOUR", "NOTE", "SUBM"].includes(row.tag) && !row.id) {
      throw new Error(`Linha ${row.line}: registro sem identificador.`);
    }
    (level ? stack[level-1].children : roots).push(row);
    stack.length = level;
    stack.push(row);
    rows.push(row);
  }
  if (roots[0]?.tag !== "HEAD" || roots.at(-1)?.tag !== "TRLR" ||
      roots.slice(1,-1).some(r => r.tag === "HEAD" || r.tag === "TRLR")) {
    throw new Error("Cabeçalho HEAD ou encerramento TRLR ausente, repetido ou fora de ordem.");
  }
  const expected = new Map(Object.entries({ HUSB:"INDI", WIFE:"INDI", CHIL:"INDI", FAMC:"FAM", FAMS:"FAM",
    SOUR:"SOUR", NOTE:"NOTE", SUBM:"SUBM", _LCHILD:"INDI", _LPART:"INDI", _LPARENT:"INDI" }));
  for (const row of rows) {
    const tag = expected.get(row.tag);
    if (/^@[^@\s]+@$/.test(row.value)) {
      const target = ids.get(row.value);
      if (!target || (tag && target.tag !== tag)) report.errors.push(`Linha ${row.line}: referência ${row.tag} inválida (${row.value}).`);
    } else if ((tag && !["SOUR","NOTE","SUBM"].includes(row.tag)) ||
        (row.tag !== "CONC" && row.value.startsWith("@") && !row.value.startsWith("@@") && !row.value.startsWith("@#"))) {
      report.errors.push(`Linha ${row.line}: ponteiro ${row.tag} malformado.`);
    }
  }
  return { roots, rows, ids };
}
