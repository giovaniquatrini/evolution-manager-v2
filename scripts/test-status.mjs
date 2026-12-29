/**
 * Teste da escolha do estado de entrega (bestStatus / summarizeMessage / mergeChats).
 *   node scripts/test-status.mjs
 * Compila src/lib/queries/chat/format.ts com o esbuild que já vem com o vite. Dados fictícios.
 */
import assert from "node:assert/strict";
import { build } from "esbuild";

const out = await build({ entryPoints: ["src/lib/queries/chat/format.ts"], bundle: true, format: "esm", platform: "node", write: false, logLevel: "silent" });
const { bestStatus, summarizeMessage, mergeChats } = await import("data:text/javascript;base64," + Buffer.from(out.outputFiles[0].text).toString("base64"));

const u = (...s) => s.map((status) => ({ status }));
const cases = [
  [u("DELIVERY_ACK", "READ", "DELIVERY_ACK"), undefined, "READ"], // ordem trocada (caso real)
  [u("SERVER_ACK", "DELIVERY_ACK"), undefined, "DELIVERY_ACK"],
  [u("READ", "PLAYED", "DELIVERY_ACK"), undefined, "PLAYED"],
  [u("PENDING", "SERVER_ACK"), undefined, "SERVER_ACK"],
  [u("ERROR"), undefined, "ERROR"],
  [u("PENDING", "ERROR"), undefined, "ERROR"],
  [u("ERROR", "DELIVERY_ACK"), undefined, "DELIVERY_ACK"], // chegou: o erro ficou para trás
  [[], "PENDING", "PENDING"], // sem update: vale o do registro (WebSocket)
  [undefined, undefined, null],
  [[], null, null],
];
for (const [ups, fb, want] of cases) assert.equal(bestStatus(ups, fb), want, JSON.stringify({ ups, fb }));

const rec = (id, extra) => ({ key: { id, remoteJid: "5500000000001@s.whatsapp.net", fromMe: true }, messageTimestamp: 1767000000, message: { conversation: "oi" }, ...extra });
// findMessages: status indefinido, MessageUpdate com o real fora de ordem
assert.equal(summarizeMessage(rec("A", { MessageUpdate: u("DELIVERY_ACK", "READ", "DELIVERY_ACK") })).status, "READ");
assert.equal(summarizeMessage(rec("B", {})).status, null);
// findChats: PENDING sempre, sem MessageUpdate -> a lista não afirma nada
const [conv] = mergeChats([{ remoteJid: "5500000000001@s.whatsapp.net", pushName: "Fulano", lastMessage: rec("C", { status: "PENDING" }) }]);
assert.equal(conv.last.status, null);
assert.equal(conv.last.id, "C");
const [conv2] = mergeChats([{ remoteJid: "5500000000002@s.whatsapp.net", lastMessage: rec("D", { status: "PENDING", MessageUpdate: u("READ", "DELIVERY_ACK") }) }]);
assert.equal(conv2.last.status, "READ");
console.log(`ok: ${cases.length + 5} verificações`);
