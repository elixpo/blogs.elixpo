import assert from "node:assert/strict";
import { existsSync, readFileSync } from "node:fs";
import test from "node:test";
import { blocksToMarkdown, parseMarkdownToBlocks } from "../lib/markdown.js";
import { markdownRoundTripFixtures } from "./fixtures/markdown-roundtrip.mjs";

test("Markdown fixture corpus documents conversion and round-trip behavior", async (t) => {
    assert.equal(markdownRoundTripFixtures.length, 64);

    for (const fixture of markdownRoundTripFixtures) {
        await t.test(fixture.id, () => {
            if (!fixture.exportOnly) {
                assert.deepEqual(
                    parseMarkdownToBlocks(
                        fixture.markdown,
                        fixture.parseOptions,
                    ),
                    fixture.blocks,
                );
            }
            assert.equal(
                blocksToMarkdown(fixture.blocks),
                fixture.expectedMarkdown,
            );
            if (fixture.exportOnly) {
                assert.equal(fixture.roundTrip, "lossy");
                assert.equal(typeof fixture.loss, "string");
                assert.notEqual(fixture.loss.length, 0);
                return;
            }
            if (fixture.roundTrip === "exact") {
                assert.equal(fixture.expectedMarkdown, fixture.markdown);
                assert.equal(fixture.loss, undefined);
            } else {
                assert.equal(fixture.roundTrip, "lossy");
                assert.equal(typeof fixture.loss, "string");
                assert.notEqual(fixture.loss.length, 0);
            }
        });
    }
});

test("Markdown conversion preserves visible fallback text for unsupported blocks", () => {
    const markdown = blocksToMarkdown([
        {
            type: "paragraph",
            content: [
                {
                    type: "text",
                    text: "Underlined",
                    styles: { underline: true },
                },
                {
                    type: "customInline",
                    props: { label: "Custom inline" },
                },
            ],
        },
        { type: "buttonBlock", props: { label: "Click me" } },
    ]);

    assert.equal(markdown, "UnderlinedCustom inline\n\nClick me");
    assert.match(
        blocksToMarkdown([
            { type: "futureBlock", props: { customField: "kept" } },
        ]),
        /"customField": "kept"/,
    );
});

test("line-per-block mode remains available for streaming Markdown", () => {
    assert.deepEqual(
        parseMarkdownToBlocks("First line\nSecond line", {
            linePerBlock: true,
        }).map((block) => block.type),
        ["paragraph", "paragraph"],
    );
});

test("Markdown import does not create links with executable or unsupported URL schemes", () => {
    for (const markdown of [
        "[unsafe](javascript:alert(1))",
        "[unsafe](JaVaScRiPt:alert(1))",
        "[unsafe](java\tscript:alert(1))",
        "[unsafe](javas&#99;ript:alert(1))",
        "[unsafe](javascript&#58;alert(1))",
        "[unsafe](javascript&colon;alert(1))",
        "[unsafe](data:text/html,payload)",
        "[unsafe](file:///etc/passwd)",
        "[unsafe](ftp://example.com/archive.tar.gz)",
    ]) {
        const blocks = parseMarkdownToBlocks(markdown);

        assert.equal(
            blocks.some((block) =>
                block.content?.some((item) => item.type === "link"),
            ),
            false,
        );
        assert.equal(blocksToMarkdown(blocks), markdown);
    }
});

test("Markdown import permits protocol-relative links and URLs with balanced parentheses", () => {
    const protoRelative = parseMarkdownToBlocks("[external](//example.com)");
    assert.equal(protoRelative[0].content[0].type, "link");
    assert.equal(protoRelative[0].content[0].href, "//example.com");

    const wiki = parseMarkdownToBlocks(
        '[Function](https://en.wikipedia.org/wiki/Function_(mathematics) "Math, (v1)")',
    );
    assert.equal(wiki[0].content[0].type, "link");
    assert.equal(
        wiki[0].content[0].href,
        "https://en.wikipedia.org/wiki/Function_(mathematics)",
    );
    assert.equal(wiki[0].content[0].content[0].text, "Function");
});

test("Markdown import rejects unsafe image schemes and keeps the source as text", () => {
    for (const markdown of [
        "![unsafe](javascript:alert)",
        "![unsafe](JaVaScRiPt:alert(1))",
        "![unsafe](javas&#99;ript:alert(1))",
        "![unsafe](data:text/html,payload)",
        "![unsafe](file:///etc/passwd)",
        "![unsafe](ftp://example.com/a.png)",
        "![unsafe]( javascript:alert )",
    ]) {
        const blocks = parseMarkdownToBlocks(markdown);

        assert.equal(blocks[0].type, "paragraph");
        assert.equal(blocksToMarkdown(blocks), markdown);
    }
});

test("Inline parsing handles escaped delimiters, adjacent styles, and equation modes", () => {
    const escaped = parseMarkdownToBlocks(
        "\\*not italic\\* and \\$a\\$ and \\`not code\\`",
    );
    assert.deepEqual(escaped, [
        {
            type: "paragraph",
            content: [{ type: "text", text: "*not italic* and $a$ and `not code`" }],
        },
    ]);

    const adjacent = parseMarkdownToBlocks("*italic***bold** and $a$ + $b$");
    assert.deepEqual(adjacent[0].content, [
        { type: "text", text: "italic", styles: { italic: true } },
        { type: "text", text: "bold", styles: { bold: true } },
        { type: "text", text: " and " },
        { type: "inlineEquation", props: { latex: "a" } },
        { type: "text", text: " + " },
        { type: "inlineEquation", props: { latex: "b" } },
    ]);

    const inlineBracketsAndDollars = parseMarkdownToBlocks(
        "Compare \\[a^2\\], $$b^2$$, and $c^2$.",
    );
    assert.equal(inlineBracketsAndDollars[0].type, "paragraph");
    assert.deepEqual(
        inlineBracketsAndDollars[0].content.filter((item) => item.type === "inlineEquation"),
        [
            { type: "inlineEquation", props: { latex: "a^2" } },
            { type: "inlineEquation", props: { latex: "b^2" } },
            { type: "inlineEquation", props: { latex: "c^2" } },
        ],
    );
});

test("Pathological paragraphs with many unmatched delimiters complete in linear time", () => {
    const noisy = "*a **b ~~c $d [e `f \\g ".repeat(1500);
    const start = performance.now();
    const blocks = parseMarkdownToBlocks(noisy);
    const elapsedMs = performance.now() - start;

    assert.equal(blocks.length, 1);
    assert.equal(blocks[0].type, "paragraph");
    assert.ok(elapsedMs < 250, `Expected linear parsing time (<250ms), took ${elapsedMs.toFixed(1)}ms`);
});

test("Editor call sites import the unified Markdown converter and preserve document block shapes", () => {
    assert.equal(existsSync(new URL("../src/components/Editor/markdownToBlocks.js", import.meta.url)), false);
    for (const file of [
        "../src/components/Editor/BlogEditor.jsx",
        "../src/views/WritePage.jsx",
        "../packages/lixeditor/src/editor/LixEditor.jsx",
        "../packages/vscode-lixeditor/webview/editor-src.jsx",
        "../packages/lixblogs-cli/src/content/markdown.js",
    ]) {
        const source = readFileSync(new URL(file, import.meta.url), "utf8");
        assert.match(source, /lib\/markdown\.js/);
        assert.doesNotMatch(source, /(?:from|import\()\s*["'][^"']*Editor\/markdownToBlocks(?:\.js)?["']/);
        assert.doesNotMatch(source, /(?:from|import\()\s*["']\.\/markdownToBlocks(?:\.js)?["']/);
    }

    const docMarkdown = [
        "# Architecture",
        "",
        "Inline $E=mc^2$ and **bold** text.",
        "",
        "$$",
        "\\int_0^1 x^2 dx",
        "$$",
        "",
        "```mermaid",
        "graph LR",
        "  A --> B",
        "```",
        "",
        "![Diagram](https://example.com/diagram.png)",
        "",
        "![Pending](IMG_LOADING:img-9)",
    ].join("\n");

    const blocks = parseMarkdownToBlocks(docMarkdown, { linePerBlock: true });
    assert.deepEqual(
        blocks.map((block) => block.type),
        ["heading", "paragraph", "blockEquation", "mermaidBlock", "image", "image"],
    );
    assert.equal(blocksToMarkdown(blocks), docMarkdown);
});

test("Unterminated math delimiters remain text instead of equation blocks", () => {
    for (const markdown of ["formula $x + y", "$$\nx + y", "\\[\nx + y"]) {
        const blocks = parseMarkdownToBlocks(markdown);

        assert.equal(
            blocks.some((block) => block.type === "blockEquation"),
            false,
        );
        const exported = blocksToMarkdown(blocks);
        assert.equal(
            parseMarkdownToBlocks(exported).some(
                (block) => block.type === "blockEquation",
            ),
            false,
        );
    }
});

test("table cells preserve literal backslashes before pipes and adjacent columns", () => {
    for (let n = 0; n <= 4; n++) {
        const blocks = parseMarkdownToBlocks("| A | B |\n| --- | --- |\n| x | y |");
        const cells = blocks[0].content.rows[1].cells;
        const value = "a" + "\\".repeat(n) + "|b";
        cells[0][0].text = value + "\n" + value;
        cells[1][0] = { type: "text", text: value, styles: { code: true } };
        assert.deepEqual(parseMarkdownToBlocks(blocksToMarkdown(blocks)), blocks);
    }
});
