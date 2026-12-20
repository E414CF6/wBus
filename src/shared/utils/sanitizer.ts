/**
 * @fileoverview DOM-based HTML sanitizer for transit notices and external municipal contents.
 * Prevents Cross-Site Scripting (XSS) via allowlist serialization using `node-html-parser`
 * (or native browser `DOMParser` when available) with strict URL scheme and CSS property checks.
 */

import {type HTMLElement as ParsedHTMLElement, NodeType, parse} from "node-html-parser";

// Tags explicitly permitted in municipal transit announcements
const ALLOWED_TAGS = new Set([
    "a", "b", "blockquote", "br", "caption", "code", "col", "colgroup", "del", "div",
    "em", "h1", "h2", "h3", "h4", "h5", "h6", "hr", "i", "img", "li", "ol", "p",
    "pre", "s", "small", "span", "strike", "strong", "sub", "sup", "table", "tbody",
    "td", "tfoot", "th", "thead", "tr", "u", "ul",
]);

// Void elements that should be serialized as self-closing
const VOID_TAGS = new Set(["br", "col", "hr", "img"]);

// Elements whose entire subtree (including inner text) must be dropped
const DROP_SUBTREE_TAGS = new Set([
    "script", "style", "iframe", "object", "embed", "svg", "math", "noscript", "template", "textarea", "title", "xmp",
]);

// Attributes permitted on allowed tags
const ALLOWED_ATTRIBUTES = new Set([
    "align", "alt", "border", "cellpadding", "cellspacing", "class", "colspan",
    "dir", "height", "href", "id", "rel", "rowspan", "src", "style", "target", "title", "width",
]);

// Safe inline CSS property allowlist
const ALLOWED_STYLE_PROPERTIES = new Set([
    "background-color",
    "border",
    "border-bottom",
    "border-collapse",
    "border-color",
    "border-left",
    "border-right",
    "border-style",
    "border-top",
    "border-width",
    "color",
    "display",
    "font-size",
    "font-style",
    "font-weight",
    "height",
    "letter-spacing",
    "line-height",
    "margin",
    "margin-bottom",
    "margin-left",
    "margin-right",
    "margin-top",
    "max-height",
    "max-width",
    "min-width",
    "padding",
    "padding-bottom",
    "padding-left",
    "padding-right",
    "padding-top",
    "text-align",
    "text-decoration",
    "vertical-align",
    "white-space",
    "width",
]);

const SAFE_DATA_IMAGE_REGEX = /^data:image\/(?:png|jpe?g|gif|webp|avif);base64,[a-z0-9+/=\s]+$/i;
const SAFE_CSS_VALUE_FORBIDDEN = /(?:expression|javascript:|vbscript:|behavior:|@import|url\s*\(|\\)/i;

function decodeBasicHtmlEntities(value: string): string {
    return value
        .replace(/&#x([0-9a-f]+);?/gi, (_m, hex: string) => {
            const cp = parseInt(hex, 16);
            return Number.isFinite(cp) && cp >= 0 && cp <= 0x10ffff ? String.fromCodePoint(cp) : "";
        })
        .replace(/&#(\d+);?/g, (_m, dec: string) => {
            const cp = parseInt(dec, 10);
            return Number.isFinite(cp) && cp >= 0 && cp <= 0x10ffff ? String.fromCodePoint(cp) : "";
        })
        .replace(/&amp;/gi, "&")
        .replace(/&quot;/gi, '"')
        .replace(/&#39;|&apos;/gi, "'")
        .replace(/&lt;/gi, "<")
        .replace(/&gt;/gi, ">")
        .replace(/&nbsp;/gi, " ");
}

function escapeHtmlText(text: string): string {
    return text
        .replace(/&/g, "&amp;")
        .replace(/</g, "&lt;")
        .replace(/>/g, "&gt;");
}

function escapeAttributeValue(val: string): string {
    return val
        .replace(/&/g, "&amp;")
        .replace(/"/g, "&quot;")
        .replace(/</g, "&lt;")
        .replace(/>/g, "&gt;");
}

export function isSafeUrl(rawUrl: string | null | undefined, options?: { allowDataImage?: boolean }): boolean {
    if (!rawUrl || typeof rawUrl !== "string") return false;
    const decoded = decodeBasicHtmlEntities(rawUrl);
    // Strip ASCII control chars and whitespace before scheme inspection to defeat `java\nscript:` bypasses
    let compact = "";
    for (let i = 0; i < decoded.length; i++) {
        const code = decoded.charCodeAt(i);
        if (code > 0x20 && code !== 0x7f) {
            compact += decoded[i];
        }
    }
    const trimmed = decoded.trim();
    if (!compact || !trimmed) return false;

    // Allow same-origin absolute paths (reject protocol-relative `//`) and hash/query links
    if (trimmed.startsWith("/") && !trimmed.startsWith("//")) return true;
    if (trimmed.startsWith("#") || trimmed.startsWith("?")) return true;

    if (options?.allowDataImage && SAFE_DATA_IMAGE_REGEX.test(trimmed)) {
        return true;
    }

    // Check explicit scheme prefix on control-stripped value
    const schemeMatch = /^([a-z][a-z0-9+.-]*):/i.exec(compact);
    if (schemeMatch) {
        const scheme = schemeMatch[1].toLowerCase();
        return scheme === "http" || scheme === "https" || scheme === "mailto" || scheme === "tel";
    }

    // Relative path without scheme (reject backslash tricks)
    return !compact.includes("\\");
}

function sanitizeStyleAttribute(rawStyle: string): string {
    const decoded = decodeBasicHtmlEntities(rawStyle);
    if (SAFE_CSS_VALUE_FORBIDDEN.test(decoded)) {
        return "";
    }

    const safeDeclarations: string[] = [];
    for (const part of decoded.split(";")) {
        const colonIdx = part.indexOf(":");
        if (colonIdx === -1) continue;
        const prop = part.slice(0, colonIdx).trim().toLowerCase();
        const val = part.slice(colonIdx + 1).trim();
        if (!prop || !val) continue;
        if (!ALLOWED_STYLE_PROPERTIES.has(prop)) continue;
        if (SAFE_CSS_VALUE_FORBIDDEN.test(val) || /[<>]/.test(val)) continue;
        safeDeclarations.push(`${prop}: ${val}`);
    }

    return safeDeclarations.length > 0 ? `${safeDeclarations.join("; ")};` : "";
}

function sanitizeElementAttributes(tagName: string, attrs: Array<{ name: string; value: string }>): string[] {
    const cleanAttrs: string[] = [];
    let hasRel = false;
    let hasTargetBlank = false;

    for (const {name, value} of attrs) {
        const attrName = name.toLowerCase();
        if (attrName.startsWith("on") || !ALLOWED_ATTRIBUTES.has(attrName)) {
            continue;
        }

        const decodedVal = decodeBasicHtmlEntities(value);

        if (attrName === "href") {
            if (!isSafeUrl(decodedVal)) continue;
            cleanAttrs.push(`href="${escapeAttributeValue(decodedVal.trim())}"`);
            continue;
        }

        if (attrName === "src") {
            if (!isSafeUrl(decodedVal, {allowDataImage: true})) continue;
            cleanAttrs.push(`src="${escapeAttributeValue(decodedVal.trim())}"`);
            continue;
        }

        if (attrName === "style") {
            const safeStyle = sanitizeStyleAttribute(decodedVal);
            if (!safeStyle) continue;
            cleanAttrs.push(`style="${escapeAttributeValue(safeStyle)}"`);
            continue;
        }

        if (attrName === "target") {
            const normalizedTarget = decodedVal.trim().toLowerCase();
            if (normalizedTarget === "_blank") {
                hasTargetBlank = true;
                cleanAttrs.push('target="_blank"');
            }
            continue;
        }

        if (attrName === "rel") {
            hasRel = true;
            continue;
        }

        cleanAttrs.push(`${attrName}="${escapeAttributeValue(decodedVal)}"`);
    }

    if (tagName === "a" && (hasTargetBlank || hasRel || true)) {
        cleanAttrs.push('rel="noopener noreferrer"');
    }

    return cleanAttrs;
}

function serializeParsedNode(node: ParsedHTMLElement | {
    nodeType: NodeType;
    rawText?: string;
    childNodes?: unknown[]
}): string {
    if (node.nodeType === NodeType.TEXT_NODE) {
        return escapeHtmlText(decodeBasicHtmlEntities(node.rawText ?? ""));
    }
    if (node.nodeType !== NodeType.ELEMENT_NODE) {
        return "";
    }

    const el = node as ParsedHTMLElement;
    const tagName = (el.tagName || "").toLowerCase();
    if (!tagName) return "";

    if (DROP_SUBTREE_TAGS.has(tagName)) {
        return "";
    }

    const childrenHtml = el.childNodes.map((child) => serializeParsedNode(child as ParsedHTMLElement)).join("");

    if (!ALLOWED_TAGS.has(tagName)) {
        return childrenHtml;
    }

    const rawAttrs = Object.entries(el.attributes ?? {}).map(([name, value]) => ({name, value}));
    const cleanAttrs = sanitizeElementAttributes(tagName, rawAttrs);
    const attrString = cleanAttrs.length > 0 ? ` ${cleanAttrs.join(" ")}` : "";

    if (VOID_TAGS.has(tagName)) {
        return `<${tagName}${attrString} />`;
    }

    return `<${tagName}${attrString}>${childrenHtml}</${tagName}>`;
}

function sanitizeWithBrowserDom(html: string): string {
    const parser = new DOMParser();
    const doc = parser.parseFromString(html, "text/html");

    const serializeDomNode = (node: Node): string => {
        if (node.nodeType === 3) {
            return escapeHtmlText(node.nodeValue ?? "");
        }
        if (node.nodeType !== 1) {
            return "";
        }

        const el = node as Element;
        const tagName = el.tagName.toLowerCase();
        if (DROP_SUBTREE_TAGS.has(tagName)) {
            return "";
        }

        let childrenHtml = "";
        for (let i = 0; i < el.childNodes.length; i++) {
            childrenHtml += serializeDomNode(el.childNodes[i]);
        }

        if (!ALLOWED_TAGS.has(tagName)) {
            return childrenHtml;
        }

        const attrs: Array<{ name: string; value: string }> = [];
        for (let i = 0; i < el.attributes.length; i++) {
            const attr = el.attributes[i];
            attrs.push({name: attr.name, value: attr.value});
        }
        const cleanAttrs = sanitizeElementAttributes(tagName, attrs);
        const attrString = cleanAttrs.length > 0 ? ` ${cleanAttrs.join(" ")}` : "";

        if (VOID_TAGS.has(tagName)) {
            return `<${tagName}${attrString} />`;
        }

        return `<${tagName}${attrString}>${childrenHtml}</${tagName}>`;
    };

    let output = "";
    for (let i = 0; i < doc.body.childNodes.length; i++) {
        output += serializeDomNode(doc.body.childNodes[i]);
    }
    return output;
}

/**
 * Parses HTML into a DOM tree and re-serializes only allowlisted tags, attributes,
 * safe URL schemes, and safe inline CSS declarations.
 */
export function sanitizeHtml(html?: string | null): string {
    if (!html || typeof html !== "string") return "";

    if (typeof DOMParser !== "undefined") {
        return sanitizeWithBrowserDom(html);
    }

    const root = parse(html, {
        lowerCaseTagName: true,
        comment: false,
        blockTextElements: {
            script: true,
            style: true,
            pre: true,
            noscript: true,
        },
    });

    return root.childNodes.map((child) => serializeParsedNode(child as ParsedHTMLElement)).join("");
}
