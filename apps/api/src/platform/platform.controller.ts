import { Body, Controller, Get, Headers, HttpCode, Param, ParseUUIDPipe, Patch, Post, Put, Query, Req, Res } from '@nestjs/common';
import {
  adminQueueSchema,
  enquiryUpdateSchema,
  partnerApplySchema,
  partnerEnquirySchema,
  partnerSearchSchema,
  partnerUpdateSchema,
  reviewDecisionSchema,
  type EnquiryUpdateInput,
  type PartnerApplyInput,
  type PartnerEnquiryInput,
  type PartnerSearchInput,
  type PartnerUpdateInput,
  type ReviewDecisionInput,
  type ReviewStatus,
} from '@pgos/shared';
import type { Request, Response } from 'express';
import { z } from 'zod';
import { AllowNoOrg, Auth, Public, type AuthContext } from '../common/auth.context';
import { ZodPipe } from '../common/zod.pipe';
import { AdminService } from './admin.service';
import { STUDENT_TOKEN_HEADER } from '../students/students.controller';
import { StudentsService } from '../students/students.service';
import { PhotoStorage } from '../uploads/photo-storage';
import { PartnersService } from './partners.service';

const slugParam = z.string().regex(/^[a-z0-9-]{1,80}$/);

/** Website: partner directory and "Become a partner" (no login). */
@Controller('public/partners')
export class PublicPartnersController {
  constructor(
    private readonly partners: PartnersService,
    private readonly students: StudentsService,
  ) {}

  @Public()
  @Post('apply')
  apply(@Body(new ZodPipe(partnerApplySchema)) body: PartnerApplyInput) {
    return this.partners.apply(body);
  }

  @Public()
  @Get('cities')
  async cities(@Res({ passthrough: true }) res: Response) {
    res.setHeader('Cache-Control', 'public, s-maxage=300, stale-while-revalidate=600');
    return this.partners.cities();
  }

  @Public()
  @Get()
  async search(@Query(new ZodPipe(partnerSearchSchema)) q: PartnerSearchInput, @Res({ passthrough: true }) res: Response) {
    res.setHeader('Cache-Control', 'public, s-maxage=60, stale-while-revalidate=300');
    return this.partners.search(q);
  }

  @Public()
  @Get(':slug')
  async detail(@Param('slug', new ZodPipe(slugParam)) slug: string, @Res({ passthrough: true }) res: Response) {
    res.setHeader('Cache-Control', 'public, s-maxage=60, stale-while-revalidate=300');
    return this.partners.detail(slug);
  }

  @Public()
  @Post(':slug/enquiries')
  async enquire(
    @Param('slug', new ZodPipe(slugParam)) slug: string,
    @Body(new ZodPipe(partnerEnquirySchema)) body: PartnerEnquiryInput,
    @Headers(STUDENT_TOKEN_HEADER) studentToken?: string,
  ) {
    return this.partners.enquire(slug, body, await this.students.optionalStudentId(studentToken));
  }
}

/** The partner's own businesses, found by the login phone. No organisation needed. */
@Controller('partner')
export class PartnerSelfController {
  constructor(
    private readonly partners: PartnersService,
    private readonly photos: PhotoStorage,
  ) {}

  /** Upload one photo for the partner's page (raw image body); returns its public HTTPS link. */
  @AllowNoOrg()
  @HttpCode(201)
  @Post(':id/photos')
  async uploadPhoto(@Auth() ctx: AuthContext, @Param('id', ParseUUIDPipe) id: string, @Req() req: Request) {
    await this.partners.own(ctx.userId, id);
    return this.photos.savePhoto(`partners/${id}`, req.body);
  }

  @AllowNoOrg()
  @Get()
  mine(@Auth() ctx: AuthContext) {
    return this.partners.mine(ctx.userId);
  }

  @AllowNoOrg()
  @Put(':id')
  update(@Auth() ctx: AuthContext, @Param('id', ParseUUIDPipe) id: string, @Body(new ZodPipe(partnerUpdateSchema)) body: PartnerUpdateInput) {
    return this.partners.update(ctx.userId, id, body);
  }

  @AllowNoOrg()
  @Get(':id/enquiries')
  enquiries(@Auth() ctx: AuthContext, @Param('id', ParseUUIDPipe) id: string) {
    return this.partners.enquiries(ctx.userId, id);
  }

  @AllowNoOrg()
  @Patch('enquiries/:id')
  updateEnquiry(@Auth() ctx: AuthContext, @Param('id', ParseUUIDPipe) id: string, @Body(new ZodPipe(enquiryUpdateSchema)) body: EnquiryUpdateInput) {
    return this.partners.updateEnquiry(ctx.userId, id, body.status);
  }
}

/** Platform admin: review queues and decisions. Each handler checks PLATFORM_ADMIN_PHONES. */
@Controller('admin')
export class AdminController {
  constructor(
    private readonly admin: AdminService,
    private readonly partners: PartnersService,
  ) {}

  @AllowNoOrg()
  @Get('summary')
  summary(@Auth() ctx: AuthContext) {
    return this.admin.summary(ctx.userId);
  }

  @AllowNoOrg()
  @Get('listings')
  listings(@Auth() ctx: AuthContext, @Query(new ZodPipe(adminQueueSchema)) q: { status?: ReviewStatus }) {
    return this.admin.listings(ctx.userId, q.status);
  }

  @AllowNoOrg()
  @Post('listings/:id/review')
  reviewListing(@Auth() ctx: AuthContext, @Param('id', ParseUUIDPipe) id: string, @Body(new ZodPipe(reviewDecisionSchema)) body: ReviewDecisionInput) {
    return this.admin.reviewListing(ctx.userId, id, body);
  }

  @AllowNoOrg()
  @Get('partners')
  partnerQueue(@Auth() ctx: AuthContext, @Query(new ZodPipe(adminQueueSchema)) q: { status?: ReviewStatus }) {
    return this.admin.partners(ctx.userId, q.status);
  }

  @AllowNoOrg()
  @Post('partners/:id/review')
  reviewPartner(@Auth() ctx: AuthContext, @Param('id', ParseUUIDPipe) id: string, @Body(new ZodPipe(reviewDecisionSchema)) body: ReviewDecisionInput) {
    return this.admin.reviewPartner(ctx.userId, id, body);
  }

  @AllowNoOrg()
  @Put('partners/:id')
  editPartner(@Auth() ctx: AuthContext, @Param('id', ParseUUIDPipe) id: string, @Body(new ZodPipe(partnerUpdateSchema)) body: PartnerUpdateInput) {
    return this.partners.update(ctx.userId, id, body, true);
  }

  /** Demo environment only: wipe all data (body `{ "confirm": "DELETE ALL DEMO DATA" }`). */
  @AllowNoOrg()
  @Post('demo-reset')
  resetDemo(@Auth() ctx: AuthContext, @Body() body: { confirm?: unknown }) {
    return this.admin.resetDemoData(ctx.userId, typeof body?.confirm === 'string' ? body.confirm : '');
  }
}
