# Markdown round trips

The shared converter in `lib/markdown.js` is used by the web editor, LixEditor, the VS Code editor, and the LixBlogs CLI. It maps Markdown paragraphs, headings (levels 1–3), emphasis, links, lists, task lists, quotes, fenced code, Mermaid diagrams, images, dividers, and supported inline or block equations to and from LixBlogs blocks.

Conversion is not lossless for every BlockNote feature. For example, `7. item` exports as `1. item`, and `![Photo](https://example.com/photo.png "Caption")` drops the title. Soft line breaks become separate paragraphs; heading levels 4–6 remain text; nested inline emphasis is retained as literal text inside the outer style; image sizing and inline styles such as underline or text color are dropped. Tables, nested lists, HTML constructs, and custom blocks such as buttons, PDF embeds, and table-of-contents blocks are not represented in Markdown. Unclosed math delimiters stay paragraph text.

Inline links allow relative and protocol-relative URLs, plus `http:`, `https:`, `mailto:`, `tel:`, and `sms:` schemes. Image imports allow HTTP(S) and relative URLs; unsupported explicit schemes are kept as text. `IMG_LOADING:` image placeholders remain supported.

`tests/fixtures/markdown-roundtrip.mjs` records 45 Markdown/block pairs, marking exact round trips and known losses.
