// Moderation hold: a post hidden as `under_review` (report auto-hide or a
// very-high-risk moderation verdict) stays hidden until a maintainer restores
// it (`dismiss`) or removes it (`takedown`). Author actions must not move it to
// a public status or back to draft, and trashing must not erase the hold.
export const MODERATION_HOLD_STATUS = 'under_review';

export const MODERATION_HOLD_MESSAGE =
  'This post is hidden for moderation review. A maintainer must restore it before it can be published.';

export function isModerationHeld(blog) {
  return blog?.status === MODERATION_HOLD_STATUS;
}
