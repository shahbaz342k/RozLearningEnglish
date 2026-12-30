import { and, desc, eq, sql } from 'drizzle-orm';
import { z } from 'zod';
import { db } from '@/db';
import { projectVoiceovers, projects } from '@/db/schema';
import { projectWorkspace } from '@/lib/project-workspace';
import { lessonSchema } from '@/lib/studio';

const projectBody = z.object({ id: z.uuid().optional(), name: z.string().trim().min(1).max(80), lesson: lessonSchema });
const fields = { id: projects.id, name: projects.name, lesson: projects.lesson, updatedAt: projects.updatedAt };
const error = (message: string, status: number) => Response.json({ error: message }, { status });
const MAX_AUDIO_BYTES = 20_000_000;
const MAX_REQUEST_BYTES = 22_300_000;
const supportedAudioTypes = new Set([
  'audio/mpeg', 'audio/mp3', 'audio/wav', 'audio/x-wav', 'audio/mp4', 'audio/m4a', 'audio/x-m4a', 'audio/webm',
]);

function schemaNotReady(cause: unknown) {
  if (!cause || typeof cause !== 'object' || !('code' in cause)) return null;
  const code = cause.code;
  if (code !== '42P01' && code !== '42703') return null;
  console.error('Projects database schema is missing or outdated.', { code });
  return error('Projects database tables are not set up yet. Run `npm run db:push` against the Neon database, then retry.', 503);
}

export async function GET(request: Request) {
  const workspace = projectWorkspace(request);
  if (!workspace) return error('This workspace is unavailable.', 401);
  try {
    const rows = await db.select({
      ...fields,
      hasVoiceover: sql<boolean>`${projectVoiceovers.projectId} IS NOT NULL`,
    }).from(projects)
      .leftJoin(projectVoiceovers, and(
        eq(projectVoiceovers.projectId, projects.id),
        eq(projectVoiceovers.workspace, workspace),
      ))
      .where(eq(projects.workspace, workspace))
      .orderBy(desc(projects.updatedAt));
    return Response.json(rows, { headers: { 'Cache-Control': 'private, no-store' } });
  } catch (cause) {
    const response = schemaNotReady(cause);
    if (response) return response;
    throw cause;
  }
}

export async function POST(request: Request) {
  const workspace = projectWorkspace(request);
  if (!workspace) return error('This workspace is unavailable.', 401);
  if (Number(request.headers.get('content-length')) > MAX_REQUEST_BYTES) return error('Project or voiceover file is too large.', 413);

  let rawProject: unknown;
  let audio: Blob | undefined;
  let multipart = false;
  if (request.headers.get('content-type')?.includes('multipart/form-data')) {
    multipart = true;
    try {
      const form = await request.formData();
      rawProject = JSON.parse(String(form.get('project') ?? ''));
      const file = form.get('audio');
      if (file !== null) {
        if (!(file instanceof Blob) || !file.size) return error('The voiceover file is empty or invalid.', 400);
        audio = file;
      }
    } catch {
      return error('Check the project data and try saving again.', 400);
    }
  } else {
    rawProject = await request.json().catch(() => null);
  }

  const parsed = projectBody.safeParse(rawProject);
  if (!parsed.success) return error('Check the name, text and background of your project.', 400);
  if (audio && audio.size > MAX_AUDIO_BYTES) return error('Choose a voiceover file under 20 MB.', 413);
  const mimeType = audio?.type.split(';', 1)[0].toLowerCase();
  if (audio && (!mimeType || !supportedAudioTypes.has(mimeType))) {
    return error('Use an MP3, WAV, M4A or WebM voiceover.', 415);
  }
  const { id, name, lesson } = parsed.data;
  const audioData = audio ? Buffer.from(await audio.arrayBuffer()) : undefined;
  let result;
  try {
    if (!id && await db.$count(projects, eq(projects.workspace, workspace)) >= 30) {
      return error('This workspace holds 30 projects. Remove an older project to save another.', 409);
    }

    result = await db.transaction(async (tx) => {
      let saved;
      if (id) {
        [saved] = await tx.update(projects).set({ name, lesson, updatedAt: new Date() })
          .where(and(eq(projects.id, id), eq(projects.workspace, workspace))).returning(fields);
      } else {
        [saved] = await tx.insert(projects).values({ name, lesson, workspace }).returning(fields);
      }
      if (!saved) return null;

      if (multipart) {
        if (audio && mimeType && audioData) {
          await tx.insert(projectVoiceovers).values({
            projectId: saved.id,
            workspace,
            mimeType,
            data: audioData,
            updatedAt: new Date(),
          }).onConflictDoUpdate({
            target: projectVoiceovers.projectId,
            set: { workspace, mimeType, data: audioData, updatedAt: new Date() },
          });
        } else {
          await tx.delete(projectVoiceovers).where(and(
            eq(projectVoiceovers.projectId, saved.id),
            eq(projectVoiceovers.workspace, workspace),
          ));
        }
      }

      const [storedVoiceover] = await tx.select({ projectId: projectVoiceovers.projectId })
        .from(projectVoiceovers).where(and(
          eq(projectVoiceovers.projectId, saved.id),
          eq(projectVoiceovers.workspace, workspace),
        )).limit(1);
      return { ...saved, hasVoiceover: !!storedVoiceover };
    });
  } catch (cause) {
    const response = schemaNotReady(cause);
    if (response) return response;
    throw cause;
  }
  if (!result) return error('Project no longer exists. Save it as a new copy.', 404);
  return Response.json(result, { status: id ? 200 : 201 });
}

export async function DELETE(request: Request) {
  const workspace = projectWorkspace(request);
  if (!workspace) return error('This workspace is unavailable.', 401);
  const id = z.uuid().safeParse(new URL(request.url).searchParams.get('id'));
  if (!id.success) return error('Choose a project to delete.', 400);
  let result;
  try {
    result = await db.delete(projects).where(and(eq(projects.id, id.data), eq(projects.workspace, workspace)))
      .returning({ id: projects.id });
  } catch (cause) {
    const response = schemaNotReady(cause);
    if (response) return response;
    throw cause;
  }
  if (!result.length) return error('Project no longer exists.', 404);
  return Response.json({ deleted: id.data });
}
