import { createHash } from 'node:crypto';
import { z } from 'zod';

export function projectWorkspace(request: Request) {
  const key = z.uuid().safeParse(request.headers.get('x-studio-workspace'));
  return key.success ? createHash('sha256').update(key.data).digest('hex') : null;
}
