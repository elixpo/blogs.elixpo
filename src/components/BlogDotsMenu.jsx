'use client';

import { useState, useEffect, useRef } from 'react';
import { useAuth } from '../context/AuthContext';
import {
  followUser,
  followOrg,
  muteTarget,
  reportBlog,
  toggleCoAuthorVisibility,
  showLess,
  removeInterests,
} from '../../lib/dotsMenuActions';

export default function BlogDotsMenu({ blogId, authorId, author = {}, org = null, tags = [], hideHighlights, onToggleHighlights, canEdit = false }) {
  const { user } = useAuth();
  const [open, setOpen] = useState(false);
  const [fAuthor, setFAuthor] = useState(false);
  const [isSelf, setIsSelf] = useState(false);
  const [fOrg, setFOrg] = useState(false);
  const [done, setDone] = useState('');
  const [coAuthorVisible, setCoAuthorVisible] = useState(null); // null = not a co-author; true/false = show_on_profile
  const ref = useRef(null);
  const ownsAuthor = !!user && user.id === authorId;
  const ownsPublication = !!org && canEdit;

  useEffect(() => {
    if (!open) return;
    const h = (e) => { if (ref.current && !ref.current.contains(e.target)) setOpen(false); };
    document.addEventListener('mousedown', h);
    return () => document.removeEventListener('mousedown', h);
  }, [open]);

  // Ctrl/Cmd + / toggles highlights.
  useEffect(() => {
    const h = (e) => { if ((e.ctrlKey || e.metaKey) && e.key === '/') { e.preventDefault(); onToggleHighlights?.(); } };
    window.addEventListener('keydown', h);
    return () => window.removeEventListener('keydown', h);
  }, [onToggleHighlights]);

  // Resolve follow state on open.
  useEffect(() => {
    if (!open || !user) return;
    let cancelled = false;

    async function loadFollowState() {
      try {
        if (author?.username) {
          const res = await fetch(`/api/users/${encodeURIComponent(author.username)}/follow`);
          if (!cancelled && res.ok) {
            const data = await res.json();
            if (data) { setFAuthor(!!data.following); setIsSelf(!!data.self); }
          }
        }
        if (org?.slug) {
          const res = await fetch(`/api/orgs/${encodeURIComponent(org.slug)}/follow`);
          if (!cancelled && res.ok) {
            const data = await res.json();
            if (data) setFOrg(!!data.following);
          }
        }
        // Am I an accepted co-author here (not the primary author)? If so, surface
        // a "show on my profile" toggle.
        if (blogId && user.id !== authorId) {
          const res = await fetch(`/api/blogs/invite?slugid=${encodeURIComponent(blogId)}`);
          if (!cancelled && res.ok) {
            const data = await res.json();
            const mine = (data?.collaborators || []).find(c => c.id === user.id && c.status === 'accepted');
            setCoAuthorVisible(mine ? mine.show_on_profile !== 0 : null);
          }
        }
      } catch {
        // Network error — leave state unchanged
      }
    }

    loadFollowState();
    return () => { cancelled = true; };
  }, [open, user, blogId, authorId]);

  const needAuth = () => { if (!user) { window.location.href = `/sign-in?next=${typeof window !== 'undefined' ? window.location.pathname : '/'}`; return true; } return false; };
  const flash = (m) => { setDone(m); setTimeout(() => { setDone(''); setOpen(false); }, 900); };

  const handleFollowAuthor = async () => {
    if (needAuth() || fAuthor) return;
    const prev = fAuthor;
    setFAuthor(true);
    const result = await followUser(author.username);
    if (result.status === 401) return needAuth();
    if (!result.ok) {
      setFAuthor(prev);
      flash(result.error);
    } else {
      flash('Following');
    }
  };

  const handleFollowOrg = async () => {
    if (needAuth() || fOrg) return;
    const prev = fOrg;
    setFOrg(true);
    const result = await followOrg(org.slug);
    if (result.status === 401) return needAuth();
    if (!result.ok) {
      setFOrg(prev);
      flash(result.error);
    } else {
      flash('Following');
    }
  };

  const handleMuteAuthor = async () => {
    if (needAuth()) return;
    const result = await muteTarget({ targetType: 'author', targetId: authorId });
    if (result.status === 401) return needAuth();
    if (!result.ok) {
      flash(result.error);
    } else {
      flash('Author muted');
    }
  };

  const handleMuteOrg = async () => {
    if (needAuth()) return;
    const result = await muteTarget({ targetType: 'org', targetId: org.id });
    if (result.status === 401) return needAuth();
    if (!result.ok) {
      flash(result.error);
    } else {
      flash('Publication muted');
    }
  };

  const handleMuteTopics = async () => {
    if (needAuth()) return;
    let hasError = false;
    for (const t of tags) {
      const result = await muteTarget({ targetType: 'tag', targetId: t, blogId });
      if (result.status === 401) return needAuth();
      if (!result.ok) hasError = true;
    }
    if (hasError) {
      flash('Some topics could not be muted');
    } else {
      flash('Topics muted');
    }
  };

  const handleReport = async () => {
    if (needAuth()) return;
    if (!confirm('Report this story to the moderators?')) return;
    const result = await reportBlog(blogId);
    if (result.status === 401) return needAuth();
    if (!result.ok) {
      flash(result.error);
    } else if (result.already) {
      flash('You already reported this story');
    } else {
      flash('Reported, thank you');
    }
    setOpen(false);
  };

  const handleToggleProfileVisibility = async () => {
    if (needAuth() || coAuthorVisible === null) return;
    const next = !coAuthorVisible;
    const prev = coAuthorVisible;
    setCoAuthorVisible(next);
    const result = await toggleCoAuthorVisibility({ slugid: blogId, showOnProfile: next });
    if (result.status === 401) return needAuth();
    if (!result.ok) {
      setCoAuthorVisible(prev);
      flash(result.error);
    } else {
      flash(next ? 'Showing on your profile' : 'Hidden from your profile');
    }
  };

  const handleShowLess = async () => {
    if (needAuth()) return;
    const result = await showLess({ blogId, tags });
    if (result.status === 401) return needAuth();
    if (!result.ok) {
      flash(result.error);
      return;
    }
    if (tags.length) {
      const interestsResult = await removeInterests(tags);
      if (interestsResult.status === 401) return needAuth();
      if (interestsResult.ok && Array.isArray(interestsResult.data?.interests)) {
        window.dispatchEvent(new CustomEvent('lixblogs:interests-changed', { detail: { interests: interestsResult.data.interests } }));
      }
    }
    flash("We'll show you less like this");
  };

  const toggleHi = () => { onToggleHighlights?.(); setOpen(false); };

  const Row = ({ icon, label, onClick, danger, badge, disabled, kbd }) => (
    <button onClick={disabled ? undefined : onClick} disabled={disabled}
      className="w-full text-left px-4 py-2 text-[14px] flex items-center gap-3 transition-colors"
      style={{ color: danger ? '#ef4444' : 'var(--text-body)', opacity: disabled ? 0.4 : 1, cursor: disabled ? 'default' : 'pointer' }}
      onMouseEnter={e => { if (!disabled) e.currentTarget.style.backgroundColor = 'var(--bg-hover)'; }}
      onMouseLeave={e => e.currentTarget.style.backgroundColor = 'transparent'}>
      {icon && <ion-icon name={icon} style={{ fontSize: '17px', color: danger ? '#ef4444' : 'var(--text-faint)' }} />}
      <span className="flex-1">{label}</span>
      {badge && <span className="text-[9px] font-bold px-1.5 py-0.5 rounded" style={{ backgroundColor: '#16a34a', color: '#fff' }}>New</span>}
      {kbd && <kbd className="text-[10px] px-1.5 py-0.5 rounded" style={{ backgroundColor: 'var(--bg-elevated)', color: 'var(--text-faint)', border: '1px solid var(--border-default)' }}>{kbd}</kbd>}
    </button>
  );
  const Divider = () => <div className="my-1.5" style={{ borderTop: '1px solid var(--divider)' }} />;

  return (
    <div className="relative" ref={ref}>
      <button onClick={() => setOpen(o => !o)} className="flex items-center justify-center w-9 h-9 rounded-full transition-colors" style={{ color: 'var(--text-muted)' }} title="More" onMouseEnter={e => e.currentTarget.style.backgroundColor = 'var(--bg-hover)'} onMouseLeave={e => e.currentTarget.style.backgroundColor = 'transparent'}>
        <ion-icon name="ellipsis-horizontal" style={{ fontSize: '20px' }} />
      </button>
      {open && (
        <div className="absolute right-0 bottom-11 z-50 w-64 rounded-xl py-1.5" style={{ backgroundColor: 'var(--dropdown-bg, var(--bg-surface))', border: '1px solid var(--border-default)', boxShadow: '0 12px 40px rgba(0,0,0,0.35)' }}>
          {done ? (
            <div className="px-4 py-3 text-[13px] flex items-center gap-2" style={{ color: 'var(--text-muted)' }}>
              <ion-icon name="checkmark-circle" style={{ fontSize: '16px', color: '#16a34a' }} /> {done}
            </div>
          ) : (
            <>
              {!isSelf && <Row icon="thumbs-down-outline" label="Show less like this" onClick={handleShowLess} />}
              <Row icon={hideHighlights ? 'eye-outline' : 'color-wand-outline'} label={hideHighlights ? 'Show highlights' : 'Hide highlights'} onClick={toggleHi} kbd="Ctrl /" />
              {coAuthorVisible !== null && (
                <Row
                  icon={coAuthorVisible ? 'eye-off-outline' : 'person-outline'}
                  label={coAuthorVisible ? 'Hide from my profile' : 'Show on my profile'}
                  onClick={handleToggleProfileVisibility}
                />
              )}
              <Divider />
              {canEdit ? (
                <>
                  <Row icon="create-outline" label="Edit story" onClick={() => { window.location.href = `/edit/${blogId}`; }} />
                  <Row icon="options-outline" label="Story settings" onClick={() => { window.location.href = `/edit/${blogId}?panel=settings`; }} />
                  {ownsPublication && <Row icon="business-outline" label="Publication settings" onClick={() => { window.location.href = `/settings/org/${org.slug}`; }} />}
                </>
              ) : (
                <>
                  {!ownsAuthor && !isSelf && <Row label={fAuthor ? `Following ${author.display_name || author.username}` : `Follow ${author.display_name || author.username}`} onClick={handleFollowAuthor} disabled={fAuthor} />}
                  {org && !ownsPublication && <Row label={fOrg ? `Following ${org.name}` : `Follow ${org.name}`} onClick={handleFollowOrg} disabled={fOrg} />}
                  <Divider />
                  {!ownsAuthor && !isSelf && <Row label="Mute author" onClick={handleMuteAuthor} />}
                  {org && !ownsPublication && <Row label="Mute publication" onClick={handleMuteOrg} />}
                  {tags.length > 0 && <Row label="Mute topics" onClick={handleMuteTopics} badge />}
                  <Divider />
                  <Row label="Report story…" onClick={handleReport} danger />
                </>
              )}
            </>
          )}
        </div>
      )}
    </div>
  );
}