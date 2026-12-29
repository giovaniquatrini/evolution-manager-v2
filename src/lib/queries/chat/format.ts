/* eslint-disable @typescript-eslint/no-explicit-any */
// Adicionado no fork giovaniquatrini/evolution-manager-v2 (branch nosso-manager). Ver NOSSO-MANAGER.md.
/**
 * Normalização das mensagens e conversas da Evolution 2.3.x para a tela de chat.
 *
 * - desembrulha envelopes (ephemeral, viewOnce, documentWithCaption...);
 * - gera um texto de uma linha para qualquer tipo (prévia da lista e citações);
 * - junta numa conversa só a mesma pessoa que aparece como @lid e como telefone
 *   (o findChats devolve uma linha por remoteJid).
 */

const WRAPPERS = ["ephemeralMessage", "viewOnceMessage", "viewOnceMessageV2", "viewOnceMessageV2Extension", "documentWithCaptionMessage", "deviceSentMessage"];

const MEDIA_KEYS = ["imageMessage", "videoMessage", "audioMessage", "documentMessage", "stickerMessage", "ptvMessage"] as const;

export type MessageKind = "text" | "image" | "video" | "audio" | "voice" | "document" | "sticker" | "location" | "contact" | "reaction" | "poll" | "deleted" | "system" | "edited" | "hidden" | "other";

export type ChatMedia = {
  mimetype: string | null;
  fileName: string | null;
  seconds: number | null;
  pages: number | null;
  size: number | null;
  width: number | null;
  height: number | null;
  thumb: string | null;
};

export type ChatMessage = {
  id: string;
  remoteJid: string;
  at: string;
  fromMe: boolean;
  author: string | null;
  authorKey: string | null;
  kind: MessageKind;
  text: string;
  status: string | null;
  media?: ChatMedia;
  reactionTo?: string | null;
  reactions?: string[];
  location?: { lat?: number; lng?: number; name: string | null };
  quoted?: { id: string | null; author: string | null; text: string };
  forwarded?: boolean;
};

export type ChatPreview = {
  /** key.id da última mensagem: liga a prévia ao estado real, se a conversa já foi carregada. */
  id: string | null;
  fromMe: boolean;
  author: string | null;
  kind: MessageKind;
  text: string;
  status: string | null;
};

export type Conversation = {
  /** Chave estável: o JID do grupo ou `phone:<dígitos>` para contatos. */
  id: string;
  /** Todos os registros (remoteJid) que formam a conversa: @lid e telefone. */
  jids: string[];
  /** O JID usado na URL e no envio: o de telefone, se houver. */
  primaryJid: string;
  type: "group" | "contact";
  name: string | null;
  phone: string | null;
  title: string;
  avatar: string | null;
  unread: number;
  lastAt: string | null;
  last: ChatPreview | null;
};

export function isGroupJid(jid?: string | null): boolean {
  return typeof jid === "string" && jid.endsWith("@g.us");
}

export function phoneFromJid(jid?: string | null): string | null {
  if (!jid || !jid.includes("@")) return null;
  if (!jid.endsWith("@s.whatsapp.net") && !jid.endsWith("@c.us")) return null;
  const digits = jid.split("@")[0].split(":")[0].replace(/\D/g, "");
  return digits || null;
}

function bestPhone(...candidates: (string | null | undefined)[]): string | null {
  for (const c of candidates) {
    const p = phoneFromJid(c);
    if (p) return p;
  }
  return null;
}

export function formatPhone(digits?: string | null): string | null {
  if (!digits) return null;
  const br = /^55(\d{2})(\d{4,5})(\d{4})$/.exec(digits);
  if (br) return `+55 (${br[1]}) ${br[2]}-${br[3]}`;
  return `+${digits}`;
}

export function isNumericName(v: unknown): boolean {
  return /^[+\d][\d\s()+-]*$/.test(String(v ?? "").trim());
}

export function unwrap(message: any): any {
  let cur = message ?? {};
  for (let i = 0; i < 5; i += 1) {
    const w = WRAPPERS.find((k) => cur?.[k]?.message);
    if (!w) break;
    cur = cur[w].message;
  }
  return cur ?? {};
}

export function timestampToIso(ts: unknown): string | null {
  if (ts === null || ts === undefined) return null;
  if (typeof ts === "object") {
    const low = (ts as any).low ?? (ts as any).seconds;
    return typeof low === "number" ? timestampToIso(low) : null;
  }
  const raw = typeof ts === "string" ? (ts.includes("T") ? Date.parse(ts) : Number(ts)) : (ts as number);
  if (!Number.isFinite(raw) || raw <= 0) return null;
  return new Date(raw > 1e12 ? raw : raw * 1000).toISOString();
}

function mark(label: string, caption?: string | null) {
  return caption ? `[${label}] ${caption}` : `[${label}]`;
}

export function fmtSeconds(s?: number | null): string {
  if (!s && s !== 0) return "";
  const m = Math.floor(s / 60);
  return `${m}:${String(Math.floor(s % 60)).padStart(2, "0")}`;
}

/** Uma linha de texto para qualquer variante (prévia da lista e citações). */
export function extractText(message: any): string {
  const c = unwrap(message);
  if (!c || typeof c !== "object") return "";
  if (typeof c.conversation === "string") return c.conversation;
  if (c.extendedTextMessage?.text) return c.extendedTextMessage.text;
  if (c.imageMessage) return mark("imagem", c.imageMessage.caption);
  if (c.videoMessage) return mark(c.videoMessage.gifPlayback ? "gif" : "vídeo", c.videoMessage.caption);
  if (c.ptvMessage) return mark("vídeo-mensagem");
  if (c.audioMessage) {
    const s = c.audioMessage.seconds;
    const l = c.audioMessage.ptt ? "áudio de voz" : "áudio";
    return mark(s ? `${l} ${fmtSeconds(s)}` : l);
  }
  if (c.documentMessage) return mark(`documento: ${c.documentMessage.fileName ?? "arquivo"}`, c.documentMessage.caption);
  if (c.stickerMessage) return mark("figurinha");
  if (c.locationMessage) {
    const { name, address, degreesLatitude, degreesLongitude } = c.locationMessage;
    return mark(`localização: ${name ?? address ?? `${degreesLatitude}, ${degreesLongitude}`}`);
  }
  if (c.liveLocationMessage) return mark("localização em tempo real");
  if (c.contactMessage) return mark(`contato: ${c.contactMessage.displayName ?? "?"}`);
  if (c.contactsArrayMessage) return mark(`${c.contactsArrayMessage.contacts?.length ?? 0} contatos`);
  if (c.reactionMessage) return `${c.reactionMessage.text ?? "?"} (reação)`;
  const poll = c.pollCreationMessage ?? c.pollCreationMessageV2 ?? c.pollCreationMessageV3;
  if (poll) {
    const opts = (poll.options ?? [])
      .map((o: any) => o.optionName)
      .filter(Boolean)
      .join(" | ");
    return mark(`enquete: ${poll.name ?? ""}${opts ? ` → ${opts}` : ""}`);
  }
  if (c.pollUpdateMessage) return mark("voto em enquete");
  if (c.listMessage) return [c.listMessage.title, c.listMessage.description].filter(Boolean).join(" - ");
  if (c.listResponseMessage) return c.listResponseMessage.title ?? mark("resposta de lista");
  if (c.buttonsMessage) return [c.buttonsMessage.contentText, c.buttonsMessage.footerText].filter(Boolean).join(" - ");
  if (c.buttonsResponseMessage) return c.buttonsResponseMessage.selectedDisplayText ?? mark("resposta de botão");
  if (c.templateButtonReplyMessage) return c.templateButtonReplyMessage.selectedDisplayText ?? mark("resposta de template");
  if (c.templateMessage) {
    const h = c.templateMessage.hydratedTemplate ?? c.templateMessage.hydratedFourRowTemplate;
    return h?.hydratedContentText ?? mark("template");
  }
  if (c.interactiveMessage) {
    const { header, body, footer } = c.interactiveMessage;
    return [header?.title, body?.text, footer?.text].filter(Boolean).join(" - ") || mark("mensagem interativa");
  }
  if (c.groupInviteMessage) return mark(`convite de grupo: ${c.groupInviteMessage.groupName ?? "?"}`);
  if (c.eventMessage) return mark(`evento: ${c.eventMessage.name ?? "?"}`);
  if (c.productMessage) return mark(`produto: ${c.productMessage.product?.title ?? "?"}`);
  if (c.callLogMesssage ?? c.callLogMessage) return mark("registro de chamada");
  if (c.pinInChatMessage) return "📌 Uma mensagem foi fixada";
  if (c.messageHistoryNotice) return "Histórico anterior sincronizado do aparelho";
  if (c.protocolMessage) {
    const t = c.protocolMessage.type;
    if (t === "REVOKE" || t === 0) return mark("mensagem apagada");
    if (c.protocolMessage.editedMessage) return `${extractText(c.protocolMessage.editedMessage)} (editada)`;
    return mark(`evento de sistema: ${t ?? "?"}`);
  }
  if (c.editedMessage) return `${extractText(c.editedMessage.message ?? c.editedMessage)} (editada)`;
  const known = Object.keys(c).filter((k) => k !== "messageContextInfo" && k !== "senderKeyDistributionMessage");
  return known.length ? mark(known[0]) : "";
}

function classify(message: any): MessageKind {
  const c = unwrap(message);
  if (c.conversation || c.extendedTextMessage) return "text";
  if (c.imageMessage) return "image";
  if (c.videoMessage || c.ptvMessage) return "video";
  if (c.audioMessage) return c.audioMessage.ptt ? "voice" : "audio";
  if (c.documentMessage) return "document";
  if (c.stickerMessage) return "sticker";
  if (c.locationMessage || c.liveLocationMessage) return "location";
  if (c.contactMessage || c.contactsArrayMessage) return "contact";
  if (c.reactionMessage) return "reaction";
  if (c.pollCreationMessage || c.pollCreationMessageV2 || c.pollCreationMessageV3) return "poll";
  if (c.protocolMessage) {
    const t = c.protocolMessage.type;
    return t === "REVOKE" || t === 0 ? "deleted" : "system";
  }
  if (c.editedMessage) return "edited";
  if (c.pinInChatMessage || c.messageHistoryNotice) return "system";
  // Envelopes técnicos que o aplicativo não mostra como balão.
  if (c.secretEncryptedMessage || c.associatedChildMessage || (c.senderKeyDistributionMessage && Object.keys(c).length <= 2)) return "hidden";
  return "other";
}

function bodyText(c: any, kind: MessageKind): string {
  if (kind === "text") return c.conversation ?? c.extendedTextMessage?.text ?? "";
  if (kind === "image") return c.imageMessage.caption ?? "";
  if (kind === "video") return c.videoMessage?.caption ?? "";
  if (kind === "document") return c.documentMessage.caption ?? "";
  return extractText(c);
}

export function truncate(v: unknown, max: number): string {
  const s = String(v ?? "")
    .replace(/\s+/g, " ")
    .trim();
  return s.length > max ? `${s.slice(0, max - 1)}…` : s;
}

function thumbOf(n: any): string | null {
  const t = n?.jpegThumbnail;
  if (!t) return null;
  if (typeof t === "string") return t.startsWith("data:") ? t : `data:image/jpeg;base64,${t}`;
  return null;
}

/** Ordem de entrega no WhatsApp; ERROR fica à parte. */
const STATUS_RANK: Record<string, number> = { PENDING: 0, SERVER_ACK: 1, DELIVERY_ACK: 2, READ: 3, PLAYED: 4 };

/**
 * Estado de entrega a partir dos MessageUpdate: o mais avançado, não o último da lista
 * (a Evolution devolve fora de ordem: DELIVERY_ACK, READ, DELIVERY_ACK é "lida").
 * ERROR só vale se nenhum update disser que a mensagem chegou ao servidor ou além.
 * Sem updates, `fallback` (o `status` do próprio registro, como vem pelo WebSocket).
 */
export function bestStatus(updates: unknown, fallback?: string | null): string | null {
  let best: string | null = null;
  let error = false;
  for (const u of Array.isArray(updates) ? updates : []) {
    const s = String((u as { status?: unknown })?.status ?? "").toUpperCase();
    if (s === "ERROR") error = true;
    else if (s in STATUS_RANK && (best === null || STATUS_RANK[s] > STATUS_RANK[best])) best = s;
  }
  if (best && best !== "PENDING") return best;
  if (error) return "ERROR";
  if (best) return best;
  return fallback ? String(fallback).toUpperCase() : null;
}

/** Registro cru da Evolution → o que a tela precisa. */
export function summarizeMessage(record: any): ChatMessage {
  const key = record?.key ?? {};
  const c = unwrap(record?.message);
  const kind = classify(record?.message);
  const authorPhone = bestPhone(key.participantAlt, key.participant, key.remoteJidAlt, key.remoteJid);
  const pushName = record?.pushName && !isNumericName(record.pushName) && record.pushName !== "Você" ? record.pushName : null;
  const mk = MEDIA_KEYS.find((k) => c?.[k]);
  const ctx = c?.extendedTextMessage?.contextInfo ?? (mk ? c[mk]?.contextInfo : undefined) ?? record?.contextInfo;

  const out: ChatMessage = {
    id: key.id ?? record?.id,
    remoteJid: key.remoteJid ?? "",
    at: timestampToIso(record?.messageTimestamp) ?? "",
    fromMe: Boolean(key.fromMe),
    author: key.fromMe ? "Você" : pushName || formatPhone(authorPhone) || (key.participant ?? "").split("@")[0] || null,
    authorKey: key.fromMe ? null : (authorPhone ?? key.participant ?? null),
    kind,
    text: bodyText(c, kind),
    status: bestStatus(record?.MessageUpdate, record?.status ?? null),
  };

  if (mk) {
    const n = c[mk];
    out.media = {
      mimetype: n.mimetype ?? null,
      fileName: n.fileName ?? null,
      seconds: n.seconds ?? null,
      pages: n.pageCount ?? null,
      size: n.fileLength ? Number(typeof n.fileLength === "object" ? n.fileLength.low : n.fileLength) : null,
      width: n.width ?? null,
      height: n.height ?? null,
      thumb: thumbOf(n),
    };
  }

  if (kind === "reaction") out.reactionTo = c.reactionMessage?.key?.id ?? null;
  if (kind === "location") {
    const l = c.locationMessage ?? c.liveLocationMessage;
    out.location = { lat: l?.degreesLatitude, lng: l?.degreesLongitude, name: l?.name ?? l?.address ?? null };
  }
  if (ctx?.quotedMessage) {
    const qp: string | null = ctx.participant ?? null;
    out.quoted = {
      id: ctx.stanzaId ?? null,
      author: qp ? (formatPhone(phoneFromJid(qp)) ?? qp.split("@")[0]) : null,
      text: truncate(extractText(ctx.quotedMessage), 200),
    };
  }
  if (ctx?.isForwarded) out.forwarded = true;
  return out;
}

function previewOf(last: any, group: boolean): ChatPreview {
  const key = last?.key ?? {};
  const pushName = last?.pushName && last.pushName !== "Você" && !isNumericName(last.pushName) ? last.pushName : null;
  // O findChats devolve `status: "PENDING"` em toda última mensagem, mesmo entregue e lida,
  // e sem MessageUpdate: esse PENDING não diz nada e não vira relógio na lista.
  const own = last?.status && String(last.status).toUpperCase() !== "PENDING" ? last.status : null;
  return {
    id: key.id ?? null,
    fromMe: Boolean(key.fromMe),
    author: key.fromMe ? "Você" : group ? pushName : null,
    kind: classify(last?.message),
    text: truncate(extractText(last?.message), 120),
    status: bestStatus(last?.MessageUpdate, own),
  };
}

/**
 * findChats devolve UMA linha por remoteJid. Desde a migração do WhatsApp para
 * @lid, a mesma pessoa aparece duas vezes (o @lid novo e o telefone antigo);
 * aqui as duas viram uma conversa só, chaveada pelo telefone.
 */
export function mergeChats(rawChats: any[], names?: { groups?: Map<string, string>; contacts?: Map<string, string> }): Conversation[] {
  const byId = new Map<string, Omit<Conversation, "title" | "primaryJid">>();
  for (const ch of rawChats ?? []) {
    const jid: string | undefined = ch?.remoteJid;
    if (!jid || jid.endsWith("@broadcast") || jid.endsWith("@newsletter")) continue;
    const group = isGroupJid(jid);
    const alt = ch.lastMessage?.key?.remoteJidAlt ?? null;
    const phone = group ? null : (phoneFromJid(jid) ?? phoneFromJid(alt));
    const id = group ? jid : phone ? `phone:${phone}` : jid;
    const last = ch.lastMessage ?? null;
    const lastAt = timestampToIso(last?.messageTimestamp) ?? ch.updatedAt ?? null;
    const name = ch.pushName && !isNumericName(ch.pushName) ? ch.pushName : null;

    const entry = byId.get(id);
    if (!entry) {
      byId.set(id, {
        id,
        jids: [jid],
        type: group ? "group" : "contact",
        name,
        phone,
        avatar: ch.profilePicUrl || null,
        unread: ch.unreadCount ?? 0,
        lastAt,
        last: last ? previewOf(last, group) : null,
      });
      continue;
    }
    if (!entry.jids.includes(jid)) entry.jids.push(jid);
    entry.name = entry.name ?? name;
    entry.avatar = entry.avatar ?? (ch.profilePicUrl || null);
    entry.unread = Math.max(entry.unread, ch.unreadCount ?? 0);
    if (lastAt && (!entry.lastAt || lastAt > entry.lastAt)) {
      entry.lastAt = lastAt;
      if (last) entry.last = previewOf(last, group);
    }
  }

  const groups = names?.groups;
  const contacts = names?.contacts;
  return [...byId.values()]
    .map((e) => {
      const phoneJid = e.jids.find((j) => phoneFromJid(j));
      const title =
        (e.type === "group" && groups?.get(e.jids[0])) ||
        e.name ||
        e.jids.map((j) => contacts?.get(j)).find(Boolean) ||
        (e.phone && contacts?.get(`${e.phone}@s.whatsapp.net`)) ||
        formatPhone(e.phone) ||
        e.jids[0].split("@")[0];
      return { ...e, primaryJid: phoneJid ?? e.jids[0], title };
    })
    .sort((a, b) => (b.lastAt ?? "").localeCompare(a.lastAt ?? ""));
}

/** Nome por remoteJid a partir da agenda (findContacts). */
export function contactNameMap(contacts: any[] | undefined): Map<string, string> {
  const map = new Map<string, string>();
  for (const ct of contacts ?? []) {
    if (ct?.remoteJid && ct.pushName && !isNumericName(ct.pushName)) map.set(ct.remoteJid, ct.pushName);
  }
  return map;
}

/** Nome atual dos grupos (fetchAllGroups): o findChats pode trazer o nome antigo. */
export function groupNameMap(groups: any[] | undefined): Map<string, string> {
  const map = new Map<string, string>();
  for (const g of Array.isArray(groups) ? groups : []) if (g?.id && g.subject) map.set(g.id, g.subject);
  return map;
}
