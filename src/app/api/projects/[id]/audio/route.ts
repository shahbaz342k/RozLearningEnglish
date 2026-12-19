import { and, eq } from 'drizzle-orm';
import { z } from 'zod';
import { db } from '@/db';
import { projectVoiceovers, projects } from '@/db/schema';
import { projectWorkspace } from '@/lib/project-workspace';

export async function GET(request: Request, { params }: { params: Promise<{ id: string }> }) {
  const workspace = projectWorkspace(request);
  if (!workspace) return Response.json({ error: 'This workspace is unavailable.' }, { status: 401 });
  const id = z.uuid().safeParse((await params).id);
  if (!id.success) return Response.json({ error: 'Choose a saved project.' }, { status: 400 });

  const [voiceover] = await db.select({
    mimeType: projectVoiceovers.mimeType,
    data: projectVoiceovers.data,
  }).from(projectVoiceovers)
    .innerJoin(projects, and(
      eq(projects.id, projectVoiceovers.projectId),
      eq(projects.workspace, workspace),
    ))
    .where(and(
      eq(projectVoiceovers.projectId, id.data),
      eq(projectVoiceovers.workspace, workspace),
    ))
    .limit(1);
  if (!voiceover) return Response.json({ error: 'This project has no saved voiceover.' }, { status: 404 });

  const audioBytes = new Uint8Array(voiceover.data.byteLength);
  audioBytes.set(voiceover.data);

  return new Response(audioBytes.buffer, {
    headers: {
      'Content-Type': voiceover.mimeType,
      'Content-Length': String(voiceover.data.byteLength),
      'Cache-Control': 'private, no-store',
      'X-Content-Type-Options': 'nosniff',
    },
  });
}
