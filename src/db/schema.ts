import { customType, index, jsonb, pgTable, timestamp, uuid, varchar } from 'drizzle-orm/pg-core';
import type { Lesson } from '@/lib/studio';

const bytea = customType<{ data: Buffer; driverData: Buffer }>({
  dataType: () => 'bytea',
});

export const projects = pgTable('studio_projects', {
  id: uuid('id').primaryKey().defaultRandom(),
  workspace: varchar('workspace', { length: 64 }).notNull(),
  name: varchar('name', { length: 80 }).notNull(),
  lesson: jsonb('lesson').$type<Lesson>().notNull(),
  createdAt: timestamp('created_at', { withTimezone: true }).notNull().defaultNow(),
  updatedAt: timestamp('updated_at', { withTimezone: true }).notNull().defaultNow(),
}, (table) => [index('studio_projects_owner_recent_idx').on(table.workspace, table.updatedAt)]);

export const projectVoiceovers = pgTable('studio_project_voiceovers', {
  projectId: uuid('project_id').primaryKey().references(() => projects.id, { onDelete: 'cascade' }),
  workspace: varchar('workspace', { length: 64 }).notNull(),
  mimeType: varchar('mime_type', { length: 100 }).notNull(),
  data: bytea('data').notNull(),
  updatedAt: timestamp('updated_at', { withTimezone: true }).notNull().defaultNow(),
});
