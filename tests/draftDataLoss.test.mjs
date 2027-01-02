import assert from 'node:assert/strict';
import fs from 'node:fs';
import path from 'node:path';
import { register } from 'node:module';
import test from 'node:test';

register(new URL('./support/platformLoader.mjs', import.meta.url));

let DatabaseSync;
try {
    ({ DatabaseSync } = await import('node:sqlite'));
} catch {}
const skip = !DatabaseSync && "node:sqlite is not available on this runtime";

const { memoryKV, sqliteD1, useRequestContext } = await import('./support/d1.mjs');
const { signSession } = await import('../lib/auth.js');

const COOKIES = Symbol.for('lixblogs.test.cookies');

function applyMigrations(sqlite) {
    sqlite.exec('PRAGMA foreign_keys = ON;');
    const dir = path.join(process.cwd(), 'migrations');
    for (const file of fs.readdirSync(dir).filter((f) => f.endsWith('.sql')).sort()) {
        sqlite.exec(fs.readFileSync(path.join(dir, file), 'utf8'));
    }
}

function setup() {
    const sqlite = new DatabaseSync(':memory:');
    applyMigrations(sqlite);
    const now = Math.floor(Date.now() / 1000);
    sqlite.exec(`
        INSERT INTO users (id, email, username, display_name, tier) VALUES
            ('u-author', 'author@example.com', 'author', 'Author', 'paid'),
            ('u-other', 'other@example.com', 'other', 'Other', 'free');

        INSERT INTO blogs (id, slugid, slug, title, subtitle, content, excerpt, author_id, published_as, status, secret, member_only, language, region, created_at, updated_at)
        VALUES
            ('b-draft', 's-draft', 'my-draft', 'Original Title', 'Original subtitle', 'lz1:AAAA', 'Original excerpt', 'u-author', 'personal', 'draft', 0, 0, 'und', 'global', ${now}, ${now});

        INSERT INTO orgs (id, slug, name, owner_id) VALUES ('org-1', 'org-one', 'Org One', 'u-author');
        INSERT INTO org_members (org_id, user_id, role) VALUES ('org-1', 'u-author', 'admin');
    `);
    const context = useRequestContext({ DB: sqliteD1(sqlite), KV: memoryKV() });
    return { sqlite, now, context };
}

async function asUser(userId, fn) {
    process.env.SESSION_SECRET = 'draft-dataloss-test-secret';
    const previous = globalThis[COOKIES];
    const cookie = await signSession({ userId, sessionExpiresAt: Date.now() + 3600_000 });
    globalThis[COOKIES] = new Map([['lixblogs_session', { value: cookie }]]);
    try {
        return await fn();
    } finally {
        if (previous === undefined) delete globalThis[COOKIES];
        else globalThis[COOKIES] = previous;
        delete process.env.SESSION_SECRET;
    }
}

function request(url, body, method = 'POST') {
    return new Request(`https://blogs.elixpo.com${url}`, {
        method,
        headers: { 'Content-Type': 'application/json' },
        body: body === undefined ? undefined : JSON.stringify(body),
    });
}

test('partial POST preserves every omitted field on an existing blog', async () => {
    const { sqlite, context } = setup();
    try {
        const { POST } = await import('../app/api/blogs/draft/route.js');
        const res = await asUser('u-author', () => POST(request('/api/blogs/draft', {
            slugid: 'b-draft',
            title: 'New title only',
        })));
        assert.equal(res.status, 200, await res.text());

        const row = sqlite.prepare('SELECT title, subtitle, content, excerpt, secret, member_only, published_as, page_emoji, cover_image_r2_key, cover_pos_x, cover_pos_y, cover_zoom, language, region FROM blogs WHERE id = ?').get('b-draft');
        assert.equal(row.title, 'New title only');
        assert.equal(row.subtitle, 'Original subtitle');
        assert.equal(row.content, 'lz1:AAAA');
        assert.equal(row.excerpt, 'Original excerpt');
        assert.equal(row.secret, 0);
        assert.equal(row.member_only, 0);
        assert.equal(row.published_as, 'personal');
    } finally {
        context.restore();
        sqlite.close();
    }
});

test('explicit empty and false values clear fields on an existing blog', async () => {
    const { sqlite, context } = setup();
    try {
        const { POST } = await import('../app/api/blogs/draft/route.js');
        const res = await asUser('u-author', () => POST(request('/api/blogs/draft', {
            slugid: 'b-draft',
            title: '',
            subtitle: '',
            secret: false,
            member_only: false,
            editorContent: [],
        })));
        assert.equal(res.status, 200, await res.text());

        const row = sqlite.prepare('SELECT title, subtitle, content, excerpt, secret, member_only FROM blogs WHERE id = ?').get('b-draft');
        assert.equal(row.title, '');
        assert.equal(row.subtitle, '');
        assert.equal(row.content, 'lz1:AFsAXQ==');
        assert.equal(row.excerpt, '');
        assert.equal(row.secret, 0);
        assert.equal(row.member_only, 0);
    } finally {
        context.restore();
        sqlite.close();
    }
});

test('editorContent: null preserves stored content', async () => {
    const { sqlite, context } = setup();
    try {
        const { POST } = await import('../app/api/blogs/draft/route.js');
        const res = await asUser('u-author', () => POST(request('/api/blogs/draft', {
            slugid: 'b-draft',
            title: 'Updated title',
            editorContent: null,
        })));
        assert.equal(res.status, 200, await res.text());

        const row = sqlite.prepare('SELECT title, content, excerpt FROM blogs WHERE id = ?').get('b-draft');
        assert.equal(row.title, 'Updated title');
        assert.equal(row.content, 'lz1:AAAA');
        assert.equal(row.excerpt, 'Original excerpt');
    } finally {
        context.restore();
        sqlite.close();
    }
});

test('corrupt content: GET returns 500 with code and row is unchanged', async () => {
    const { sqlite, context } = setup();
    try {
        const { GET } = await import('../app/api/blogs/draft/route.js');

        // Insert a second blog with clearly unreadable compressed content.
        sqlite.exec("INSERT INTO blogs (id, slugid, slug, title, content, author_id, published_as, status, created_at, updated_at) VALUES ('b-corrupt', 's-corrupt', 'corrupt-post', 'Corrupt Post', 'lz1:!!!invalid!!!', 'u-author', 'personal', 'draft', unixepoch(), unixepoch())");

        let res;
        let body;
        res = await asUser('u-author', () => GET(new Request(`https://blogs.elixpo.com/api/blogs/draft?slugid=b-corrupt`)));
        body = await res.json().catch(() => ({}));
        assert.equal(res.status, 500, JSON.stringify(body));
        assert.equal(body.code, 'content_unreadable');

        // Row must be unchanged — content still the corrupt value.
        const row = sqlite.prepare('SELECT content FROM blogs WHERE id = ?').get('b-corrupt');
        assert.equal(row.content, 'lz1:!!!invalid!!!');
    } finally {
        context.restore();
        sqlite.close();
    }
});

test('new blog creation still works', async () => {
    const { sqlite, context } = setup();
    try {
        const { POST } = await import('../app/api/blogs/draft/route.js');
        const res = await asUser('u-author', () => POST(request('/api/blogs/draft', {
            slugid: 'new-blog-id-123',
            title: 'Brand new draft',
            subtitle: 'A new subtitle',
            editorContent: JSON.stringify([{ id: 'p1', type: 'paragraph', content: [{ type: 'text', text: 'Hello world, this is a new draft with enough words to pass validation.' }] }]),
            publishAs: 'personal',
            tags: ['test', 'draft'],
        })));
        assert.equal(res.status, 200);
        const body = await res.json();
        assert.equal(body.ok, true);
        assert.equal(body.slugid, 'new-blog-id-123');

        const row = sqlite.prepare('SELECT id, slug, title, status, content FROM blogs WHERE id = ?').get('new-blog-id-123');
        assert.equal(row.id, 'new-blog-id-123');
        assert.equal(row.title, 'Brand new draft');
        assert.equal(row.status, 'draft');
        assert.ok(row.slug.length > 0);
        assert.notEqual(row.content, '');
    } finally {
        context.restore();
        sqlite.close();
    }
});

test('requirePublishTarget runs for new blogs — non-member org target returns 403', async () => {
    const { context } = setup();
    try {
        const { POST } = await import('../app/api/blogs/draft/route.js');
        // u-other is not a member of org-1, so targeting org:org-1 must be rejected.
        const res = await asUser('u-other', () => POST(request('/api/blogs/draft', {
            slugid: 'new-blog-org-456',
            title: 'Org blog draft',
            publishAs: 'org:org-1',
            editorContent: JSON.stringify([{ id: 'p1', type: 'paragraph', content: [{ type: 'text', text: 'Hello world this is enough words for a valid draft title.' }] }]),
        })));
        assert.equal(res.status, 403, await res.text());
    } finally {
        context.restore();
    }
});
