import { useCallback, useEffect, useState, useRef } from "react";
import { Link, useSearchParams } from "react-router-dom";
import {
    Download,
    Send,
    Search,
    ArrowLeft,
    Link2,
    Ticket,
    MonitorSmartphone,
    Wrench,
    User,
    Lock,
    Share2,
    CheckCheck,
    ChevronDown,
    MessageSquare,
    Sparkles,
    X,
    Pencil,
    Forward,
    Copy,
    Check,
    CornerUpRight,
    Code2,
    ExternalLink
} from "lucide-react";
import toast from "react-hot-toast";
import api from "../../services/api";
import { useAuth } from "../../hooks/useAuth";
import useRealtimeEvent from "../../hooks/useRealtime";
import { DeviceService } from "../../services/nativeServices";
import InsertReferenceModal from "./InsertReferenceModal";
import ForwardMessageModal from "./ForwardMessageModal";
import {
    parseMessageBlocks,
    formatMessageSnippet,
    formatMessageForShare,
    formatFullWibTimestamp
} from "./chatMessageUtils";

function formatTimestamp(value) {
    if (!value) return "";
    try {
        return new Intl.DateTimeFormat("id-ID", {
            timeZone: "Asia/Jakarta",
            hour: "2-digit",
            minute: "2-digit"
        }).format(new Date(value));
    } catch {
        return "";
    }
}

function formatDateDivider(dateStr) {
    if (!dateStr) return "";
    try {
        const d = new Date(dateStr);
        const now = new Date();
        const isToday = d.toDateString() === now.toDateString();
        if (isToday) return "Hari ini";
        const yesterday = new Date(now);
        yesterday.setDate(now.getDate() - 1);
        if (d.toDateString() === yesterday.toDateString()) return "Kemarin";
        return new Intl.DateTimeFormat("id-ID", {
            timeZone: "Asia/Jakarta",
            day: "numeric",
            month: "short",
            year: "numeric"
        }).format(d);
    } catch {
        return "";
    }
}

function playNotificationChime() {
    try {
        const AudioContextClass = window.AudioContext || window.webkitAudioContext;
        if (!AudioContextClass) return;
        const ctx = new AudioContextClass();
        const now = ctx.currentTime;

        const osc1 = ctx.createOscillator();
        const osc2 = ctx.createOscillator();
        const gain = ctx.createGain();

        osc1.type = "sine";
        osc1.frequency.setValueAtTime(523.25, now);
        osc1.frequency.exponentialRampToValueAtTime(659.25, now + 0.1);

        osc2.type = "sine";
        osc2.frequency.setValueAtTime(659.25, now + 0.08);
        osc2.frequency.exponentialRampToValueAtTime(783.99, now + 0.2);

        gain.gain.setValueAtTime(0.07, now);
        gain.gain.exponentialRampToValueAtTime(0.001, now + 0.3);

        osc1.connect(gain);
        osc2.connect(gain);
        gain.connect(ctx.destination);

        osc1.start(now);
        osc2.start(now + 0.08);
        osc1.stop(now + 0.3);
        osc2.stop(now + 0.3);
    } catch (_) {}
}

async function copyTextToClipboard(text) {
    if (navigator.clipboard?.writeText) {
        await navigator.clipboard.writeText(text);
        return true;
    }
    const ta = document.createElement("textarea");
    ta.value = text;
    ta.style.position = "fixed";
    ta.style.opacity = "0";
    document.body.appendChild(ta);
    ta.select();
    const ok = document.execCommand("copy");
    document.body.removeChild(ta);
    return ok;
}

const references = {
    ticket: ["tickets.view", "/tiket-servis/"],
    device: ["devices.view", "/perangkat"],
    part: ["inventory.view", "/sparepart"],
    user: [null, "/chat"]
};

function CodeBlockSnippet({ lang, content, isOwnMessage }) {
    const [copied, setCopied] = useState(false);

    const handleCopy = async (e) => {
        e.stopPropagation();
        try {
            await copyTextToClipboard(content);
            setCopied(true);
            setTimeout(() => setCopied(false), 1600);
        } catch {
            toast.error("Gagal menyalin potongan kode");
        }
    };

    return (
        <div
            className={`my-1.5 rounded-xl overflow-hidden border text-left ${
                isOwnMessage
                    ? "bg-slate-950/35 border-white/20"
                    : "bg-slate-900 border-slate-800"
            }`}
        >
            <div
                className={`flex items-center justify-between gap-2 px-2.5 py-1 text-4xs font-mono uppercase tracking-wider border-b ${
                    isOwnMessage
                        ? "bg-slate-950/35 text-blue-100/90 border-white/15"
                        : "bg-slate-800/90 text-slate-300 border-slate-700"
                }`}
            >
                <span className="inline-flex items-center gap-1 font-semibold">
                    <Code2 className="w-3 h-3 shrink-0" />
                    <span>{lang || "code"}</span>
                </span>
                <button
                    type="button"
                    onClick={handleCopy}
                    className="inline-flex items-center gap-1 px-1.5 py-0.5 rounded hover:bg-white/10 text-slate-200 transition-colors cursor-pointer normal-case"
                    title="Salin kode"
                >
                    {copied ? <Check className="w-3 h-3 text-emerald-300" /> : <Copy className="w-3 h-3" />}
                    <span>{copied ? "Disalin" : "Salin"}</span>
                </button>
            </div>
            <pre className="p-2.5 text-2xs sm:text-xs font-mono leading-relaxed text-slate-100 overflow-x-auto custom-scrollbar whitespace-pre">
                <code>{content}</code>
            </pre>
        </div>
    );
}

function MessageBody({ body, hasPermission, startChat, isOwnMessage }) {
    const blocks = parseMessageBlocks(body);

    const renderReference = (token, key) => {
        const { refType: type, id, label: rawLabel } = token;

        if (type === "user") {
            const displayUser = rawLabel ? `@${rawLabel}` : `@Staf #${id}`;
            return (
                <button
                    type="button"
                    key={key}
                    onClick={(e) => {
                        e.stopPropagation();
                        startChat(Number(id));
                    }}
                    className={`inline-flex items-center gap-1 px-1.5 py-0.5 my-0.5 rounded-lg text-2xs sm:text-xs font-semibold transition-all cursor-pointer align-baseline ${
                        isOwnMessage
                            ? "bg-white/20 hover:bg-white/30 text-white border border-white/30 shadow-2xs"
                            : "bg-purple-50 hover:bg-purple-100 text-purple-700 border border-purple-200 shadow-2xs"
                    }`}
                    title={`Buka chat dengan staf #${id}`}
                >
                    <User className="w-3 h-3 shrink-0" />
                    <span>{displayUser}</span>
                </button>
            );
        }

        const [permission, base] = references[type];
        const isPermitted = !permission || hasPermission(permission);

        if (!isPermitted) {
            const fallbackLabel = rawLabel || `#${id}`;
            return (
                <span
                    key={key}
                    className={`inline-flex items-center gap-1 px-1.5 py-0.5 my-0.5 rounded-lg text-2xs sm:text-xs italic cursor-not-allowed opacity-80 align-baseline ${
                        isOwnMessage
                            ? "bg-black/20 text-blue-100 border border-white/20"
                            : "bg-slate-100 text-slate-500 border border-slate-200"
                    }`}
                    title="Akses terbatas: Anda tidak memiliki izin untuk melihat modul ini"
                >
                    <Lock className="w-2.5 h-2.5 shrink-0" />
                    <span>[{type.toUpperCase()} {fallbackLabel}]</span>
                </span>
            );
        }

        if (type === "ticket") {
            const displayTicket = rawLabel ? `Tiket ${rawLabel}` : `Tiket #${id}`;
            return (
                <Link
                    key={key}
                    to={`${base}${id}`}
                    onClick={(e) => e.stopPropagation()}
                    className={`inline-flex items-center gap-1 px-2 py-0.5 my-0.5 rounded-lg text-2xs sm:text-xs font-bold transition-all align-baseline ${
                        isOwnMessage
                            ? "bg-white/20 hover:bg-white/30 text-white border border-white/30 shadow-2xs"
                            : "bg-blue-50 hover:bg-blue-100 text-blue-700 border border-blue-200 shadow-2xs"
                    }`}
                    title={`Buka detail tiket servis ${id}`}
                >
                    <Ticket className="w-3 h-3 shrink-0" />
                    <span>{displayTicket}</span>
                </Link>
            );
        }

        if (type === "device") {
            const displayDevice = rawLabel ? `Perangkat ${rawLabel}` : `Perangkat #${id}`;
            const targetUrl = rawLabel ? `${base}?search=${encodeURIComponent(rawLabel)}` : base;
            return (
                <Link
                    key={key}
                    to={targetUrl}
                    onClick={(e) => e.stopPropagation()}
                    className={`inline-flex items-center gap-1 px-2 py-0.5 my-0.5 rounded-lg text-2xs sm:text-xs font-bold transition-all align-baseline ${
                        isOwnMessage
                            ? "bg-white/20 hover:bg-white/30 text-white border border-white/30 shadow-2xs"
                            : "bg-slate-100 hover:bg-slate-200 text-slate-800 border border-slate-300 shadow-2xs"
                    }`}
                    title="Buka master perangkat"
                >
                    <MonitorSmartphone className="w-3 h-3 shrink-0" />
                    <span>{displayDevice}</span>
                </Link>
            );
        }

        if (type === "part") {
            const displayPart = rawLabel ? `Part ${rawLabel}` : `Part #${id}`;
            const targetUrl = rawLabel ? `${base}?search=${encodeURIComponent(rawLabel)}` : base;
            return (
                <Link
                    key={key}
                    to={targetUrl}
                    onClick={(e) => e.stopPropagation()}
                    className={`inline-flex items-center gap-1 px-2 py-0.5 my-0.5 rounded-lg text-2xs sm:text-xs font-bold transition-all align-baseline ${
                        isOwnMessage
                            ? "bg-white/20 hover:bg-white/30 text-white border border-white/30 shadow-2xs"
                            : "bg-amber-50 hover:bg-amber-100 text-amber-800 border border-amber-200 shadow-2xs"
                    }`}
                    title="Buka katalog suku cadang"
                >
                    <Wrench className="w-3 h-3 shrink-0" />
                    <span>{displayPart}</span>
                </Link>
            );
        }

        return null;
    };

    return (
        <div className="space-y-1 text-[13.5px] sm:text-sm leading-[1.45] min-w-0">
            {blocks.map((block, bIdx) => {
                if (block.type === "codeblock") {
                    return (
                        <CodeBlockSnippet
                            key={bIdx}
                            lang={block.lang}
                            content={block.content}
                            isOwnMessage={isOwnMessage}
                        />
                    );
                }

                return (
                    <div
                        key={bIdx}
                        className="whitespace-pre-wrap break-words [overflow-wrap:anywhere]"
                    >
                        {block.tokens.map((token, tIdx) => {
                            const key = `${bIdx}-${tIdx}`;
                            if (token.type === "ref") {
                                return renderReference(token, key);
                            }
                            if (token.type === "code") {
                                return (
                                    <code
                                        key={key}
                                        className={`font-mono text-[0.82em] px-1.5 py-0.5 rounded-md border break-words [overflow-wrap:anywhere] ${
                                            isOwnMessage
                                                ? "bg-slate-950/30 text-blue-50 border-white/20"
                                                : "bg-slate-100 text-slate-800 border-slate-200"
                                        }`}
                                    >
                                        {token.content}
                                    </code>
                                );
                            }
                            if (token.type === "html") {
                                return (
                                    <code
                                        key={key}
                                        className={`font-mono text-[0.82em] px-1.5 py-0.5 rounded-md border break-words [overflow-wrap:anywhere] ${
                                            isOwnMessage
                                                ? "bg-slate-950/35 text-amber-100 border-amber-200/30"
                                                : "bg-rose-50/90 text-rose-700 border-rose-200/80"
                                        }`}
                                        title="Teks HTML ditampilkan aman sebagai teks mentah"
                                    >
                                        {token.content}
                                    </code>
                                );
                            }
                            if (token.type === "url") {
                                return (
                                    <a
                                        key={key}
                                        href={token.href}
                                        target="_blank"
                                        rel="noopener noreferrer"
                                        onClick={(e) => e.stopPropagation()}
                                        className={`underline underline-offset-2 break-all transition-opacity hover:opacity-80 ${
                                            isOwnMessage ? "text-blue-100" : "text-blue-600"
                                        }`}
                                    >
                                        {token.content}
                                    </a>
                                );
                            }
                            return <span key={key}>{token.content}</span>;
                        })}
                    </div>
                );
            })}
        </div>
    );
}

export default function Chat() {
    const { user, hasPermission } = useAuth();
    const [searchParams, setSearchParams] = useSearchParams();
    const [chats, setChats] = useState([]);
    const [users, setUsers] = useState([]);
    const [selected, setSelected] = useState(() => {
        const idParam = searchParams.get("id");
        return idParam && Number.isSafeInteger(Number(idParam)) ? Number(idParam) : null;
    });
    const [messages, setMessages] = useState([]);
    const [draft, setDraft] = useState("");
    const [query, setQuery] = useState("");
    const [older, setOlder] = useState(false);
    const [busy, setBusy] = useState(false);
    const [loadingOlder, setLoadingOlder] = useState(false);
    const [isReferenceModalOpen, setIsReferenceModalOpen] = useState(false);
    const [showScrollBottom, setShowScrollBottom] = useState(false);
    const [unreadBelowCount, setUnreadBelowCount] = useState(0);

    // Edit, Forward, Share, & Mobile Tap-Action States
    const [editingMessage, setEditingMessage] = useState(null);
    const [forwardingMessage, setForwardingMessage] = useState(null);
    const [shareMenuMessageId, setShareMenuMessageId] = useState(null);
    const [activeMessageId, setActiveMessageId] = useState(null);
    const [highlightedMessageId, setHighlightedMessageId] = useState(null);

    const messagesContainerRef = useRef(null);
    const messagesEndRef = useRef(null);
    const textareaRef = useRef(null);
    const draftBeforeEditRef = useRef("");
    const activeChatIdRef = useRef(selected);
    activeChatIdRef.current = selected;

    // Persist unsent drafts per chat in sessionStorage
    const getDraftKey = (chatId) => `yvs_chat_draft_${chatId}`;

    const handleSelectChat = useCallback((chatId) => {
        setEditingMessage(null);
        setShareMenuMessageId(null);
        setActiveMessageId(null);
        setSelected(chatId);
        if (chatId) {
            setSearchParams({ id: String(chatId) }, { replace: true });
        } else {
            setSearchParams({}, { replace: true });
        }
    }, [setSearchParams]);

    // Restore saved draft when switching chats
    useEffect(() => {
        if (!selected) {
            setDraft("");
            return;
        }
        try {
            const saved = sessionStorage.getItem(getDraftKey(selected)) || "";
            setDraft(saved);
        } catch {
            setDraft("");
        }
    }, [selected]);

    // Save draft while typing (only when not editing an existing message)
    useEffect(() => {
        if (!selected || editingMessage) return;
        try {
            if (draft) {
                sessionStorage.setItem(getDraftKey(selected), draft);
            } else {
                sessionStorage.removeItem(getDraftKey(selected));
            }
        } catch (_) {}
    }, [draft, selected, editingMessage]);

    // Auto-resize composer textarea cleanly (1 to ~5 lines)
    useEffect(() => {
        const el = textareaRef.current;
        if (!el) return;
        el.style.height = "auto";
        const nextHeight = Math.min(Math.max(el.scrollHeight, 40), 132);
        el.style.height = `${nextHeight}px`;
    }, [draft, selected, editingMessage]);

    // Dismiss popovers on outside click / Escape
    useEffect(() => {
        const handleGlobalKey = (e) => {
            if (e.key === "Escape") {
                if (shareMenuMessageId) {
                    setShareMenuMessageId(null);
                } else if (editingMessage && !forwardingMessage && !isReferenceModalOpen) {
                    cancelEditMessage();
                } else if (activeMessageId) {
                    setActiveMessageId(null);
                }
            }
        };
        window.addEventListener("keydown", handleGlobalKey);
        return () => window.removeEventListener("keydown", handleGlobalKey);
    }, [shareMenuMessageId, editingMessage, forwardingMessage, isReferenceModalOpen, activeMessageId]);

    useEffect(() => {
        const idParam = searchParams.get("id");
        if (idParam && Number.isSafeInteger(Number(idParam))) {
            const parsed = Number(idParam);
            if (parsed !== activeChatIdRef.current) {
                setSelected(parsed);
            }
        }
    }, [searchParams]);

    const refreshChats = useCallback(async () => {
        try {
            const res = await api.get("/chat", { skipCache: true });
            setChats(res.data || []);
        } catch {
            toast.error("Gagal memuat percakapan tim");
        }
    }, []);

    const scrollToBottom = (behavior = "smooth") => {
        messagesEndRef.current?.scrollIntoView({ behavior });
        setUnreadBelowCount(0);
        setShowScrollBottom(false);
    };

    const handleScroll = () => {
        const container = messagesContainerRef.current;
        if (!container) return;
        const distanceFromBottom = container.scrollHeight - container.scrollTop - container.clientHeight;
        const isScrolledUp = distanceFromBottom > 140;
        setShowScrollBottom(isScrolledUp);
        if (!isScrolledUp) {
            setUnreadBelowCount(0);
        }
    };

    const loadMessages = useCallback(async (id, before = null, { preserveScroll = false } = {}) => {
        if (!id) return;
        if (before) setLoadingOlder(true);

        const scrollContainer = messagesContainerRef.current;
        const previousScrollHeight = scrollContainer ? scrollContainer.scrollHeight : 0;

        try {
            const res = await api.get(`/chat/${id}/messages`, {
                params: before ? { before } : {},
                skipCache: true
            });
            const rows = res.data || [];

            if (before) {
                setMessages(prev => [...rows, ...prev]);
                setOlder(rows.length === 50);

                setTimeout(() => {
                    if (scrollContainer) {
                        scrollContainer.scrollTop = scrollContainer.scrollHeight - previousScrollHeight;
                    }
                }, 20);
            } else {
                setMessages(rows);
                setOlder(rows.length === 50);

                if (!preserveScroll) {
                    setTimeout(() => {
                        scrollToBottom("smooth");
                    }, 50);
                }

                await api.patch(`/chat/${id}/read`);
                setChats(prev => prev.map(c => c.id === id ? { ...c, isUnread: false, unreadCount: 0, lastReadAt: new Date().toISOString() } : c));
            }
        } catch {
            toast.error("Gagal memuat riwayat pesan");
        } finally {
            if (before) setLoadingOlder(false);
        }
    }, []);

    useEffect(() => {
        refreshChats();
    }, [refreshChats]);

    useEffect(() => {
        if (selected) {
            loadMessages(selected);
        } else {
            setMessages([]);
        }
    }, [selected, loadMessages]);

    useEffect(() => {
        let active = true;
        api.get("/chat/users", { params: { q: query }, skipCache: true })
            .then(res => {
                if (active) setUsers(res.data || []);
            })
            .catch(() => {});
        return () => { active = false; };
    }, [query]);

    // Reactive realtime sync for chat events (handles both new messages and live edits)
    useRealtimeEvent("chat:updated", (data) => {
        refreshChats();

        if (data.action === "edited") {
            if (activeChatIdRef.current && data.chatId === activeChatIdRef.current && data.message) {
                setMessages((prev) =>
                    prev.map((m) => (m.id === data.message.id ? { ...m, ...data.message } : m))
                );
            }
            return;
        }

        if (activeChatIdRef.current && data.chatId === activeChatIdRef.current) {
            const container = messagesContainerRef.current;
            const isScrolledUp = container ? (container.scrollHeight - container.scrollTop - container.clientHeight > 140) : false;
            loadMessages(activeChatIdRef.current, null, { preserveScroll: isScrolledUp });
            if (isScrolledUp && data.senderId !== user?.id) {
                setUnreadBelowCount(prev => prev + 1);
            }
        } else if (data.senderId && data.senderId !== user?.id) {
            playNotificationChime();
            toast((t) => (
                <div
                    onClick={() => { handleSelectChat(data.chatId); toast.dismiss(t.id); }}
                    className="cursor-pointer max-w-xs"
                >
                    <p className="font-bold text-xs text-slate-900 flex items-center gap-1.5">
                        <MessageSquare className="w-3.5 h-3.5 text-blue-600 shrink-0" />
                        <span className="truncate">{data.senderName || "Rekan Kerja"}</span>
                    </p>
                    <p className="text-2xs text-slate-600 mt-0.5 line-clamp-2">
                        {formatMessageSnippet(data.bodySnippet)}
                    </p>
                </div>
            ), { duration: 4000, id: `chat-notif-${data.chatId}` });
        }
    });

    const startChat = async (targetUserId) => {
        try {
            const res = await api.post("/chat", { user_id: targetUserId });
            await refreshChats();
            handleSelectChat(res.data.id);
            setQuery("");
        } catch (err) {
            toast.error(err.response?.data?.message || "Gagal membuka percakapan");
        }
    };

    const startEditMessage = (message) => {
        if (!editingMessage) {
            draftBeforeEditRef.current = draft;
        }
        setEditingMessage(message);
        setDraft(message.body || "");
        setShareMenuMessageId(null);
        setActiveMessageId(null);
        setTimeout(() => {
            const el = textareaRef.current;
            if (el) {
                el.focus();
                el.setSelectionRange(el.value.length, el.value.length);
            }
        }, 40);
    };

    const cancelEditMessage = () => {
        setEditingMessage(null);
        setDraft(draftBeforeEditRef.current || "");
        draftBeforeEditRef.current = "";
        setTimeout(() => textareaRef.current?.focus(), 40);
    };

    const handleSendMessage = async (e) => {
        if (e) e.preventDefault();
        const trimmed = draft.trim();
        if (!trimmed || busy || !selected) return;

        setBusy(true);
        try {
            if (editingMessage) {
                if (trimmed === editingMessage.body) {
                    cancelEditMessage();
                    return;
                }
                const res = await api.patch(`/chat/${selected}/messages/${editingMessage.id}`, { body: trimmed });
                const updated = res.data;
                setMessages((prev) => prev.map((m) => (m.id === updated.id ? updated : m)));
                setEditingMessage(null);
                setDraft(draftBeforeEditRef.current || "");
                draftBeforeEditRef.current = "";
                setHighlightedMessageId(updated.id);
                setTimeout(() => setHighlightedMessageId(null), 1800);
                toast.success("Pesan diperbarui");
                await refreshChats();
            } else {
                await api.post(`/chat/${selected}/messages`, { body: trimmed });
                setDraft("");
                try {
                    sessionStorage.removeItem(getDraftKey(selected));
                } catch (_) {}
                await loadMessages(selected);
                await refreshChats();
                setTimeout(() => {
                    scrollToBottom("smooth");
                }, 50);
            }
        } catch (err) {
            toast.error(err.response?.data?.message || (editingMessage ? "Gagal mengedit pesan" : "Gagal mengirim pesan"));
        } finally {
            setBusy(false);
        }
    };

    const handleForwardMessage = async (message, targetUserIds) => {
        try {
            const res = await api.post(`/chat/${selected}/messages/${message.id}/forward`, {
                target_user_ids: targetUserIds
            });
            const count = res.data?.forwarded?.length || targetUserIds.length;
            toast.success(`Pesan diteruskan ke ${count} rekan staf`);
            await refreshChats();
            if (count === 1 && res.data?.forwarded?.[0]?.chatId === selected) {
                await loadMessages(selected);
            }
        } catch (err) {
            toast.error(err.response?.data?.message || "Gagal meneruskan pesan");
            throw err;
        }
    };

    const handleShareMessage = async (message) => {
        const shareText = formatMessageForShare(message, { includeMeta: false });
        try {
            const shared = await DeviceService.shareContent("Pesan Tim YVS Computer", shareText);
            if (shared) {
                setShareMenuMessageId(null);
                setActiveMessageId(null);
                return;
            }
        } catch (_) {
            // Fall through to inline share popover
        }
        setShareMenuMessageId((prev) => (prev === message.id ? null : message.id));
    };

    const handleCopyMessage = async (message, { includeMeta = false } = {}) => {
        try {
            const text = formatMessageForShare(message, { includeMeta });
            await copyTextToClipboard(text);
            toast.success(includeMeta ? "Pesan & info pengirim disalin" : "Pesan disalin");
            setShareMenuMessageId(null);
            setActiveMessageId(null);
        } catch {
            toast.error("Gagal menyalin pesan");
        }
    };

    const handleShareToWhatsApp = (message) => {
        const text = formatMessageForShare(message, { includeMeta: true });
        window.open(`https://wa.me/?text=${encodeURIComponent(text)}`, "_blank", "noopener,noreferrer");
        setShareMenuMessageId(null);
        setActiveMessageId(null);
    };

    const handleKeyDown = (e) => {
        if (e.key === "Enter" && !e.shiftKey) {
            e.preventDefault();
            handleSendMessage();
        }
    };

    const handleInsertReference = ({ type, id, label }) => {
        const token = label ? `[[${type}:${id}|${label}]]` : `[[${type}:${id}]]`;
        setDraft(prev => {
            const cursor = textareaRef.current?.selectionStart ?? prev.length;
            const before = prev.slice(0, cursor);
            const after = prev.slice(cursor);
            const spaceBefore = before.length > 0 && !before.endsWith(" ") ? " " : "";
            const spaceAfter = after.length > 0 && !after.startsWith(" ") ? " " : " ";
            return `${before}${spaceBefore}${token}${spaceAfter}${after}`;
        });
        setTimeout(() => textareaRef.current?.focus(), 50);
    };

    const exportChat = async (format) => {
        try {
            const res = await api.get(`/chat/${selected}/export`, {
                params: { format },
                responseType: "blob",
                skipCache: true
            });
            const filename = `yvs-chat-${selected}.${format}`;
            const file = new File([res.data], filename, {
                type: format === "json" ? "application/json" : "text/plain"
            });

            if (navigator.canShare && navigator.canShare({ files: [file] })) {
                try {
                    await navigator.share({
                        files: [file],
                        title: `Ekspor Chat YVS #${selected}`,
                        text: `Salinan arsip percakapan tim Yangversa Computer #${selected}`
                    });
                    toast.success("Dokumen chat berhasil dibagikan!");
                    return;
                } catch (shareErr) {
                    if (shareErr.name === "AbortError") return;
                }
            }

            const url = URL.createObjectURL(res.data);
            const link = document.createElement("a");
            link.href = url;
            link.download = filename;
            document.body.appendChild(link);
            link.click();
            setTimeout(() => {
                document.body.removeChild(link);
                URL.revokeObjectURL(url);
            }, 1000);
            toast.success(`Arsip chat .${format.toUpperCase()} berhasil diunduh!`);
        } catch {
            toast.error("Gagal mengekspor riwayat percakapan");
        }
    };

    const currentChat = chats.find(c => c.id === selected);
    const otherUser = currentChat?.other;

    const renderMessageActions = (m, isOwn) => {
        const isOpen = activeMessageId === m.id || shareMenuMessageId === m.id;
        return (
            <div
                className={`flex items-center gap-0.5 shrink-0 px-1 py-0.5 rounded-full bg-white/95 border border-slate-200/80 shadow-xs transition-opacity duration-150 ${
                    isOpen
                        ? "opacity-100 pointer-events-auto"
                        : "opacity-0 pointer-events-none sm:pointer-events-auto sm:group-hover:opacity-100 sm:group-focus-within:opacity-100"
                } absolute -top-9 z-20 ${isOwn ? "right-0" : "left-9"} sm:static`}
                onClick={(e) => e.stopPropagation()}
            >
                {isOwn && (
                    <button
                        type="button"
                        onClick={() => startEditMessage(m)}
                        className="p-1 rounded-full text-slate-400 hover:text-blue-600 hover:bg-blue-50 transition-colors cursor-pointer"
                        title="Edit pesan"
                        aria-label="Edit pesan"
                    >
                        <Pencil className="w-3.5 h-3.5" />
                    </button>
                )}
                <button
                    type="button"
                    onClick={() => {
                        setForwardingMessage(m);
                        setShareMenuMessageId(null);
                        setActiveMessageId(null);
                    }}
                    className="p-1 rounded-full text-slate-400 hover:text-blue-600 hover:bg-blue-50 transition-colors cursor-pointer"
                    title="Teruskan ke rekan lain"
                    aria-label="Teruskan pesan"
                >
                    <Forward className="w-3.5 h-3.5" />
                </button>
                <button
                    type="button"
                    onClick={() => handleShareMessage(m)}
                    className={`p-1 rounded-full transition-colors cursor-pointer ${
                        shareMenuMessageId === m.id
                            ? "text-blue-600 bg-blue-50"
                            : "text-slate-400 hover:text-blue-600 hover:bg-blue-50"
                    }`}
                    title="Bagikan pesan"
                    aria-label="Bagikan pesan"
                >
                    <Share2 className="w-3.5 h-3.5" />
                </button>
                <button
                    type="button"
                    onClick={() => handleCopyMessage(m)}
                    className="p-1 rounded-full text-slate-400 hover:text-slate-700 hover:bg-slate-100 transition-colors cursor-pointer"
                    title="Salin teks"
                    aria-label="Salin pesan"
                >
                    <Copy className="w-3.5 h-3.5" />
                </button>

                {/* Desktop / Fallback Share Popover */}
                {shareMenuMessageId === m.id && (
                    <div
                        className={`absolute bottom-full mb-1.5 z-30 w-48 rounded-xl bg-white border border-slate-200 shadow-lg py-1 text-left ${
                            isOwn ? "right-0" : "left-0"
                        }`}
                    >
                        <button
                            type="button"
                            onClick={() => handleCopyMessage(m, { includeMeta: false })}
                            className="w-full px-3 py-2 text-xs text-slate-700 hover:bg-slate-50 flex items-center gap-2 cursor-pointer"
                        >
                            <Copy className="w-3.5 h-3.5 text-slate-500 shrink-0" />
                            <span>Salin isi pesan</span>
                        </button>
                        <button
                            type="button"
                            onClick={() => handleCopyMessage(m, { includeMeta: true })}
                            className="w-full px-3 py-2 text-xs text-slate-700 hover:bg-slate-50 flex items-center gap-2 cursor-pointer"
                        >
                            <MessageSquare className="w-3.5 h-3.5 text-slate-500 shrink-0" />
                            <span>Salin + pengirim</span>
                        </button>
                        <button
                            type="button"
                            onClick={() => handleShareToWhatsApp(m)}
                            className="w-full px-3 py-2 text-xs text-emerald-700 hover:bg-emerald-50 flex items-center gap-2 font-medium cursor-pointer"
                        >
                            <ExternalLink className="w-3.5 h-3.5 text-emerald-600 shrink-0" />
                            <span>Bagikan via WhatsApp</span>
                        </button>
                    </div>
                )}
            </div>
        );
    };

    return (
        <div className="w-full h-[calc(100dvh-7.25rem)] sm:h-[calc(100dvh-7.75rem)] lg:h-[calc(100dvh-8rem)] min-h-[520px] flex flex-col md:flex-row overflow-hidden rounded-2xl border border-slate-200/90 bg-white shadow-xs">
            {/* Sidebar List */}
            <aside className={`w-full md:w-80 lg:w-[340px] xl:w-96 shrink-0 border-b md:border-b-0 md:border-r border-slate-200 flex-col bg-white ${selected ? "hidden md:flex" : "flex"}`}>
                <div className="p-3.5 sm:p-4 border-b border-slate-200 bg-slate-50/70 shrink-0">
                    <div className="flex items-center justify-between">
                        <div className="flex items-center gap-2">
                            <div className="w-8 h-8 rounded-xl bg-blue-600 text-white flex items-center justify-center shadow-xs">
                                <MessageSquare className="w-4 h-4" />
                            </div>
                            <div>
                                <h1 className="font-extrabold text-slate-900 text-sm sm:text-base leading-tight">
                                    Chat Internal
                                </h1>
                                <p className="text-2xs text-slate-500 font-medium">Koordinasi Staf & Tim</p>
                            </div>
                        </div>
                        <span className="text-2xs font-bold px-2 py-0.5 rounded-full bg-blue-100 text-blue-700 border border-blue-200/60 shadow-2xs">
                            1-on-1 Direct
                        </span>
                    </div>

                    <div className="relative mt-3">
                        <Search className="w-4 h-4 text-slate-400 absolute left-3 top-1/2 -translate-y-1/2 pointer-events-none" />
                        <input
                            type="text"
                            className="w-full pl-9 pr-8 py-2 bg-white border border-slate-200 rounded-xl text-xs outline-none focus:ring-2 focus:ring-blue-500/20 focus:border-blue-500 transition-all placeholder:text-slate-400 shadow-2xs"
                            placeholder="Cari nama staf atau username..."
                            value={query}
                            onChange={(e) => setQuery(e.target.value)}
                        />
                        {query && (
                            <button
                                type="button"
                                onClick={() => setQuery("")}
                                className="absolute right-2.5 top-1/2 -translate-y-1/2 p-0.5 text-slate-400 hover:text-slate-600 cursor-pointer"
                            >
                                <X className="w-3.5 h-3.5" />
                            </button>
                        )}
                    </div>
                </div>

                {/* Conversation / User List */}
                <div className="overflow-y-auto flex-1 min-h-0 divide-y divide-slate-100 custom-scrollbar">
                    {query ? (
                        users.length === 0 ? (
                            <div className="p-8 text-center text-slate-400">
                                <User className="w-8 h-8 mx-auto text-slate-300 mb-2" />
                                <p className="text-xs font-semibold">Staf tidak ditemukan</p>
                                <p className="text-2xs text-slate-400 mt-0.5">Pastikan ejaan nama atau username sudah benar.</p>
                            </div>
                        ) : (
                            users.map((person) => (
                                <button
                                    key={person.id}
                                    type="button"
                                    onClick={() => startChat(person.id)}
                                    className="w-full text-left px-4 py-3 hover:bg-blue-50/70 transition-colors flex items-center gap-3 cursor-pointer group"
                                >
                                    <div className="w-9 h-9 rounded-full bg-gradient-to-tr from-blue-100 to-indigo-100 text-blue-700 font-extrabold text-xs flex items-center justify-center shrink-0 border border-blue-200/60 shadow-2xs group-hover:scale-105 transition-transform">
                                        {person.nama ? person.nama.charAt(0).toUpperCase() : "U"}
                                    </div>
                                    <div className="min-w-0 flex-1">
                                        <p className="font-bold text-xs text-slate-900 truncate group-hover:text-blue-700 transition-colors">
                                            {person.nama}
                                        </p>
                                        <p className="text-2xs text-slate-500 truncate mt-0.5">
                                            @{person.username || "staf"} &bull; <span className="uppercase font-semibold">{person.role || "Staf"}</span>
                                        </p>
                                    </div>
                                </button>
                            ))
                        )
                    ) : chats.length === 0 ? (
                        <div className="p-8 text-center text-slate-400">
                            <MessageSquare className="w-10 h-10 mx-auto text-slate-300 mb-2" />
                            <p className="text-xs font-bold text-slate-700">Belum ada percakapan aktif</p>
                            <p className="text-2xs text-slate-400 mt-1 max-w-[200px] mx-auto leading-relaxed">
                                Gunakan kolom pencarian di atas untuk memulai koordinasi dengan rekan kerja.
                            </p>
                        </div>
                    ) : (
                        chats.map((chat) => {
                            const isCurrent = selected === chat.id;
                            const partnerName = chat.other?.nama || "Mantan Staf";
                            const snippet = formatMessageSnippet(chat.lastMessage?.body);
                            const unreadCount = chat.unreadCount || (chat.isUnread ? 1 : 0);

                            return (
                                <button
                                    key={chat.id}
                                    type="button"
                                    onClick={() => handleSelectChat(chat.id)}
                                    className={`w-full text-left px-3.5 sm:px-4 py-3 transition-all flex items-center gap-3 cursor-pointer relative group ${
                                        isCurrent
                                            ? "bg-blue-50/90 border-l-4 border-blue-600 shadow-2xs"
                                            : "hover:bg-slate-50 border-l-4 border-transparent"
                                    }`}
                                >
                                    <div className="relative shrink-0">
                                        <div className={`w-10 h-10 rounded-full font-extrabold text-xs flex items-center justify-center border shadow-2xs transition-transform group-hover:scale-105 ${
                                            isCurrent
                                                ? "bg-blue-600 text-white border-blue-700 ring-2 ring-blue-500/20"
                                                : "bg-slate-100 text-slate-700 border-slate-200"
                                        }`}>
                                            {partnerName.charAt(0).toUpperCase()}
                                        </div>
                                        {chat.isUnread && (
                                            <span className="absolute -top-0.5 -right-0.5 w-3 h-3 rounded-full bg-blue-600 ring-2 ring-white animate-pulse" />
                                        )}
                                    </div>

                                    <div className="min-w-0 flex-1">
                                        <div className="flex items-center justify-between gap-1 mb-0.5">
                                            <p className={`text-xs truncate ${chat.isUnread ? "font-black text-slate-900" : isCurrent ? "font-bold text-blue-900" : "font-bold text-slate-800"}`}>
                                                {partnerName}
                                            </p>
                                            <span className="text-4xs font-mono text-slate-400 shrink-0">
                                                {formatTimestamp(chat.updatedAt)}
                                            </span>
                                        </div>
                                        <div className="flex items-center justify-between gap-2">
                                            <p className={`text-2xs truncate ${chat.isUnread ? "font-bold text-slate-900" : "text-slate-500"}`}>
                                                {snippet}
                                            </p>
                                            {chat.isUnread && (
                                                <span className="shrink-0 px-1.5 py-0.5 rounded-full bg-blue-600 text-white text-4xs font-black shadow-xs">
                                                    {unreadCount > 99 ? "99+" : unreadCount}
                                                </span>
                                            )}
                                        </div>
                                    </div>
                                </button>
                            );
                        })
                    )}
                </div>
            </aside>

            {/* Conversation Window */}
            <section
                className={`flex-1 min-w-0 flex flex-col bg-slate-50/60 relative ${selected ? "flex" : "hidden md:flex"}`}
                onClick={() => {
                    if (shareMenuMessageId) setShareMenuMessageId(null);
                    if (activeMessageId) setActiveMessageId(null);
                }}
            >
                {selected ? (
                    <>
                        {/* Conversation Header */}
                        <header className="px-4 py-3 border-b border-slate-200 bg-white flex items-center justify-between gap-2 shrink-0 shadow-2xs z-10">
                            <div className="flex items-center gap-3 min-w-0 flex-1">
                                <button
                                    type="button"
                                    onClick={() => handleSelectChat(null)}
                                    className="md:hidden p-1.5 -ml-1 text-slate-500 hover:text-slate-800 hover:bg-slate-100 rounded-xl transition-colors cursor-pointer"
                                    title="Kembali ke daftar percakapan"
                                >
                                    <ArrowLeft className="w-5 h-5" />
                                </button>

                                <div className="w-9 h-9 rounded-full bg-gradient-to-tr from-blue-600 to-indigo-600 text-white font-extrabold text-xs flex items-center justify-center shrink-0 shadow-xs">
                                    {otherUser?.nama ? otherUser.nama.charAt(0).toUpperCase() : "U"}
                                </div>

                                <div className="min-w-0 flex-1">
                                    <h2 className="font-extrabold text-xs sm:text-sm text-slate-900 truncate">
                                        {otherUser?.nama || "Percakapan Tim"}
                                    </h2>
                                    <p className="text-2xs text-slate-500 truncate flex items-center gap-1.5 mt-0.5">
                                        <span>@{otherUser?.username || "staf"}</span>
                                        <span>&bull;</span>
                                        <span className="px-1.5 py-0.5 rounded bg-slate-100 text-slate-700 font-bold uppercase text-4xs">
                                            {otherUser?.role || "Staf"}
                                        </span>
                                    </p>
                                </div>
                            </div>

                            {/* Export Actions */}
                            <div className="flex items-center gap-1 shrink-0">
                                <button
                                    type="button"
                                    onClick={() => exportChat("txt")}
                                    className="px-2.5 py-1.5 text-xs text-slate-600 hover:text-blue-600 hover:bg-blue-50 rounded-xl transition-colors flex items-center gap-1 font-semibold cursor-pointer border border-transparent hover:border-blue-200"
                                    title="Unduh Salinan Chat Teks (.TXT)"
                                >
                                    <Download className="w-3.5 h-3.5" />
                                    <span className="hidden sm:inline">TXT</span>
                                </button>
                                <button
                                    type="button"
                                    onClick={() => exportChat("json")}
                                    className="px-2.5 py-1.5 text-xs text-slate-600 hover:text-blue-600 hover:bg-blue-50 rounded-xl transition-colors flex items-center gap-1 font-semibold cursor-pointer border border-transparent hover:border-blue-200"
                                    title="Unduh Salinan Chat Data (.JSON)"
                                >
                                    <Download className="w-3.5 h-3.5" />
                                    <span className="hidden sm:inline">JSON</span>
                                </button>
                            </div>
                        </header>

                        {/* Messages Stream Container */}
                        <div
                            ref={messagesContainerRef}
                            onScroll={handleScroll}
                            className="flex-1 min-h-0 overflow-y-auto overflow-x-hidden px-3.5 py-4 sm:px-6 sm:py-5 space-y-1 custom-scrollbar relative"
                        >
                            {older && (
                                <div className="text-center pb-2">
                                    <button
                                        type="button"
                                        disabled={loadingOlder}
                                        onClick={() => loadMessages(selected, messages[0]?.id)}
                                        className="text-xs text-blue-600 hover:text-blue-800 font-semibold px-4 py-1.5 bg-white border border-slate-200 rounded-full shadow-2xs hover:bg-slate-50 transition-all disabled:opacity-50 cursor-pointer"
                                    >
                                        {loadingOlder ? "Memuat..." : "Muat riwayat pesan lebih lama"}
                                    </button>
                                </div>
                            )}

                            {messages.length === 0 ? (
                                <div className="h-full flex flex-col items-center justify-center text-center text-slate-400 py-12">
                                    <div className="w-12 h-12 rounded-2xl bg-slate-100 flex items-center justify-center text-slate-400 mb-3">
                                        <MessageSquare className="w-6 h-6" />
                                    </div>
                                    <p className="text-xs font-bold text-slate-700">Belum ada riwayat pesan</p>
                                    <p className="text-2xs text-slate-400 mt-1">Sapa rekan Anda untuk memulai koordinasi teknis.</p>
                                </div>
                            ) : (
                                messages.map((m, index) => {
                                    const isOwn = m.sender_id === user?.id;
                                    const prevMessage = messages[index - 1];
                                    const nextMessage = messages[index + 1];
                                    const dateDivider = formatDateDivider(m.created_at);
                                    const prevDateDivider = prevMessage ? formatDateDivider(prevMessage.created_at) : null;
                                    const nextDateDivider = nextMessage ? formatDateDivider(nextMessage.created_at) : null;
                                    const showDivider = dateDivider && dateDivider !== prevDateDivider;
                                    const nextShowsDivider = nextDateDivider && nextDateDivider !== dateDivider;

                                    const isFirstInBurst = showDivider || !prevMessage || prevMessage.sender_id !== m.sender_id;
                                    const isLastInBurst = nextShowsDivider || !nextMessage || nextMessage.sender_id !== m.sender_id;
                                    const isBeingEdited = editingMessage?.id === m.id;
                                    const isHighlighted = highlightedMessageId === m.id;

                                    // Compact inline timestamp for short single-line messages without codeblocks
                                    const isCompactInline =
                                        typeof m.body === "string" &&
                                        !m.body.includes("\n") &&
                                        !m.body.includes("```") &&
                                        m.body.length <= 44;

                                    // Symmetrical professional bubble corner radius per burst position
                                    const ownRadius = isFirstInBurst && isLastInBurst
                                        ? "rounded-[18px] rounded-br-[5px]"
                                        : isFirstInBurst
                                            ? "rounded-[18px] rounded-br-[6px]"
                                            : isLastInBurst
                                                ? "rounded-[18px] rounded-tr-[6px] rounded-br-[5px]"
                                                : "rounded-[18px] rounded-r-[6px]";

                                    const otherRadius = isFirstInBurst && isLastInBurst
                                        ? "rounded-[18px] rounded-bl-[5px]"
                                        : isFirstInBurst
                                            ? "rounded-[18px] rounded-bl-[6px]"
                                            : isLastInBurst
                                                ? "rounded-[18px] rounded-tl-[6px] rounded-bl-[5px]"
                                                : "rounded-[18px] rounded-l-[6px]";

                                    return (
                                        <div key={m.id} className={isFirstInBurst && index > 0 && !showDivider ? "pt-2.5" : ""}>
                                            {showDivider && (
                                                <div className="flex items-center justify-center my-3.5">
                                                    <span className="px-3 py-1 bg-white/95 text-slate-500 text-2xs font-bold rounded-full border border-slate-200 shadow-2xs select-none">
                                                        {dateDivider}
                                                    </span>
                                                </div>
                                            )}

                                            {isOwn ? (
                                                <div className="relative flex w-full justify-end items-center gap-2 group">
                                                    {renderMessageActions(m, true)}

                                                    <div
                                                        onClick={(e) => {
                                                            e.stopPropagation();
                                                            setActiveMessageId((prev) => (prev === m.id ? null : m.id));
                                                            if (shareMenuMessageId && shareMenuMessageId !== m.id) {
                                                                setShareMenuMessageId(null);
                                                            }
                                                        }}
                                                        className={`w-fit max-w-[78%] sm:max-w-[68%] lg:max-w-[56%] min-w-0 bg-gradient-to-br from-blue-600 to-indigo-600 text-white px-3.5 py-2 ${ownRadius} shadow-xs shadow-blue-600/15 transition-all cursor-pointer sm:cursor-default ${
                                                            isBeingEdited
                                                                ? "ring-2 ring-amber-400 ring-offset-2"
                                                                : isHighlighted
                                                                    ? "ring-2 ring-emerald-400 ring-offset-2"
                                                                    : ""
                                                        }`}
                                                    >
                                                        {m.is_forwarded && (
                                                            <div className="flex items-center gap-1 text-[10.5px] italic text-blue-100/90 mb-0.5 select-none">
                                                                <CornerUpRight className="w-3 h-3 shrink-0" />
                                                                <span>Diteruskan</span>
                                                            </div>
                                                        )}

                                                        {isCompactInline ? (
                                                            <div className="flex items-end gap-2.5">
                                                                <MessageBody
                                                                    body={m.body}
                                                                    hasPermission={hasPermission}
                                                                    startChat={startChat}
                                                                    isOwnMessage={true}
                                                                />
                                                                <div className="flex items-center gap-1 shrink-0 pb-[1px] select-none">
                                                                    {m.edited_at && (
                                                                        <span
                                                                            className="text-[10px] italic text-blue-100/85 leading-none"
                                                                            title={`Diedit pada ${formatFullWibTimestamp(m.edited_at)}`}
                                                                        >
                                                                            Diedit
                                                                        </span>
                                                                    )}
                                                                    <span className="text-[10.5px] font-mono tabular-nums text-blue-100/90 leading-none">
                                                                        {formatTimestamp(m.created_at)}
                                                                    </span>
                                                                    <CheckCheck className="w-3.5 h-3.5 text-blue-200 shrink-0" />
                                                                </div>
                                                            </div>
                                                        ) : (
                                                            <>
                                                                <MessageBody
                                                                    body={m.body}
                                                                    hasPermission={hasPermission}
                                                                    startChat={startChat}
                                                                    isOwnMessage={true}
                                                                />
                                                                <div className="flex items-center justify-end gap-1.5 mt-1 select-none">
                                                                    {m.edited_at && (
                                                                        <span
                                                                            className="text-[10px] italic text-blue-100/85 leading-none"
                                                                            title={`Diedit pada ${formatFullWibTimestamp(m.edited_at)}`}
                                                                        >
                                                                            Diedit
                                                                        </span>
                                                                    )}
                                                                    <span className="text-[10.5px] font-mono tabular-nums text-blue-100/90 leading-none">
                                                                        {formatTimestamp(m.created_at)}
                                                                    </span>
                                                                    <CheckCheck className="w-3.5 h-3.5 text-blue-200 shrink-0" />
                                                                </div>
                                                            </>
                                                        )}
                                                    </div>
                                                </div>
                                            ) : (
                                                <div className="relative flex w-full justify-start items-center gap-2 group">
                                                    {isLastInBurst ? (
                                                        <div className="self-end w-7 h-7 rounded-full bg-gradient-to-tr from-slate-100 to-slate-200 text-slate-700 font-extrabold text-2xs flex items-center justify-center shrink-0 border border-slate-200 shadow-2xs mb-0.5">
                                                            {m.sender_name ? m.sender_name.charAt(0).toUpperCase() : "U"}
                                                        </div>
                                                    ) : (
                                                        <div className="w-7 shrink-0" />
                                                    )}

                                                    <div
                                                        onClick={(e) => {
                                                            e.stopPropagation();
                                                            setActiveMessageId((prev) => (prev === m.id ? null : m.id));
                                                            if (shareMenuMessageId && shareMenuMessageId !== m.id) {
                                                                setShareMenuMessageId(null);
                                                            }
                                                        }}
                                                        className={`w-fit max-w-[78%] sm:max-w-[68%] lg:max-w-[56%] min-w-0 bg-white text-slate-800 border border-slate-200/90 px-3.5 py-2 ${otherRadius} shadow-2xs transition-all cursor-pointer sm:cursor-default`}
                                                    >
                                                        {isFirstInBurst && (
                                                            <span className="text-[11px] font-bold text-blue-700 block mb-0.5 leading-snug">
                                                                {m.sender_name}
                                                            </span>
                                                        )}

                                                        {m.is_forwarded && (
                                                            <div className="flex items-center gap-1 text-[10.5px] italic text-slate-400 mb-0.5 select-none">
                                                                <CornerUpRight className="w-3 h-3 shrink-0" />
                                                                <span>Diteruskan</span>
                                                            </div>
                                                        )}

                                                        {isCompactInline ? (
                                                            <div className="flex items-end gap-2.5">
                                                                <MessageBody
                                                                    body={m.body}
                                                                    hasPermission={hasPermission}
                                                                    startChat={startChat}
                                                                    isOwnMessage={false}
                                                                />
                                                                <div className="flex items-center gap-1 shrink-0 pb-[1px] select-none">
                                                                    {m.edited_at && (
                                                                        <span
                                                                            className="text-[10px] italic text-slate-400 leading-none"
                                                                            title={`Diedit pada ${formatFullWibTimestamp(m.edited_at)}`}
                                                                        >
                                                                            Diedit
                                                                        </span>
                                                                    )}
                                                                    <span className="text-[10.5px] font-mono tabular-nums text-slate-400 leading-none">
                                                                        {formatTimestamp(m.created_at)}
                                                                    </span>
                                                                </div>
                                                            </div>
                                                        ) : (
                                                            <>
                                                                <MessageBody
                                                                    body={m.body}
                                                                    hasPermission={hasPermission}
                                                                    startChat={startChat}
                                                                    isOwnMessage={false}
                                                                />
                                                                <div className="flex items-center justify-end gap-1.5 mt-1 select-none">
                                                                    {m.edited_at && (
                                                                        <span
                                                                            className="text-[10px] italic text-slate-400 leading-none"
                                                                            title={`Diedit pada ${formatFullWibTimestamp(m.edited_at)}`}
                                                                        >
                                                                            Diedit
                                                                        </span>
                                                                    )}
                                                                    <span className="text-[10.5px] font-mono tabular-nums text-slate-400 leading-none">
                                                                        {formatTimestamp(m.created_at)}
                                                                    </span>
                                                                </div>
                                                            </>
                                                        )}
                                                    </div>

                                                    {renderMessageActions(m, false)}
                                                </div>
                                            )}
                                        </div>
                                    );
                                })
                            )}
                            <div ref={messagesEndRef} />
                        </div>

                        {/* Floating Scroll to Bottom Indicator */}
                        {showScrollBottom && (
                            <button
                                type="button"
                                onClick={(e) => {
                                    e.stopPropagation();
                                    scrollToBottom("smooth");
                                }}
                                className="absolute bottom-24 right-5 z-20 px-3 py-2 rounded-full bg-white border border-slate-200/90 shadow-md text-blue-600 hover:bg-blue-50 transition-all flex items-center gap-1.5 text-xs font-bold cursor-pointer"
                                title="Gulir ke pesan terbaru"
                            >
                                <ChevronDown className="w-4 h-4" />
                                {unreadBelowCount > 0 ? (
                                    <span className="px-1.5 py-0.5 rounded-full bg-blue-600 text-white text-4xs font-black">
                                        {unreadBelowCount} Baru
                                    </span>
                                ) : (
                                    <span className="text-2xs">Pesan Terkini</span>
                                )}
                            </button>
                        )}

                        {/* Edit Mode Banner */}
                        {editingMessage && (
                            <div className="px-3.5 py-2 bg-amber-50 border-t border-amber-200 flex items-center justify-between gap-2 shrink-0">
                                <div className="min-w-0 flex items-center gap-2">
                                    <div className="w-1 h-7 rounded-full bg-amber-500 shrink-0" />
                                    <div className="min-w-0">
                                        <p className="text-2xs font-bold text-amber-800 flex items-center gap-1">
                                            <Pencil className="w-3 h-3 shrink-0" />
                                            <span>Mengedit pesan</span>
                                        </p>
                                        <p className="text-2xs text-amber-700/90 truncate">
                                            {formatMessageSnippet(editingMessage.body)}
                                        </p>
                                    </div>
                                </div>
                                <button
                                    type="button"
                                    onClick={cancelEditMessage}
                                    className="px-2 py-1 rounded-lg text-2xs font-semibold text-amber-800 hover:bg-amber-100 flex items-center gap-1 shrink-0 cursor-pointer"
                                    title="Batal mengedit (Esc)"
                                >
                                    <X className="w-3.5 h-3.5" />
                                    <span>Batal</span>
                                </button>
                            </div>
                        )}

                        {/* Composer Form */}
                        <form
                            onSubmit={handleSendMessage}
                            className="p-3 sm:p-3.5 border-t border-slate-200 bg-white flex items-end gap-2 shrink-0 z-10"
                        >
                            <button
                                type="button"
                                onClick={() => setIsReferenceModalOpen(true)}
                                className="h-10 w-10 flex items-center justify-center text-slate-500 hover:text-blue-600 hover:bg-blue-50 rounded-xl transition-colors shrink-0 cursor-pointer border border-slate-200 hover:border-blue-300"
                                title="Tautkan Tiket, Perangkat, Suku Cadang, atau Rekan Staf"
                            >
                                <Link2 className="w-4 h-4" />
                            </button>

                            <div className="min-w-0 flex-1 relative">
                                <textarea
                                    ref={textareaRef}
                                    value={draft}
                                    onChange={(e) => setDraft(e.target.value)}
                                    onKeyDown={handleKeyDown}
                                    maxLength={4000}
                                    rows={1}
                                    placeholder={
                                        editingMessage
                                            ? "Ubah isi pesan... (Enter simpan, Esc batal)"
                                            : "Tulis pesan, kode, atau HTML... (Enter kirim, Shift+Enter baris baru)"
                                    }
                                    className="w-full resize-none rounded-xl border border-slate-200 px-3 py-2.5 text-xs sm:text-sm outline-none focus:ring-2 focus:ring-blue-500/20 focus:border-blue-500 transition-all placeholder:text-slate-400 bg-slate-50/50 focus:bg-white leading-snug"
                                />
                                {draft.length > 3500 && (
                                    <span className="absolute right-2.5 bottom-1.5 text-4xs font-mono text-amber-600 bg-white/90 px-1 rounded">
                                        {draft.length}/4000
                                    </span>
                                )}
                            </div>

                            <button
                                type="submit"
                                disabled={busy || !draft.trim()}
                                className={`h-10 px-4 rounded-xl text-white transition-all disabled:opacity-40 disabled:pointer-events-none shrink-0 cursor-pointer shadow-xs flex items-center justify-center gap-1.5 font-bold text-xs active:scale-95 ${
                                    editingMessage
                                        ? "bg-amber-600 hover:bg-amber-700"
                                        : "bg-gradient-to-r from-blue-600 to-indigo-600 hover:from-blue-700 hover:to-indigo-700"
                                }`}
                                aria-label={editingMessage ? "Simpan Perubahan" : "Kirim Pesan"}
                                title={editingMessage ? "Simpan Perubahan (Enter)" : "Kirim Pesan (Enter)"}
                            >
                                <span className="hidden sm:inline">{editingMessage ? "Simpan" : "Kirim"}</span>
                                {editingMessage ? <Check className="w-4 h-4" /> : <Send className="w-4 h-4" />}
                            </button>
                        </form>
                    </>
                ) : (
                    <div className="m-auto text-center p-6 sm:p-10 max-w-lg">
                        <div className="w-16 h-16 rounded-3xl bg-gradient-to-tr from-blue-100 to-indigo-100 text-blue-600 flex items-center justify-center mx-auto mb-4 shadow-sm border border-blue-200/60">
                            <MessageSquare className="w-8 h-8 text-blue-600" />
                        </div>
                        <h3 className="font-extrabold text-base sm:text-lg text-slate-900">
                            Koordinasi & Chat Internal Tim
                        </h3>
                        <p className="text-xs text-slate-500 mt-2 leading-relaxed">
                            Pilih salah satu percakapan di bilah kiri atau gunakan kolom pencarian untuk memulai chat 1-on-1 dengan rekan teknisi dan pimpinan.
                        </p>
                        <div className="mt-6 flex flex-wrap justify-center gap-2">
                            <span className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-xl bg-white border border-slate-200 text-slate-700 text-2xs font-semibold shadow-2xs">
                                <Ticket className="w-3.5 h-3.5 text-blue-600" /> Tautkan Tiket Servis
                            </span>
                            <span className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-xl bg-white border border-slate-200 text-slate-700 text-2xs font-semibold shadow-2xs">
                                <Wrench className="w-3.5 h-3.5 text-amber-600" /> Cek Stok Suku Cadang
                            </span>
                            <span className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-xl bg-white border border-slate-200 text-slate-700 text-2xs font-semibold shadow-2xs">
                                <Sparkles className="w-3.5 h-3.5 text-indigo-600" /> Notifikasi Realtime SSE
                            </span>
                        </div>
                    </div>
                )}
            </section>

            {/* Insert Reference Data Modal */}
            <InsertReferenceModal
                isOpen={isReferenceModalOpen}
                onClose={() => setIsReferenceModalOpen(false)}
                onSelect={handleInsertReference}
            />

            {/* Forward Message Modal */}
            <ForwardMessageModal
                isOpen={Boolean(forwardingMessage)}
                message={forwardingMessage}
                onClose={() => setForwardingMessage(null)}
                onForward={handleForwardMessage}
            />
        </div>
    );
}
