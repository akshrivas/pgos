import { Body, Controller, Delete, Get, Headers, HttpCode, Param, ParseUUIDPipe, Post, Query } from '@nestjs/common';
import { LANGUAGES, studentLinkClaimSchema, type Language, type StudentLinkClaimInput } from '@pgos/shared';
import { z } from 'zod';
import { AllowNoOrg, Auth, Can, Org, Public, type AuthContext, type OrgContext } from '../common/auth.context';
import { ZodPipe } from '../common/zod.pipe';
import { STUDENT_TOKEN_HEADER } from '../students/students.controller';
import { StudentLinksService } from './student-links.service';

const langQuery = z.object({ lang: z.enum(LANGUAGES).optional() });
const tokenParam = new ZodPipe(z.string().trim().min(20).max(100));

/** Owner app: send a tenant the private link to their student account, see whether they connected. */
@Controller('tenants/:id/student-link')
export class TenantStudentLinkController {
  constructor(private readonly links: StudentLinksService) {}

  @Get()
  status(@Org() ctx: OrgContext, @Param('id', ParseUUIDPipe) id: string) {
    return this.links.tenantStatus(ctx, id);
  }

  @Can('tenant.manage')
  @Post()
  create(@Org() ctx: OrgContext, @Param('id', ParseUUIDPipe) id: string) {
    return this.links.tenantLink(ctx, id);
  }

  @Can('tenant.manage')
  @Delete()
  remove(@Org() ctx: OrgContext, @Param('id', ParseUUIDPipe) id: string) {
    return this.links.tenantDisconnect(ctx, id);
  }
}

/** Mess / tiffin partners: the same for a member. */
@Controller('mess/:partnerId/members/:id/student-link')
export class MessStudentLinkController {
  constructor(private readonly links: StudentLinksService) {}

  @AllowNoOrg()
  @Get()
  status(@Auth() ctx: AuthContext, @Param('partnerId', ParseUUIDPipe) pid: string, @Param('id', ParseUUIDPipe) id: string) {
    return this.links.messStatus(ctx.userId, pid, id);
  }

  @AllowNoOrg()
  @Post()
  create(@Auth() ctx: AuthContext, @Param('partnerId', ParseUUIDPipe) pid: string, @Param('id', ParseUUIDPipe) id: string, @Query(new ZodPipe(langQuery)) q: { lang?: Language }) {
    return this.links.messLink(ctx.userId, pid, id, q.lang ?? 'en');
  }

  @AllowNoOrg()
  @Delete()
  remove(@Auth() ctx: AuthContext, @Param('partnerId', ParseUUIDPipe) pid: string, @Param('id', ParseUUIDPipe) id: string) {
    return this.links.messDisconnect(ctx.userId, pid, id);
  }
}

/** Laundry partners: the same for a customer. */
@Controller('laundry/:partnerId/customers/:id/student-link')
export class LaundryStudentLinkController {
  constructor(private readonly links: StudentLinksService) {}

  @AllowNoOrg()
  @Get()
  status(@Auth() ctx: AuthContext, @Param('partnerId', ParseUUIDPipe) pid: string, @Param('id', ParseUUIDPipe) id: string) {
    return this.links.laundryStatus(ctx.userId, pid, id);
  }

  @AllowNoOrg()
  @Post()
  create(@Auth() ctx: AuthContext, @Param('partnerId', ParseUUIDPipe) pid: string, @Param('id', ParseUUIDPipe) id: string, @Query(new ZodPipe(langQuery)) q: { lang?: Language }) {
    return this.links.laundryLink(ctx.userId, pid, id, q.lang ?? 'en');
  }

  @AllowNoOrg()
  @Delete()
  remove(@Auth() ctx: AuthContext, @Param('partnerId', ParseUUIDPipe) pid: string, @Param('id', ParseUUIDPipe) id: string) {
    return this.links.laundryDisconnect(ctx.userId, pid, id);
  }
}

/** Website: open a connect link, claim it, and the student's own portal ("My Kota"). */
@Controller('public')
export class StudentPortalController {
  constructor(private readonly links: StudentLinksService) {}

  @Public()
  @Get('student-links/:token')
  preview(@Param('token', tokenParam) token: string) {
    return this.links.preview(token);
  }

  @Public()
  @Post('students/me/links')
  @HttpCode(200)
  claim(@Headers(STUDENT_TOKEN_HEADER) st: string | undefined, @Body(new ZodPipe(studentLinkClaimSchema)) body: StudentLinkClaimInput) {
    return this.links.claim(st, body.token);
  }

  @Public()
  @Get('students/me/portal')
  portal(@Headers(STUDENT_TOKEN_HEADER) st: string | undefined) {
    return this.links.portal(st);
  }

  @Public()
  @Delete('students/me/links/:id')
  leave(@Headers(STUDENT_TOKEN_HEADER) st: string | undefined, @Param('id', ParseUUIDPipe) id: string) {
    return this.links.leave(st, id);
  }

  @Public()
  @Post('students/me/links/:id/rating')
  @HttpCode(200)
  rating(@Headers(STUDENT_TOKEN_HEADER) st: string | undefined, @Param('id', ParseUUIDPipe) id: string) {
    return this.links.ratingLink(st, id);
  }

  @Public()
  @Post('students/me/links/:id/referral')
  @HttpCode(200)
  referral(@Headers(STUDENT_TOKEN_HEADER) st: string | undefined, @Param('id', ParseUUIDPipe) id: string) {
    return this.links.referralLink(st, id);
  }
}
