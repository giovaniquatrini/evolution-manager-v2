/**
 * Prints da tela de chat contra a Evolution real, sem servidor local.
 *
 * Abre o build (dist/) num Chrome headless que serve os próprios arquivos pela
 * interceptação do DevTools (Fetch.requestPaused): não há vite nem servidor
 * rodando junto com o navegador (teto de memória). As chamadas à API vão direto à
 * Evolution, como no Manager de verdade, e o login é feito pelo formulário do Manager.
 *
 *   node scripts/prints.mjs <arquivo .env com EVOLUTION_API_URL e EVOLUTION_API_KEY> <instância>
 *
 * Saída: prints/raw/*.png (cru, fora do git) e prints/*.png (nomes, números, fotos,
 * textos e mídia borrados). Nenhuma chave é impressa.
 */
import { spawn } from "node:child_process";
import { existsSync, mkdirSync, mkdtempSync, readFileSync, rmSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { extname, join, resolve } from "node:path";

const [envFile, instanceName] = process.argv.slice(2);
if (!envFile || !instanceName) throw new Error("uso: node scripts/prints.mjs <.env> <instância>");
const env = Object.fromEntries(
  readFileSync(envFile, "utf8")
    .split(/\r?\n/)
    .filter((l) => l.includes("="))
    .map((l) => [l.slice(0, l.indexOf("=")), l.slice(l.indexOf("=") + 1).trim()]),
);
const API = env.EVOLUTION_API_URL.replace(/\/$/, "");
const KEY = env.EVOLUTION_API_KEY;
const DIST = resolve("dist");
const ORIGIN = "http://manager.local";
const CHROME = ["C:/Program Files/Google/Chrome/Application/chrome.exe", "C:/Program Files (x86)/Microsoft/Edge/Application/msedge.exe"].find(existsSync);
const PORT = 9333;
const sleep = (ms) => new Promise((r) => setTimeout(r, ms));

const H = { apikey: KEY, "Content-Type": "application/json" };
const instances = await (await fetch(`${API}/instance/fetchInstances`, { headers: H })).json();
const inst = instances.find((i) => i.name === instanceName);
if (!inst) throw new Error("instância não encontrada");

const MIME = { ".js": "text/javascript", ".css": "text/css", ".html": "text/html", ".png": "image/png", ".svg": "image/svg+xml", ".jpg": "image/jpeg", ".ico": "image/x-icon" };

const profile = mkdtempSync(join(tmpdir(), "nosso-manager-prints-"));
const chrome = spawn(CHROME, ["--headless=new", `--remote-debugging-port=${PORT}`, `--user-data-dir=${profile}`, "--window-size=1440,900", "--no-first-run", "--no-default-browser-check", "--disable-extensions", "--hide-scrollbars", "about:blank"], { stdio: "ignore" });

let ws;
let seq = 0;
const pending = new Map();
const handlers = [];
const send = (method, params = {}) =>
  new Promise((res, rej) => {
    const id = ++seq;
    pending.set(id, { res, rej });
    ws.send(JSON.stringify({ id, method, params }));
  });
const errors = [];

try {
  let target;
  for (let i = 0; i < 40 && !target; i += 1) {
    await sleep(250);
    try {
      target = (await (await fetch(`http://127.0.0.1:${PORT}/json/list`)).json()).find((t) => t.type === "page");
    } catch {
      /* ainda subindo */
    }
  }
  ws = new WebSocket(target.webSocketDebuggerUrl);
  await new Promise((r) => ws.addEventListener("open", r, { once: true }));
  ws.addEventListener("message", (ev) => {
    const msg = JSON.parse(ev.data);
    if (msg.id && pending.has(msg.id)) {
      const p = pending.get(msg.id);
      pending.delete(msg.id);
      if (msg.error) p.rej(new Error(msg.error.message));
      else p.res(msg.result);
      return;
    }
    for (const h of handlers) h(msg);
  });

  // Serve o dist/ pela interceptação: /assets/* do disco, o resto é o index.html (SPA).
  handlers.push(async (msg) => {
    if (msg.method !== "Fetch.requestPaused") return;
    const url = new URL(msg.params.request.url);
    let file = join(DIST, decodeURIComponent(url.pathname));
    if (!url.pathname.startsWith("/assets/") || !existsSync(file)) file = join(DIST, "index.html");
    const body = readFileSync(file).toString("base64");
    await send("Fetch.fulfillRequest", {
      requestId: msg.params.requestId,
      responseCode: 200,
      responseHeaders: [{ name: "Content-Type", value: MIME[extname(file)] ?? "application/octet-stream" }],
      body,
    }).catch(() => {});
  });
  handlers.push((msg) => {
    if (msg.method === "Runtime.exceptionThrown") errors.push(msg.params.exceptionDetails?.exception?.description?.split("\n")[0] ?? "exceção");
    if (msg.method === "Runtime.consoleAPICalled" && msg.params.type === "error") errors.push(String(msg.params.args?.[0]?.value ?? msg.params.args?.[0]?.description ?? "console.error").split("\n")[0]);
  });

  await send("Fetch.enable", { patterns: [{ urlPattern: `${ORIGIN}/*` }] });
  await send("Runtime.enable");
  await send("Page.enable");
  await send("Emulation.setDeviceMetricsOverride", { width: 1440, height: 900, deviceScaleFactor: 1, mobile: false });

  const evaluate = async (expression) => (await send("Runtime.evaluate", { expression, awaitPromise: true, returnByValue: true })).result?.value;
  const go = async (path) => {
    await send("Page.navigate", { url: ORIGIN + path });
    await sleep(1500);
  };
  const waitFor = async (expr, ms = 30000) => {
    const t0 = Date.now();
    while (Date.now() - t0 < ms) {
      if (await evaluate(expr)) return true;
      await sleep(500);
    }
    return false;
  };
  mkdirSync("prints/raw", { recursive: true });
  const BLUR = `
    .chat-name, .chat-text, .chat-avatar, .chat-media, header span img,
    [data-blur] { filter: blur(6px) !important; }
    .chat-media img, .chat-media [style*="background-image"] { filter: blur(18px) !important; }
    .chat-media audio, .chat-media video { filter: blur(3px) !important; }`;
  const shot = async (name) => {
    const raw = await send("Page.captureScreenshot", { format: "png" });
    writeFileSync(`prints/raw/${name}.png`, Buffer.from(raw.data, "base64"));
    await evaluate(`(() => { const s = document.createElement('style'); s.id = '__blur'; s.textContent = ${JSON.stringify(BLUR)};
      document.head.appendChild(s);
      // nome e status da instância no topo da lista e no cabeçalho
      document.querySelectorAll('.truncate.text-sm.font-semibold').forEach(e => e.setAttribute('data-blur', ''));
      return true; })()`);
    await sleep(300);
    const blurred = await send("Page.captureScreenshot", { format: "png" });
    writeFileSync(`prints/${name}.png`, Buffer.from(blurred.data, "base64"));
    await evaluate(`(() => { document.getElementById('__blur')?.remove(); document.querySelectorAll('[data-blur]').forEach(e => e.removeAttribute('data-blur')); return true; })()`);
    console.log("print", name);
  };

  // 1) Login pelo formulário do Manager.
  await go("/manager/login");
  await waitFor(`!!document.querySelector('input[name="serverUrl"]')`);
  await shot("01-login");
  const fill = async (sel, value) => {
    await evaluate(`(() => { const e = document.querySelector('${sel}'); e.focus(); e.select?.(); return true; })()`);
    await send("Input.insertText", { text: value });
  };
  await fill('input[name="serverUrl"]', API);
  await fill('input[name="apiKey"]', KEY);
  await evaluate(`(() => { document.querySelector('form button[type="submit"]').click(); return true; })()`);
  const logged = await waitFor(`location.pathname === '/manager/' || location.pathname === '/manager'`, 20000);
  console.log("login pelo formulário:", logged ? "ok" : "falhou");

  // 2) Lista de conversas da instância.
  await go(`/manager/instance/${inst.id}/chat`);
  const listed = await waitFor(`document.querySelectorAll('.chat-item').length > 0`, 45000);
  await sleep(2500);
  const listInfo = await evaluate(`(() => ({ itens: document.querySelectorAll('.chat-item').length, filtros: [...document.querySelectorAll('button.rounded-full.border')].map(b => b.textContent), instancias: document.querySelectorAll('button[aria-label] .chat-avatar').length }))()`);
  console.log("lista:", listed ? "ok" : "falhou", JSON.stringify(listInfo));
  await shot("02-lista");

  // 3) Conversa com mídia: a primeira das 15 mais recentes com imagem ou áudio baixados.
  let opened = false;
  for (let i = 0; i < 15 && !opened; i += 1) {
    await evaluate(`(() => { document.querySelectorAll('.chat-item')[${i}]?.click(); return true; })()`);
    await waitFor(`document.querySelectorAll('[id^="msg-"]').length > 0`, 20000);
    // mídia baixa da CDN do WhatsApp quando o balão aparece
    opened = await waitFor(`(() => { const m = document.querySelectorAll('.chat-media img[src^="data:"], .chat-media audio'); if (!m.length) return false; m[m.length - 1].scrollIntoView({ block: 'center' }); return true; })()`, 6000);
  }
  await sleep(4000);
  const convInfo = await evaluate(`(() => ({ balões: document.querySelectorAll('[id^="msg-"]').length, mídia: document.querySelectorAll('.chat-media').length, imagens: document.querySelectorAll('.chat-media img').length, áudios: document.querySelectorAll('.chat-media audio').length, indisponíveis: [...document.querySelectorAll('.chat-media')].filter(e => /indisponível/.test(e.textContent)).length, separadores: document.querySelectorAll('.sticky.top-0 span').length, botãoAnteriores: [...document.querySelectorAll('button')].some(b => /anteriores/.test(b.textContent)) }))()`);
  console.log("conversa:", JSON.stringify(convInfo));
  await shot("03-conversa");

  // 4) Paginação para trás: duas vezes, conta ids repetidos.
  for (let k = 0; k < 2; k += 1) {
    const before = await evaluate(`document.querySelectorAll('[id^="msg-"]').length`);
    await evaluate(`(() => { [...document.querySelectorAll('button')].find(b => /anteriores/.test(b.textContent))?.click(); return true; })()`);
    await waitFor(`document.querySelectorAll('[id^="msg-"]').length > ${before}`, 20000);
    await sleep(800);
  }
  const pag = await evaluate(`(() => { const ids = [...document.querySelectorAll('[id^="msg-"]')].map(e => e.id); return { balões: ids.length, repetidos: ids.length - new Set(ids).size }; })()`);
  console.log("paginação:", JSON.stringify(pag));

  // 5) Filtro Grupos + busca.
  await evaluate(`(() => { [...document.querySelectorAll('button.rounded-full.border')].find(b => /^Grupos/.test(b.textContent))?.click(); return true; })()`);
  await sleep(800);
  const grupos = await evaluate(`document.querySelectorAll('.chat-item').length`);
  await evaluate(`(() => { document.querySelectorAll('.chat-item')[0]?.click(); return true; })()`);
  await waitFor(`document.querySelectorAll('[id^="msg-"]').length > 0`, 20000);
  await sleep(4000);
  console.log("filtro Grupos:", grupos, "conversas");
  await shot("04-grupo");

  await evaluate(`(() => { [...document.querySelectorAll('button.rounded-full.border')].find(b => /^Não lidas/.test(b.textContent))?.click(); return true; })()`);
  await sleep(800);
  console.log("filtro Não lidas:", await evaluate(`document.querySelectorAll('.chat-item').length`), "conversas");
  await evaluate(`(() => { [...document.querySelectorAll('button.rounded-full.border')].find(b => /^Todas/.test(b.textContent))?.click(); return true; })()`);
  await evaluate(`(() => { document.querySelector('input[placeholder^="Buscar"]').focus(); return true; })()`);
  await send("Input.insertText", { text: "55" });
  await sleep(800);
  console.log("busca por número (55):", await evaluate(`document.querySelectorAll('.chat-item').length`), "conversas");

  // 6) Troca rápida de instância: clica na próxima da barra.
  const t0 = Date.now();
  await evaluate(`(() => { const b = [...document.querySelectorAll('button[aria-label]')].find(b => b.getAttribute('aria-label') !== ${JSON.stringify(instanceName)}); b?.click(); return b?.getAttribute('aria-label') ? true : false; })()`);
  const switched = await waitFor(`location.pathname.endsWith('/chat') && document.querySelectorAll('.chat-item').length > 0`, 45000);
  console.log("troca de instância:", switched ? `ok em ${Date.now() - t0} ms` : "falhou");
  await sleep(1500);
  await shot("05-outra-instancia");

  console.log("erros no console:", errors.length ? [...new Set(errors)].slice(0, 8) : 0);
} finally {
  try {
    ws?.close();
  } catch {
    /* fechado */
  }
  chrome.kill();
  await sleep(1500);
  rmSync(profile, { recursive: true, force: true });
}
