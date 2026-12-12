import test from 'node:test';
import assert from 'node:assert/strict';
import Database from 'better-sqlite3';

let tokenCounter = 0;

// Use synchronous better-sqlite3 directly for simpler testing
function createInviteApi(sqlite) {
  return {
    // Create member invite
    createMemberInvite({ orgId, email, role, invitedBy, expiresInHours }) {
      const now = Math.floor(Date.now() / 1000);
      const expiresAt = expiresInHours ? now + (expiresInHours * 3600) : null;
      const inviteToken = 'test-token-' + Date.now() + '-' + (++tokenCounter);
      const inviteId = 'invite-' + Date.now() + '-' + tokenCounter;

      // Check for existing invite (any status) - reset if found
      const existing = sqlite.prepare('SELECT * FROM org_member_invites WHERE org_id = ? AND email = ?')
        .get(orgId, email.toLowerCase().trim());

      if (existing) {
        sqlite.prepare(`
          UPDATE org_member_invites
          SET status = 'pending', role = ?, invite_token = ?, expires_at = ?, updated_at = ?
          WHERE id = ?
        `).run(role, inviteToken, expiresAt, now, existing.id);
        return { id: existing.id, inviteToken, email, status: 'pending', role };
      }

      sqlite.prepare(`
        INSERT INTO org_member_invites (id, org_id, email, user_id, role, invited_by, invite_token, expires_at, created_at, updated_at)
        VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?)
      `).run(inviteId, orgId, email.toLowerCase().trim(), null, role, invitedBy, inviteToken, expiresAt, now, now);

      return { id: inviteId, inviteToken, email, status: 'pending' };
    },

    // Accept/decline invite
    resolveInvite({ inviteToken, action, userId, userEmail }) {
      const now = Math.floor(Date.now() / 1000);
      const invite = sqlite.prepare('SELECT * FROM org_member_invites WHERE invite_token = ?')
        .get(inviteToken);

      if (!invite) throw { status: 404, error: 'Invite not found' };
      if (invite.expires_at && invite.expires_at < now) throw { status: 410, error: 'Invite has expired' };
      if (invite.status !== 'pending') throw { status: 409, error: `Invite already ${invite.status}` };

      // Null-safe, case-insensitive email comparison
      const emailMatch = (invite.email || '').toLowerCase() === (userEmail || '').toLowerCase();
      const userIdMatch = invite.user_id && invite.user_id === userId;

      if (!emailMatch && !userIdMatch) throw { status: 403, error: 'This invite is not for you' };

      if (action === 'accept') {
        sqlite.prepare('INSERT INTO org_members (org_id, user_id, role, joined_at) VALUES (?, ?, ?, ?)')
          .run(invite.org_id, userId, invite.role, now);
        sqlite.prepare('UPDATE org_member_invites SET status = ?, updated_at = ? WHERE id = ?')
          .run('accepted', now, invite.id);
        return { ok: true, status: 'accepted' };
      } else {
        sqlite.prepare('UPDATE org_member_invites SET status = ?, updated_at = ? WHERE id = ?')
          .run('declined', now, invite.id);
        return { ok: true, status: 'declined', declined: true };
      }
    },

    // List invites
    listInvites(orgId) {
      return sqlite.prepare(`
        SELECT i.*, u.username as invited_by_name
        FROM org_member_invites i
        JOIN users u ON u.id = i.invited_by
        WHERE i.org_id = ?
        ORDER BY i.created_at DESC
      `).all(orgId);
    }
  };
}

function setupTestDb() {
  const sqlite = new Database(':memory:');

  // Create tables
  sqlite.exec(`
    CREATE TABLE users (
      id TEXT PRIMARY KEY,
      email TEXT,
      username TEXT,
      display_name TEXT
    );
    CREATE TABLE orgs (
      id TEXT PRIMARY KEY,
      owner_id TEXT,
      name TEXT
    );
    CREATE TABLE org_members (
      org_id TEXT,
      user_id TEXT,
      role TEXT,
      joined_at INTEGER,
      PRIMARY KEY (org_id, user_id)
    );
    CREATE TABLE org_member_invites (
      id TEXT PRIMARY KEY,
      org_id TEXT,
      email TEXT,
      user_id TEXT,
      role TEXT,
      invited_by TEXT,
      invite_token TEXT,
      expires_at INTEGER,
      status TEXT DEFAULT 'pending',
      created_at INTEGER,
      updated_at INTEGER
    );
    CREATE UNIQUE INDEX idx_org_member_invites_org_email ON org_member_invites(org_id, email);
  `);

  // Seed test data
  const now = Math.floor(Date.now() / 1000);
  sqlite.prepare('INSERT INTO users (id, email, username, display_name) VALUES (?, ?, ?, ?)')
    .run('owner-1', 'owner@example.com', 'owner', 'Owner User');
  sqlite.prepare('INSERT INTO users (id, email, username, display_name) VALUES (?, ?, ?, ?)')
    .run('invitee-1', 'invitee@example.com', 'invitee', 'Invitee User');
  sqlite.prepare('INSERT INTO users (id, email, username, display_name) VALUES (?, ?, ?, ?)')
    .run('other-1', 'other@example.com', 'other', 'Other User');
  sqlite.prepare('INSERT INTO orgs (id, owner_id, name) VALUES (?, ?, ?)')
    .run('org-1', 'owner-1', 'Test Org');
  sqlite.prepare('INSERT INTO org_members (org_id, user_id, role, joined_at) VALUES (?, ?, ?, ?)')
    .run('org-1', 'owner-1', 'admin', now);

  return sqlite;
}

test('create → accept flow works', () => {
  const sqlite = setupTestDb();
  const api = createInviteApi(sqlite);

  // Create invite
  const invite = api.createMemberInvite({
    orgId: 'org-1',
    email: 'invitee@example.com',
    role: 'write',
    invitedBy: 'owner-1',
    expiresInHours: 24
  });

  assert.equal(invite.status, 'pending');
  assert.ok(invite.inviteToken);

  // Accept invite
  const result = api.resolveInvite({
    inviteToken: invite.inviteToken,
    action: 'accept',
    userId: 'invitee-1',
    userEmail: 'invitee@example.com'
  });

  assert.equal(result.ok, true);
  assert.equal(result.status, 'accepted');

  // Verify member added
  const member = sqlite.prepare('SELECT * FROM org_members WHERE org_id = ? AND user_id = ?')
    .get('org-1', 'invitee-1');
  assert.ok(member);
  assert.equal(member.role, 'write');

  // Verify invite status updated
  const updatedInvite = sqlite.prepare('SELECT * FROM org_member_invites WHERE id = ?')
    .get(invite.id);
  assert.equal(updatedInvite.status, 'accepted');
});

test('decline → re-invite resets row', () => {
  const sqlite = setupTestDb();
  const api = createInviteApi(sqlite);

  // Create invite
  const invite = api.createMemberInvite({
    orgId: 'org-1',
    email: 'invitee@example.com',
    role: 'write',
    invitedBy: 'owner-1',
    expiresInHours: 24
  });

  // Decline invite
  api.resolveInvite({
    inviteToken: invite.inviteToken,
    action: 'decline',
    userId: 'invitee-1',
    userEmail: 'invitee@example.com'
  });

  // Verify declined
  let updatedInvite = sqlite.prepare('SELECT * FROM org_member_invites WHERE id = ?')
    .get(invite.id);
  assert.equal(updatedInvite.status, 'declined');

  // Re-invite same email (should reset row, not throw unique constraint)
  const newInvite = api.createMemberInvite({
    orgId: 'org-1',
    email: 'invitee@example.com',
    role: 'maintain', // different role
    invitedBy: 'owner-1',
    expiresInHours: 48
  });

  // Should get same ID but new token and status reset to pending
  assert.equal(newInvite.id, invite.id);
  assert.notEqual(newInvite.inviteToken, invite.inviteToken);
  assert.equal(newInvite.status, 'pending');
  assert.equal(newInvite.role, 'maintain'); // updated role
});

test('invite for someone else returns 403', () => {
  const sqlite = setupTestDb();
  const api = createInviteApi(sqlite);

  // Create invite for invitee@example.com
  const invite = api.createMemberInvite({
    orgId: 'org-1',
    email: 'invitee@example.com',
    role: 'write',
    invitedBy: 'owner-1',
    expiresInHours: 24
  });

  // Try to accept as other@example.com (wrong user)
  assert.throws(
    () => api.resolveInvite({
      inviteToken: invite.inviteToken,
      action: 'accept',
      userId: 'other-1',
      userEmail: 'other@example.com'
    }),
    (error) => {
      assert.equal(error.status, 403);
      assert.equal(error.error, 'This invite is not for you');
      return true;
    }
  );
});

test('email normalization works (case insensitive)', () => {
  const sqlite = setupTestDb();
  const api = createInviteApi(sqlite);

  // Create invite with uppercase email
  const invite = api.createMemberInvite({
    orgId: 'org-1',
    email: 'INVITEE@EXAMPLE.COM',
    role: 'write',
    invitedBy: 'owner-1',
    expiresInHours: 24
  });

  // Email should be stored lowercased
  const stored = sqlite.prepare('SELECT email FROM org_member_invites WHERE id = ?')
    .get(invite.id);
  assert.equal(stored.email, 'invitee@example.com');

  // Accept with lowercase email should work
  const result = api.resolveInvite({
    inviteToken: invite.inviteToken,
    action: 'accept',
    userId: 'invitee-1',
    userEmail: 'invitee@example.com'
  });
  assert.equal(result.ok, true);
});

test('email normalization works (trim whitespace)', () => {
  const sqlite = setupTestDb();
  const api = createInviteApi(sqlite);

  // Create invite with whitespace
  const invite = api.createMemberInvite({
    orgId: 'org-1',
    email: '  invitee@example.com  ',
    role: 'write',
    invitedBy: 'owner-1',
    expiresInHours: 24
  });

  // Email should be stored trimmed and lowercased
  const stored = sqlite.prepare('SELECT email FROM org_member_invites WHERE id = ?')
    .get(invite.id);
  assert.equal(stored.email, 'invitee@example.com');
});

test('re-invite with different role updates role', () => {
  const sqlite = setupTestDb();
  const api = createInviteApi(sqlite);

  // Create invite
  const invite = api.createMemberInvite({
    orgId: 'org-1',
    email: 'invitee@example.com',
    role: 'write',
    invitedBy: 'owner-1',
    expiresInHours: 24
  });

  // Decline
  api.resolveInvite({
    inviteToken: invite.inviteToken,
    action: 'decline',
    userId: 'invitee-1',
    userEmail: 'invitee@example.com'
  });

  // Re-invite with different role
  const newInvite = api.createMemberInvite({
    orgId: 'org-1',
    email: 'invitee@example.com',
    role: 'admin', // upgraded role
    invitedBy: 'owner-1',
    expiresInHours: 24
  });

  assert.equal(newInvite.role, 'admin');
  assert.equal(newInvite.id, invite.id); // same row
});

test('expired invite returns 410', () => {
  const sqlite = setupTestDb();
  const api = createInviteApi(sqlite);

  // Create invite with past expiry directly in DB
  const past = Math.floor(Date.now() / 1000) - 3600;
  const inviteId = 'expired-invite';
  sqlite.prepare(`
    INSERT INTO org_member_invites (id, org_id, email, role, invited_by, invite_token, expires_at, status, created_at, updated_at)
    VALUES (?, ?, ?, ?, ?, ?, ?, 'pending', ?, ?)
  `).run(inviteId, 'org-1', 'invitee@example.com', 'write', 'owner-1', 'expired-token', past, past, past);

  assert.throws(
    () => api.resolveInvite({
      inviteToken: 'expired-token',
      action: 'accept',
      userId: 'invitee-1',
      userEmail: 'invitee@example.com'
    }),
    (error) => {
      assert.equal(error.status, 410);
      assert.equal(error.error, 'Invite has expired');
      return true;
    }
  );
});

test('already resolved invite returns 409', () => {
  const sqlite = setupTestDb();
  const api = createInviteApi(sqlite);

  const invite = api.createMemberInvite({
    orgId: 'org-1',
    email: 'invitee@example.com',
    role: 'write',
    invitedBy: 'owner-1',
    expiresInHours: 24
  });

  // Accept once
  api.resolveInvite({
    inviteToken: invite.inviteToken,
    action: 'accept',
    userId: 'invitee-1',
    userEmail: 'invitee@example.com'
  });

  // Try to accept again
  assert.throws(
    () => api.resolveInvite({
      inviteToken: invite.inviteToken,
      action: 'accept',
      userId: 'invitee-1',
      userEmail: 'invitee@example.com'
    }),
    (error) => {
      assert.equal(error.status, 409);
      assert.match(error.error, /Invite already accepted/);
      return true;
    }
  );
});