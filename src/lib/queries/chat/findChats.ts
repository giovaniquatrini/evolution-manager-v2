// Modificado no fork giovaniquatrini/evolution-manager-v2 (branch nosso-manager): tela de chat. Ver NOSSO-MANAGER.md.
import { useQuery } from "@tanstack/react-query";
import { useMemo } from "react";

import { chatClient } from "../api";
import { UseQueryParams } from "../types";
import { contactNameMap, Conversation, groupNameMap, mergeChats } from "./format";
import { FindChatsResponse } from "./types";

interface IParams {
  instanceName: string;
}

const queryKey = (params: Partial<IParams>) => ["chats", "findChats", JSON.stringify(params)];

/**
 * O findChats da 2.3.x não lê a tabela Chat: faz um DISTINCT ON (remoteJid) sobre
 * todas as mensagens da instância. Na instância grande leva ~4 s, por isso o
 * resultado fica em cache (staleTime) e a troca de instância volta na hora.
 * Chave global quando houver (troca de instância sem depender do token que o
 * Dashboard grava no localStorage); no modo embutido, o token da instância.
 */
export const findChats = async ({ instanceName }: IParams) => {
  const response = await chatClient().post(`/chat/findChats/${encodeURIComponent(instanceName)}`, { where: {}, take: 1000, skip: 0 }, { timeout: 60000 });
  return response.data;
};

export const useFindChats = (props: UseQueryParams<FindChatsResponse> & Partial<IParams>) => {
  const { instanceName, ...rest } = props;
  return useQuery<FindChatsResponse>({
    staleTime: 15_000,
    gcTime: 30 * 60_000,
    refetchInterval: 30_000,
    ...rest,
    queryKey: queryKey({ instanceName }),
    queryFn: () => findChats({ instanceName: instanceName! }),
    enabled: !!instanceName,
  });
};

/** Nomes atuais dos grupos. Caro (~10 s na instância grande): 10 min de cache, carrega por trás. */
export const useFindGroupNames = ({ instanceName }: Partial<IParams>) =>
  useQuery({
    queryKey: ["chats", "fetchAllGroups", instanceName],
    queryFn: async () => {
      const response = await chatClient().get(`/group/fetchAllGroups/${encodeURIComponent(instanceName!)}`, {
        params: { getParticipants: false },
        timeout: 60000,
      });
      return groupNameMap(response.data);
    },
    enabled: !!instanceName,
    staleTime: 10 * 60_000,
    gcTime: 30 * 60_000,
    retry: false,
  });

/** Agenda: dá nome a conversas @lid cujo contato só está salvo pelo telefone. */
export const useFindContactNames = ({ instanceName }: Partial<IParams>) =>
  useQuery({
    queryKey: ["chats", "findContacts", instanceName],
    queryFn: async () => {
      const response = await chatClient().post(`/chat/findContacts/${encodeURIComponent(instanceName!)}`, { where: {} }, { timeout: 60000 });
      return contactNameMap(response.data);
    },
    enabled: !!instanceName,
    staleTime: 10 * 60_000,
    gcTime: 30 * 60_000,
    retry: false,
  });

/** Lista de conversas pronta para a tela: @lid e telefone juntos, nomes da agenda e dos grupos. */
export const useConversations = ({ instanceName }: Partial<IParams>) => {
  const chats = useFindChats({ instanceName });
  const groups = useFindGroupNames({ instanceName });
  const contacts = useFindContactNames({ instanceName });

  const conversations = useMemo<Conversation[]>(
    () => (Array.isArray(chats.data) ? mergeChats(chats.data, { groups: groups.data, contacts: contacts.data }) : []),
    [chats.data, groups.data, contacts.data],
  );

  return { conversations, isLoading: chats.isLoading, isError: chats.isError, isFetching: chats.isFetching, refetch: chats.refetch };
};
