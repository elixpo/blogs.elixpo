import { describe, it, mock, beforeEach, afterEach } from 'node:test';
import assert from 'node:assert/strict';

const originalFetch = globalThis.fetch;
let mockFetch;

function mockFetchImpl(responses) {
  mockFetch = mock.fn(async (url, options) => {
    const method = options?.method || 'GET';
    const handler = responses[method] || responses.default;
    if (!handler) throw new Error(`No mock for ${method} ${url}`);
    return handler(url, options);
  });
  globalThis.fetch = mockFetch;
}

function restoreFetch() {
  globalThis.fetch = originalFetch;
  mockFetch = undefined;
}

describe('dotsMenuActions', () => {
  beforeEach(() => {
  });

  afterEach(() => {
    restoreFetch();
  });

  async function importModule() {
    const mod = await import('../lib/dotsMenuActions.js');
    return mod;
  }

  describe('followUser', () => {
    it('returns ok:true on 200', async () => {
      mockFetchImpl({
        POST: async () => new Response(JSON.stringify({ following: true }), { status: 200, headers: { 'Content-Type': 'application/json' } }),
      });
      const { followUser } = await importModule();
      const result = await followUser('testuser');
      assert.equal(result.ok, true);
      assert.deepEqual(result.data, { following: true });
    });

    it('returns ok:false with error on 404', async () => {
      mockFetchImpl({
        POST: async () => new Response(JSON.stringify({ error: 'User not found' }), { status: 404, headers: { 'Content-Type': 'application/json' } }),
      });
      const { followUser } = await importModule();
      const result = await followUser('testuser');
      assert.equal(result.ok, false);
      assert.equal(result.error, 'User not found');
      assert.equal(result.status, 404);
    });

    it('returns ok:false with error on 400', async () => {
      mockFetchImpl({
        POST: async () => new Response(JSON.stringify({ error: 'Cannot follow yourself' }), { status: 400, headers: { 'Content-Type': 'application/json' } }),
      });
      const { followUser } = await importModule();
      const result = await followUser('testuser');
      assert.equal(result.ok, false);
      assert.equal(result.error, 'Cannot follow yourself');
      assert.equal(result.status, 400);
    });

    it('returns ok:false with status 401 and error message on 401', async () => {
      mockFetchImpl({
        POST: async () => new Response(JSON.stringify({ error: 'Not authenticated' }), { status: 401, headers: { 'Content-Type': 'application/json' } }),
      });
      const { followUser } = await importModule();
      const result = await followUser('testuser');
      assert.equal(result.ok, false);
      assert.equal(result.status, 401);
      assert.equal(result.error, 'Please sign in again');
    });

    it('returns ok:false on 500', async () => {
      mockFetchImpl({
        POST: async () => new Response(JSON.stringify({ error: 'Failed to follow' }), { status: 500, headers: { 'Content-Type': 'application/json' } }),
      });
      const { followUser } = await importModule();
      const result = await followUser('testuser');
      assert.equal(result.ok, false);
      assert.equal(result.error, 'Failed to follow');
      assert.equal(result.status, 500);
    });

    it('returns ok:false on network failure', async () => {
      mockFetchImpl({
        POST: async () => { throw new Error('Network error'); },
      });
      const { followUser } = await importModule();
      const result = await followUser('testuser');
      assert.equal(result.ok, false);
      assert.equal(result.error, 'Network error, try again');
    });
  });

  describe('followOrg', () => {
    it('returns ok:true on 200', async () => {
      mockFetchImpl({
        POST: async () => new Response(JSON.stringify({ following: true }), { status: 200, headers: { 'Content-Type': 'application/json' } }),
      });
      const { followOrg } = await importModule();
      const result = await followOrg('testorg');
      assert.equal(result.ok, true);
      assert.deepEqual(result.data, { following: true });
    });

    it('returns ok:false with status 401 and error message on 401', async () => {
      mockFetchImpl({
        POST: async () => new Response(JSON.stringify({ error: 'Not authenticated' }), { status: 401, headers: { 'Content-Type': 'application/json' } }),
      });
      const { followOrg } = await importModule();
      const result = await followOrg('testorg');
      assert.equal(result.ok, false);
      assert.equal(result.status, 401);
      assert.equal(result.error, 'Please sign in again');
    });
  });

  describe('muteTarget', () => {
    it('returns ok:true on 200', async () => {
      mockFetchImpl({
        POST: async () => new Response(JSON.stringify({ ok: true }), { status: 200, headers: { 'Content-Type': 'application/json' } }),
      });
      const { muteTarget } = await importModule();
      const result = await muteTarget({ targetType: 'author', targetId: '123' });
      assert.equal(result.ok, true);
    });

    it('returns ok:false with error on 400 (cannot mute self)', async () => {
      mockFetchImpl({
        POST: async () => new Response(JSON.stringify({ error: 'Cannot mute yourself' }), { status: 400, headers: { 'Content-Type': 'application/json' } }),
      });
      const { muteTarget } = await importModule();
      const result = await muteTarget({ targetType: 'author', targetId: '123' });
      assert.equal(result.ok, false);
      assert.equal(result.error, 'Cannot mute yourself');
      assert.equal(result.status, 400);
    });

    it('returns ok:false with error on 400 (cannot mute own publication)', async () => {
      mockFetchImpl({
        POST: async () => new Response(JSON.stringify({ error: 'Cannot mute your own publication' }), { status: 400, headers: { 'Content-Type': 'application/json' } }),
      });
      const { muteTarget } = await importModule();
      const result = await muteTarget({ targetType: 'org', targetId: '456' });
      assert.equal(result.ok, false);
      assert.equal(result.error, 'Cannot mute your own publication');
    });

    it('returns ok:false with error on 400 (cannot mute own story topics)', async () => {
      mockFetchImpl({
        POST: async () => new Response(JSON.stringify({ error: 'Cannot mute topics from your own story' }), { status: 400, headers: { 'Content-Type': 'application/json' } }),
      });
      const { muteTarget } = await importModule();
      const result = await muteTarget({ targetType: 'tag', targetId: 'javascript', blogId: 'blog123' });
      assert.equal(result.ok, false);
      assert.equal(result.error, 'Cannot mute topics from your own story');
    });

    it('returns ok:false with status 401 and error message on 401', async () => {
      mockFetchImpl({
        POST: async () => new Response(JSON.stringify({ error: 'Not authenticated' }), { status: 401, headers: { 'Content-Type': 'application/json' } }),
      });
      const { muteTarget } = await importModule();
      const result = await muteTarget({ targetType: 'author', targetId: '123' });
      assert.equal(result.ok, false);
      assert.equal(result.status, 401);
      assert.equal(result.error, 'Please sign in again');
    });

    it('returns ok:false on network failure', async () => {
      mockFetchImpl({
        POST: async () => { throw new Error('Network error'); },
      });
      const { muteTarget } = await importModule();
      const result = await muteTarget({ targetType: 'author', targetId: '123' });
      assert.equal(result.ok, false);
      assert.equal(result.error, 'Network error, try again');
    });
  });

  describe('reportBlog', () => {
    it('returns ok:true with already:true when already reported', async () => {
      mockFetchImpl({
        POST: async () => new Response(JSON.stringify({ ok: true, already: true }), { status: 200, headers: { 'Content-Type': 'application/json' } }),
      });
      const { reportBlog } = await importModule();
      const result = await reportBlog('blog123');
      assert.equal(result.ok, true);
      assert.equal(result.already, true);
    });

    it('returns ok:true on successful report', async () => {
      mockFetchImpl({
        POST: async () => new Response(JSON.stringify({ ok: true }), { status: 200, headers: { 'Content-Type': 'application/json' } }),
      });
      const { reportBlog } = await importModule();
      const result = await reportBlog('blog123');
      assert.equal(result.ok, true);
      assert.equal(result.already, undefined);
    });

    it('returns ok:false on 400 (own post)', async () => {
      mockFetchImpl({
        POST: async () => new Response(JSON.stringify({ error: "You can't report a post you manage" }), { status: 400, headers: { 'Content-Type': 'application/json' } }),
      });
      const { reportBlog } = await importModule();
      const result = await reportBlog('blog123');
      assert.equal(result.ok, false);
      assert.equal(result.error, "You can't report a post you manage");
      assert.equal(result.status, 400);
    });

    it('returns ok:false with status 401 and error message on 401', async () => {
      mockFetchImpl({
        POST: async () => new Response(JSON.stringify({ error: 'Not authenticated' }), { status: 401, headers: { 'Content-Type': 'application/json' } }),
      });
      const { reportBlog } = await importModule();
      const result = await reportBlog('blog123');
      assert.equal(result.ok, false);
      assert.equal(result.status, 401);
      assert.equal(result.error, 'Please sign in again');
    });

    it('returns ok:false on network failure', async () => {
      mockFetchImpl({
        POST: async () => { throw new Error('Network error'); },
      });
      const { reportBlog } = await importModule();
      const result = await reportBlog('blog123');
      assert.equal(result.ok, false);
      assert.equal(result.error, 'Network error, try again');
    });
  });

  describe('toggleCoAuthorVisibility', () => {
    it('returns ok:true on 200', async () => {
      mockFetchImpl({
        PUT: async () => new Response(JSON.stringify({ ok: true }), { status: 200, headers: { 'Content-Type': 'application/json' } }),
      });
      const { toggleCoAuthorVisibility } = await importModule();
      const result = await toggleCoAuthorVisibility({ slugid: 'blog123', showOnProfile: true });
      assert.equal(result.ok, true);
    });

    it('returns ok:false on error', async () => {
      mockFetchImpl({
        PUT: async () => new Response(JSON.stringify({ error: 'Failed to update' }), { status: 500, headers: { 'Content-Type': 'application/json' } }),
      });
      const { toggleCoAuthorVisibility } = await importModule();
      const result = await toggleCoAuthorVisibility({ slugid: 'blog123', showOnProfile: true });
      assert.equal(result.ok, false);
      assert.equal(result.error, 'Failed to update');
    });

    it('returns ok:false with status 401 and error message on 401', async () => {
      mockFetchImpl({
        PUT: async () => new Response(JSON.stringify({ error: 'Not authenticated' }), { status: 401, headers: { 'Content-Type': 'application/json' } }),
      });
      const { toggleCoAuthorVisibility } = await importModule();
      const result = await toggleCoAuthorVisibility({ slugid: 'blog123', showOnProfile: true });
      assert.equal(result.ok, false);
      assert.equal(result.status, 401);
      assert.equal(result.error, 'Please sign in again');
    });

    it('returns ok:false on network failure', async () => {
      mockFetchImpl({
        PUT: async () => { throw new Error('Network error'); },
      });
      const { toggleCoAuthorVisibility } = await importModule();
      const result = await toggleCoAuthorVisibility({ slugid: 'blog123', showOnProfile: true });
      assert.equal(result.ok, false);
      assert.equal(result.error, 'Network error, try again');
    });
  });

  describe('showLess', () => {
    it('returns ok:true on 200', async () => {
      mockFetchImpl({
        POST: async () => new Response(JSON.stringify({ ok: true }), { status: 200, headers: { 'Content-Type': 'application/json' } }),
      });
      const { showLess } = await importModule();
      const result = await showLess({ blogId: 'blog123', tags: ['javascript'] });
      assert.equal(result.ok, true);
    });

    it('returns ok:false with status 401 and error message on 401', async () => {
      mockFetchImpl({
        POST: async () => new Response(JSON.stringify({ error: 'Not authenticated' }), { status: 401, headers: { 'Content-Type': 'application/json' } }),
      });
      const { showLess } = await importModule();
      const result = await showLess({ blogId: 'blog123', tags: ['javascript'] });
      assert.equal(result.ok, false);
      assert.equal(result.status, 401);
      assert.equal(result.error, 'Please sign in again');
    });

    it('returns ok:false on network failure', async () => {
      mockFetchImpl({
        POST: async () => { throw new Error('Network error'); },
      });
      const { showLess } = await importModule();
      const result = await showLess({ blogId: 'blog123', tags: ['javascript'] });
      assert.equal(result.ok, false);
      assert.equal(result.error, 'Network error, try again');
    });
  });

  describe('removeInterests', () => {
    it('returns ok:true immediately when tags is empty', async () => {
      const { removeInterests } = await importModule();
      const result = await removeInterests([]);
      assert.equal(result.ok, true);
    });

    it('returns ok:true on 200 with interests', async () => {
      mockFetchImpl({
        PATCH: async () => new Response(JSON.stringify({ interests: ['typescript'] }), { status: 200, headers: { 'Content-Type': 'application/json' } }),
      });
      const { removeInterests } = await importModule();
      const result = await removeInterests(['javascript']);
      assert.equal(result.ok, true);
      assert.deepEqual(result.data, { interests: ['typescript'] });
    });

    it('returns ok:false with status 401 and error message on 401', async () => {
      mockFetchImpl({
        PATCH: async () => new Response(JSON.stringify({ error: 'Not authenticated' }), { status: 401, headers: { 'Content-Type': 'application/json' } }),
      });
      const { removeInterests } = await importModule();
      const result = await removeInterests(['javascript']);
      assert.equal(result.ok, false);
      assert.equal(result.status, 401);
      assert.equal(result.error, 'Please sign in again');
    });

    it('returns ok:false on network failure', async () => {
      mockFetchImpl({
        PATCH: async () => { throw new Error('Network error'); },
      });
      const { removeInterests } = await importModule();
      const result = await removeInterests(['javascript']);
      assert.equal(result.ok, false);
      assert.equal(result.error, 'Network error, try again');
    });
  });
});