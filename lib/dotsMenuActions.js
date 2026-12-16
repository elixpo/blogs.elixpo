/**
 * Server-action helpers for BlogDotsMenu.
 * Each returns { ok: true, data } | { ok: false, error, status }.
 */

async function fetchWithErrorHandling(url, options) {
  try {
    const res = await fetch(url, options);
    return { res, networkError: null };
  } catch (e) {
    return { res: null, networkError: e.message || 'Network error' };
  }
}

export async function followUser(username) {
  const { res, networkError } = await fetchWithErrorHandling(
    `/api/users/${encodeURIComponent(username)}/follow`,
    { method: 'POST', headers: { 'Content-Type': 'application/json' } }
  );
  if (networkError) return { ok: false, error: 'Network error, try again' };
  if (res.status === 401) return { ok: false, status: 401, error: 'Please sign in again' };
  if (!res.ok) {
    const err = await res.json().catch(() => ({}));
    return { ok: false, error: err.error || 'Failed to follow', status: res.status };
  }
  return { ok: true, data: await res.json() };
}

export async function followOrg(slug) {
  const { res, networkError } = await fetchWithErrorHandling(
    `/api/orgs/${encodeURIComponent(slug)}/follow`,
    { method: 'POST', headers: { 'Content-Type': 'application/json' } }
  );
  if (networkError) return { ok: false, error: 'Network error, try again' };
  if (res.status === 401) return { ok: false, status: 401, error: 'Please sign in again' };
  if (!res.ok) {
    const err = await res.json().catch(() => ({}));
    return { ok: false, error: err.error || 'Failed to follow', status: res.status };
  }
  return { ok: true, data: await res.json() };
}

export async function muteTarget({ targetType, targetId, blogId }) {
  const { res, networkError } = await fetchWithErrorHandling(
    '/api/mutes',
    { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify({ targetType, targetId, blogId }) }
  );
  if (networkError) return { ok: false, error: 'Network error, try again' };
  if (res.status === 401) return { ok: false, status: 401, error: 'Please sign in again' };
  if (!res.ok) {
    const err = await res.json().catch(() => ({}));
    return { ok: false, error: err.error || 'Failed to mute', status: res.status };
  }
  return { ok: true, data: await res.json() };
}

export async function reportBlog(blogId) {
  const { res, networkError } = await fetchWithErrorHandling(
    `/api/blogs/${encodeURIComponent(blogId)}/report`,
    { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify({ reason: 'other', detail: 'Reported from reader' }) }
  );
  if (networkError) return { ok: false, error: 'Network error, try again' };
  if (res.status === 401) return { ok: false, status: 401, error: 'Please sign in again' };
  if (!res.ok) {
    const err = await res.json().catch(() => ({}));
    return { ok: false, error: err.error || 'Failed to report', status: res.status };
  }
  const data = await res.json();
  if (data.already) return { ok: true, data, already: true };
  return { ok: true, data };
}

export async function toggleCoAuthorVisibility({ slugid, showOnProfile }) {
  const { res, networkError } = await fetchWithErrorHandling(
    '/api/blogs/invite',
    { method: 'PUT', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify({ slugid, showOnProfile }) }
  );
  if (networkError) return { ok: false, error: 'Network error, try again' };
  if (res.status === 401) return { ok: false, status: 401, error: 'Please sign in again' };
  if (!res.ok) {
    const err = await res.json().catch(() => ({}));
    return { ok: false, error: err.error || 'Failed to update', status: res.status };
  }
  return { ok: true, data: await res.json() };
}

export async function showLess({ blogId, tags }) {
  const { res, networkError } = await fetchWithErrorHandling(
    '/api/signals',
    { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify({ blogId, tags, type: 'show_less', weight: -2 }) }
  );
  if (networkError) return { ok: false, error: 'Network error, try again' };
  if (res.status === 401) return { ok: false, status: 401, error: 'Please sign in again' };
  if (!res.ok) {
    const err = await res.json().catch(() => ({}));
    return { ok: false, error: err.error || 'Failed', status: res.status };
  }
  return { ok: true, data: await res.json() };
}

export async function removeInterests(tags) {
  if (!tags.length) return { ok: true };
  const { res, networkError } = await fetchWithErrorHandling(
    '/api/users/me/interests',
    { method: 'PATCH', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify({ remove: tags }) }
  );
  if (networkError) return { ok: false, error: 'Network error, try again' };
  if (res.status === 401) return { ok: false, status: 401, error: 'Please sign in again' };
  if (!res.ok) {
    const err = await res.json().catch(() => ({}));
    return { ok: false, error: err.error || 'Failed', status: res.status };
  }
  return { ok: true, data: await res.json() };
}