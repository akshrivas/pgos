import { Body, Controller, Get, Headers, HttpCode, Inject, Param, ParseUUIDPipe, Post, Put, Query, Res } from '@nestjs/common';
import { JwtService } from '@nestjs/jwt';
import {
  attendanceQuerySchema,
  attendanceSaveSchema,
  auditQuerySchema,
  checkoutSchema,
  expenseCreateSchema,
  expenseListQuerySchema,
  monthlyReportQuerySchema,
  pushTokenSchema,
  reverseSchema,
  settlementPreviewQuerySchema,
  type AttendanceQuery,
  type AttendanceSaveInput,
  type AuditQuery,
  type CheckoutInput,
  type ExpenseCreateInput,
  type ExpenseListQuery,
  type MonthlyReportQuery,
  type ReverseInput,
} from '@pgos/shared';
import type { Response } from 'express';
import { timingSafeEqual } from 'node:crypto';
import { z } from 'zod';
import { ApiError } from '../common/api-error';
import { AllowNoOrg, Auth, Can, Org, Public, type AuthContext, type OrgContext } from '../common/auth.context';
import { toPaise } from '../common/convert';
import { Idempotency, type IdempotencyContext } from '../common/idempotency';
import { ZodPipe } from '../common/zod.pipe';
import { APP_CONFIG, type AppConfig } from '../config';
import { PrismaService } from '../prisma/prisma.service';
import { ActivityService } from './activity.service';
import { AttendanceService } from './attendance.service';
import { CheckoutService } from './checkout.service';
import { ExpensesService } from './expenses.service';
import { NightSummaryService, PUSH_SENDER, type PushSender } from './night-summary.service';
import { monthlyReportPdf } from './report.pdf';
import { ReportsService } from './reports.service';

const approveSchema = z.object({ approve: z.boolean().default(true) });
const propertyQuery = z.object({ propertyId: z.string().uuid().optional() });

interface ReportToken {
  sub: string;
  org: string;
  month: string;
  propertyId?: string;
  kind: 'report-pdf';
}

@Controller()
export class OperationsController {
  constructor(
    private readonly expenses: ExpensesService,
    private readonly checkout: CheckoutService,
    private readonly reports: ReportsService,
    private readonly activity: ActivityService,
    private readonly attendance: AttendanceService,
    private readonly prisma: PrismaService,
    private readonly jwt: JwtService,
    @Inject(APP_CONFIG) private readonly config: AppConfig,
  ) {}

  // ── Attendance (roll call) ──
  @Get('attendance')
  getAttendance(@Org() ctx: OrgContext, @Query(new ZodPipe(attendanceQuerySchema)) q: AttendanceQuery) {
    return this.attendance.get(ctx, q);
  }

  @Can('attendance.mark')
  @Put('attendance')
  saveAttendance(@Org() ctx: OrgContext, @Body(new ZodPipe(attendanceSaveSchema)) body: AttendanceSaveInput) {
    return this.attendance.save(ctx, body);
  }

  // ── Expenses (FR-7) ──
  @Can('expense.record')
  @Post('expenses')
  createExpense(@Org() ctx: OrgContext, @Idempotency() idem: IdempotencyContext, @Body(new ZodPipe(expenseCreateSchema)) body: ExpenseCreateInput) {
    return this.expenses.create(ctx, body, idem);
  }

  @Get('expenses')
  listExpenses(@Org() ctx: OrgContext, @Query(new ZodPipe(expenseListQuerySchema)) q: ExpenseListQuery) {
    return this.expenses.list(ctx, q);
  }

  @Can('expense.approve')
  @Post('expenses/:id/approve')
  @HttpCode(200)
  approveExpense(@Org() ctx: OrgContext, @Param('id', ParseUUIDPipe) id: string, @Body(new ZodPipe(approveSchema)) body: { approve: boolean }) {
    return this.expenses.approve(ctx, id, body.approve);
  }

  @Can('expense.reverse')
  @Post('expenses/:id/reverse')
  @HttpCode(200)
  reverseExpense(@Org() ctx: OrgContext, @Param('id', ParseUUIDPipe) id: string, @Body(new ZodPipe(reverseSchema)) body: ReverseInput) {
    return this.expenses.reverse(ctx, id, body);
  }

  // ── Check-out (FR-3.8, §6.5): Managers prepare, the Owner confirms ──
  @Can('checkout.prepare')
  @Get('stays/:id/settlement-preview')
  preview(@Org() ctx: OrgContext, @Param('id', ParseUUIDPipe) id: string, @Query(new ZodPipe(settlementPreviewQuerySchema)) q: { checkoutDate: string }) {
    return this.checkout.preview(ctx, id, q.checkoutDate);
  }

  @Can('checkout.approve')
  @Post('stays/:id/checkout')
  doCheckout(@Org() ctx: OrgContext, @Idempotency() idem: IdempotencyContext, @Param('id', ParseUUIDPipe) id: string, @Body(new ZodPipe(checkoutSchema)) body: CheckoutInput) {
    return this.checkout.checkout(ctx, id, body, idem);
  }

  // ── Reports (FR-9) ──
  @Can('reports.view')
  @Get('reports/monthly')
  monthly(@Org() ctx: OrgContext, @Query(new ZodPipe(monthlyReportQuerySchema)) q: MonthlyReportQuery) {
    return this.reports.monthly(ctx, q);
  }

  @Can('reports.view')
  @Get('reports/collections')
  collections(@Org() ctx: OrgContext, @Query(new ZodPipe(monthlyReportQuerySchema)) q: MonthlyReportQuery) {
    return this.reports.collections(ctx, q);
  }

  @Can('reports.view')
  @Get('reports/occupancy')
  occupancy(@Org() ctx: OrgContext, @Query(new ZodPipe(propertyQuery)) q: { propertyId?: string }) {
    return this.reports.occupancy(ctx, q.propertyId);
  }

  /** FR-9.5: a short-lived link to the PDF, to share on WhatsApp. */
  @Can('reports.view')
  @Get('reports/monthly/pdf-link')
  async pdfLink(@Org() ctx: OrgContext, @Query(new ZodPipe(monthlyReportQuerySchema)) q: MonthlyReportQuery) {
    const payload: ReportToken = { sub: ctx.userId, org: ctx.orgId, month: q.month, propertyId: q.propertyId, kind: 'report-pdf' };
    const token = await this.jwt.signAsync(payload, { expiresIn: '7d', audience: 'report-pdf' });
    return { url: `${this.config.PUBLIC_BASE_URL.replace(/\/$/, '')}/v1/reports/pdf/${token}`, expiresInDays: 7 };
  }

  @Public()
  @Get('reports/pdf/:token')
  async pdf(@Param('token') token: string, @Res() res: Response) {
    let t: ReportToken;
    try {
      t = await this.jwt.verifyAsync<ReportToken>(token, { audience: 'report-pdf' });
    } catch {
      throw new ApiError('TOKEN_INVALID', 'This report link has expired', undefined, 401);
    }
    // Rebuild the requester's scope at download time, so a removed Manager's links stop working.
    const membership = await this.prisma.asSystem((tx) => tx.membership.findUnique({ where: { orgId_userId: { orgId: t.org, userId: t.sub } }, include: { org: true } }));
    if (!membership) throw new ApiError('TOKEN_INVALID', 'This report link is no longer valid', undefined, 401);
    const ctx: OrgContext = {
      userId: t.sub,
      sessionId: '',
      orgId: t.org,
      membershipId: membership.id,
      role: membership.role,
      propertyIds: membership.role === 'OWNER' ? [] : membership.propertyIds,
      expenseLimitPaise: toPaise(membership.expenseLimitPaise),
      deviceId: null,
    };
    const data = await this.reports.monthly(ctx, { month: t.month, propertyId: t.propertyId });
    const pdf = await monthlyReportPdf(data, membership.org.name);
    res.setHeader('Content-Type', 'application/pdf');
    res.setHeader('Content-Disposition', `inline; filename="report-${t.month}.pdf"`);
    res.setHeader('Cache-Control', 'private, no-store');
    res.send(pdf);
  }

  // ── Activity (FR-11.2) ──
  @Get('audit')
  audit(@Org() ctx: OrgContext, @Query(new ZodPipe(auditQuerySchema)) q: AuditQuery) {
    return this.activity.list(ctx, q);
  }

  /** FR-8.4: the app registers its Expo push token on the current session. */
  @AllowNoOrg()
  @Post('me/push-token')
  @HttpCode(204)
  async pushToken(@Auth() auth: AuthContext, @Body(new ZodPipe(pushTokenSchema)) body: { token: string }): Promise<void> {
    await this.prisma.authSession.update({ where: { id: auth.sessionId }, data: { pushToken: body.token } });
  }
}

/** FR-8.4 night summary for Vercel Cron (21:00 IST). */
@Controller('jobs')
export class NightJobController {
  constructor(
    private readonly night: NightSummaryService,
    @Inject(PUSH_SENDER) private readonly send: PushSender,
    @Inject(APP_CONFIG) private readonly config: AppConfig,
  ) {}

  @Public()
  @Get('night')
  run(@Headers('authorization') auth: string | undefined) {
    const secret = this.config.CRON_SECRET;
    const given = Buffer.from(auth ?? '');
    const expected = Buffer.from(`Bearer ${secret ?? ''}`);
    if (!secret || given.length !== expected.length || !timingSafeEqual(given, expected)) {
      throw new ApiError('CRON_UNAUTHORIZED', 'Not allowed', undefined, 401);
    }
    return this.night.run(this.send);
  }
}
