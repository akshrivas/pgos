import { Body, Controller, Get, Param, ParseUUIDPipe, Post, Put, Query } from '@nestjs/common';
import { ratingHideSchema, ratingReplySchema, ratingSubmitSchema, type RatingHideInput, type RatingReplyInput, type RatingSubmitInput } from '@pgos/shared';
import { z } from 'zod';
import { AllowNoOrg, Auth, Can, Org, Public, type AuthContext, type OrgContext } from '../common/auth.context';
import { ZodPipe } from '../common/zod.pipe';
import { RatingsService } from './ratings.service';

const tokenParam = z.string().regex(/^[\w-]{20,64}$/);
const propertyQuery = z.object({ propertyId: z.string().uuid().optional() });

/** Owner app: ask a resident for a rating, read ratings, reply. */
@Controller()
export class RatingsController {
  constructor(private readonly ratings: RatingsService) {}

  @Can('tenant.manage')
  @Post('stays/:id/rating-invite')
  invite(@Org() ctx: OrgContext, @Param('id', ParseUUIDPipe) id: string) {
    return this.ratings.invite(ctx, id);
  }

  @Get('ratings')
  list(@Org() ctx: OrgContext, @Query(new ZodPipe(propertyQuery)) q: { propertyId?: string }) {
    return this.ratings.ownerList(ctx, q.propertyId);
  }

  /** Public replies speak for the business: Owner only. */
  @Can('property.manage')
  @Put('ratings/:id/reply')
  reply(@Org() ctx: OrgContext, @Param('id', ParseUUIDPipe) id: string, @Body(new ZodPipe(ratingReplySchema)) body: RatingReplyInput) {
    return this.ratings.reply(ctx, id, body);
  }
}

/** Website rating page, by the resident's private link (no login). Never cached. */
@Controller('public/ratings')
export class PublicRatingsController {
  constructor(private readonly ratings: RatingsService) {}

  @Public()
  @Get(':token')
  get(@Param('token', new ZodPipe(tokenParam)) token: string) {
    return this.ratings.byToken(token);
  }

  @Public()
  @Put(':token')
  submit(@Param('token', new ZodPipe(tokenParam)) token: string, @Body(new ZodPipe(ratingSubmitSchema)) body: RatingSubmitInput) {
    return this.ratings.submit(token, body);
  }
}

/** Platform admin moderation. */
@Controller('admin/ratings')
export class AdminRatingsController {
  constructor(private readonly ratings: RatingsService) {}

  @AllowNoOrg()
  @Get()
  list(@Auth() ctx: AuthContext) {
    return this.ratings.adminList(ctx.userId);
  }

  @AllowNoOrg()
  @Post(':id/hide')
  hide(@Auth() ctx: AuthContext, @Param('id', ParseUUIDPipe) id: string, @Body(new ZodPipe(ratingHideSchema)) body: RatingHideInput) {
    return this.ratings.adminSetHidden(ctx.userId, id, true, body.note);
  }

  @AllowNoOrg()
  @Post(':id/show')
  show(@Auth() ctx: AuthContext, @Param('id', ParseUUIDPipe) id: string) {
    return this.ratings.adminSetHidden(ctx.userId, id, false, null);
  }
}
