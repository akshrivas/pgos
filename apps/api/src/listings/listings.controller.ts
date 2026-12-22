import { Body, Controller, Get, Headers, HttpCode, Param, ParseUUIDPipe, Patch, Post, Put, Query, Req, Res } from '@nestjs/common';
import {
  enquiryCreateSchema,
  enquiryUpdateSchema,
  listingUpdateSchema,
  publicSearchSchema,
  type EnquiryCreateInput,
  type EnquiryUpdateInput,
  type ListingUpdateInput,
  type PublicSearchInput,
} from '@pgos/shared';
import type { Request, Response } from 'express';
import { z } from 'zod';
import { Can, Org, Public, type OrgContext } from '../common/auth.context';
import { ZodPipe } from '../common/zod.pipe';
import { STUDENT_TOKEN_HEADER } from '../students/students.controller';
import { StudentsService } from '../students/students.service';
import { PhotoStorage } from '../uploads/photo-storage';
import { ListingsService } from './listings.service';

const slugParam = z.string().regex(/^[a-z0-9-]{1,80}$/);
const propertyQuery = z.object({ propertyId: z.string().uuid().optional() });

/** Owner side: a property's listing and the enquiries it receives. */
@Controller()
export class ListingsController {
  constructor(
    private readonly listings: ListingsService,
    private readonly photos: PhotoStorage,
  ) {}

  /** Upload one listing photo (raw image body); returns its public HTTPS link for `photos[]`. */
  @Can('property.manage')
  @HttpCode(201)
  @Post('properties/:id/photos')
  async uploadPhoto(@Org() ctx: OrgContext, @Param('id', ParseUUIDPipe) id: string, @Req() req: Request) {
    await this.listings.assertProperty(ctx, id);
    return this.photos.savePhoto(`listings/${id}`, req.body);
  }

  @Get('properties/:id/listing')
  get(@Org() ctx: OrgContext, @Param('id', ParseUUIDPipe) id: string) {
    return this.listings.getForOwner(ctx, id);
  }

  @Can('property.manage')
  @Put('properties/:id/listing')
  save(@Org() ctx: OrgContext, @Param('id', ParseUUIDPipe) id: string, @Body(new ZodPipe(listingUpdateSchema)) body: ListingUpdateInput) {
    return this.listings.save(ctx, id, body);
  }

  @Get('enquiries')
  enquiries(@Org() ctx: OrgContext, @Query(new ZodPipe(propertyQuery)) q: { propertyId?: string }) {
    return this.listings.enquiries(ctx, q.propertyId);
  }

  @Can('tenant.manage')
  @Patch('enquiries/:id')
  updateEnquiry(@Org() ctx: OrgContext, @Param('id', ParseUUIDPipe) id: string, @Body(new ZodPipe(enquiryUpdateSchema)) body: EnquiryUpdateInput) {
    return this.listings.updateEnquiry(ctx, id, body);
  }
}

/** Customer website: published listings, no login. Short CDN caching on reads. */
@Controller('public')
export class PublicListingsController {
  constructor(
    private readonly listings: ListingsService,
    private readonly students: StudentsService,
  ) {}

  @Public()
  @Get('cities')
  async cities(@Res({ passthrough: true }) res: Response) {
    res.setHeader('Cache-Control', 'public, s-maxage=300, stale-while-revalidate=600');
    return this.listings.cities();
  }

  @Public()
  @Get('listings')
  async search(@Query(new ZodPipe(publicSearchSchema)) q: PublicSearchInput, @Res({ passthrough: true }) res: Response) {
    res.setHeader('Cache-Control', 'public, s-maxage=60, stale-while-revalidate=300');
    return this.listings.search(q);
  }

  @Public()
  @Get('listings/:slug')
  async detail(@Param('slug', new ZodPipe(slugParam)) slug: string, @Res({ passthrough: true }) res: Response) {
    res.setHeader('Cache-Control', 'public, s-maxage=60, stale-while-revalidate=300');
    return this.listings.detail(slug);
  }

  @Public()
  @Post('listings/:slug/enquiries')
  async enquire(
    @Param('slug', new ZodPipe(slugParam)) slug: string,
    @Body(new ZodPipe(enquiryCreateSchema)) body: EnquiryCreateInput,
    @Headers(STUDENT_TOKEN_HEADER) studentToken?: string,
  ) {
    return this.listings.createEnquiry(slug, body, await this.students.optionalStudentId(studentToken));
  }
}
