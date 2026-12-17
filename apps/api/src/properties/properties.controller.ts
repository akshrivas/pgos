import { Body, Controller, Get, Param, ParseUUIDPipe, Patch, Post } from '@nestjs/common';
import {
  bedUpdateSchema,
  propertyCreateSchema,
  propertySettingsPatchSchema,
  propertyUpdateSchema,
  roomBulkCreateSchema,
  roomGroupsCreateSchema,
  roomUpdateSchema,
  type BedUpdateInput,
  type PropertyCreateInput,
  type PropertySettings,
  type PropertyUpdateInput,
  type RoomBulkCreateInput,
  type RoomGroupsCreateInput,
  type RoomUpdateInput,
} from '@pgos/shared';
import { z } from 'zod';
import { Can, Org, type OrgContext } from '../common/auth.context';
import { ZodPipe } from '../common/zod.pipe';
import { PropertiesService } from './properties.service';
import { RoomsService } from './rooms.service';

const propertyPatchSchema = propertyUpdateSchema.extend({ status: z.enum(['ACTIVE', 'INACTIVE']).optional() });

@Controller()
export class PropertiesController {
  constructor(
    private readonly properties: PropertiesService,
    private readonly rooms: RoomsService,
  ) {}

  @Get('properties')
  list(@Org() ctx: OrgContext) {
    return this.properties.list(ctx);
  }

  @Can('property.manage')
  @Post('properties')
  create(@Org() ctx: OrgContext, @Body(new ZodPipe(propertyCreateSchema)) body: PropertyCreateInput) {
    return this.properties.create(ctx, body);
  }

  @Get('properties/:id')
  get(@Org() ctx: OrgContext, @Param('id', ParseUUIDPipe) id: string) {
    return this.properties.get(ctx, id);
  }

  @Can('property.manage')
  @Patch('properties/:id')
  update(
    @Org() ctx: OrgContext,
    @Param('id', ParseUUIDPipe) id: string,
    @Body(new ZodPipe(propertyPatchSchema)) body: PropertyUpdateInput & { status?: 'ACTIVE' | 'INACTIVE' },
  ) {
    return this.properties.update(ctx, id, body);
  }

  @Get('properties/:id/settings')
  getSettings(@Org() ctx: OrgContext, @Param('id', ParseUUIDPipe) id: string) {
    return this.properties.getSettings(ctx, id);
  }

  @Can('settings.manage')
  @Patch('properties/:id/settings')
  updateSettings(
    @Org() ctx: OrgContext,
    @Param('id', ParseUUIDPipe) id: string,
    @Body(new ZodPipe(propertySettingsPatchSchema)) body: Partial<PropertySettings>,
  ) {
    return this.properties.updateSettings(ctx, id, body);
  }

  @Get('properties/:id/rooms')
  grid(@Org() ctx: OrgContext, @Param('id', ParseUUIDPipe) id: string) {
    return this.rooms.grid(ctx, id);
  }

  @Can('property.manage')
  @Post('properties/:id/rooms/bulk')
  bulk(@Org() ctx: OrgContext, @Param('id', ParseUUIDPipe) id: string, @Body(new ZodPipe(roomBulkCreateSchema)) body: RoomBulkCreateInput) {
    return this.rooms.bulkCreate(ctx, id, body);
  }

  @Can('property.manage')
  @Post('properties/:id/rooms/groups')
  groups(@Org() ctx: OrgContext, @Param('id', ParseUUIDPipe) id: string, @Body(new ZodPipe(roomGroupsCreateSchema)) body: RoomGroupsCreateInput) {
    return this.rooms.createGroups(ctx, id, body);
  }

  @Can('property.manage')
  @Patch('rooms/:id')
  updateRoom(@Org() ctx: OrgContext, @Param('id', ParseUUIDPipe) id: string, @Body(new ZodPipe(roomUpdateSchema)) body: RoomUpdateInput) {
    return this.rooms.updateRoom(ctx, id, body);
  }

  @Can('property.manage')
  @Patch('beds/:id')
  updateBed(@Org() ctx: OrgContext, @Param('id', ParseUUIDPipe) id: string, @Body(new ZodPipe(bedUpdateSchema)) body: BedUpdateInput) {
    return this.rooms.updateBed(ctx, id, body);
  }
}
