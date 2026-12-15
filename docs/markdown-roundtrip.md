# Markdown round trips

The shared converter in `lib/markdown.js` is used by the web editor, LixEditor, the VS Code editor, and the LixBlogs CLI. It maps Markdown paragraphs, headings (levels 1–3), emphasis, links, lists, task lists, quotes, fenced code, Mermaid diagrams, images, dividers, and supported inline or block equations to and from LixBlogs blocks.

Conversion is not lossless for every BlockNote feature. Ordered-list start numbers and alternate Markdown delimiters are normalized. Soft line breaks become separate paragraphs; heading levels 4–6 remain text; link titles, image sizing, and inline styles such as underline or text color are dropped. Tables, nested lists, HTML constructs, and custom blocks such as buttons, PDF embeds, and table-of-contents blocks are not represented in Markdown.

`tests/fixtures/markdown-roundtrip.mjs` records 40 Markdown/block pairs, marking exact round trips and known losses.
