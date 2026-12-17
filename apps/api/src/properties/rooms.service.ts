import { Injectable } from '@nestjs/common';
import type { Bed, Room } from '@prisma/client';
import {
  bedLabels,
  deriveBedOccupancy,
  expandRoomRange,
  summarizeOccupancy,
  type BedOccupancy,
  type BedUpdateInput,
  type RoomBulkCreateInput,
  type RoomGroupsCreateInput,
  type RoomUpdateInput,
  type StayStatus,
} from '@pgos/shared';
import { AuditService } from '../audit/audit.service';
import { ApiError } from '../common/api-error';
import type { OrgContext } from '../common/auth.context';
import { fromPaise, toPaise } from '../common/convert';
import { assertPropertyAccess } from '../common/scope';
import { PrismaService, type Tx } from '../prisma/prisma.service';

type Actor = Pick<OrgContext, 'orgId' | 'userId' | 'deviceId'>;

/** FR-2.2–2.5 rooms, beds and the room grid. */
@Injectable()
export class RoomsService {
  constructor(
    private readonly prisma: PrismaService,
    private readonly audit: AuditService,
  ) {}

  /** FR-2.2: a range of rooms with beds A, B, C… created automatically. */
  async bulkCreateInTx(tx: Tx, actor: Actor, propertyId: string, input: RoomBulkCreateInput) {
    let numbers: string[];
    try {
      numbers = expandRoomRange(input.from, input.to);
    } catch (e) {
      throw new ApiError('VALIDATION_FAILED', (e as Error).message);
    }
    const property = await tx.property.findUnique({ where: { id: propertyId } });
    if (!property) throw new ApiError('NOT_FOUND', 'Property not found');

    const clashes = await tx.room.findMany({ where: { propertyId, number: { in: numbers } }, select: { number: true } });
    if (clashes.length) {
      throw new ApiError('ROOM_EXISTS', 'Some rooms already exist', { numbers: clashes.map((c) => c.number) });
    }

    const labels = bedLabels(input.sharing);
    const isRoomBilling = input.billingMode === 'ROOM';
    const created: Room[] = [];
    for (const number of numbers) {
      const room = await tx.room.create({
        data: {
          orgId: actor.orgId,
          propertyId,
          number,
          sharing: input.sharing,
          billingMode: input.billingMode,
          roomRentPaise: isRoomBilling ? fromPaise(input.rentPaise) : null,
          floorLabel: input.floorLabel ?? null,
          buildingLabel: input.buildingLabel ?? null,
          amenities: input.amenities,
        },
      });
      // ROOM billing charges the room rent; beds still exist for the occupancy grid.
      await tx.bed.createMany({
        data: labels.map((label) => ({
          orgId: actor.orgId,
          roomId: room.id,
          label,
          bedRentPaise: isRoomBilling ? 0n : fromPaise(input.rentPaise),
        })),
      });
      created.push(room);
    }
    await this.audit.write(tx, actor, {
      action: 'room.bulkCreate',
      entity: 'rooms',
      after: { propertyId, numbers, sharing: input.sharing, billingMode: input.billingMode, rentPaise: input.rentPaise },
    });
    return { created: created.length, beds: created.length * labels.length, numbers };
  }

  /** Simple room setup: several groups in one transaction, so a clash saves nothing. */
  createGroups(ctx: OrgContext, propertyId: string, input: RoomGroupsCreateInput) {
    assertPropertyAccess(ctx, propertyId);
    return this.prisma.withOrg(ctx.orgId, async (tx) => {
      let created = 0;
      for (const g of input.groups) created += (await this.bulkCreateInTx(tx, ctx, propertyId, g)).created;
      return { created };
    });
  }

  bulkCreate(ctx: OrgContext, propertyId: string, input: RoomBulkCreateInput) {
    assertPropertyAccess(ctx, propertyId);
    return this.prisma.withOrg(ctx.orgId, (tx) => this.bulkCreateInTx(tx, ctx, propertyId, input));
  }

  /** FR-2.5: every room with bed boxes and their derived status, plus occupancy (FR-8.3). */
  async grid(ctx: OrgContext, propertyId: string) {
    assertPropertyAccess(ctx, propertyId);
    return this.prisma.withOrg(ctx.orgId, async (tx) => {
      const property = await tx.property.findUnique({ where: { id: propertyId } });
      if (!property) throw new ApiError('NOT_FOUND', 'Property not found');
      const rooms = await tx.room.findMany({
        where: { propertyId, status: 'ACTIVE' },
        include: { beds: { orderBy: { label: 'asc' } } },
      });
      const open = await tx.stayAllocation.findMany({
        where: { room: { propertyId }, endDate: null, stay: { status: { in: ['ACTIVE', 'NOTICE'] } } },
        include: { stay: { select: { id: true, status: true, expectedCheckoutDate: true, tenant: { select: { id: true, name: true } } } } },
      });

      const allStatuses: BedOccupancy[] = [];
      const out = rooms.sort(compareRoomNumbers).map((room) => {
        const wholeRoom = open.find((a) => a.roomId === room.id && a.bedId === null);
        const beds = room.beds.map((bed) => {
          const alloc = wholeRoom ?? open.find((a) => a.bedId === bed.id);
          const status = deriveBedOccupancy(bed.status, (alloc?.stay.status as StayStatus | undefined) ?? null);
          allStatuses.push(status);
          return {
            ...serializeBed(bed),
            occupancy: status,
            stay: alloc
              ? {
                  id: alloc.stay.id,
                  tenantId: alloc.stay.tenant.id,
                  tenantName: alloc.stay.tenant.name,
                  expectedCheckoutDate: alloc.stay.expectedCheckoutDate?.toISOString().slice(0, 10) ?? null,
                }
              : null,
          };
        });
        return { ...serializeRoom(room), beds };
      });
      return { propertyId, rooms: out, occupancy: summarizeOccupancy(allStatuses) };
    });
  }

  /** FR-2.3: edit a room. Changing sharing adds beds, or removes trailing beds that were never used. */
  async updateRoom(ctx: OrgContext, roomId: string, input: RoomUpdateInput) {
    return this.prisma.withOrg(ctx.orgId, async (tx) => {
      const room = await tx.room.findUnique({ where: { id: roomId }, include: { beds: true } });
      if (!room) throw new ApiError('NOT_FOUND', 'Room not found');
      assertPropertyAccess(ctx, room.propertyId);

      const openAllocations = await tx.stayAllocation.count({ where: { roomId, endDate: null } });
      if (input.billingMode && input.billingMode !== room.billingMode && openAllocations > 0) {
        throw new ApiError('BED_NOT_VACANT', 'Billing mode can change only when the room is empty');
      }
      const billingMode = input.billingMode ?? room.billingMode;
      if (billingMode === 'ROOM' && (input.roomRentPaise ?? toPaise(room.roomRentPaise)) == null) {
        throw new ApiError('VALIDATION_FAILED', 'Room billing needs a room rent');
      }

      if (input.sharing !== undefined && input.sharing !== room.sharing) {
        const wanted = bedLabels(input.sharing);
        const existing = new Set(room.beds.map((b) => b.label));
        const toAdd = wanted.filter((l) => !existing.has(l));
        const toRemove = room.beds.filter((b) => !wanted.includes(b.label));
        if (toRemove.length) {
          const used = await tx.stayAllocation.count({ where: { bedId: { in: toRemove.map((b) => b.id) } } });
          if (used > 0) throw new ApiError('BED_NOT_VACANT', 'Beds with tenant history cannot be removed; block them instead');
          await tx.bed.deleteMany({ where: { id: { in: toRemove.map((b) => b.id) } } });
        }
        const rent = input.bedRentPaise !== undefined ? fromPaise(input.bedRentPaise) : (room.beds[0]?.bedRentPaise ?? 0n);
        if (toAdd.length) {
          await tx.bed.createMany({ data: toAdd.map((label) => ({ orgId: ctx.orgId, roomId, label, bedRentPaise: rent })) });
        }
      }

      if (input.bedRentPaise !== undefined && billingMode === 'BED') {
        await tx.bed.updateMany({ where: { roomId }, data: { bedRentPaise: fromPaise(input.bedRentPaise) } });
      }
      if (input.billingMode === 'ROOM' && room.billingMode !== 'ROOM') {
        await tx.bed.updateMany({ where: { roomId }, data: { bedRentPaise: 0n } });
      }

      const after = await tx.room.update({
        where: { id: roomId },
        data: {
          number: input.number,
          sharing: input.sharing,
          billingMode: input.billingMode,
          roomRentPaise: input.roomRentPaise === undefined ? undefined : input.roomRentPaise === null ? null : fromPaise(input.roomRentPaise),
          floorLabel: input.floorLabel,
          buildingLabel: input.buildingLabel,
          amenities: input.amenities,
        },
        include: { beds: { orderBy: { label: 'asc' } } },
      });
      await this.audit.write(tx, ctx, { action: 'room.update', entity: 'rooms', entityId: roomId, before: room, after });
      return { ...serializeRoom(after), beds: after.beds.map(serializeBed) };
    });
  }

  /** FR-2.3: bed rent (applies to new stays only, FR-2.6) and block/unblock for repair. */
  async updateBed(ctx: OrgContext, bedId: string, input: BedUpdateInput) {
    return this.prisma.withOrg(ctx.orgId, async (tx) => {
      const bed = await tx.bed.findUnique({ where: { id: bedId }, include: { room: true } });
      if (!bed) throw new ApiError('NOT_FOUND', 'Bed not found');
      assertPropertyAccess(ctx, bed.room.propertyId);
      if (input.status === 'BLOCKED' && bed.status !== 'BLOCKED') {
        const occupied = await tx.stayAllocation.count({
          where: { endDate: null, OR: [{ bedId }, { roomId: bed.roomId, bedId: null }] },
        });
        if (occupied > 0) throw new ApiError('BED_NOT_VACANT', 'Only a vacant bed can be blocked');
      }
      const after = await tx.bed.update({
        where: { id: bedId },
        data: {
          status: input.status,
          bedRentPaise: input.bedRentPaise === undefined ? undefined : fromPaise(input.bedRentPaise),
        },
      });
      await this.audit.write(tx, ctx, { action: 'bed.update', entity: 'beds', entityId: bedId, before: bed, after });
      return serializeBed(after);
    });
  }
}

export function serializeRoom(r: Room) {
  return {
    id: r.id,
    propertyId: r.propertyId,
    number: r.number,
    buildingLabel: r.buildingLabel,
    floorLabel: r.floorLabel,
    sharing: r.sharing,
    billingMode: r.billingMode,
    roomRentPaise: toPaise(r.roomRentPaise),
    amenities: r.amenities,
    status: r.status,
  };
}

export function serializeBed(b: Bed) {
  return { id: b.id, roomId: b.roomId, label: b.label, bedRentPaise: toPaise(b.bedRentPaise), status: b.status };
}

/** Natural order: 101, 102, …, 110 (not 101, 110, 102). */
function compareRoomNumbers(a: Room, b: Room): number {
  return a.number.localeCompare(b.number, 'en', { numeric: true });
}
