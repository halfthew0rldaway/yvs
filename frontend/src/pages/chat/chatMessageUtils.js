/**
 * Safe message parsing & formatting utilities for YVS Internal Chat.
 * Never evaluates or injects raw HTML into the DOM — all HTML/code is rendered
 * as literal text nodes with distinct monospace styling.
 */

const FENCED_CODE_REGEX = /```([a-zA-Z0-9_+-]*)\n?([\s\S]*?)```/g;

// Matches:
// 1. Entity reference tokens: [[ticket:123|Label]], [[device:...]], [[part:...]], [[user:...]]
// 2. Inline code: `code`
// 3. Raw HTML comments or tags (including paired tags like <div>...</div>, self-closing <br/>, <!DOCTYPE html>, etc.)
// 4. http(s) URLs
const INLINE_TOKEN_REGEX =
    /(\[\[(?:ticket|device|part|user):[a-zA-Z0-9_\-.]+(?:\|[^\]\n]+)?\]\]|`[^`\n]+`|<!--[\s\S]*?-->|<!DOCTYPE\s+[^>]+>|<\/?[a-zA-Z][a-zA-Z0-9-]*(?:\s+[^<>]*?)?\/?>|https?:\/\/[^\s<>()]+(?:\([^\s<>()]*\)[^\s<>()]*)*)/g;

const REF_EXACT_REGEX = /^\[\[(ticket|device|part|user):([a-zA-Z0-9_\-.]+)(?:\|([^\]\n]+))?\]\]$/;
const HTML_TAG_DETECT_REGEX = /<!--[\s\S]*?-->|<!DOCTYPE\s+[^>]+>|<\/?[a-zA-Z][a-zA-Z0-9-]*(?:\s+[^<>]*?)?\/?>/;

function isMultilineHtmlSnippet(text) {
    const trimmed = text.trim();
    if (!trimmed.includes("\n")) return false;
    // Starts with an HTML tag/doctype/comment and contains at least 2 tag-like tokens
    if (!/^(?:<!DOCTYPE\s|<!--|<[a-zA-Z][a-zA-Z0-9-]*[\s/>])/.test(trimmed)) return false;
    const matches = trimmed.match(/<\/?[a-zA-Z][a-zA-Z0-9-]*(?:\s+[^<>]*?)?\/?>/g);
    return Boolean(matches && matches.length >= 2);
}

function parseInlineTokens(chunk) {
    if (!chunk) return [];
    const tokens = [];
    let lastIndex = 0;
    INLINE_TOKEN_REGEX.lastIndex = 0;

    let match;
    while ((match = INLINE_TOKEN_REGEX.exec(chunk)) !== null) {
        if (match.index > lastIndex) {
            tokens.push({ type: "text", content: chunk.slice(lastIndex, match.index) });
        }

        const raw = match[0];
        const refMatch = REF_EXACT_REGEX.exec(raw);
        if (refMatch) {
            tokens.push({
                type: "ref",
                refType: refMatch[1],
                id: refMatch[2],
                label: refMatch[3] || ""
            });
        } else if (raw.startsWith("`") && raw.endsWith("`") && raw.length >= 2) {
            tokens.push({
                type: "code",
                content: raw.slice(1, -1)
            });
        } else if (raw.startsWith("http://") || raw.startsWith("https://")) {
            // Strip common trailing punctuation from bare URLs
            const trailingMatch = /[.,;:!?]+$/.exec(raw);
            const url = trailingMatch ? raw.slice(0, -trailingMatch[0].length) : raw;
            const trailing = trailingMatch ? trailingMatch[0] : "";
            tokens.push({ type: "url", href: url, content: url });
            if (trailing) {
                tokens.push({ type: "text", content: trailing });
            }
        } else if (HTML_TAG_DETECT_REGEX.test(raw)) {
            tokens.push({ type: "html", content: raw });
        } else {
            tokens.push({ type: "text", content: raw });
        }

        lastIndex = INLINE_TOKEN_REGEX.lastIndex;
    }

    if (lastIndex < chunk.length) {
        tokens.push({ type: "text", content: chunk.slice(lastIndex) });
    }

    // Merge consecutive HTML tags separated only by short text/whitespace when wrapped in a tag pair
    // so e.g. <b>Halo</b> or <div class="a">Test</div> stays visually cohesive in monospace
    const merged = [];
    for (let i = 0; i < tokens.length; i++) {
        const cur = tokens[i];
        const prev = merged[merged.length - 1];
        const next = tokens[i + 1];
        if (
            cur.type === "text" &&
            prev?.type === "html" &&
            next?.type === "html" &&
            /^<[a-zA-Z]/.test(prev.content) &&
            /^<\//.test(next.content) &&
            !cur.content.includes("\n") &&
            cur.content.length <= 120
        ) {
            prev.content += cur.content + next.content;
            i += 1;
        } else if (cur.type === "html" && prev?.type === "html") {
            prev.content += cur.content;
        } else {
            merged.push(cur);
        }
    }

    return merged;
}

/**
 * Splits a chat message body into safe, typed block/inline segments.
 * Returns an array of block items:
 * - { type: "codeblock", lang: string, content: string }
 * - { type: "inline", tokens: Array<InlineToken> }
 */
export function parseMessageBlocks(body) {
    if (typeof body !== "string" || !body) return [];

    const blocks = [];
    let lastIndex = 0;
    FENCED_CODE_REGEX.lastIndex = 0;

    let match;
    while ((match = FENCED_CODE_REGEX.exec(body)) !== null) {
        const before = body.slice(lastIndex, match.index);
        if (before) {
            if (isMultilineHtmlSnippet(before)) {
                blocks.push({ type: "codeblock", lang: "html", content: before.trim() });
            } else {
                blocks.push({ type: "inline", tokens: parseInlineTokens(before) });
            }
        }

        const lang = (match[1] || "").trim().toLowerCase();
        const codeContent = (match[2] || "").replace(/^\n/, "").replace(/\n$/, "");
        blocks.push({
            type: "codeblock",
            lang: lang || (HTML_TAG_DETECT_REGEX.test(codeContent) ? "html" : "code"),
            content: codeContent
        });

        lastIndex = FENCED_CODE_REGEX.lastIndex;
    }

    const remainder = body.slice(lastIndex);
    if (remainder) {
        if (isMultilineHtmlSnippet(remainder)) {
            blocks.push({ type: "codeblock", lang: "html", content: remainder.trim() });
        } else {
            blocks.push({ type: "inline", tokens: parseInlineTokens(remainder) });
        }
    }

    return blocks;
}

export function formatMessageSnippet(body) {
    if (!body) return "Mulai percakapan baru...";
    const replaced = body
        .replace(/\[\[ticket:[^|\]]+(?:\|([^\]]+))?\]\]/g, (_, label) => (label ? `Tiket ${label}` : "Tiket"))
        .replace(/\[\[device:[^|\]]+(?:\|([^\]]+))?\]\]/g, (_, label) => (label ? `Perangkat ${label}` : "Perangkat"))
        .replace(/\[\[part:[^|\]]+(?:\|([^\]]+))?\]\]/g, (_, label) => (label ? `Part ${label}` : "Part"))
        .replace(/\[\[user:[^|\]]+(?:\|([^\]]+))?\]\]/g, (_, label) => (label ? `@${label}` : "@Staf"))
        .replace(/```[a-zA-Z0-9_+-]*\n?/g, "")
        .replace(/```/g, "")
        .replace(/\s+/g, " ")
        .trim();
    return replaced || "Pesan";
}

export function formatMessageForShare(message, { includeMeta = false } = {}) {
    if (!message?.body) return "";
    const readableBody = message.body
        .replace(/\[\[ticket:([a-zA-Z0-9_\-.]+)(?:\|([^\]]+))?\]\]/g, (_, id, label) =>
            label ? `Tiket ${label}` : `Tiket #${id}`
        )
        .replace(/\[\[device:([a-zA-Z0-9_\-.]+)(?:\|([^\]]+))?\]\]/g, (_, id, label) =>
            label ? `Perangkat ${label}` : `Perangkat #${id}`
        )
        .replace(/\[\[part:([a-zA-Z0-9_\-.]+)(?:\|([^\]]+))?\]\]/g, (_, id, label) =>
            label ? `Part ${label}` : `Part #${id}`
        )
        .replace(/\[\[user:([a-zA-Z0-9_\-.]+)(?:\|([^\]]+))?\]\]/g, (_, id, label) =>
            label ? `@${label}` : `@Staf #${id}`
        );

    if (!includeMeta) return readableBody;

    const sender = message.sender_name || "Staf YVS";
    let timeStr = "";
    try {
        if (message.created_at) {
            timeStr = new Intl.DateTimeFormat("id-ID", {
                timeZone: "Asia/Jakarta",
                day: "numeric",
                month: "short",
                year: "numeric",
                hour: "2-digit",
                minute: "2-digit",
                hour12: false
            }).format(new Date(message.created_at)) + " WIB";
        }
    } catch {
        timeStr = "";
    }

    const header = timeStr ? `[${sender} • ${timeStr}]` : `[${sender}]`;
    return `${header}\n${readableBody}`;
}

export function formatFullWibTimestamp(value) {
    if (!value) return "";
    try {
        return (
            new Intl.DateTimeFormat("id-ID", {
                timeZone: "Asia/Jakarta",
                day: "numeric",
                month: "short",
                year: "numeric",
                hour: "2-digit",
                minute: "2-digit",
                hour12: false
            }).format(new Date(value)) + " WIB"
        );
    } catch {
        return "";
    }
}
