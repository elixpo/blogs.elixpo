/**
 * Server-action helpers for BlogDotsMenu.
 * Each returns { ok: true, data } | { ok: false, error, status }.
 * On 401, redirects to sign-in via needAuth() callback.
 */

export async function followUser(username, needAuth) {
  const res = await fetch(`/api/users/${encodeURIComponent(username)}/follow`, {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
  });
  if (res.status === 401) return needAuth();
  if (!res.ok) {
    const err = await res.json().catch(() => ({}));
    return { ok: false, error: err.error || 'Failed to follow', status: res.status };
  }
  return { ok: true, data: await res.json() };
}

export async function followOrg(slug, needAuth) {
  const res = await fetch(`/api/orgs/${encodeURIComponent(slug)}/follow`, {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
  });
  if (res.status === 401) return needAuth();
  if (!res.ok) {
    const err = await res.json().catch(() => ({}));
    return { ok: false, error: err.error || 'Failed to follow', status: res.status };
  }
  return { ok: true, data: await res.json() };
}

export async function muteTarget({ targetType, targetId, blogId }, needAuth) {
  const res = await fetch('/api/mutes', {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify({ targetType, targetId, blogId }),
  });
  if (res.status === 401) return needAuth();
  if (!res.ok) {
    const err = await res.json().catch(() => ({}));
    return { ok: false, error: err.error || 'Failed to mute', status: res.status };
  }
  return { ok: true, data: await res.json() };
}

export async function reportBlog(blogId, needAuth) {
  const res = await fetch(`/api/blogs/${encodeURIComponent(blogId)}/report`, {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify({ reason: 'other', detail: 'Reported from reader' }),
  });
  if (res.status === 401) return needAuth();
  if (!res.ok) {
    const err = await res.json().catch(() => ({}));
    return { ok: false, error: err.error || 'Failed to report', status: res.status };
  }
  const data = await res.json();
  if (data.already) {
    return { ok: true, data, already: true };
  }
  return { ok: true, data };
}

export async function toggleCoAuthorVisibility({ slugid, showOnProfile }, needAuth) {
  const res = await fetch('/api/blogs/invite', {
    method: 'PUT',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify({ slugid, showOnProfile }),
  });
  if (res.status === 401) return needAuth();
  if (!res.ok) {
    const err = await res.json().catch(() => ({}));
    return { ok: false, error: err.error || 'Failed to update', status: res.status };
  }
  return { ok: true, data: await res.json() };
}

export async function showLess({ blogId, tags }, needAuth) {
  const res = await fetch('/api/signals', {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify({ blogId, tags, type: 'show_less', weight: -2 }),
  });
  if (res.status === 401) return needAuth();
  if (!res.ok) {
    const err = await res.json().catch(() => ({}));
    return { ok: false, error: err.error || 'Failed', status: res.status };
  }
  return { ok: true, data: await res.json() };
}

export async function removeInterests(tags, needAuth) {
  if (!tags.length) return { ok: true };
  const res = await fetch('/api/users/me/interests', {
    method: 'PATCH',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify({ remove: tags }),
  });
  if (res.status === 401) return needAuth();
  if (!res.ok) {
    const err = await res.json().catch(() => ({}));
    return { ok: false, error: err.error || 'Failed', status: res.status };
  }
  return { ok: true, data: await res.json() };
}