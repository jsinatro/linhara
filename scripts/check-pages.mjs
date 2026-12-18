import assert from "node:assert/strict";
import { readFile } from "node:fs/promises";

const live = process.argv.includes("--live");
const base = new URL("https://jsinatro.github.io/linhara/");

async function read(path) {
  if (!live) return readFile("dist/" + (path || "index.html"), "utf8");
  const url = new URL(path, base);
  url.searchParams.set("check", process.env.GITHUB_SHA || Date.now().toString());
  const response = await fetch(url, { redirect: "error", signal: AbortSignal.timeout(15000) });
  assert.equal(response.status, 200, url.href);
  const mime = path.endsWith(".js") ? /javascript/ : path.endsWith(".css") ? /text\/css/ : /text\/html/;
  assert.match(response.headers.get("content-type") || "", mime);
  return response.text();
}

const html = await read("");
assert.doesNotMatch(html, /\/src\/main\.ts/, "Pages entregou o HTML de desenvolvimento. Confira Settings → Pages → Source → GitHub Actions.");
for (const ext of ["js", "css"]) {
  const asset = [...html.matchAll(/(?:src|href)="(\/linhara\/assets\/[\w.-]+)"/g)]
    .map(match => match[1]).find(path => path.endsWith("." + ext));
  assert.ok(asset, "Recurso compilado ausente: " + ext);
  const content = await read(asset.slice(base.pathname.length));
  assert.ok(content.trim() && !/^\s*</.test(content), asset);
  console.log("OK", asset);
}
