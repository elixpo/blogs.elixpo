import {
    blocksToMarkdown,
    parseInlineContent,
    parseMarkdownToBlocks as parseSharedMarkdownToBlocks,
} from "../../../../lib/markdown.js";

export { blocksToMarkdown, parseInlineContent };

export function parseMarkdownToBlocks(markdown) {
    return parseSharedMarkdownToBlocks(markdown, { enableMath: false });
}

export const markdownToBlocks = parseMarkdownToBlocks;
