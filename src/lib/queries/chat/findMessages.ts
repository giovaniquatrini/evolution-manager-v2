/* eslint-disable @typescript-eslint/no-explicit-any */
// Modificado no fork giovaniquatrini/evolution-manager-v2 (branch nosso-manager): tela de chat. Ver NOSSO-MANAGER.md.
import { useQuery, useQueryClient } from "@tanstack/react-query";
import { useEffect, useMemo, useState } from "react";

import { api, chatClient } from "../api";
import { UseQueryParams } from "../types";
import { ChatMessage, isGroupJid, summarizeMessage } from "./format";
import { FindMessagesResponse } from "./types";

/* Consulta original do Manager, usada pelo EmbedChat: mantida como estava. */
interface ILegacyParams {
  instanceName: string;
  remoteJid: string;
}

const legacyQueryKey = (params: Partial<ILegacyParams>) => ["chats", "findMessages", JSON.stringify(params)];

export const findMessages = async ({ instanceName, remoteJid }: ILegacyParams) => {
  const response = await api.post(`/chat/findMessages/${instanceName}`, {
    where: { key: { remoteJid } },
  });
  if (response.data?.messages?.records) {
    return response.data.messages.records;
  }
  return response.data;
};

export const useFindMessages = (props: UseQueryParams<FindMessagesResponse> & Partial<ILegacyParams>) => {
  const { instanceName, remoteJid, ...rest } = props;
  return useQuery<FindMessagesResponse>({
    ...rest,
    queryKey: legacyQueryKey({ instanceName, remoteJid }),
    queryFn: () => findMessages({ instanceName: instanceName!, remoteJid: remoteJid! }),
    enabled: !!instanceName && !!remoteJid,
  });
};

/* Tela de chat nova. */

export const PAGE_SIZE = 40;

interface IParams {
  instanceName: string;
  /** Os registros da conversa (@lid e telefone): todos são lidos até o mesmo instante. */
  jids: string[];
  /** ISO: traz mensagens até este instante (paginação para trás). */
  before?: string | null;
  limit?: number;
}

export type MessagesPage = {
  messages: ChatMessage[];
  nextBefore: string | null;
  hasMore: boolean;
  isGroup: boolean;
};

const findMessagesOf = async (instanceName: string, remoteJid: string, beforeIso: string, limit: number) => {
  const response = await chatClient().post(
    `/chat/findMessages/${encodeURIComponent(instanceName)}`,
    {
      where: {
        // Na Baileys o remoteJidAlt entra como OR: traz o @lid e o telefone juntos.
        key: { remoteJid, remoteJidAlt: remoteJid },
        messageTimestamp: { gte: "2000-01-01T00:00:00.000Z", lte: beforeIso },
      },
      page: 1,
      offset: limit,
    },
    { timeout: 60000 },
  );
  return response.data;
};

/**
 * Uma página de mensagens, da mais nova para trás a partir de `before`.
 * As listas de cada JID se juntam sem repetir (por key.id); reações viram selo na mensagem alvo.
 */
export const findMessagesPage = async ({ instanceName, jids, before, limit = PAGE_SIZE }: IParams): Promise<MessagesPage> => {
  const beforeIso = before ?? new Date(Date.now() + 60_000).toISOString();
  const pages = await Promise.all(jids.slice(0, 4).map((j) => findMessagesOf(instanceName, j, beforeIso, limit)));

  const seen = new Map<string, any>();
  for (const p of pages) {
    const records = p?.messages?.records ?? (Array.isArray(p) ? p : []);
    for (const r of records) if (r?.key?.id && !seen.has(r.key.id)) seen.set(r.key.id, r);
  }
  const all = [...seen.values()]
    .map(summarizeMessage)
    .filter((x) => x.at && x.kind !== "hidden")
    .sort((a, b) => b.at.localeCompare(a.at));
  const pageMsgs = all.slice(0, limit);
  const hasMore = pages.some((p) => (p?.messages?.total ?? 0) > limit) || all.length > limit;

  return {
    messages: pageMsgs.reverse(),
    // Próxima página: até o instante da mais antiga desta, inclusive. O timestamp da
    // Evolution é em segundos: cortar antes perderia mensagens do mesmo segundo. A que
    // vier repetida é descartada por key.id.
    nextBefore: pageMsgs.length ? pageMsgs[0].at : null,
    hasMore,
    isGroup: isGroupJid(jids[0]),
  };
};

const key = (instanceName?: string, jids?: string[]) => ["chats", "findMessages", "page", instanceName, (jids ?? []).join(",")];

/** Página mais recente da conversa aberta; consulta a cada 5 s (o WebSocket da Evolution pode estar desligado). */
export const useLatestMessages = ({ instanceName, jids }: Partial<IParams>) =>
  useQuery({
    queryKey: [...key(instanceName, jids), "latest"],
    queryFn: () => findMessagesPage({ instanceName: instanceName!, jids: jids! }),
    enabled: !!instanceName && !!jids?.length,
    refetchInterval: 5_000,
    staleTime: 3_000,
    gcTime: 10 * 60_000,
  });

/**
 * Estado real das mensagens que a tela já tem em cache (conversas abertas nesta sessão),
 * por key.id. A lista usa para a prévia: nenhuma consulta nova, só o que já foi lido.
 */
export const useKnownStatuses = (instanceName?: string) => {
  const client = useQueryClient();
  const [version, setVersion] = useState(0);
  useEffect(() => {
    if (!instanceName) return;
    return client.getQueryCache().subscribe((ev) => {
      const k = ev?.query?.queryKey;
      if (ev?.type === "updated" && Array.isArray(k) && k[2] === "page" && k[3] === instanceName) setVersion((v) => v + 1);
    });
  }, [client, instanceName]);
  return useMemo(() => {
    const map = new Map<string, string>();
    if (!instanceName) return map;
    for (const [, page] of client.getQueriesData<MessagesPage>({ queryKey: ["chats", "findMessages", "page", instanceName] })) {
      for (const m of page?.messages ?? []) if (m.id && m.status) map.set(m.id, m.status);
    }
    return map;
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [client, instanceName, version]);
};

/** Mídia: a Evolution baixa da CDN do WhatsApp na hora e decifra. Mídia antiga volta erro (expirou). */
export const useMessageMedia = ({ instanceName, messageId, enabled }: { instanceName?: string; messageId?: string; enabled: boolean }) =>
  useQuery({
    queryKey: ["chats", "media", instanceName, messageId],
    queryFn: async () => {
      const response = await chatClient().post(
        `/chat/getBase64FromMediaMessage/${encodeURIComponent(instanceName!)}`,
        { message: { key: { id: messageId } }, convertToMp4: false },
        { timeout: 60000 },
      );
      const data = response.data ?? {};
      if (!data.base64) throw new Error("mídia indisponível");
      const mime = String(data.mimetype ?? "application/octet-stream")
        .split(";")[0]
        .trim();
      return { url: `data:${mime};base64,${data.base64}`, mimetype: mime, fileName: (data.fileName as string | undefined) ?? null };
    },
    enabled: enabled && !!instanceName && !!messageId,
    staleTime: Infinity,
    gcTime: 10 * 60_000,
    retry: false,
  });
