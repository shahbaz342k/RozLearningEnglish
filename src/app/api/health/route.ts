import { db } from "@/db";
import { sql } from "drizzle-orm";

export const dynamic = "force-dynamic";

export async function GET() {
  try {
    const result = await db.execute(sql`
      select
        to_regclass('public.studio_projects') as projects,
        to_regclass('public.studio_project_voiceovers') as voiceovers
    `);
    const schemaReady = Boolean(result.rows[0]?.projects && result.rows[0]?.voiceovers);
    if (!schemaReady) {
      return Response.json({ ok: false, databaseConnected: true, projectsSchemaReady: false }, { status: 503 });
    }
    return Response.json({ ok: true });
  } catch {
    return Response.json({ ok: false, databaseConnected: false }, { status: 500 });
  }
}
