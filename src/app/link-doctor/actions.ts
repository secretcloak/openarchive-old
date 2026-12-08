'use server';

import { getCurrentUser } from '@/lib/server/dal';
import { archiveLinks, LinkCheckError, runLinkDoctor, type LinkResult } from '@/lib/server/link-check';
import { clientIp } from '@/lib/server/request';

export type LinkDoctorState = {
  text?: string;
  at?: string;
  error?: string;
  results?: LinkResult[];
  checkedAt?: string;
};

export type ArchiveState = { error?: string; queued?: { url: string; captureId: number }[]; failed?: { url: string; message: string }[] };

const str = (fd: FormData, key: string) => (typeof fd.get(key) === 'string' ? (fd.get(key) as string) : '');

/** Checks every link in the pasted text (FR-24). */
export async function checkLinksAction(_prev: LinkDoctorState, fd: FormData): Promise<LinkDoctorState> {
  const text = str(fd, 'text').slice(0, 100_000);
  const at = str(fd, 'at');
  const user = await getCurrentUser();
  try {
    const { results } = await runLinkDoctor(text, {
      userId: user?.id ?? null,
      ip: await clientIp(),
      at: /^\d{4}-\d{2}-\d{2}$/.test(at) ? new Date(`${at}T12:00:00Z`) : undefined,
    });
    return { text, at, results, checkedAt: new Date().toISOString() };
  } catch (err) {
    if (err instanceof LinkCheckError) return { text, at, error: err.message };
    throw err;
  }
}

/** Archives the links that have no copy yet, for a signed-in member. */
export async function archiveLinksAction(_prev: ArchiveState, fd: FormData): Promise<ArchiveState> {
  const user = await getCurrentUser();
  if (!user) return { error: 'Log in to archive pages.' };
  const urls = fd.getAll('url').filter((v): v is string => typeof v === 'string');
  if (urls.length === 0) return { error: 'There is nothing to archive.' };
  return archiveLinks(user, urls);
}
