'use client';

import { use } from 'react';
import { useSearchParams } from 'next/navigation';
import JoinOrgView from '../../../../src/views/JoinOrgPage';

export default function JoinOrgClient({ params }) {
  const { id } = use(params);
  const searchParams = useSearchParams();
  const inviteToken = searchParams.get('inviteToken');
  // Use inviteToken from query param if present, otherwise use the path param
  const token = inviteToken || id;
  return <JoinOrgView inviteId={id} inviteToken={inviteToken} />;
}