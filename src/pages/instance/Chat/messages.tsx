/* eslint-disable @typescript-eslint/no-explicit-any */
// Modificado no fork giovaniquatrini/evolution-manager-v2 (branch nosso-manager): tela de chat. Ver NOSSO-MANAGER.md.
import { ArrowLeft, ArrowRightIcon, Loader2 } from "lucide-react";
import { RefObject, useCallback, useEffect, useLayoutEffect, useMemo, useRef, useState } from "react";
import { useParams } from "react-router-dom";

import { Button } from "@/components/ui/button";
import { Textarea } from "@/components/ui/textarea";

import { useInstance } from "@/contexts/InstanceContext";

import { ChatMessage, Conversation, formatPhone, isGroupJid, phoneFromJid, summarizeMessage } from "@/lib/queries/chat/format";
import { findMessagesPage, useLatestMessages } from "@/lib/queries/chat/findMessages";
import { useSendMessage, useSendMedia } from "@/lib/queries/chat/sendMessage";
import { getToken, TOKEN_ID } from "@/lib/queries/token";

import { connectSocket, disconnectSocket } from "@/services/websocket/socket";

// Import components from EmbedChatMessage for attachment functionality
import { MediaOptions } from "../EmbedChatMessage/InputMessage/media-options";
import { SelectedMedia } from "../EmbedChatMessage/InputMessage/selected-media";
import { fmtDay } from "./chat-utils";
import { ChatAvatar, MessageBubble } from "./message-bubble";

type MessagesProps = {
  textareaRef: RefObject<HTMLTextAreaElement>;
  handleTextareaChange: () => void;
  textareaHeight: string;
  /** A conversa da lista (já com @lid e telefone juntos). Ausente enquanto a lista carrega. */
  conversation?: Conversation;
  onBack?: () => void;
  /* Aceitas por compatibilidade com o EmbedChatMessage; a rolagem agora é interna. */
  lastMessageRef?: RefObject<HTMLDivElement>;
  scrollToBottom?: () => void;
};

function Messages({ textareaRef, handleTextareaChange, textareaHeight, conversation, onBack }: MessagesProps) {
  const { instance } = useInstance();
  const [messageText, setMessageText] = useState("");
  const [isSending, setIsSending] = useState(false);
  const [selectedMedia, setSelectedMedia] = useState<File | null>(null);
  const { sendText: sendTextMutation } = useSendMessage();
  const { sendMedia: sendMediaMutation } = useSendMedia();

  const { remoteJid } = useParams<{ remoteJid: string }>();

  /* ---------- envio: igual ao Manager original ---------- */

  // Handle sending text messages
  const sendTextMessage = async () => {
    if (!messageText.trim() || !remoteJid || !instance?.name || !instance?.token || isSending) return;

    try {
      setIsSending(true);
      await sendTextMutation({
        instanceName: instance.name,
        token: instance.token,
        data: {
          number: remoteJid,
          text: messageText.trim(),
        },
      });

      // Clear the input after sending
      setMessageText("");
      if (textareaRef.current) {
        textareaRef.current.value = "";
        handleTextareaChange(); // Reset height
      }
    } catch (error) {
      console.error("Error sending message:", error);
    } finally {
      setIsSending(false);
    }
  };

  // Handle sending media messages
  const sendMediaMessage = async () => {
    if (!selectedMedia || !remoteJid || !instance?.name || !instance?.token || isSending) return;

    try {
      setIsSending(true);

      // Convert media to base64
      const base64Data = await new Promise<string>((resolve, reject) => {
        const reader = new FileReader();
        reader.readAsDataURL(selectedMedia);
        reader.onload = () => {
          const base64 = reader.result as string;
          // Strip the data URI prefix (data:image/xyz;base64,)
          const base64Data = base64.split(",")[1];
          resolve(base64Data);
        };
        reader.onerror = reject;
      });

      await sendMediaMutation({
        instanceName: instance.name,
        token: instance.token,
        data: {
          number: remoteJid,
          mediaMessage: {
            mediatype: selectedMedia.type.split("/")[0] === "application" ? "document" : (selectedMedia.type.split("/")[0] as "audio" | "video" | "image" | "document"),
            mimetype: selectedMedia.type,
            caption: messageText.trim(),
            media: base64Data,
            fileName: selectedMedia.name,
          },
        },
      });

      // Clear the input and media after sending
      setSelectedMedia(null);
      setMessageText("");
      if (textareaRef.current) {
        textareaRef.current.value = "";
        handleTextareaChange(); // Reset height
      }
    } catch (error) {
      console.error("Error sending media:", error);
    } finally {
      setIsSending(false);
    }
  };

  // Handle message sending (decides between text or media)
  const sendMessage = async () => {
    if (selectedMedia) {
      await sendMediaMessage();
    } else {
      await sendTextMessage();
    }
  };

  // Handle Enter key press
  const handleKeyDown = (e: React.KeyboardEvent<HTMLTextAreaElement>) => {
    if (e.key === "Enter" && !e.shiftKey) {
      e.preventDefault();
      sendMessage();
    }
  };

  // Handle input change
  const handleInputChange = (e: React.ChangeEvent<HTMLTextAreaElement>) => {
    setMessageText(e.target.value);
    handleTextareaChange();
  };

  /* ---------- leitura ---------- */

  // Todos os registros da conversa (@lid + telefone). Sem a lista ainda, só o da URL.
  const jids = useMemo(() => {
    if (conversation?.jids?.length) return conversation.jids;
    return remoteJid ? [remoteJid] : [];
  }, [conversation?.jids, remoteJid]);
  const jidsKey = jids.join(",");
  const isGroup = isGroupJid(jids[0]);

  const latest = useLatestMessages({ instanceName: instance?.name, jids });

  // Mensagens acumuladas da conversa: a página mais recente (que atualiza sozinha),
  // as páginas antigas pedidas e o que chegar pelo WebSocket. Chave = key.id, sem repetir.
  const [store, setStore] = useState<Map<string, ChatMessage>>(new Map());
  const [olderCursor, setOlderCursor] = useState<string | null>(null);
  const [hasOlder, setHasOlder] = useState(false);
  const [loadingOlder, setLoadingOlder] = useState(false);
  const [olderError, setOlderError] = useState(false);
  const [highlight, setHighlight] = useState<string | null>(null);
  const cursorSet = useRef(false);

  const merge = useCallback((msgs: ChatMessage[]) => {
    if (!msgs.length) return;
    setStore((prev) => {
      const next = new Map(prev);
      for (const m of msgs) if (m.id) next.set(m.id, m);
      return next;
    });
  }, []);

  // Troca de conversa: zera tudo.
  useEffect(() => {
    setStore(new Map());
    setOlderCursor(null);
    setHasOlder(false);
    setOlderError(false);
    setHighlight(null);
    cursorSet.current = false;
  }, [jidsKey, instance?.name]);

  useEffect(() => {
    if (!latest.data) return;
    merge(latest.data.messages);
    if (!cursorSet.current) {
      cursorSet.current = true;
      setOlderCursor(latest.data.nextBefore);
      setHasOlder(latest.data.hasMore);
    }
  }, [latest.data, merge]);

  const scrollRef = useRef<HTMLDivElement | null>(null);
  const prependAnchor = useRef<number | null>(null);
  const stickToBottom = useRef(true);

  const loadOlder = async () => {
    if (!instance?.name || !olderCursor || loadingOlder) return;
    setLoadingOlder(true);
    setOlderError(false);
    try {
      const page = await findMessagesPage({ instanceName: instance.name, jids, before: olderCursor });
      prependAnchor.current = scrollRef.current ? scrollRef.current.scrollHeight - scrollRef.current.scrollTop : null;
      merge(page.messages);
      // Página inteira no mesmo segundo do cursor: recua 1 s para não repetir a mesma página.
      const next = page.nextBefore === olderCursor ? new Date(Date.parse(olderCursor) - 1000).toISOString() : page.nextBefore;
      setOlderCursor(next);
      setHasOlder(page.hasMore && !!next);
    } catch {
      setOlderError(true);
    } finally {
      setLoadingOlder(false);
    }
  };

  // Add websocket functionality for real-time message updates
  useEffect(() => {
    if (!instance?.name || !jids.length) return;

    const serverUrl = getToken(TOKEN_ID.API_URL);
    if (!serverUrl) {
      console.error("API URL not found in localStorage");
      return;
    }

    const socket = connectSocket(serverUrl);

    const updateMessagesFromWebsocket = (data: any) => {
      if (data?.instance !== instance.name) return;
      const k = data?.data?.key;
      if (!k || (!jids.includes(k.remoteJid) && !jids.includes(k.remoteJidAlt))) return;
      const m = summarizeMessage(data.data);
      if (m.at && m.kind !== "hidden") merge([m]);
    };

    socket.on("messages.upsert", updateMessagesFromWebsocket);
    socket.on("send.message", updateMessagesFromWebsocket);
    socket.connect();

    return () => {
      socket.off("messages.upsert");
      socket.off("send.message");
      disconnectSocket(socket);
    };
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [instance?.name, jidsKey, merge]);

  // Ordem cronológica, reações como selo, separador por dia.
  const { rows, reactionsOf } = useMemo(() => {
    const all = [...store.values()].sort((a, b) => a.at.localeCompare(b.at));
    const reactionsOf = new Map<string, string[]>();
    const body: ChatMessage[] = [];
    for (const m of all) {
      if (m.kind === "reaction") {
        const emoji = m.text.replace(" (reação)", "").trim();
        if (m.reactionTo && emoji && emoji !== "?") reactionsOf.set(m.reactionTo, [...(reactionsOf.get(m.reactionTo) ?? []), emoji]);
      } else body.push(m);
    }
    type Row = { type: "day"; key: string; label: string } | { type: "msg"; key: string; message: ChatMessage; continued: boolean };
    const rows: Row[] = [];
    let day = "";
    let prev: ChatMessage | null = null;
    for (const m of body) {
      const d = new Date(m.at).toDateString();
      if (d !== day) {
        day = d;
        prev = null;
        rows.push({ type: "day", key: `day-${d}`, label: fmtDay(m.at) });
      }
      const continued = !!prev && prev.fromMe === m.fromMe && prev.authorKey === m.authorKey && Date.parse(m.at) - Date.parse(prev.at) < 5 * 60_000;
      rows.push({ type: "msg", key: m.id, message: m, continued });
      prev = m;
    }
    return { rows, reactionsOf };
  }, [store]);

  const lastId = rows.length ? rows[rows.length - 1].key : null;

  // Rolagem: abre no fim; mensagem nova só puxa para baixo se já estava perto do fim;
  // ao carregar antigas, mantém o ponto de leitura.
  useLayoutEffect(() => {
    const el = scrollRef.current;
    if (!el) return;
    if (prependAnchor.current !== null) {
      el.scrollTop = el.scrollHeight - prependAnchor.current;
      prependAnchor.current = null;
      return;
    }
    if (stickToBottom.current) el.scrollTop = el.scrollHeight;
  }, [rows]);

  useEffect(() => {
    stickToBottom.current = true;
  }, [jidsKey]);

  const onScroll = () => {
    const el = scrollRef.current;
    if (!el) return;
    stickToBottom.current = el.scrollHeight - el.scrollTop - el.clientHeight < 120;
  };

  // Clique na citação: rola até a mensagem citada, se já estiver carregada.
  const jumpTo = (id: string) => {
    const el = document.getElementById(`msg-${id}`);
    if (!el) return;
    el.scrollIntoView({ behavior: "smooth", block: "center" });
    setHighlight(id);
    setTimeout(() => setHighlight((h) => (h === id ? null : h)), 1800);
  };

  // Clear selected media when switching chats
  useEffect(() => {
    setSelectedMedia(null);
    setMessageText("");
    if (textareaRef.current) {
      textareaRef.current.value = "";
      handleTextareaChange();
    }
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [remoteJid]);

  const title = conversation?.title ?? formatPhone(phoneFromJid(remoteJid)) ?? remoteJid?.split("@")[0];
  const subtitle = isGroup ? "Grupo" : (formatPhone(conversation?.phone ?? phoneFromJid(remoteJid)) ?? "");

  return (
    <div className="flex h-full flex-col">
      <div className="flex items-center gap-3 border-b border-border bg-background px-3 py-2">
        {onBack && (
          <Button variant="ghost" size="icon" className="h-8 w-8 md:hidden" onClick={onBack}>
            <ArrowLeft className="h-4 w-4" />
          </Button>
        )}
        <ChatAvatar name={title} src={conversation?.avatar} group={isGroup} />
        <div className="min-w-0 flex-1">
          <div className="chat-name truncate text-sm font-medium">{title}</div>
          <div className="chat-name truncate text-xs text-muted-foreground">{subtitle}</div>
        </div>
        {latest.isFetching && <Loader2 className="h-4 w-4 animate-spin text-muted-foreground" />}
      </div>

      <div ref={scrollRef} onScroll={onScroll} className="chat-scroll flex-1 overflow-y-auto px-3 pb-4">
        <div className="mx-auto flex max-w-4xl flex-col">
          {hasOlder && (
            <div className="flex justify-center py-3">
              <Button variant="outline" size="sm" onClick={loadOlder} disabled={loadingOlder}>
                {loadingOlder ? <Loader2 className="mr-2 h-4 w-4 animate-spin" /> : null}
                {olderError ? "Falhou. Tentar de novo" : "Carregar mensagens anteriores"}
              </Button>
            </div>
          )}
          {!hasOlder && rows.length > 0 && !latest.isLoading && <div className="py-3 text-center text-xs text-muted-foreground">Início da conversa</div>}

          {latest.isLoading && (
            <div className="flex flex-col gap-3 py-6">
              {[40, 60, 30, 55, 45].map((w, i) => (
                <div key={i} className={`h-10 animate-pulse rounded-lg bg-muted ${i % 2 ? "self-end" : "self-start"}`} style={{ width: `${w}%` }} />
              ))}
            </div>
          )}
          {latest.isError && !rows.length && <div className="py-10 text-center text-sm text-muted-foreground">Não foi possível carregar as mensagens.</div>}
          {!latest.isLoading && !latest.isError && !rows.length && <div className="py-10 text-center text-sm text-muted-foreground">Nenhuma mensagem salva nesta conversa.</div>}

          {rows.map((row) =>
            row.type === "day" ? (
              <div key={row.key} className="sticky top-0 z-10 flex justify-center py-2">
                <span className="rounded-full bg-muted px-3 py-1 text-xs font-medium capitalize text-muted-foreground shadow-sm">{row.label}</span>
              </div>
            ) : (
              <MessageBubble
                key={row.key}
                message={row.message}
                instanceName={instance?.name}
                isGroup={isGroup}
                continued={row.continued}
                reactions={reactionsOf.get(row.message.id)}
                highlighted={highlight === row.message.id}
                onQuoteClick={jumpTo}
              />
            ),
          )}
          <span data-last={lastId ?? ""} />
        </div>
      </div>

      <div className="mx-auto flex w-full max-w-2xl flex-col gap-1.5 bg-background px-2 py-2">
        {selectedMedia && <SelectedMedia selectedMedia={selectedMedia} setSelectedMedia={setSelectedMedia} />}
        <div className="flex items-center rounded-3xl border border-border bg-background px-2 py-1">
          {instance && <MediaOptions instance={instance} setSelectedMedia={setSelectedMedia} />}
          <Textarea
            placeholder="Enviar mensagem..."
            name="message"
            id="message"
            rows={1}
            ref={textareaRef}
            value={messageText}
            onChange={handleInputChange}
            onKeyDown={handleKeyDown}
            disabled={isSending}
            style={{ height: textareaHeight }}
            className="min-h-0 w-full resize-none border-none p-3 focus-visible:outline-none focus-visible:ring-0 focus-visible:ring-transparent focus-visible:ring-offset-0 focus-visible:ring-offset-transparent"
          />
          <Button type="button" size="icon" onClick={sendMessage} disabled={(!messageText.trim() && !selectedMedia) || isSending} className="rounded-full p-2 disabled:opacity-50">
            <ArrowRightIcon className="h-6 w-6" />
            <span className="sr-only">Enviar</span>
          </Button>
        </div>
      </div>
    </div>
  );
}

export { Messages };
