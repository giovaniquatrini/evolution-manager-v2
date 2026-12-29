// Modificado no fork giovaniquatrini/evolution-manager-v2 (branch nosso-manager): tela de chat. Ver NOSSO-MANAGER.md.
import "./style.css";
import { ChevronDown, Loader2, Menu, RefreshCw, Search, X } from "lucide-react";
import { useEffect, useMemo, useRef, useState } from "react";
import { useNavigate, useParams } from "react-router-dom";

import { Button } from "@/components/ui/button";
import { DropdownMenu, DropdownMenuContent, DropdownMenuItem, DropdownMenuLabel, DropdownMenuSeparator, DropdownMenuTrigger } from "@/components/ui/dropdown-menu";
import { Input } from "@/components/ui/input";
import { ResizableHandle, ResizablePanel, ResizablePanelGroup } from "@/components/ui/resizable";
import { TooltipWrapper } from "@/components/ui/tooltip";

import { useInstance } from "@/contexts/InstanceContext";
import { useOpenMobileMenu } from "@/contexts/MobileMenuContext";

import { Conversation } from "@/lib/queries/chat/format";
import { useConversations } from "@/lib/queries/chat/findChats";
import { useKnownStatuses } from "@/lib/queries/chat/findMessages";
import { useFetchInstances } from "@/lib/queries/instance/fetchInstances";
import { TOKEN_ID } from "@/lib/queries/token";
import { cn } from "@/lib/utils";

import { Instance } from "@/types/evolution.types";

import { useMediaQuery } from "@/utils/useMediaQuery";

import { fmtListDate } from "./chat-utils";
import { ChatAvatar, StatusTicks } from "./message-bubble";
import { Messages } from "./messages";

type Filter = "all" | "unread" | "groups" | "contacts";

const FILTERS: { id: Filter; label: string }[] = [
  { id: "all", label: "Todas" },
  { id: "unread", label: "Não lidas" },
  { id: "groups", label: "Grupos" },
  { id: "contacts", label: "Contatos" },
];

function statusColor(status?: string) {
  if (status === "open") return "bg-emerald-500";
  if (status === "connecting") return "bg-amber-400";
  return "bg-zinc-400";
}

function statusLabel(status?: string) {
  if (status === "open") return "Conectada";
  if (status === "connecting") return "Conectando";
  return "Desconectada";
}

/** Barra de instâncias: troca com um clique, bolinha de status em cada uma. */
function InstanceRail({ current }: { current: Instance | null }) {
  const navigate = useNavigate();
  const { data: instances } = useFetchInstances({ refetchInterval: 30_000, staleTime: 10_000 });

  return (
    <div className="flex items-center gap-1.5 overflow-x-auto px-2 pb-2 pt-1">
      {(instances ?? []).map((i) => {
        const active = current?.id === i.id;
        return (
          <TooltipWrapper key={i.id} content={`${i.name} · ${statusLabel(i.connectionStatus)}`} side="bottom">
            <button
              type="button"
              aria-label={i.name}
              onClick={() => !active && navigate(`/manager/instance/${i.id}/chat`)}
              className={cn("relative shrink-0 rounded-full p-0.5 transition", active ? "ring-2 ring-primary" : "opacity-70 hover:opacity-100")}>
              <ChatAvatar name={i.profileName || i.name} src={i.profilePicUrl} className="h-9 w-9" />
              <span className={cn("absolute bottom-0 right-0 h-3 w-3 rounded-full border-2 border-background", statusColor(i.connectionStatus))} />
            </button>
          </TooltipWrapper>
        );
      })}
    </div>
  );
}

/** Celular: seletor de instância em pílula (no lugar da barra de avatares). */
function InstancePicker({ current, summary }: { current: Instance | null; summary: string }) {
  const navigate = useNavigate();
  const { data: instances } = useFetchInstances({ refetchInterval: 30_000, staleTime: 10_000 });

  return (
    <DropdownMenu>
      <DropdownMenuTrigger asChild>
        <button type="button" className="flex min-w-0 max-w-[70%] items-center gap-2 rounded-full border border-primary/60 px-3 py-1.5 text-sm font-medium text-primary">
          <span className={cn("inline-block h-2 w-2 shrink-0 rounded-full", statusColor(current?.connectionStatus))} />
          <span className="truncate">{current?.name ?? "…"}</span>
          <ChevronDown className="h-4 w-4 shrink-0" />
        </button>
      </DropdownMenuTrigger>
      <DropdownMenuContent align="start" className="max-h-[70dvh] w-72 overflow-y-auto">
        <DropdownMenuLabel className="text-xs font-normal text-muted-foreground">{summary}</DropdownMenuLabel>
        <DropdownMenuSeparator />
        {(instances ?? []).map((i) => {
          const active = current?.id === i.id;
          return (
            <DropdownMenuItem key={i.id} onSelect={() => !active && navigate(`/manager/instance/${i.id}/chat`)} className={cn("gap-3 py-2", active && "bg-muted")}>
              <span className="relative shrink-0">
                <ChatAvatar name={i.profileName || i.name} src={i.profilePicUrl} className="h-8 w-8" />
                <span className={cn("absolute bottom-0 right-0 h-2.5 w-2.5 rounded-full border-2 border-background", statusColor(i.connectionStatus))} />
              </span>
              <span className="min-w-0 flex-1">
                <span className="block truncate text-sm">{i.name}</span>
                <span className="block text-xs text-muted-foreground">{statusLabel(i.connectionStatus)}</span>
              </span>
            </DropdownMenuItem>
          );
        })}
      </DropdownMenuContent>
    </DropdownMenu>
  );
}

function ConversationItem({ c, active, onClick, status }: { c: Conversation; active: boolean; onClick: () => void; status: string | null }) {
  const last = c.last;
  return (
    <button
      type="button"
      onClick={onClick}
      className={cn("chat-item flex w-full items-center gap-3 rounded-md px-3 py-2.5 text-left transition-colors md:px-2 md:py-2", active && "active")}>
      <ChatAvatar name={c.title} src={c.avatar} group={c.type === "group"} className="h-12 w-12 md:h-10 md:w-10" />
      <div className="min-w-0 flex-1">
        <div className="flex items-baseline gap-2">
          <span className="chat-name flex-1 truncate text-base font-medium md:text-sm">{c.title}</span>
          <span className={cn("shrink-0 text-xs md:text-[11px]", c.unread > 0 ? "font-semibold text-emerald-600 dark:text-emerald-400" : "text-muted-foreground")}>{fmtListDate(c.lastAt)}</span>
        </div>
        <div className="flex items-center gap-1">
          {last?.fromMe && <StatusTicks status={status} className="shrink-0 text-muted-foreground" />}
          <span className="chat-text flex-1 truncate text-sm text-muted-foreground md:text-xs">
            {last?.author && !last.fromMe ? <span className="chat-name">{last.author}: </span> : null}
            {last?.text ?? ""}
          </span>
          {c.unread > 0 && (
            <span className="ml-1 flex h-6 min-w-6 shrink-0 items-center justify-center rounded-full bg-emerald-500 px-1.5 text-xs font-semibold text-white md:h-5 md:min-w-5 md:text-[11px]">
              {c.unread > 99 ? "99+" : c.unread}
            </span>
          )}
        </div>
      </div>
    </button>
  );
}

function Chat() {
  const isMD = useMediaQuery("(min-width: 768px)");
  const [textareaHeight] = useState("auto");
  const textareaRef = useRef<HTMLTextAreaElement | null>(null);
  const { instance } = useInstance();
  const { instanceId, remoteJid } = useParams<{ instanceId: string; remoteJid: string }>();
  const navigate = useNavigate();

  const [query, setQuery] = useState("");
  const [filter, setFilter] = useState<Filter>("all");

  // O envio do Manager usa o token da instância gravado no localStorage (o Dashboard
  // grava ao abrir). Com a troca rápida de instância, o chat grava o da instância aberta.
  useEffect(() => {
    if (instance?.name && instance?.token) {
      localStorage.setItem(TOKEN_ID.INSTANCE_NAME, instance.name);
      localStorage.setItem(TOKEN_ID.INSTANCE_TOKEN, instance.token);
    }
  }, [instance?.name, instance?.token]);

  const { conversations, isLoading, isError, isFetching, refetch } = useConversations({ instanceName: instance?.name });
  // Estado real das mensagens já carregadas nesta sessão (a prévia do findChats não sabe).
  const knownStatus = useKnownStatuses(instance?.name);
  const openMenu = useOpenMobileMenu();

  const counts = useMemo(
    () => ({
      all: conversations.length,
      unread: conversations.filter((c) => c.unread > 0).length,
      groups: conversations.filter((c) => c.type === "group").length,
      contacts: conversations.filter((c) => c.type === "contact").length,
    }),
    [conversations],
  );

  const visible = useMemo(() => {
    let list = conversations;
    if (filter === "unread") list = list.filter((c) => c.unread > 0);
    if (filter === "groups") list = list.filter((c) => c.type === "group");
    if (filter === "contacts") list = list.filter((c) => c.type === "contact");
    const q = query.trim().toLowerCase();
    if (q) {
      const digits = q.replace(/\D/g, "");
      list = list.filter((c) => c.title.toLowerCase().includes(q) || (digits.length >= 4 && (c.phone ?? "").includes(digits)));
    }
    return list;
  }, [conversations, filter, query]);

  const current = useMemo(() => (remoteJid ? conversations.find((c) => c.jids.includes(remoteJid)) : undefined), [conversations, remoteJid]);

  // Troca de instância: limpa a busca.
  useEffect(() => {
    setQuery("");
  }, [instanceId]);

  const handleChat = (c: Conversation) => {
    navigate(`/manager/instance/${instanceId}/chat/${c.primaryJid}`);
  };

  const handleTextareaChange = () => {
    if (textareaRef.current) {
      textareaRef.current.style.height = "auto";
      const scrollHeight = textareaRef.current.scrollHeight;
      const lineHeight = parseInt(getComputedStyle(textareaRef.current).lineHeight);
      const maxHeight = lineHeight * 10;
      textareaRef.current.style.height = `${Math.min(scrollHeight, maxHeight)}px`;
    }
  };

  const summary = `${statusLabel(instance?.connectionStatus)} · ${counts.all} conversas`;
  const refreshButton = (
    <Button variant="ghost" size="icon" className="h-8 w-8" title="Atualizar" onClick={() => refetch()} disabled={isFetching}>
      {isFetching ? <Loader2 className="h-4 w-4 animate-spin" /> : <RefreshCw className="h-4 w-4" />}
    </Button>
  );

  // Celular: uma linha só (instância à esquerda; atualizar e menu à direita).
  const top = !isMD ? (
    <div className="flex items-center gap-1 px-3 pb-1 pt-2">
      <InstancePicker current={instance} summary={summary} />
      <div className="ml-auto flex items-center gap-1">
        {refreshButton}
        <Button variant="ghost" size="icon" className="h-8 w-8" aria-label="Menu" onClick={openMenu}>
          <Menu className="h-5 w-5" />
        </Button>
      </div>
    </div>
  ) : (
    <>
      <InstanceRail current={instance} />
      <div className="flex items-center gap-2 px-2">
        <div className="min-w-0 flex-1">
          <div className="truncate text-sm font-semibold">{instance?.name ?? "…"}</div>
          <div className="flex items-center gap-1 text-xs text-muted-foreground">
            <span className={cn("inline-block h-2 w-2 rounded-full", statusColor(instance?.connectionStatus))} />
            {summary}
          </div>
        </div>
        {refreshButton}
      </div>
    </>
  );

  const list = (
    <div className="flex h-full flex-col bg-background text-foreground">
      {top}
      <div className="relative px-3 pt-1 md:px-2 md:pt-2">
        <Search className="pointer-events-none absolute left-5 top-1/2 mt-0.5 h-4 w-4 -translate-y-1/2 text-muted-foreground md:left-4 md:mt-1" />
        <Input value={query} onChange={(e) => setQuery(e.target.value)} placeholder="Buscar por nome ou número" className="h-9 pl-8 pr-8" />
        {query && (
          <button type="button" className="absolute right-5 top-1/2 mt-0.5 -translate-y-1/2 text-muted-foreground md:right-4 md:mt-1" onClick={() => setQuery("")} aria-label="Limpar">
            <X className="h-4 w-4" />
          </button>
        )}
      </div>
      <div className="no-scrollbar flex gap-1.5 overflow-x-auto px-3 py-2 md:flex-wrap md:overflow-visible md:px-2">
        {FILTERS.map((f) => (
          <button
            key={f.id}
            type="button"
            onClick={() => setFilter(f.id)}
            className={cn("shrink-0 rounded-full border px-3 py-1 text-xs transition-colors", filter === f.id ? "border-primary bg-primary text-primary-foreground" : "border-border hover:bg-muted")}>
            {f.label}
            {f.id !== "all" && counts[f.id] > 0 ? <span className="ml-1 opacity-70">{counts[f.id]}</span> : null}
          </button>
        ))}
      </div>
      <div className="flex-1 overflow-y-auto px-1 pb-2">
        {isLoading &&
          Array.from({ length: 9 }).map((_, i) => (
            <div key={i} className="flex items-center gap-3 px-2 py-2">
              <div className="h-10 w-10 animate-pulse rounded-full bg-muted" />
              <div className="flex-1 space-y-2">
                <div className="h-3 w-1/2 animate-pulse rounded bg-muted" />
                <div className="h-3 w-4/5 animate-pulse rounded bg-muted" />
              </div>
            </div>
          ))}
        {isLoading && <p className="px-3 py-2 text-xs text-muted-foreground">Montando a lista pelas mensagens (na instância grande leva alguns segundos)…</p>}
        {isError && !conversations.length && <p className="px-3 py-6 text-center text-sm text-muted-foreground">Não foi possível carregar as conversas.</p>}
        {!isLoading && !isError && !visible.length && (
          <p className="px-3 py-6 text-center text-sm text-muted-foreground">{query || filter !== "all" ? "Nada encontrado." : "Nenhuma conversa nesta instância."}</p>
        )}
        {visible.map((c) => (
          <ConversationItem
            key={c.id}
            c={c}
            active={!!current && current.id === c.id}
            onClick={() => handleChat(c)}
            status={(c.last?.id && knownStatus.get(c.last.id)) || c.last?.status || null}
          />
        ))}
      </div>
    </div>
  );

  const conversation = remoteJid ? (
    <Messages
      key={`${instanceId}:${current?.id ?? remoteJid}`}
      textareaRef={textareaRef}
      handleTextareaChange={handleTextareaChange}
      textareaHeight={textareaHeight}
      conversation={current}
      onBack={() => navigate(`/manager/instance/${instanceId}/chat`)}
    />
  ) : (
    <div className="flex h-full items-center justify-center text-sm text-muted-foreground">Escolha uma conversa</div>
  );

  // Celular: uma coluna por vez.
  if (!isMD) {
    // Tela inteira; dvh para a barra do navegador não cortar o campo de digitar.
    return <div className="h-[100dvh] overflow-hidden">{remoteJid ? conversation : list}</div>;
  }

  return (
    <div className="h-[calc(100vh-160px)] overflow-hidden rounded-md border border-border">
      <ResizablePanelGroup direction="horizontal" className="h-full">
        <ResizablePanel defaultSize={32} minSize={22} maxSize={50}>
          {list}
        </ResizablePanel>
        <ResizableHandle withHandle />
        <ResizablePanel>{conversation}</ResizablePanel>
      </ResizablePanelGroup>
    </div>
  );
}

export { Chat };
