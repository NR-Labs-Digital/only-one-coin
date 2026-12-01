import { auditLog, supervisionIncidentTypes, supervisionIncidents, teachers } from "@ooc/db";
import type {
  IncidentFields,
  IncidentFilter,
  IncidentRecord,
  IncidentSummary,
  IncidentType,
  IncidentTypeFields,
  ISupervisionIncidentRepository,
} from "@ooc/domain";
import { and, asc, count, desc, eq, gte, isNull, lt, ne, sql, type SQL } from "drizzle-orm";
import type { Db } from "@/infra/db/client.js";
import { monthRange } from "./monthRange.js";

/**
 * Supervision incidents and their types (OOC-173). Every write carries its
 * audit entry in the same transaction — ids and field names only, never the
 * description.
 */

const teacherName = sql<string>`${teachers.firstName} || ' ' || ${teachers.lastName}`;
const recordedByName = sql<string | null>`(select u."name" from "user" u where u.id = ${supervisionIncidents.recordedByUserId})`;

const toType = (row: typeof supervisionIncidentTypes.$inferSelect): IncidentType => ({
  id: row.id,
  name: row.name,
  points: row.points,
  grave: row.grave,
  position: row.position,
});

export class DrizzleSupervisionIncidentRepository implements ISupervisionIncidentRepository {
  constructor(private readonly db: Db) {}

  async types(): Promise<IncidentType[]> {
    const rows = await this.db
      .select()
      .from(supervisionIncidentTypes)
      .where(isNull(supervisionIncidentTypes.deletedAt))
      .orderBy(asc(supervisionIncidentTypes.position), asc(supervisionIncidentTypes.name));
    return rows.map(toType);
  }

  async typeById(id: string): Promise<IncidentType | null> {
    const [row] = await this.db
      .select()
      .from(supervisionIncidentTypes)
      .where(and(eq(supervisionIncidentTypes.id, id), isNull(supervisionIncidentTypes.deletedAt)))
      .limit(1);
    return row ? toType(row) : null;
  }

  async typeNameTaken(nameKey: string, exceptId?: string): Promise<boolean> {
    const [row] = await this.db
      .select({ id: supervisionIncidentTypes.id })
      .from(supervisionIncidentTypes)
      .where(
        and(
          eq(supervisionIncidentTypes.nameKey, nameKey),
          isNull(supervisionIncidentTypes.deletedAt),
          exceptId === undefined ? undefined : ne(supervisionIncidentTypes.id, exceptId),
        ),
      )
      .limit(1);
    return row !== undefined;
  }

  async createType(input: { actorId: string; fields: IncidentTypeFields; nameKey: string }): Promise<{ id: string }> {
    return this.db.transaction(async (tx) => {
      const [row] = await tx
        .insert(supervisionIncidentTypes)
        .values({ ...input.fields, nameKey: input.nameKey })
        .returning({ id: supervisionIncidentTypes.id });
      const id = row!.id;
      await tx.insert(auditLog).values({
        actorId: input.actorId,
        action: "supervision.incident_type.created",
        targetId: id,
        metadata: { typeId: id },
      });
      return { id };
    });
  }

  async updateType(input: {
    actorId: string;
    id: string;
    fields: IncidentTypeFields;
    nameKey: string;
    changed: string[];
  }): Promise<void> {
    await this.db.transaction(async (tx) => {
      await tx
        .update(supervisionIncidentTypes)
        .set({ ...input.fields, nameKey: input.nameKey, updatedAt: new Date() })
        .where(and(eq(supervisionIncidentTypes.id, input.id), isNull(supervisionIncidentTypes.deletedAt)));
      await tx.insert(auditLog).values({
        actorId: input.actorId,
        action: "supervision.incident_type.updated",
        targetId: input.id,
        metadata: { typeId: input.id, fields: input.changed },
      });
    });
  }

  async retireType(input: { actorId: string; id: string }): Promise<void> {
    await this.db.transaction(async (tx) => {
      await tx
        .update(supervisionIncidentTypes)
        .set({ deletedAt: new Date(), updatedAt: new Date() })
        .where(and(eq(supervisionIncidentTypes.id, input.id), isNull(supervisionIncidentTypes.deletedAt)));
      await tx.insert(auditLog).values({
        actorId: input.actorId,
        action: "supervision.incident_type.retired",
        targetId: input.id,
        metadata: { typeId: input.id },
      });
    });
  }

  async liveTypeCount(): Promise<number> {
    const [row] = await this.db
      .select({ total: count() })
      .from(supervisionIncidentTypes)
      .where(isNull(supervisionIncidentTypes.deletedAt));
    return row?.total ?? 0;
  }

  async activeTeacher(id: string): Promise<boolean> {
    const [row] = await this.db
      .select({ id: teachers.id })
      .from(teachers)
      .where(and(eq(teachers.id, id), eq(teachers.status, "active"), eq(teachers.isDemo, false), isNull(teachers.deletedAt)))
      .limit(1);
    return row !== undefined;
  }

  async create(input: { actorId: string; fields: IncidentFields; points: number; grave: boolean }): Promise<{ id: string }> {
    return this.db.transaction(async (tx) => {
      const [row] = await tx
        .insert(supervisionIncidents)
        .values({
          recordedByUserId: input.actorId,
          ...input.fields,
          points: input.points,
          grave: input.grave,
        })
        .returning({ id: supervisionIncidents.id });
      const id = row!.id;
      await tx.insert(auditLog).values({
        actorId: input.actorId,
        action: "supervision.incident.recorded",
        targetId: id,
        metadata: { incidentId: id, teacherId: input.fields.teacherId },
      });
      return { id };
    });
  }

  async findById(id: string): Promise<IncidentRecord | null> {
    const [record] = await this.records(and(eq(supervisionIncidents.id, id), isNull(supervisionIncidents.deletedAt))!, 1, 0);
    return record ?? null;
  }

  async update(input: {
    actorId: string;
    id: string;
    fields: IncidentFields;
    points: number;
    grave: boolean;
    changed: string[];
  }): Promise<void> {
    await this.db.transaction(async (tx) => {
      await tx
        .update(supervisionIncidents)
        .set({ ...input.fields, points: input.points, grave: input.grave, updatedAt: new Date() })
        .where(and(eq(supervisionIncidents.id, input.id), isNull(supervisionIncidents.deletedAt)));
      await tx.insert(auditLog).values({
        actorId: input.actorId,
        action: "supervision.incident.updated",
        targetId: input.id,
        metadata: { incidentId: input.id, fields: input.changed },
      });
    });
  }

  async retire(input: { actorId: string; id: string }): Promise<void> {
    await this.db.transaction(async (tx) => {
      await tx
        .update(supervisionIncidents)
        .set({ deletedAt: new Date(), updatedAt: new Date() })
        .where(and(eq(supervisionIncidents.id, input.id), isNull(supervisionIncidents.deletedAt)));
      await tx.insert(auditLog).values({
        actorId: input.actorId,
        action: "supervision.incident.retired",
        targetId: input.id,
        metadata: { incidentId: input.id },
      });
    });
  }

  async list(filter: IncidentFilter): Promise<{ items: IncidentRecord[]; total: number; summary: IncidentSummary }> {
    const range = filter.month === undefined ? null : monthRange(filter.month);
    const where = and(
      isNull(supervisionIncidents.deletedAt),
      filter.recordedByUserId === null ? undefined : eq(supervisionIncidents.recordedByUserId, filter.recordedByUserId),
      filter.teacherId === undefined ? undefined : eq(supervisionIncidents.teacherId, filter.teacherId),
      filter.typeId === undefined ? undefined : eq(supervisionIncidents.typeId, filter.typeId),
      range === null
        ? undefined
        : and(gte(supervisionIncidents.incidentDate, range[0]), lt(supervisionIncidents.incidentDate, range[1])),
    )!;

    const pointsSum = sql<number>`coalesce(sum(${supervisionIncidents.points}), 0)::int`;
    const graveCount = sql<number>`(count(*) filter (where ${supervisionIncidents.grave}))::int`;

    const [items, [totals], byTeacher, byType] = await Promise.all([
      this.records(where, filter.pageSize, (filter.page - 1) * filter.pageSize),
      this.db
        .select({ total: count(), points: pointsSum, grave: graveCount })
        .from(supervisionIncidents)
        .where(where),
      this.db
        .select({
          teacherId: supervisionIncidents.teacherId,
          teacherName,
          count: count(),
          points: pointsSum,
          grave: graveCount,
        })
        .from(supervisionIncidents)
        .innerJoin(teachers, eq(teachers.id, supervisionIncidents.teacherId))
        .where(where)
        .groupBy(supervisionIncidents.teacherId, teachers.firstName, teachers.lastName)
        .orderBy(desc(count()), asc(teacherName)),
      this.db
        .select({
          typeId: supervisionIncidents.typeId,
          typeName: supervisionIncidentTypes.name,
          count: count(),
          points: pointsSum,
        })
        .from(supervisionIncidents)
        .innerJoin(supervisionIncidentTypes, eq(supervisionIncidentTypes.id, supervisionIncidents.typeId))
        .where(where)
        .groupBy(supervisionIncidents.typeId, supervisionIncidentTypes.name)
        .orderBy(desc(count()), asc(supervisionIncidentTypes.name)),
    ]);

    return {
      items,
      total: totals?.total ?? 0,
      summary: { total: totals?.total ?? 0, points: totals?.points ?? 0, grave: totals?.grave ?? 0, byTeacher, byType },
    };
  }

  private async records(where: SQL, limit: number, offset: number): Promise<IncidentRecord[]> {
    const rows = await this.db
      .select({
        incident: supervisionIncidents,
        recordedByName,
        teacherName,
        typeName: supervisionIncidentTypes.name,
      })
      .from(supervisionIncidents)
      .innerJoin(teachers, eq(teachers.id, supervisionIncidents.teacherId))
      .innerJoin(supervisionIncidentTypes, eq(supervisionIncidentTypes.id, supervisionIncidents.typeId))
      .where(where)
      .orderBy(desc(supervisionIncidents.incidentDate), desc(supervisionIncidents.createdAt), desc(supervisionIncidents.id))
      .limit(limit)
      .offset(offset);
    return rows.map(({ incident: row, ...joined }) => ({
      id: row.id,
      recordedByUserId: row.recordedByUserId,
      recordedByName: joined.recordedByName,
      teacherId: row.teacherId,
      teacherName: joined.teacherName,
      incidentDate: row.incidentDate,
      typeId: row.typeId,
      typeName: joined.typeName,
      points: row.points,
      grave: row.grave,
      description: row.description,
      createdAt: row.createdAt,
      updatedAt: row.updatedAt,
    }));
  }
}
