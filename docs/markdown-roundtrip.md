# Markdown round trips

The shared converter in `lib/markdown.js` is used by the web editor, LixEditor, the VS Code editor, and the LixBlogs CLI. It maps Markdown paragraphs, headings (levels 1–3), emphasis, links, nested lists, task lists, quotes, tables, fenced code, Mermaid diagrams, images, dividers, and supported inline or block equations to and from LixBlogs blocks. Standalone `$$...$$` and `\[...\]` blocks import as `blockEquation`; `$...$`, `\(...\)`, or math delimiters inside a paragraph import as `inlineEquation`. The CLI uses CommonMark-style hard-wrapped paragraphs, normalizes CRLF, and treats dollar amounts as text. Callers handling streamed text can opt into line-per-block parsing.

Table cells use `&#10;` for line breaks so each row stays on one Markdown line. The converter escapes literal `&#10;` and `&#38;` sequences on export and leaves `<br>` text unchanged.

Conversion is not lossless for every BlockNote feature. For example, `7. item` exports as `1. item`, and `![Photo](https://example.com/photo.png "Caption")` drops the title. Heading levels 4–6 remain text; image sizing and inline styles such as underline or text color are dropped. Mentions, dates, buttons, PDF embeds, tabs, canvases, and table-of-contents blocks export as readable Markdown text or links, so their interactive behavior and some metadata are not retained. HTML constructs are not represented. Unclosed math delimiters stay paragraph text. Text that could be interpreted as Markdown syntax or inline math is escaped on export.

Inline links allow relative and protocol-relative URLs, plus `http:`, `https:`, `mailto:`, `tel:`, and `sms:` schemes. Image imports allow HTTP(S) and relative URLs; unsupported, control-character, and entity-obfuscated explicit schemes are kept as text. `IMG_LOADING:` image placeholders remain supported.

`tests/fixtures/markdown-roundtrip.mjs` records 64 Markdown/block cases verified by `tests/markdownRoundtrip.test.mjs`, marking exact round trips and known losses. Export-only fixtures cover rich blocks whose interactive data cannot be represented losslessly in Markdown.
