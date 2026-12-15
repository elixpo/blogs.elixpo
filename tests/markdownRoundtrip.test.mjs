import assert from "node:assert/strict";
import test from "node:test";
import { blocksToMarkdown, parseMarkdownToBlocks } from "../lib/markdown.js";
import { markdownRoundTripFixtures } from "./fixtures/markdown-roundtrip.mjs";

test("Markdown fixture corpus documents conversion and round-trip behavior", async (t) => {
    assert.equal(markdownRoundTripFixtures.length, 45);

    for (const fixture of markdownRoundTripFixtures) {
        await t.test(fixture.id, () => {
            assert.deepEqual(
                parseMarkdownToBlocks(fixture.markdown),
                fixture.blocks,
            );
            assert.equal(
                blocksToMarkdown(fixture.blocks),
                fixture.expectedMarkdown,
            );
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

test("Markdown conversion degrades unsupported rich blocks without throwing", () => {
    const markdown = blocksToMarkdown([
        {
            type: "paragraph",
            content: [
                {
                    type: "text",
                    text: "Underlined",
                    styles: { underline: true },
                },
            ],
        },
        { type: "buttonBlock", props: { label: "Click me" } },
    ]);

    assert.equal(markdown, "Underlined");
});

test("Markdown import does not create links with executable URL schemes", () => {
    for (const markdown of [
        "[unsafe](javascript:alert(1))",
        "[unsafe](data:text/html,payload)",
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

test("Markdown import permits protocol-relative links", () => {
    const blocks = parseMarkdownToBlocks("[external](//example.com)");

    assert.equal(blocks[0].content[0].type, "link");
    assert.equal(blocks[0].content[0].href, "//example.com");
});

test("Markdown import rejects unsafe image schemes and keeps the source as text", () => {
    for (const markdown of [
        "![unsafe](javascript:alert)",
        "![unsafe](data:text/html,payload)",
        "![unsafe]( javascript:alert )",
    ]) {
        const blocks = parseMarkdownToBlocks(markdown);

        assert.equal(blocks[0].type, "paragraph");
        assert.equal(blocksToMarkdown(blocks), markdown);
    }
});

test("Unterminated math delimiters remain text instead of equation blocks", () => {
    for (const markdown of ["formula $x + y", "$$\nx + y", "\\[\nx + y"]) {
        const blocks = parseMarkdownToBlocks(markdown);

        assert.equal(
            blocks.some((block) => block.type === "blockEquation"),
            false,
        );
        assert.equal(blocksToMarkdown(blocks), markdown);
    }
});
