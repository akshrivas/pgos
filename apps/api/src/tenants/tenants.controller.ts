import { Body, Controller, Get, Param, ParseUUIDPipe, Patch, Post, Query } from '@nestjs/common';
import {
  phoneSchema,
  tenantCreateSchema,
  tenantListQuerySchema,
  tenantUpdateSchema,
  type TenantCreateInput,
  type TenantListQuery,
  type TenantUpdateInput,
} from '@pgos/shared';
import { z } from 'zod';
import { Can, Org, type OrgContext } from '../common/auth.context';
import { ZodPipe } from '../common/zod.pipe';
import { TenantsService } from './tenants.service';

const lookupSchema = z.object({ phone: phoneSchema });

@Controller('tenants')
export class TenantsController {
  constructor(private readonly tenants: TenantsService) {}

  /** FR-3.9 */
  @Get()
  list(@Org() ctx: OrgContext, @Query(new ZodPipe(tenantListQuerySchema)) query: TenantListQuery) {
    return this.tenants.list(ctx, query);
  }

  /** FR-3.1: offer to reuse a past tenant with this phone. */
  @Get('lookup')
  lookup(@Org() ctx: OrgContext, @Query(new ZodPipe(lookupSchema)) query: { phone: string }) {
    return this.tenants.lookupByPhone(ctx, query.phone);
  }

  @Can('tenant.manage')
  @Post()
  create(@Org() ctx: OrgContext, @Body(new ZodPipe(tenantCreateSchema)) body: TenantCreateInput) {
    return this.tenants.create(ctx, body);
  }

  /** FR-3.4 */
  @Get(':id')
  profile(@Org() ctx: OrgContext, @Param('id', ParseUUIDPipe) id: string) {
    return this.tenants.profile(ctx, id);
  }

  @Can('tenant.manage')
  @Patch(':id')
  update(@Org() ctx: OrgContext, @Param('id', ParseUUIDPipe) id: string, @Body(new ZodPipe(tenantUpdateSchema)) body: TenantUpdateInput) {
    return this.tenants.update(ctx, id, body);
  }

  /** §2: full ID number, Owner only. */
  @Can('tenant.viewFullId')
  @Get(':id/id-number')
  idNumber(@Org() ctx: OrgContext, @Param('id', ParseUUIDPipe) id: string) {
    return this.tenants.revealIdNumber(ctx, id);
  }
}
