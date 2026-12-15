// Parse inline markdown (bold, italic, code, inline LaTeX) into BlockNote styled content

export function parseInlineContent(text) {
    const content = [];
    // Match: \[...\] block LaTeX inline, \(...\) inline LaTeX, ***bold italic***, **bold**, ~~strikethrough~~, *italic*, `code`, $$..$$, $...$
    // Note: \[...\] matched first to extract block equations that appear inline in paragraphs
    // $...$ uses [^$]+ (greedy enough to capture nested braces like \frac{}{})
    const regex =
        /(\\\[(.+?)\\\]|\\\((.+?)\\\)|\*\*\*(.+?)\*\*\*|\*\*(.+?)\*\*|~~(.+?)~~|\*(.+?)\*|`(.+?)`|\$\$([\s\S]+?)\$\$|\$([^$\n]+)\$|\[([^\]]+)\]\(\s*([^\s)]+)(?:\s+(?:"[^"]*"|'[^']*'))?\s*\))/g;
    let lastIndex = 0;
    let match = regex.exec(text);

    while (match !== null) {
        if (match.index > lastIndex) {
            content.push({
                type: "text",
                text: text.slice(lastIndex, match.index),
            });
        }
        if (match[2]) {
            // \[...\] — treat as inline equation (will be rendered display-mode by KaTeX)
            content.push({
                type: "inlineEquation",
                props: { latex: match[2].trim() },
            });
        } else if (match[3]) {
            // \(...\) inline LaTeX
            content.push({
                type: "inlineEquation",
                props: { latex: match[3].trim() },
            });
        } else if (match[4]) {
            content.push({
                type: "text",
                text: match[4],
                styles: { bold: true, italic: true },
            });
        } else if (match[5]) {
            content.push({
                type: "text",
                text: match[5],
                styles: { bold: true },
            });
        } else if (match[6]) {
            // ~~strikethrough~~
            content.push({
                type: "text",
                text: match[6],
                styles: { strike: true },
            });
        } else if (match[7]) {
            content.push({
                type: "text",
                text: match[7],
                styles: { italic: true },
            });
        } else if (match[8]) {
            content.push({
                type: "text",
                text: match[8],
                styles: { code: true },
            });
        } else if (match[9]) {
            // $$...$$ inline — treat as equation
            content.push({
                type: "inlineEquation",
                props: { latex: match[9].trim() },
            });
        } else if (match[10]) {
            // $...$ inline math
            content.push({
                type: "inlineEquation",
                props: { latex: match[10].trim() },
            });
        } else if (match[11]) {
            if (!isSafeLinkTarget(match[12])) {
                content.push({ type: "text", text: match[0] });
            } else {
                content.push({
                    type: "link",
                    href: match[12],
                    content: parseInlineContent(match[11]).map((item) =>
                        item.type === "text" && !item.styles
                            ? { ...item, styles: {} }
                            : item,
                    ),
                });
            }
        }
        lastIndex = match.index + match[0].length;
        match = regex.exec(text);
    }

    if (lastIndex < text.length) {
        content.push({ type: "text", text: text.slice(lastIndex) });
    }

    return content.length > 0 ? content : [{ type: "text", text }];
}

export function parseMarkdownToBlocks(text) {
    const lines = String(text || "").split("\n");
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
            } else if (!lang && /\\\[[\s\S]*?\\\]/.test(codeText)) {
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
        if (trimmed === "\\[") {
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
        if (trimmed.startsWith("\\[")) {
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
        if (trimmed.startsWith("$$")) {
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
        const pureBlockMath = trimmed.match(/^\\\[(.+)\\\]$/);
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
        if (trimmed.startsWith("> ") || trimmed === ">") {
            const quoteLines = [];
            while (i < lines.length) {
                const ql = lines[i].trim();
                if (ql.startsWith("> ")) {
                    quoteLines.push(ql.slice(2));
                } else if (ql === ">") {
                    quoteLines.push("");
                } else {
                    break;
                }
                i++;
            }
            const quoteText = quoteLines.join("\n").trim();
            if (quoteText) {
                blocks.push({
                    type: "quote",
                    content: parseInlineContent(quoteText),
                });
            }
            continue;
        }

        // Heading
        const headingMatch = trimmed.match(/^(#{1,3})\s+(.+)/);
        if (headingMatch) {
            blocks.push({
                type: "heading",
                props: { level: headingMatch[1].length.toString() },
                content: parseInlineContent(headingMatch[2]),
            });
            i++;
            continue;
        }

        // GitHub-style task list. Match before the generic bullet rule so the
        // marker becomes checkbox state instead of visible "[ ]" text.
        const taskMatch = trimmed.match(
            /^(?:[-*]\s+)?\[([ xX])\](?:\s+(.*))?$/,
        );
        if (taskMatch) {
            blocks.push({
                type: "checkListItem",
                props: { checked: taskMatch[1].toLowerCase() === "x" },
                content: parseInlineContent(taskMatch[2] || ""),
            });
            i++;
            continue;
        }

        // Bullet list
        if (trimmed.match(/^[-*]\s+/)) {
            blocks.push({
                type: "bulletListItem",
                content: parseInlineContent(trimmed.replace(/^[-*]\s+/, "")),
            });
            i++;
            continue;
        }

        // Numbered list
        if (trimmed.match(/^\d+\.\s+/)) {
            blocks.push({
                type: "numberedListItem",
                content: parseInlineContent(trimmed.replace(/^\d+\.\s+/, "")),
            });
            i++;
            continue;
        }

        // Image: ![alt](url) or ![alt](IMG_LOADING:id)
        const imgMatch = trimmed.match(
            /^!\[([^\]]*)\]\(\s*([^\s)]+)(?:\s+(?:"[^"]*"|'[^']*'))?\s*\)$/,
        );
        if (imgMatch) {
            const alt = imgMatch[1];
            const src = imgMatch[2].trim();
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

        // Default paragraph with inline formatting (including inline LaTeX)
        blocks.push({
            type: "paragraph",
            content: parseInlineContent(trimmed),
        });
        i++;
    }

    return blocks.length > 0 ? blocks : [{ type: "paragraph", content: [] }];
}

function inlineContentToMarkdown(content) {
    if (!Array.isArray(content)) return "";
    return content
        .map((item) => {
            if (typeof item === "string") return item;
            if (!item || typeof item !== "object") return "";
            if (item.type === "link") {
                return `[${inlineContentToMarkdown(item.content)}](${item.href || ""})`;
            }
            if (item.type === "inlineEquation") {
                return `$${item.props?.latex || ""}$`;
            }

            let value = item.text || "";
            const styles = item.styles || {};
            if (styles.code) return `\`${value}\``;
            if (styles.strike) value = `~~${value}~~`;
            if (styles.bold && styles.italic) value = `***${value}***`;
            else if (styles.bold) value = `**${value}**`;
            else if (styles.italic) value = `*${value}*`;
            return value;
        })
        .join("");
}

function isSafeLinkTarget(target) {
    return (
        !/^[a-z][a-z0-9+.-]*:/i.test(target) ||
        /^(https?:|mailto:|tel:|sms:)/i.test(target)
    );
}

function isSafeImageTarget(target) {
    return (
        /^(https?:\/\/|\/|#)/i.test(target) ||
        !/^[a-z][a-z0-9+.-]*:/i.test(target)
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

function blockToMarkdown(block) {
    if (!block || typeof block !== "object") return "";
    const value = inlineContentToMarkdown(block.content);
    switch (block.type) {
        case "heading": {
            const level = Math.min(
                6,
                Math.max(1, Number(block.props?.level) || 1),
            );
            return `${"#".repeat(level)} ${value}`;
        }
        case "checkListItem":
            return `- [${block.props?.checked ? "x" : " "}] ${value}`;
        case "bulletListItem":
            return `- ${value}`;
        case "numberedListItem":
            return `${Number(block.props?.number) || 1}. ${value}`;
        case "quote":
            return value
                .split("\n")
                .map((line) => `> ${line}`)
                .join("\n");
        case "codeBlock":
            return codeFence(blockText(block), block.props?.language || "");
        case "mermaidBlock":
            return codeFence(block.props?.diagram || "", "mermaid");
        case "blockEquation":
            return `$$\n${block.props?.latex || ""}\n$$`;
        case "image": {
            const src = block.props?._loading
                ? `IMG_LOADING:${block.props?._imageId || ""}`
                : block.props?.url || "";
            return `![${block.props?.caption || ""}](${src})`;
        }
        case "divider":
            return "---";
        case "paragraph":
            return value;
        default:
            return value || block.props?.text || "";
    }
}

export function blocksToMarkdown(blocks) {
    return (Array.isArray(blocks) ? blocks : [])
        .map(blockToMarkdown)
        .filter((markdown) => markdown !== "")
        .join("\n\n");
}
