import { Body, Controller, Get, Param, ParseUUIDPipe, Post, Query } from '@nestjs/common';
import {
  referralCreateSchema,
  referralDeclineSchema,
  referralRewardSchema,
  type ReferralCreateInput,
  type ReferralDeclineInput,
  type ReferralRewardInput,
} from '@pgos/shared';
import { z } from 'zod';
import { Can, Org, Public, type OrgContext } from '../common/auth.context';
import { ZodPipe } from '../common/zod.pipe';
import { ReferralsService } from './referrals.service';

const propertyQuery = z.object({ propertyId: z.string().uuid().optional() });
const codeParam = z.string().regex(/^[A-Za-z0-9]{4,16}$/);

/** Owner app: a tenant's referral link, the list, recording, rewarding and declining. */
@Controller()
export class ReferralsController {
  constructor(private readonly referrals: ReferralsService) {}

  @Can('tenant.manage')
  @Post('stays/:id/referral-link')
  link(@Org() ctx: OrgContext, @Param('id', ParseUUIDPipe) id: string) {
    return this.referrals.shareLink(ctx, id);
  }

  @Get('referrals')
  list(@Org() ctx: OrgContext, @Query(new ZodPipe(propertyQuery)) q: { propertyId?: string }) {
    return this.referrals.list(ctx, q.propertyId);
  }

  @Can('tenant.manage')
  @Post('referrals')
  create(@Org() ctx: OrgContext, @Body(new ZodPipe(referralCreateSchema)) body: ReferralCreateInput) {
    return this.referrals.create(ctx, body);
  }

  /** Money off the referrer's rent: Owner only, like any discount. */
  @Can('charge.discount')
  @Post('referrals/:id/reward')
  reward(@Org() ctx: OrgContext, @Param('id', ParseUUIDPipe) id: string, @Body(new ZodPipe(referralRewardSchema)) body: ReferralRewardInput) {
    return this.referrals.reward(ctx, id, body);
  }

  @Can('charge.discount')
  @Post('referrals/:id/decline')
  decline(@Org() ctx: OrgContext, @Param('id', ParseUUIDPipe) id: string, @Body(new ZodPipe(referralDeclineSchema)) body: ReferralDeclineInput) {
    return this.referrals.decline(ctx, id, body);
  }
}

/** Website: who shared the link and which PG it opens (no login). */
@Controller('public/referrals')
export class PublicReferralsController {
  constructor(private readonly referrals: ReferralsService) {}

  @Public()
  @Get(':code')
  get(@Param('code', new ZodPipe(codeParam)) code: string) {
    return this.referrals.byCode(code);
  }
}
