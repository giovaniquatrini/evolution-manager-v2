// Adicionado no fork giovaniquatrini/evolution-manager-v2 (branch nosso-manager). Ver NOSSO-MANAGER.md.
import { Check, CheckCheck, Clock, Download, FileText, Forward, MapPin, Mic, Play, User } from "lucide-react";
import { useEffect, useRef, useState } from "react";

import { Avatar, AvatarFallback, AvatarImage } from "@/components/ui/avatar";
import { Dialog, DialogContent } from "@/components/ui/dialog";

import { ChatMessage, fmtSeconds } from "@/lib/queries/chat/format";
import { useMessageMedia } from "@/lib/queries/chat/findMessages";
import { cn } from "@/lib/utils";

import { fmtTime, hue, initials } from "./chat-utils";

/* ---------- utilidades de exibição ---------- */

export function ChatAvatar({ name, src, className, group }: { name?: string | null; src?: string | null; className?: string; group?: boolean }) {
  const ini = initials(name);
  return (
    <Avatar className={cn("chat-avatar h-10 w-10 shrink-0", className)}>
      {src ? <AvatarImage src={src} alt="" referrerPolicy="no-referrer" /> : null}
      <AvatarFallback className="text-xs font-semibold text-white" style={{ backgroundColor: `hsl(${hue(name ?? "?")} 45% 40%)` }}>
        {ini && !group ? ini : <User className="h-5 w-5" />}
      </AvatarFallback>
    </Avatar>
  );
}

function fmtBytes(n?: number | null): string | null {
  if (!n) return null;
  if (n < 1024) return `${n} B`;
  if (n < 1024 * 1024) return `${Math.round(n / 1024)} KB`;
  return `${(n / 1024 / 1024).toFixed(1)} MB`;
}

export function StatusTicks({ status, className }: { status?: string | null; className?: string }) {
  const s = String(status ?? "").toUpperCase();
  if (s === "READ" || s === "PLAYED") return <CheckCheck className={cn("h-3.5 w-3.5 text-sky-500", className)} />;
  if (s === "DELIVERY_ACK") return <CheckCheck className={cn("h-3.5 w-3.5", className)} />;
  if (s === "SERVER_ACK") return <Check className={cn("h-3.5 w-3.5", className)} />;
  if (s === "PENDING") return <Clock className={cn("h-3 w-3", className)} />;
  return null;
}

/** Visível na tela? Mídia só baixa quando o balão aparece. */
function useInView<T extends Element>() {
  const ref = useRef<T | null>(null);
  const [inView, setInView] = useState(false);
  useEffect(() => {
    const el = ref.current;
    if (!el || inView) return;
    const io = new IntersectionObserver(
      (entries) => {
        if (entries.some((e) => e.isIntersecting)) {
          setInView(true);
          io.disconnect();
        }
      },
      { rootMargin: "200px" },
    );
    io.observe(el);
    return () => io.disconnect();
  }, [inView]);
  return { ref, inView };
}

const Gone = ({ children }: { children: React.ReactNode }) => <span className="block text-xs italic text-muted-foreground">{children}</span>;

/* ---------- corpo por tipo ---------- */

type BodyProps = { message: ChatMessage; instanceName?: string };

function ImageBody({ message, instanceName, sticker }: BodyProps & { sticker?: boolean }) {
  const { ref, inView } = useInView<HTMLDivElement>();
  const [open, setOpen] = useState(false);
  const media = useMessageMedia({ instanceName, messageId: message.id, enabled: inView });
  const m = message.media;
  const ratio = m?.width && m?.height ? `${m.width} / ${m.height}` : undefined;
  const size = sticker ? "h-32 w-32" : "w-72 max-w-full";

  return (
    <div ref={ref} className="chat-media">
      {media.data ? (
        <>
          <img
            src={media.data.url}
            alt=""
            className={cn("rounded-md object-contain", size, !sticker && "max-h-96 cursor-zoom-in bg-black/10")}
            style={!sticker && ratio ? { aspectRatio: ratio } : undefined}
            onClick={() => !sticker && setOpen(true)}
          />
          {!sticker && (
            <Dialog open={open} onOpenChange={setOpen}>
              <DialogContent className="max-w-5xl bg-black/90 p-2">
                <img src={media.data.url} alt="" className="max-h-[85vh] w-full object-contain" />
              </DialogContent>
            </Dialog>
          )}
        </>
      ) : media.isError ? (
        <div className={cn("flex flex-col gap-1", size)}>
          {m?.thumb && <img src={m.thumb} alt="" className="w-full rounded-md opacity-60" style={ratio ? { aspectRatio: ratio } : undefined} />}
          <Gone>{sticker ? "Figurinha" : "Imagem"} indisponível (expirou no WhatsApp)</Gone>
        </div>
      ) : (
        <div
          className={cn("animate-pulse rounded-md bg-muted bg-cover bg-center", size)}
          style={{ aspectRatio: sticker ? "1 / 1" : (ratio ?? "4 / 3"), backgroundImage: m?.thumb ? `url("${m.thumb}")` : undefined, filter: m?.thumb ? "blur(2px)" : undefined }}
        />
      )}
      {message.text && !sticker && <p className="chat-text mt-1 whitespace-pre-wrap break-words text-sm">{message.text}</p>}
    </div>
  );
}

function AudioBody({ message, instanceName }: BodyProps) {
  const { ref, inView } = useInView<HTMLDivElement>();
  const media = useMessageMedia({ instanceName, messageId: message.id, enabled: inView });
  const voice = message.kind === "voice";
  return (
    <div ref={ref} className="chat-media flex min-w-[240px] items-center gap-2">
      <span className={cn("flex h-9 w-9 shrink-0 items-center justify-center rounded-full", voice ? "bg-emerald-600 text-white" : "bg-muted")}>
        <Mic className="h-4 w-4" />
      </span>
      {media.data ? (
        <audio controls preload="metadata" src={media.data.url} className="h-9 w-full max-w-[260px]" />
      ) : media.isError ? (
        <Gone>Áudio {voice ? "de voz " : ""}indisponível (expirou no WhatsApp)</Gone>
      ) : (
        <div className="h-2 w-40 animate-pulse rounded bg-muted" />
      )}
      <small className="shrink-0 text-xs text-muted-foreground">{fmtSeconds(message.media?.seconds)}</small>
    </div>
  );
}

function VideoBody({ message, instanceName }: BodyProps) {
  const [want, setWant] = useState(false);
  const media = useMessageMedia({ instanceName, messageId: message.id, enabled: want });
  const m = message.media;
  return (
    <div className="chat-media w-72 max-w-full">
      {media.data ? (
        <video controls autoPlay src={media.data.url} className="max-h-96 w-full rounded-md bg-black" />
      ) : media.isError ? (
        <>
          {m?.thumb && <img src={m.thumb} alt="" className="w-full rounded-md opacity-60" />}
          <Gone>Vídeo indisponível (expirou no WhatsApp)</Gone>
        </>
      ) : (
        <button
          type="button"
          onClick={() => setWant(true)}
          className="relative flex aspect-video w-full items-center justify-center overflow-hidden rounded-md bg-muted bg-cover bg-center"
          style={{ backgroundImage: m?.thumb ? `url("${m.thumb}")` : undefined }}>
          <span className={cn("flex h-12 w-12 items-center justify-center rounded-full bg-black/60 text-white", media.isFetching && "animate-pulse")}>
            <Play className="h-6 w-6" />
          </span>
          {m?.seconds ? <span className="absolute bottom-1 right-2 text-xs text-white drop-shadow">{fmtSeconds(m.seconds)}</span> : null}
        </button>
      )}
      {message.text && <p className="chat-text mt-1 whitespace-pre-wrap break-words text-sm">{message.text}</p>}
    </div>
  );
}

function DocumentBody({ message, instanceName }: BodyProps) {
  const [want, setWant] = useState(false);
  const media = useMessageMedia({ instanceName, messageId: message.id, enabled: want });
  const m = message.media;
  const name = m?.fileName ?? "documento";
  const ext = name.includes(".") ? name.split(".").pop()!.toUpperCase() : (m?.mimetype?.split("/")[1]?.toUpperCase() ?? "");
  const meta = [m?.pages ? `${m.pages} pág.` : null, fmtBytes(m?.size), ext].filter(Boolean).join(" · ");

  // Baixa sob demanda; quando o arquivo chega, dispara o download.
  const [pending, setPending] = useState(false);
  const save = (url: string, fileName: string | null) => {
    const a = document.createElement("a");
    a.href = url;
    a.download = fileName ?? name;
    a.click();
  };
  useEffect(() => {
    if (pending && media.data) {
      setPending(false);
      save(media.data.url, media.data.fileName);
    }
    if (pending && media.isError) setPending(false);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [pending, media.data, media.isError]);

  return (
    <div className="chat-media flex min-w-[240px] max-w-xs flex-col gap-1">
      <div className="flex items-center gap-3 rounded-md bg-muted/60 p-2">
        <FileText className="h-8 w-8 shrink-0 text-muted-foreground" />
        <div className="min-w-0 flex-1">
          <p className="chat-text truncate text-sm font-medium">{name}</p>
          <p className="text-xs text-muted-foreground">{meta}</p>
        </div>
        <button
          type="button"
          title="Baixar"
          onClick={() => {
            if (media.data) save(media.data.url, media.data.fileName);
            else {
              setWant(true);
              setPending(true);
            }
          }}
          className={cn("rounded-full p-2 hover:bg-background/60", media.isFetching && "animate-pulse")}>
          <Download className="h-4 w-4" />
        </button>
      </div>
      {media.isError && <Gone>Documento indisponível (expirou no WhatsApp)</Gone>}
      {message.text && <p className="chat-text whitespace-pre-wrap break-words text-sm">{message.text}</p>}
    </div>
  );
}

function MessageBody({ message, instanceName }: BodyProps) {
  switch (message.kind) {
    case "text":
    case "edited":
      return <p className="chat-text whitespace-pre-wrap break-words text-sm">{message.text}</p>;
    case "image":
      return <ImageBody message={message} instanceName={instanceName} />;
    case "sticker":
      return <ImageBody message={message} instanceName={instanceName} sticker />;
    case "audio":
    case "voice":
      return <AudioBody message={message} instanceName={instanceName} />;
    case "video":
      return <VideoBody message={message} instanceName={instanceName} />;
    case "document":
      return <DocumentBody message={message} instanceName={instanceName} />;
    case "location": {
      const l = message.location;
      return (
        <a href={`https://maps.google.com/?q=${l?.lat},${l?.lng}`} target="_blank" rel="noopener noreferrer" className="chat-text flex items-center gap-2 text-sm text-primary hover:underline">
          <MapPin className="h-4 w-4" /> {l?.name ?? "Localização"}
        </a>
      );
    }
    case "deleted":
      return <p className="text-sm italic text-muted-foreground">🚫 Mensagem apagada</p>;
    case "system":
      return <p className="chat-text text-xs italic text-muted-foreground">{message.text}</p>;
    default:
      return <p className="chat-text whitespace-pre-wrap break-words text-sm text-muted-foreground">{message.text || "[mensagem]"}</p>;
  }
}

/* ---------- balão ---------- */

type BubbleProps = {
  message: ChatMessage;
  instanceName?: string;
  isGroup: boolean;
  /** Mesmo autor da mensagem anterior: não repete o nome. */
  continued: boolean;
  reactions?: string[];
  highlighted?: boolean;
  onQuoteClick?: (id: string) => void;
};

export function MessageBubble({ message, instanceName, isGroup, continued, reactions, highlighted, onQuoteClick }: BubbleProps) {
  const mine = message.fromMe;
  const bare = message.kind === "sticker";
  return (
    <div id={`msg-${message.id}`} className={cn("flex w-full", mine ? "justify-end" : "justify-start", continued ? "mt-0.5" : "mt-2")}>
      <div
        className={cn(
          "relative max-w-[78%] rounded-lg px-2.5 py-1.5 shadow-sm transition-colors",
          bare ? "bg-transparent shadow-none" : mine ? "bg-emerald-100 text-emerald-950 dark:bg-emerald-900/60 dark:text-emerald-50" : "bg-zinc-100 text-foreground dark:bg-zinc-800",
          highlighted && "ring-2 ring-sky-500",
          reactions?.length ? "mb-3" : "",
        )}>
        {isGroup && !mine && !continued && message.author && (
          <div className="chat-name mb-0.5 text-xs font-semibold" style={{ color: `hsl(${hue(message.authorKey ?? message.author)} 60% 45%)` }}>
            {message.author}
          </div>
        )}
        {message.forwarded && (
          <div className="mb-0.5 flex items-center gap-1 text-xs italic text-muted-foreground">
            <Forward className="h-3 w-3" /> Encaminhada
          </div>
        )}
        {message.quoted && (
          <button
            type="button"
            onClick={() => message.quoted?.id && onQuoteClick?.(message.quoted.id)}
            className="mb-1 block w-full rounded border-l-4 border-sky-500 bg-black/5 px-2 py-1 text-left dark:bg-white/5">
            {message.quoted.author && <span className="chat-name block text-xs font-semibold text-sky-600 dark:text-sky-400">{message.quoted.author}</span>}
            <span className="chat-text line-clamp-2 block text-xs text-muted-foreground">{message.quoted.text}</span>
          </button>
        )}
        <MessageBody message={message} instanceName={instanceName} />
        <div className={cn("mt-0.5 flex items-center justify-end gap-1 text-[10px] text-muted-foreground", bare && "rounded bg-background/70 px-1")}>
          {message.kind === "edited" && <span>editada</span>}
          <span>{fmtTime(message.at)}</span>
          {mine && <StatusTicks status={message.status} />}
        </div>
        {reactions?.length ? (
          <div className={cn("absolute -bottom-3 flex gap-0.5 rounded-full border bg-background px-1.5 py-0.5 text-xs shadow-sm", mine ? "right-2" : "left-2")}>
            {[...new Set(reactions)].slice(0, 4).join("")}
            {reactions.length > 1 && <span className="ml-0.5 text-muted-foreground">{reactions.length}</span>}
          </div>
        ) : null}
      </div>
    </div>
  );
}
