const text = (value, styles) => ({
    type: "text",
    text: value,
    ...(styles ? { styles } : {}),
});

const paragraph = (value, styles) => ({
    type: "paragraph",
    content: [text(value, styles)],
});

const heading = (level, value) => ({
    type: "heading",
    props: { level: String(level) },
    content: [text(value)],
});

export const markdownRoundTripFixtures = [
    {
        id: "plain-paragraph",
        markdown: "Plain paragraph",
        blocks: [paragraph("Plain paragraph")],
        expectedMarkdown: "Plain paragraph",
        roundTrip: "exact",
    },
    {
        id: "empty-document",
        markdown: "",
        blocks: [{ type: "paragraph", content: [] }],
        expectedMarkdown: "",
        roundTrip: "exact",
    },
    {
        id: "heading-one",
        markdown: "# Heading one",
        blocks: [heading(1, "Heading one")],
        expectedMarkdown: "# Heading one",
        roundTrip: "exact",
    },
    {
        id: "heading-two",
        markdown: "## Heading two",
        blocks: [heading(2, "Heading two")],
        expectedMarkdown: "## Heading two",
        roundTrip: "exact",
    },
    {
        id: "heading-three",
        markdown: "### Heading three",
        blocks: [heading(3, "Heading three")],
        expectedMarkdown: "### Heading three",
        roundTrip: "exact",
    },
    {
        id: "bold",
        markdown: "**bold**",
        blocks: [paragraph("bold", { bold: true })],
        expectedMarkdown: "**bold**",
        roundTrip: "exact",
    },
    {
        id: "italic",
        markdown: "*italic*",
        blocks: [paragraph("italic", { italic: true })],
        expectedMarkdown: "*italic*",
        roundTrip: "exact",
    },
    {
        id: "bold-italic",
        markdown: "***both***",
        blocks: [paragraph("both", { bold: true, italic: true })],
        expectedMarkdown: "***both***",
        roundTrip: "exact",
    },
    {
        id: "strikethrough",
        markdown: "~~removed~~",
        blocks: [paragraph("removed", { strike: true })],
        expectedMarkdown: "~~removed~~",
        roundTrip: "exact",
    },
    {
        id: "inline-code",
        markdown: "`const x = 1`",
        blocks: [paragraph("const x = 1", { code: true })],
        expectedMarkdown: "`const x = 1`",
        roundTrip: "exact",
    },
    {
        id: "https-link",
        markdown: "[docs](https://example.com/docs)",
        blocks: [
            {
                type: "paragraph",
                content: [
                    {
                        type: "link",
                        href: "https://example.com/docs",
                        content: [text("docs", {})],
                    },
                ],
            },
        ],
        expectedMarkdown: "[docs](https://example.com/docs)",
        roundTrip: "exact",
    },
    {
        id: "http-link",
        markdown: "[local](http://localhost:3000)",
        blocks: [
            {
                type: "paragraph",
                content: [
                    {
                        type: "link",
                        href: "http://localhost:3000",
                        content: [text("local", {})],
                    },
                ],
            },
        ],
        expectedMarkdown: "[local](http://localhost:3000)",
        roundTrip: "exact",
    },
    {
        id: "mixed-inline",
        markdown: "A **bold** and *soft* word.",
        blocks: [
            {
                type: "paragraph",
                content: [
                    text("A "),
                    text("bold", { bold: true }),
                    text(" and "),
                    text("soft", { italic: true }),
                    text(" word."),
                ],
            },
        ],
        expectedMarkdown: "A **bold** and *soft* word.",
        roundTrip: "exact",
    },
    {
        id: "dash-bullet",
        markdown: "- First item",
        blocks: [{ type: "bulletListItem", content: [text("First item")] }],
        expectedMarkdown: "- First item",
        roundTrip: "exact",
    },
    {
        id: "star-bullet",
        markdown: "* Star item",
        blocks: [{ type: "bulletListItem", content: [text("Star item")] }],
        expectedMarkdown: "- Star item",
        roundTrip: "lossy",
        loss: "Asterisk bullets are normalized to hyphens.",
    },
    {
        id: "checked-task",
        markdown: "- [x] Done",
        blocks: [
            {
                type: "checkListItem",
                props: { checked: true },
                content: [text("Done")],
            },
        ],
        expectedMarkdown: "- [x] Done",
        roundTrip: "exact",
    },
    {
        id: "unchecked-task",
        markdown: "[ ] Pending",
        blocks: [
            {
                type: "checkListItem",
                props: { checked: false },
                content: [text("Pending")],
            },
        ],
        expectedMarkdown: "- [ ] Pending",
        roundTrip: "lossy",
        loss: "Unprefixed task markers are exported with a hyphen.",
    },
    {
        id: "uppercase-task",
        markdown: "[X] Verified",
        blocks: [
            {
                type: "checkListItem",
                props: { checked: true },
                content: [text("Verified")],
            },
        ],
        expectedMarkdown: "- [x] Verified",
        roundTrip: "lossy",
        loss: "Uppercase task markers are normalized to lowercase and gain a hyphen.",
    },
    {
        id: "ordered-list-start",
        markdown: "7. Seventh",
        blocks: [{ type: "numberedListItem", content: [text("Seventh")] }],
        expectedMarkdown: "1. Seventh",
        roundTrip: "lossy",
        loss: "Ordered-list start numbers are normalized to 1.",
    },
    {
        id: "blockquote",
        markdown: "> Quoted text",
        blocks: [{ type: "quote", content: [text("Quoted text")] }],
        expectedMarkdown: "> Quoted text",
        roundTrip: "exact",
    },
    {
        id: "multiline-blockquote",
        markdown: "> First line\n> Second line",
        blocks: [{ type: "quote", content: [text("First line\nSecond line")] }],
        expectedMarkdown: "> First line\n> Second line",
        roundTrip: "exact",
    },
    {
        id: "javascript-fence",
        markdown: "```js\nconst answer = 42;\n```",
        blocks: [
            {
                type: "codeBlock",
                props: { language: "js" },
                content: [text("const answer = 42;")],
            },
        ],
        expectedMarkdown: "```js\nconst answer = 42;\n```",
        roundTrip: "exact",
    },
    {
        id: "tilde-fence",
        markdown: "~~~js\nconst answer = 42;\n~~~",
        blocks: [
            {
                type: "codeBlock",
                props: { language: "js" },
                content: [text("const answer = 42;")],
            },
        ],
        expectedMarkdown: "```js\nconst answer = 42;\n```",
        roundTrip: "lossy",
        loss: "Tilde fences are exported as backtick fences.",
    },
    {
        id: "nested-code-fence",
        markdown: "````js\nconst fence = ```;\n````",
        blocks: [
            {
                type: "codeBlock",
                props: { language: "js" },
                content: [text("const fence = ```;")],
            },
        ],
        expectedMarkdown: "````js\nconst fence = ```;\n````",
        roundTrip: "exact",
    },
    {
        id: "mermaid-block",
        markdown: "```mermaid\ngraph TD\n  A --> B\n```",
        blocks: [
            { type: "mermaidBlock", props: { diagram: "graph TD\n  A --> B" } },
        ],
        expectedMarkdown: "```mermaid\ngraph TD\n  A --> B\n```",
        roundTrip: "exact",
    },
    {
        id: "tilde-mermaid",
        markdown: "~~~~ mermaid\ngraph TD\n  A --> B\n~~~~",
        blocks: [
            { type: "mermaidBlock", props: { diagram: "graph TD\n  A --> B" } },
        ],
        expectedMarkdown: "```mermaid\ngraph TD\n  A --> B\n```",
        roundTrip: "lossy",
        loss: "Tilde fences are exported as backtick fences.",
    },
    {
        id: "horizontal-rule",
        markdown: "---",
        blocks: [{ type: "divider" }],
        expectedMarkdown: "---",
        roundTrip: "exact",
    },
    {
        id: "asterisk-rule",
        markdown: "***",
        blocks: [{ type: "divider" }],
        expectedMarkdown: "---",
        roundTrip: "lossy",
        loss: "Horizontal-rule marker style is normalized to hyphens.",
    },
    {
        id: "image-caption",
        markdown: "![A photo](https://example.com/photo.png)",
        blocks: [
            {
                type: "image",
                props: {
                    url: "https://example.com/photo.png",
                    caption: "A photo",
                    previewWidth: 740,
                },
            },
        ],
        expectedMarkdown: "![A photo](https://example.com/photo.png)",
        roundTrip: "exact",
    },
    {
        id: "image-empty-caption",
        markdown: "![](https://example.com/photo.png)",
        blocks: [
            {
                type: "image",
                props: {
                    url: "https://example.com/photo.png",
                    caption: "",
                    previewWidth: 740,
                },
            },
        ],
        expectedMarkdown: "![](https://example.com/photo.png)",
        roundTrip: "exact",
    },
    {
        id: "loading-image",
        markdown: "![Pending](IMG_LOADING:image-1)",
        blocks: [
            {
                type: "image",
                props: {
                    url: "",
                    caption: "Pending",
                    previewWidth: 740,
                    _loading: true,
                    _imageId: "image-1",
                },
            },
        ],
        expectedMarkdown: "![Pending](IMG_LOADING:image-1)",
        roundTrip: "exact",
    },
    {
        id: "inline-dollar-math",
        markdown: "Result: $x^2$.",
        blocks: [
            {
                type: "paragraph",
                content: [
                    text("Result: "),
                    { type: "inlineEquation", props: { latex: "x^2" } },
                    text("."),
                ],
            },
        ],
        expectedMarkdown: "Result: $x^2$.",
        roundTrip: "exact",
    },
    {
        id: "inline-paren-math",
        markdown: "Result: \\(x^2\\).",
        blocks: [
            {
                type: "paragraph",
                content: [
                    text("Result: "),
                    { type: "inlineEquation", props: { latex: "x^2" } },
                    text("."),
                ],
            },
        ],
        expectedMarkdown: "Result: $x^2$.",
        roundTrip: "lossy",
        loss: "Parenthesized inline math is normalized to dollar delimiters.",
    },
    {
        id: "single-line-block-math",
        markdown: "$$x^2$$",
        blocks: [{ type: "blockEquation", props: { latex: "x^2" } }],
        expectedMarkdown: "$$\nx^2\n$$",
        roundTrip: "lossy",
        loss: "Single-line display math is exported as a three-line block.",
    },
    {
        id: "multiline-block-math",
        markdown: "$$\nx + y\n$$",
        blocks: [{ type: "blockEquation", props: { latex: "x + y" } }],
        expectedMarkdown: "$$\nx + y\n$$",
        roundTrip: "exact",
    },
    {
        id: "bracket-block-math",
        markdown: "\\[x + y\\]",
        blocks: [{ type: "blockEquation", props: { latex: "x + y" } }],
        expectedMarkdown: "$$\nx + y\n$$",
        roundTrip: "lossy",
        loss: "Bracket-delimited display math is normalized to dollar delimiters.",
    },
    {
        id: "latex-in-code-fence",
        markdown: "```\n\\[x\\]\n```",
        blocks: [{ type: "blockEquation", props: { latex: "x" } }],
        expectedMarkdown: "$$\nx\n$$",
        roundTrip: "lossy",
        loss: "An unlabelled code fence containing bracket math is interpreted as an equation.",
    },
    {
        id: "separate-paragraphs",
        markdown: "First paragraph\n\nSecond paragraph",
        blocks: [paragraph("First paragraph"), paragraph("Second paragraph")],
        expectedMarkdown: "First paragraph\n\nSecond paragraph",
        roundTrip: "exact",
    },
    {
        id: "soft-line-break",
        markdown: "First line\nSecond line",
        blocks: [paragraph("First line"), paragraph("Second line")],
        expectedMarkdown: "First line\n\nSecond line",
        roundTrip: "lossy",
        loss: "Soft line breaks are represented as separate paragraphs.",
    },
    {
        id: "heading-level-four",
        markdown: "#### Deep heading",
        blocks: [paragraph("#### Deep heading")],
        expectedMarkdown: "#### Deep heading",
        roundTrip: "lossy",
        loss: "Heading levels 4–6 remain paragraph text instead of heading blocks.",
    },
    {
        id: "nested-emphasis",
        markdown: "**bold *inside* text**",
        blocks: [paragraph("bold *inside* text", { bold: true })],
        expectedMarkdown: "**bold *inside* text**",
        roundTrip: "lossy",
        loss: "Nested inline formatting remains literal text inside the outer style.",
    },
    {
        id: "link-title",
        markdown: '[docs](https://example.com/docs "Guides")',
        blocks: [
            {
                type: "paragraph",
                content: [
                    {
                        type: "link",
                        href: "https://example.com/docs",
                        content: [text("docs", {})],
                    },
                ],
            },
        ],
        expectedMarkdown: "[docs](https://example.com/docs)",
        roundTrip: "lossy",
        loss: "Markdown link titles are not stored in BlockNote links.",
    },
    {
        id: "link-whitespace",
        markdown: '[docs]( https://example.com/docs "Guides" )',
        blocks: [
            {
                type: "paragraph",
                content: [
                    {
                        type: "link",
                        href: "https://example.com/docs",
                        content: [text("docs", {})],
                    },
                ],
            },
        ],
        expectedMarkdown: "[docs](https://example.com/docs)",
        roundTrip: "lossy",
        loss: "Whitespace around link destinations is trimmed and titles are dropped.",
    },
    {
        id: "image-title",
        markdown: '![Photo](https://example.com/photo.png "Caption")',
        blocks: [
            {
                type: "image",
                props: {
                    url: "https://example.com/photo.png",
                    caption: "Photo",
                    previewWidth: 740,
                },
            },
        ],
        expectedMarkdown: "![Photo](https://example.com/photo.png)",
        roundTrip: "lossy",
        loss: "Markdown image titles are not stored in image blocks.",
    },
    {
        id: "image-whitespace",
        markdown: "![Photo]( https://example.com/photo.png )",
        blocks: [
            {
                type: "image",
                props: {
                    url: "https://example.com/photo.png",
                    caption: "Photo",
                    previewWidth: 740,
                },
            },
        ],
        expectedMarkdown: "![Photo](https://example.com/photo.png)",
        roundTrip: "lossy",
        loss: "Whitespace around image destinations is trimmed.",
    },
];
