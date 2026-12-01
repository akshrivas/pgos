import { Body, Controller, Delete, Get, HttpCode, Param, ParseUUIDPipe, Patch, Post } from '@nestjs/common';
import {
  inviteCreateSchema,
  onboardingSchema,
  orgUpdateSchema,
  paiseSchema,
  roomBulkCreateSchema,
  templateUpdateSchema,
  type TemplateUpdateInput,
  uuidSchema,
  type InviteCreateInput,
  type OnboardingInput,
  type OrgUpdateInput,
  type RoomBulkCreateInput,
} from '@pgos/shared';
import { z } from 'zod';
import { AllowNoOrg, Auth, Can, Org, type AuthContext, type OrgContext } from '../common/auth.context';
import { ZodPipe } from '../common/zod.pipe';
import { OrgService } from './org.service';

/** The setup wizard can send the first rooms with onboarding (FR-1.3). */
const onboardingWithRoomsSchema = onboardingSchema.extend({ rooms: z.array(roomBulkCreateSchema).max(20).default([]) });
const memberUpdateSchema = z.object({
  propertyIds: z.array(uuidSchema).optional(),
  expenseLimitPaise: paiseSchema.nullable().optional(),
});

@Controller()
export class OrgController {
  constructor(private readonly org: OrgService) {}

  @AllowNoOrg()
  @Post('onboarding')
  onboard(@Auth() ctx: AuthContext, @Body(new ZodPipe(onboardingWithRoomsSchema)) body: OnboardingInput & { rooms: RoomBulkCreateInput[] }) {
    return this.org.onboard(ctx, body);
  }

  @Get('org')
  get(@Org() ctx: OrgContext) {
    return this.org.get(ctx);
  }

  @Can('settings.manage')
  @Patch('org')
  update(@Org() ctx: OrgContext, @Body(new ZodPipe(orgUpdateSchema)) body: OrgUpdateInput) {
    return this.org.update(ctx, body);
  }

  /** FR-10.5 message templates (read for all, edit for the Owner). */
  @Get('org/templates')
  templates(@Org() ctx: OrgContext) {
    return this.org.templates(ctx);
  }

  @Can('settings.manage')
  @Patch('org/templates')
  updateTemplate(@Org() ctx: OrgContext, @Body(new ZodPipe(templateUpdateSchema)) body: TemplateUpdateInput) {
    return this.org.updateTemplate(ctx, body);
  }

  @Can('team.manage')
  @Get('org/members')
  members(@Org() ctx: OrgContext) {
    return this.org.members(ctx);
  }

  @Can('team.manage')
  @Patch('org/members/:id')
  updateMember(
    @Org() ctx: OrgContext,
    @Param('id', ParseUUIDPipe) id: string,
    @Body(new ZodPipe(memberUpdateSchema)) body: z.infer<typeof memberUpdateSchema>,
  ) {
    return this.org.updateMember(ctx, id, body);
  }

  @Can('team.manage')
  @Delete('org/members/:id')
  @HttpCode(204)
  async removeMember(@Org() ctx: OrgContext, @Param('id', ParseUUIDPipe) id: string): Promise<void> {
    await this.org.removeMember(ctx, id);
  }

  @Can('team.manage')
  @Post('org/members/:id/sign-out')
  @HttpCode(200)
  signOut(@Org() ctx: OrgContext, @Param('id', ParseUUIDPipe) id: string) {
    return this.org.signOutMember(ctx, id);
  }

  @Can('team.manage')
  @Get('org/invites')
  invites(@Org() ctx: OrgContext) {
    return this.org.invites(ctx);
  }

  @Can('team.manage')
  @Post('org/invites')
  invite(@Org() ctx: OrgContext, @Body(new ZodPipe(inviteCreateSchema)) body: InviteCreateInput) {
    return this.org.invite(ctx, body);
  }

  @Can('team.manage')
  @Delete('org/invites/:id')
  @HttpCode(204)
  async revokeInvite(@Org() ctx: OrgContext, @Param('id', ParseUUIDPipe) id: string): Promise<void> {
    await this.org.revokeInvite(ctx, id);
  }
}
