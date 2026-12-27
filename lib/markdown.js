// Parse inline markdown (bold, italic, code, links, inline LaTeX) into BlockNote styled content

const ESCAPABLE_PUNCTUATION = new Set([
    "\\", "`", "*", "_", "{", "}", "[", "]", "(", ")", "#", "+", ".", "!", ">", "$", "|", "~", "-",
]);

function unescapeMarkdownText(text) {
    return text.replace(/\\([\\`*_{}[\]()#+.!>$|~-])/g, "$1");
}

function isEscapedAt(text, index) {
    let backslashes = 0;
    for (let k = index - 1; k >= 0 && text[k] === "\\"; k--) {
        backslashes++;
    }
    return backslashes % 2 === 1;
}

function appendPlainText(content, value) {
    if (!value) return;
    const prev = content[content.length - 1];
    if (prev && prev.type === "text" && !prev.styles) {
        prev.text += value;
    } else {
        content.push({ type: "text", text: value });
    }
}

function parseLinkDestination(text, openParenIndex) {
    let i = openParenIndex + 1;
    while (i < text.length && (text[i] === " " || text[i] === "\t")) i++;
    const destStart = i;
    let parenDepth = 0;
    while (i < text.length) {
        const ch = text[i];
        if (ch === "\n" || ch === "\r") return null;
        if (ch === "\\" && i + 1 < text.length) {
            i += 2;
            continue;
        }
        if (ch === "(") {
            parenDepth++;
            i++;
            continue;
        }
        if (ch === ")") {
            if (parenDepth === 0) break;
            parenDepth--;
            i++;
            continue;
        }
        if (ch === " " || ch === "\t") break;
        i++;
    }
    const href = text.slice(destStart, i);
    if (!href || parenDepth !== 0) return null;

    while (i < text.length && (text[i] === " " || text[i] === "\t")) i++;
    if (i < text.length && (text[i] === '"' || text[i] === "'")) {
        const quote = text[i];
        i++;
        let closedQuote = false;
        while (i < text.length) {
            if (text[i] === "\n" || text[i] === "\r") return null;
            if (text[i] === "\\" && i + 1 < text.length) {
                i += 2;
                continue;
            }
            if (text[i] === quote) {
                closedQuote = true;
                i++;
                break;
            }
            i++;
        }
        if (!closedQuote) return null;
        while (i < text.length && (text[i] === " " || text[i] === "\t")) i++;
    }
    if (text[i] !== ")") return null;
    return { href, closeParenIndex: i };
}

function findUnescapedDelimiter(
    text,
    startIndex,
    delimiter,
    exhausted,
    { allowNewlines = false } = {},
) {
    if (exhausted.has(delimiter)) return -1;
    const newlineIdx = allowNewlines ? -1 : text.indexOf("\n", startIndex);
    let searchFrom = startIndex;
    while (searchFrom < text.length) {
        const found = text.indexOf(delimiter, searchFrom);
        if (found === -1) {
            exhausted.add(delimiter);
            return -1;
        }
        if (newlineIdx !== -1 && newlineIdx < found) {
            return -1;
        }
        if (!isEscapedAt(text, found)) return found;
        searchFrom = found + delimiter.length;
    }
    exhausted.add(delimiter);
    return -1;
}

function findClosingBracket(text, startIndex, exhausted) {
    if (exhausted.has("]")) return -1;
    let depth = 0;
    for (let i = startIndex; i < text.length; i++) {
        const ch = text[i];
        if (ch === "\n" || ch === "\r") return -1;
        if (ch === "\\" && i + 1 < text.length) {
            i++;
            continue;
        }
        if (ch === "[") depth++;
        else if (ch === "]") {
            if (depth === 0) return i;
            depth--;
        }
    }
    if (text.indexOf("]", startIndex) === -1) exhausted.add("]");
    return -1;
}

export function parseInlineContent(text, options = {}) {
    const source = String(text || "");
    const enableMath = options.enableMath !== false;
    const content = [];
    // Track delimiters with no remaining match in `source` so pathological inputs remain O(n).
    const exhausted = new Set();
    let i = 0;

    while (i < source.length) {
        const ch = source[i];

        if (ch === "\\") {
            if (enableMath && source[i + 1] === "[") {
                const closeIdx = findUnescapedDelimiter(source, i + 2, "\\]", exhausted);
                if (closeIdx > i + 2) {
                    // \[...\] inside a paragraph maps to an inlineEquation node; standalone \[...\] lines parse as blockEquation.
                    content.push({
                        type: "inlineEquation",
                        props: { latex: source.slice(i + 2, closeIdx).trim() },
                    });
                    i = closeIdx + 2;
                    continue;
                }
            }
            if (enableMath && source[i + 1] === "(") {
                const closeIdx = findUnescapedDelimiter(source, i + 2, "\\)", exhausted);
                if (closeIdx > i + 2) {
                    content.push({
                        type: "inlineEquation",
                        props: { latex: source.slice(i + 2, closeIdx).trim() },
                    });
                    i = closeIdx + 2;
                    continue;
                }
            }
            if (i + 1 < source.length && ESCAPABLE_PUNCTUATION.has(source[i + 1])) {
                appendPlainText(content, source[i + 1]);
                i += 2;
                continue;
            }
            appendPlainText(content, ch);
            i++;
            continue;
        }

        if (ch === "$" && enableMath) {
            if (source[i + 1] === "$") {
                const closeIdx = findUnescapedDelimiter(source, i + 2, "$$", exhausted, { allowNewlines: true });
                if (closeIdx > i + 2) {
                    content.push({
                        type: "inlineEquation",
                        props: { latex: source.slice(i + 2, closeIdx).trim() },
                    });
                    i = closeIdx + 2;
                    continue;
                }
                appendPlainText(content, "$$");
                i += 2;
                continue;
            }
            const closeIdx = findUnescapedDelimiter(source, i + 1, "$", exhausted);
            if (closeIdx > i + 1) {
                content.push({
                    type: "inlineEquation",
                    props: { latex: source.slice(i + 1, closeIdx).trim() },
                });
                i = closeIdx + 1;
                continue;
            }
            appendPlainText(content, "$");
            i++;
            continue;
        }

        if (ch === "`") {
            const newlineIdx = source.indexOf("\n", i + 1);
            const closeIdx = exhausted.has("`") ? -1 : source.indexOf("`", i + 1);
            if (closeIdx === -1) exhausted.add("`");
            if (closeIdx > i + 1 && (newlineIdx === -1 || closeIdx < newlineIdx)) {
                content.push({
                    type: "text",
                    text: source.slice(i + 1, closeIdx),
                    styles: { code: true },
                });
                i = closeIdx + 1;
                continue;
            }
            appendPlainText(content, "`");
            i++;
            continue;
        }

        if (ch === "*") {
            if (source.startsWith("***", i)) {
                const closeIdx = findUnescapedDelimiter(source, i + 3, "***", exhausted);
                if (closeIdx > i + 3) {
                    content.push({
                        type: "text",
                        text: unescapeMarkdownText(source.slice(i + 3, closeIdx)),
                        styles: { bold: true, italic: true },
                    });
                    i = closeIdx + 3;
                    continue;
                }
            }
            if (source.startsWith("**", i)) {
                const closeIdx = findUnescapedDelimiter(source, i + 2, "**", exhausted);
                if (closeIdx > i + 2) {
                    const inner = source.slice(i + 2, closeIdx);
                    if (inner.includes("`")) {
                        content.push(
                            ...parseInlineContent(inner, options).map((item) =>
                                item.type === "text"
                                    ? {
                                          ...item,
                                          styles: { ...item.styles, bold: true },
                                      }
                                    : item,
                            ),
                        );
                    } else {
                        content.push({
                            type: "text",
                            text: unescapeMarkdownText(inner),
                            styles: { bold: true },
                        });
                    }
                    i = closeIdx + 2;
                    continue;
                }
            }
            if (source[i + 1] !== "*") {
                const closeIdx = findUnescapedDelimiter(source, i + 1, "*", exhausted);
                if (closeIdx > i + 1) {
                    content.push({
                        type: "text",
                        text: unescapeMarkdownText(source.slice(i + 1, closeIdx)),
                        styles: { italic: true },
                    });
                    i = closeIdx + 1;
                    continue;
                }
            }
            appendPlainText(content, "*");
            i++;
            continue;
        }

        if (ch === "~" && source[i + 1] === "~") {
            const closeIdx = findUnescapedDelimiter(source, i + 2, "~~", exhausted);
            if (closeIdx > i + 2) {
                content.push({
                    type: "text",
                    text: unescapeMarkdownText(source.slice(i + 2, closeIdx)),
                    styles: { strike: true },
                });
                i = closeIdx + 2;
                continue;
            }
            appendPlainText(content, "~~");
            i += 2;
            continue;
        }

        if (ch === "[") {
            const closeBracket = findClosingBracket(source, i + 1, exhausted);
            if (closeBracket > i + 1 && source[closeBracket + 1] === "(") {
                const dest = parseLinkDestination(source, closeBracket + 1);
                if (dest) {
                    const label = source.slice(i + 1, closeBracket);
                    if (!isSafeLinkTarget(dest.href)) {
                        appendPlainText(content, source.slice(i, dest.closeParenIndex + 1));
                    } else {
                        content.push({
                            type: "link",
                            href: dest.href,
                            content: parseInlineContent(label, options).map((item) =>
                                item.type === "text" && !item.styles
                                    ? { ...item, styles: {} }
                                    : item,
                            ),
                        });
                    }
                    i = dest.closeParenIndex + 1;
                    continue;
                }
            }
            appendPlainText(content, "[");
            i++;
            continue;
        }

        let nextSpecial = i + 1;
        while (nextSpecial < source.length) {
            const c = source[nextSpecial];
            if (c === "\\" || c === "$" || c === "`" || c === "*" || c === "~" || c === "[") break;
            nextSpecial++;
        }
        appendPlainText(content, source.slice(i, nextSpecial));
        i = nextSpecial;
    }

    return content.length > 0 ? content : [{ type: "text", text: "" }];
}

function isListLine(line) {
    return (
        /^(?:[-*]\s+)?\[([ xX])\](?:\s+.*)?$/.test(line) ||
        /^[-*]\s+/.test(line) ||
        /^\d+\.\s+/.test(line)
    );
}

function listBlockFromLine(line, options) {
    const taskMatch = line.match(/^(?:[-*]\s+)?\[([ xX])\](?:\s+(.*))?$/);
    if (taskMatch) {
        return {
            type: "checkListItem",
            props: { checked: taskMatch[1].toLowerCase() === "x" },
            content: parseInlineContent(taskMatch[2] || "", options),
        };
    }
    const bulletMatch = line.match(/^[-*]\s+(.+)/);
    if (bulletMatch) {
        return {
            type: "bulletListItem",
            content: parseInlineContent(bulletMatch[1], options),
        };
    }
    const numberMatch = line.match(/^(\d+)\.\s+(.+)/);
    if (numberMatch) {
        return {
            type: "numberedListItem",
            content: parseInlineContent(numberMatch[2], options),
        };
    }
    return null;
}

function parseList(lines, start, options, baseIndent) {
    const blocks = [];
    let index = start;
    const expectedIndent =
        baseIndent ?? (lines[index].match(/^\s*/)?.[0].length || 0);

    while (index < lines.length) {
        const rawLine = lines[index];
        if (!rawLine.trim()) break;
        const indent = rawLine.match(/^\s*/)?.[0].length || 0;
        if (indent < expectedIndent) break;
        if (indent > expectedIndent) {
            const parent = blocks[blocks.length - 1];
            if (!parent || !isListLine(rawLine.trim())) break;
            const [children, nextIndex] = parseList(
                lines,
                index,
                options,
                indent,
            );
            parent.children = [...(parent.children || []), ...children];
            index = nextIndex;
            continue;
        }

        const block = listBlockFromLine(rawLine.trim(), options);
        if (!block) break;
        blocks.push(block);
        index++;
    }

    return [blocks, index];
}

function splitTableRow(line) {
    let value = line.trim();
    if (value.startsWith("|")) value = value.slice(1);
    if (value.endsWith("|") && !value.endsWith("\\|")) {
        value = value.slice(0, -1);
    }
    return value
        .split(/(?<!\\)\|/)
        .map((cell) =>
            cell.trim()
                .replace(/\\\|/g, "|")
                // Decode once so an escaped literal &#10; stays text.
                .replace(/&#(10|38);/g, (_, code) => code === "10" ? "\n" : "&"),
        );
}

function isTableSeparator(line) {
    return /^\|?\s*:?-{3,}:?\s*(?:\|\s*:?-{3,}:?\s*)+\|?$/.test(line.trim());
}

function isMarkdownBlockStart(line, nextLine) {
    return (
        /^([`\u2018\u2019\u201C\u201D~]{3,})[ \t]*([\w+#.-]*)/.test(line) ||
        line === "\\[" ||
        line.startsWith("\\[") ||
        line.startsWith("$$") ||
        /^([-*_])\1{2,}$/.test(line) ||
        /^[—–]{2,}$/.test(line) ||
        line.startsWith(">") ||
        /^(#{1,3})\s+/.test(line) ||
        isListLine(line) ||
        /^!\[[^\]]*\]\(/.test(line) ||
        (line.includes("|") && isTableSeparator(nextLine || ""))
    );
}

export function parseMarkdownToBlocks(text, options = {}) {
    const lines = String(text || "")
        .replace(/\r\n?/g, "\n")
        .split("\n");
    const enableMath = options.enableMath !== false;
    const linePerBlock = options.linePerBlock === true;
    const blocks = [];
    let i = 0;

    while (i < lines.length) {
        const line = lines[i];
        const trimmed = line.trim();

        if (!trimmed) {
            i++;
            continue;
        }

        // Code fence: ```lang ... ``` (also match curly/smart backticks)
        const fenceMatch = trimmed.match(
            /^([`\u2018\u2019\u201C\u201D~]{3,})[ \t]*([\w+#.-]*)/,
        );
        if (fenceMatch) {
            const fence = fenceMatch[1];
            const lang = (fenceMatch[2] || "").toLowerCase();
            const codeLines = [];
            i++;
            while (i < lines.length) {
                const closingFence = lines[i]
                    .trim()
                    .match(/^([`\u2018\u2019\u201C\u201D~]+)\s*$/);
                if (
                    closingFence &&
                    closingFence[1][0] === fence[0] &&
                    closingFence[1].length >= fence.length
                )
                    break;
                codeLines.push(lines[i]);
                i++;
            }
            if (i < lines.length) i++; // skip closing ```
            const codeText = codeLines.join("\n");
            // Mermaid fences → MermaidBlock instead of codeBlock
            if (lang === "mermaid") {
                blocks.push({
                    type: "mermaidBlock",
                    props: { diagram: codeText },
                });
            } else if (
                enableMath &&
                !lang &&
                /\\\[[\s\S]*?\\\]/.test(codeText)
            ) {
                // Code block containing LaTeX \[...\] → extract as block equations
                const latexPattern = /\\\[[\s\S]*?\\\]/g;
                const latexMatches = codeText.match(latexPattern);
                const parts = codeText.split(latexPattern);
                let mIdx = 0;
                for (let p = 0; p < parts.length; p++) {
                    const segment = parts[p].trim();
                    if (segment) {
                        for (const line of segment
                            .split("\n")
                            .filter((l) => l.trim())) {
                            const t = line.trim();
                            blocks.push({
                                type: "paragraph",
                                content: [
                                    {
                                        type: "text",
                                        text: t,
                                        ...(t.startsWith("%")
                                            ? { styles: { italic: true } }
                                            : {}),
                                    },
                                ],
                            });
                        }
                    }
                    if (mIdx < latexMatches.length) {
                        const latex = latexMatches[mIdx]
                            .replace(/^\\\[/, "")
                            .replace(/\\\]$/, "")
                            .trim();
                        if (latex)
                            blocks.push({
                                type: "blockEquation",
                                props: { latex },
                            });
                        mIdx++;
                    }
                }
            } else {
                blocks.push({
                    type: "codeBlock",
                    props: { language: lang },
                    content: [{ type: "text", text: codeText }],
                });
            }
            continue;
        }

        // Block LaTeX: \[ on its own line (multi-line block)
        if (enableMath && trimmed === "\\[") {
            const blockStart = i;
            const latexLines = [];
            i++;
            while (i < lines.length && lines[i].trim() !== "\\]") {
                latexLines.push(lines[i]);
                i++;
            }
            const closed = i < lines.length;
            if (closed) i++; // skip \]
            if (!closed) {
                blocks.push({
                    type: "paragraph",
                    content: [
                        {
                            type: "text",
                            text: lines.slice(blockStart).join("\n"),
                        },
                    ],
                });
                i = lines.length;
                continue;
            }
            const latex = latexLines.join("\n").trim();
            if (latex) {
                blocks.push({ type: "blockEquation", props: { latex } });
            }
            continue;
        }

        // Block LaTeX: \[ with content on the same line, possibly closing on same or later lines
        if (enableMath && trimmed.startsWith("\\[")) {
            const firstContent = trimmed.slice(2);
            // Check if it closes on the same line
            const closeIdx = firstContent.indexOf("\\]");
            if (closeIdx !== -1) {
                const latex = firstContent.slice(0, closeIdx).trim();
                if (latex) {
                    blocks.push({ type: "blockEquation", props: { latex } });
                }
                i++;
                continue;
            }
            // Multi-line: collect until \]
            const blockStart = i;
            const latexLines = [firstContent];
            i++;
            let closed = false;
            while (i < lines.length) {
                const l = lines[i].trim();
                const ci = l.indexOf("\\]");
                if (ci !== -1) {
                    latexLines.push(l.slice(0, ci));
                    i++;
                    closed = true;
                    break;
                }
                latexLines.push(lines[i]);
                i++;
            }
            if (!closed) {
                blocks.push({
                    type: "paragraph",
                    content: [
                        {
                            type: "text",
                            text: lines.slice(blockStart).join("\n"),
                        },
                    ],
                });
                i = lines.length;
                continue;
            }
            const latex = latexLines.join("\n").trim();
            if (latex) {
                blocks.push({ type: "blockEquation", props: { latex } });
            }
            continue;
        }

        // Block LaTeX: $$...$$ (may span multiple lines)
        if (enableMath && trimmed.startsWith("$$")) {
            const afterOpen = trimmed.slice(2);
            // Check if it closes on the same line
            const closeIdx = afterOpen.indexOf("$$");
            if (closeIdx !== -1) {
                const latex = afterOpen.slice(0, closeIdx).trim();
                if (latex) {
                    blocks.push({ type: "blockEquation", props: { latex } });
                }
                i++;
                continue;
            }
            // Multi-line $$
            const blockStart = i;
            const latexLines = [afterOpen];
            i++;
            let closed = false;
            while (i < lines.length) {
                const l = lines[i].trim();
                const ci = l.indexOf("$$");
                if (ci !== -1) {
                    latexLines.push(l.slice(0, ci));
                    i++;
                    closed = true;
                    break;
                }
                latexLines.push(lines[i]);
                i++;
            }
            if (!closed) {
                blocks.push({
                    type: "paragraph",
                    content: [
                        {
                            type: "text",
                            text: lines.slice(blockStart).join("\n"),
                        },
                    ],
                });
                i = lines.length;
                continue;
            }
            const latex = latexLines.join("\n").trim();
            if (latex) {
                blocks.push({ type: "blockEquation", props: { latex } });
            }
            continue;
        }

        // Line that is purely a \[...\] equation (e.g. from reload / saved paragraph)
        const pureBlockMath = enableMath && trimmed.match(/^\\\[(.+)\\\]$/);
        if (pureBlockMath) {
            blocks.push({
                type: "blockEquation",
                props: { latex: pureBlockMath[1].trim() },
            });
            i++;
            continue;
        }

        // Horizontal rule: ---, ***, ___, ———, ———
        if (/^([-*_])\1{2,}$/.test(trimmed) || /^[—–]{2,}$/.test(trimmed)) {
            blocks.push({ type: "divider" });
            i++;
            continue;
        }

        // Blockquote: > text (collect consecutive > lines)
        if (trimmed.startsWith(">")) {
            const quoteLines = [];
            while (i < lines.length) {
                const ql = lines[i].trim();
                if (!ql.startsWith(">")) {
                    break;
                }
                quoteLines.push(ql.slice(1).replace(/^ /, ""));
                i++;
            }
            const quoteText = quoteLines.join("\n").trim();
            if (quoteText) {
                blocks.push({
                    type: "quote",
                    content: parseInlineContent(quoteText, options),
                });
            }
            continue;
        }

        if (line.includes("|") && isTableSeparator(lines[i + 1] || "")) {
            const tableRows = [splitTableRow(line)];
            i += 2;
            while (i < lines.length && lines[i].includes("|")) {
                tableRows.push(splitTableRow(lines[i]));
                i++;
            }
            blocks.push({
                type: "table",
                content: {
                    type: "tableContent",
                    headerRows: 1,
                    rows: tableRows.map((row) => ({
                        cells: row.map((cell) =>
                            parseInlineContent(cell, options),
                        ),
                    })),
                },
            });
            continue;
        }

        // Heading
        const headingMatch = trimmed.match(/^(#{1,3})\s+(.+)/);
        if (headingMatch) {
            blocks.push({
                type: "heading",
                props: { level: headingMatch[1].length.toString() },
                content: parseInlineContent(headingMatch[2], options),
            });
            i++;
            continue;
        }

        if (isListLine(trimmed)) {
            const [listBlocks, nextIndex] = parseList(
                lines,
                i,
                options,
                line.match(/^\s*/)?.[0].length || 0,
            );
            blocks.push(...listBlocks);
            i = nextIndex;
            continue;
        }

        // Image: ![alt](url) or ![alt](IMG_LOADING:id)
        if (trimmed.startsWith("![")) {
            const closeBracket = findClosingBracket(trimmed, 2, new Set());
            const dest =
                closeBracket >= 2 && trimmed[closeBracket + 1] === "("
                    ? parseLinkDestination(trimmed, closeBracket + 1)
                    : null;
            if (dest && dest.closeParenIndex === trimmed.length - 1) {
                const alt = trimmed.slice(2, closeBracket);
                const src = dest.href.trim();
                const isLoading = src.startsWith("IMG_LOADING:");
                const imageId = isLoading ? src.replace("IMG_LOADING:", "") : null;
                if (!isLoading && !isSafeImageTarget(src)) {
                    blocks.push({
                        type: "paragraph",
                        content: [{ type: "text", text: trimmed }],
                    });
                    i++;
                    continue;
                }
                blocks.push({
                    type: "image",
                    props: {
                        url: isLoading ? "" : src,
                        caption: alt,
                        previewWidth: 740,
                        ...(isLoading ? { _loading: true, _imageId: imageId } : {}),
                    },
                });
                i++;
                continue;
            }
        }

        // Default paragraph with inline formatting (including inline LaTeX)
        const paragraphLines = [trimmed];
        blocks.push({
            type: "paragraph",
            content: parseInlineContent(trimmed, options),
        });
        i++;
        if (!linePerBlock) {
            while (
                i < lines.length &&
                lines[i].trim() &&
                !isMarkdownBlockStart(lines[i].trim(), lines[i + 1]?.trim())
            ) {
                paragraphLines.push(lines[i].trim());
                i++;
            }
            blocks[blocks.length - 1].content = parseInlineContent(
                paragraphLines.join(" "),
                options,
            );
        }
    }

    return blocks.length > 0 ? blocks : [{ type: "paragraph", content: [] }];
}

function escapeMarkdownText(value) {
    return String(value)
        .replace(/(?<!\\)\$/g, "\\$")
        .replace(/(^|\n)([ \t]*)(\d+)\.(?=\s|$)/g, "$1$2$3\\.")
        .replace(/(^|\n)([ \t]*)(#{1,6}|>|[-+*])/g, "$1$2\\$3");
}

function inlineContentToMarkdown(content, escapeText = escapeMarkdownText) {
    if (typeof content === "string") return escapeText(content);
    if (!Array.isArray(content)) return "";
    return content
        .map((item) => {
            if (typeof item === "string") return escapeText(item);
            if (!item || typeof item !== "object") return "";
            if (item.type === "link") {
                return `[${inlineContentToMarkdown(item.content, escapeText)}](${item.href || ""})`;
            }
            if (item.type === "inlineEquation") {
                return `$${item.props?.latex || ""}$`;
            }
            if (item.type === "mention") {
                return `@${item.props?.username || item.props?.displayName || ""}`;
            }
            if (item.type === "dateInline") {
                return item.props?.date || "";
            }
            if (item.type === "blogMention") {
                return (
                    item.props?.title ||
                    item.props?.slug ||
                    item.props?.slugid ||
                    ""
                );
            }
            if (item.type === "orgMention") {
                const name = item.props?.slug || item.props?.name || "";
                return name ? `@${name}` : "";
            }
            if (item.type === "inlineButton") {
                const label = item.props?.label || "Button";
                return item.props?.href
                    ? `[${label}](${item.props.href})`
                    : label;
            }
            if (item.type === "text" && !item.text) return "";

            let value =
                item.text ||
                item.props?.text ||
                item.props?.label ||
                item.props?.title ||
                item.props?.username ||
                item.props?.name ||
                item.props?.date ||
                item.props?.slug ||
                item.props?.url ||
                "";
            if (!value) return escapeText(JSON.stringify(item));
            const styles = item.styles || {};
            if (styles.code) value = `\`${value}\``;
            else value = escapeText(value);
            if (styles.strike) value = `~~${value}~~`;
            if (styles.bold && styles.italic) value = `***${value}***`;
            else if (styles.bold) value = `**${value}**`;
            else if (styles.italic) value = `*${value}*`;
            return value;
        })
        .join("");
}

function decodeUrlSchemesForSafetyCheck(value) {
    return String(value || "")
        .replace(/[\u0000-\u0020\u007F]+/g, "")
        .replace(/&#(\d+);?/g, (_, dec) => {
            const code = Number(dec);
            return Number.isFinite(code) && code >= 0 && code <= 0x10ffff
                ? String.fromCodePoint(code)
                : "";
        })
        .replace(/&#x([0-9a-f]+);?/gi, (_, hex) => {
            const code = Number.parseInt(hex, 16);
            return Number.isFinite(code) && code >= 0 && code <= 0x10ffff
                ? String.fromCodePoint(code)
                : "";
        })
        .replace(/&colon;/gi, ":");
}

function isSafeLinkTarget(target) {
    const normalized = decodeUrlSchemesForSafetyCheck(target);
    return (
        !/^[a-z][a-z0-9+.-]*:/i.test(normalized) ||
        /^(https?:|mailto:|tel:|sms:)/i.test(normalized)
    );
}

function isSafeImageTarget(target) {
    const normalized = decodeUrlSchemesForSafetyCheck(target);
    return (
        /^(https?:\/\/|\/|#)/i.test(normalized) ||
        !/^[a-z][a-z0-9+.-]*:/i.test(normalized)
    );
}

function blockText(block) {
    if (typeof block?.content === "string") return block.content;
    if (!Array.isArray(block?.content)) return "";
    return block.content
        .map((item) => {
            if (typeof item === "string") return item;
            if (item?.type === "link") return blockText(item);
            return item?.text || "";
        })
        .join("");
}

function codeFence(content, language = "") {
    const longestFence = Math.max(
        2,
        ...[...String(content || "").matchAll(/`{3,}/g)].map(
            (match) => match[0].length,
        ),
    );
    const fence = "`".repeat(longestFence + 1);
    return `${fence}${language}\n${content || ""}\n${fence}`;
}

function escapeTableText(value) {
    // The table layer removes the pipe escape, then inline parsing consumes pairs.
    return escapeMarkdownText(value).replace(/\\+/g, (run, index, text) =>
        text[index + run.length] === "|" ? run + run : run,
    );
}

function tableToMarkdown(block) {
    const rows = block.content?.rows;
    if (!Array.isArray(rows) || rows.length === 0) return "";
    const markdownRows = rows.map((row) =>
        (row.cells || []).map((cell) => {
            const content = Array.isArray(cell) ? cell : cell?.content;
            return inlineContentToMarkdown(content, escapeTableText)
                .replace(/&(?=#(?:10|38);)/g, "&#38;")
                .replace(/\r\n?|\n/g, "&#10;")
                .replace(/\|/g, "\\|");
        }),
    );
    const columnCount = Math.max(0, ...markdownRows.map((row) => row.length));
    if (!columnCount) return "";
    const paddedRows = markdownRows.map((row) =>
        Array.from({ length: columnCount }, (_, index) => row[index] || ""),
    );
    const formatRow = (row) => `| ${row.join(" | ")} |`;
    return [
        formatRow(paddedRows[0]),
        formatRow(Array(columnCount).fill("---")),
        ...paddedRows.slice(1).map(formatRow),
    ].join("\n");
}

function customBlockToMarkdown(block) {
    const props = block.props || {};
    switch (block.type) {
        case "tableOfContents":
            return "Table of Contents";
        case "tabsBlock": {
            let tabs = [];
            try {
                tabs = JSON.parse(props.tabs || "[]");
            } catch {
                return props.tabs || "Sub-pages";
            }
            const entries = tabs.map(
                (tab) =>
                    `- ${tab.title || "Untitled"}${tab.subpageId ? ` (${tab.subpageId})` : ""}`,
            );
            return entries.length
                ? `Sub-pages:\n${entries.join("\n")}`
                : "Sub-pages";
        }
        case "canvasBlock":
            return `Canvas: ${props.title || props.subpageId || "Untitled Canvas"}${
                props.title && props.subpageId ? ` (${props.subpageId})` : ""
            }`;
        case "pdfEmbed":
            return props.url
                ? `[${props.title || "PDF"}](${props.url})`
                : props.title || "PDF";
        default: {
            const content = inlineContentToMarkdown(block.content);
            if (content) return content;
            if (props.text || props.title || props.label || props.url) {
                return [props.text, props.title, props.label, props.url]
                    .filter(Boolean)
                    .join(" ");
            }
            return codeFence(JSON.stringify(block, null, 2), "json");
        }
    }
}

function blockToMarkdown(block, indentation = 0) {
    if (!block || typeof block !== "object") return "";
    const value = inlineContentToMarkdown(block.content);
    let markdown;
    switch (block.type) {
        case "heading": {
            const level = Math.min(
                6,
                Math.max(1, Number(block.props?.level) || 1),
            );
            markdown = `${"#".repeat(level)} ${value}`;
            break;
        }
        case "checkListItem":
            markdown = `- [${block.props?.checked ? "x" : " "}] ${value}`;
            break;
        case "bulletListItem":
            markdown = `- ${value}`;
            break;
        case "numberedListItem":
            markdown = `${Number(block.props?.number) || 1}. ${value}`;
            break;
        case "quote":
            markdown = value
                .split("\n")
                .map((line) => `> ${line}`)
                .join("\n");
            break;
        case "codeBlock":
            markdown = codeFence(blockText(block), block.props?.language || "");
            break;
        case "mermaidBlock":
            markdown = codeFence(block.props?.diagram || "", "mermaid");
            break;
        case "blockEquation":
            markdown = `$$\n${block.props?.latex || ""}\n$$`;
            break;
        case "image": {
            const src = block.props?._loading
                ? `IMG_LOADING:${block.props?._imageId || ""}`
                : block.props?.url || "";
            markdown = `![${block.props?.caption || ""}](${src})`;
            break;
        }
        case "table":
            markdown = tableToMarkdown(block) || customBlockToMarkdown(block);
            break;
        case "divider":
            markdown = "---";
            break;
        case "paragraph":
            markdown = value;
            break;
        default:
            markdown = customBlockToMarkdown(block);
    }
    const indent = " ".repeat(indentation);
    markdown = markdown
        .split("\n")
        .map((line) => `${indent}${line}`)
        .join("\n");
    const children = Array.isArray(block.children) ? block.children : [];
    if (!children.length) return markdown;
    const childIndent =
        indentation +
        (["bulletListItem", "numberedListItem", "checkListItem"].includes(
            block.type,
        )
            ? 2
            : 0);
    return [
        markdown,
        ...children.map((child) => blockToMarkdown(child, childIndent)),
    ].join("\n");
}

export function blocksToMarkdown(blocks) {
    return (Array.isArray(blocks) ? blocks : [])
        .map((block) => blockToMarkdown(block))
        .filter((markdown) => markdown !== "")
        .join("\n\n");
}
