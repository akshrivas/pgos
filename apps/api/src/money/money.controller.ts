import { LaundryService } from '../laundry/laundry.service';
import { MessService } from '../mess/mess.service';
import { Body, Controller, Get, Headers, HttpCode, Inject, Param, ParseUUIDPipe, Post, Query, Res } from '@nestjs/common';
import {
  chargeCreateSchema,
  messageComposeSchema,
  messageLogSchema,
  paymentCreateSchema,
  paymentListQuerySchema,
  reverseSchema,
  type ChargeCreateInput,
  type MessageComposeInput,
  type MessageLogInput,
  type PaymentCreateInput,
  type PaymentListQuery,
  type ReverseInput,
} from '@pgos/shared';
import type { Response } from 'express';
import { timingSafeEqual } from 'node:crypto';
import { z } from 'zod';
import { ApiError } from '../common/api-error';
import { Can, Org, Public, type OrgContext } from '../common/auth.context';
import { Idempotency, type IdempotencyContext } from '../common/idempotency';
import { ZodPipe } from '../common/zod.pipe';
import { APP_CONFIG, type AppConfig } from '../config';
import { DashboardService } from './dashboard.service';
import { JobsService } from './jobs.service';
import { MessagesService } from './messages.service';
import { PaymentsService } from './payments.service';
import { notFoundPage, renderReceipt } from './receipt.page';

const propertyQuery = z.object({ propertyId: z.string().uuid().optional() });

@Controller()
export class MoneyController {
  constructor(
    private readonly payments: PaymentsService,
    private readonly messages: MessagesService,
    private readonly dashboard: DashboardService,
  ) {}

  /** FR-5.1 record a payment. Requires Idempotency-Key. */
  @Can('payment.record')
  @Post('payments')
  create(@Org() ctx: OrgContext, @Idempotency() idem: IdempotencyContext, @Body(new ZodPipe(paymentCreateSchema)) body: PaymentCreateInput) {
    return this.payments.create(ctx, body, idem);
  }

  @Get('payments')
  list(@Org() ctx: OrgContext, @Query(new ZodPipe(paymentListQuerySchema)) q: PaymentListQuery) {
    return this.payments.list(ctx, q);
  }

  /** FR-5.7 Owner only. */
  @Can('payment.reverse')
  @Post('payments/:id/reverse')
  @HttpCode(200)
  reverse(@Org() ctx: OrgContext, @Param('id', ParseUUIDPipe) id: string, @Body(new ZodPipe(reverseSchema)) body: ReverseInput) {
    return this.payments.reverse(ctx, id, body);
  }

  /** FR-4.4 one-off charge or discount. */
  @Can('charge.add')
  @Post('stays/:id/charges')
  addCharge(@Org() ctx: OrgContext, @Param('id', ParseUUIDPipe) id: string, @Body(new ZodPipe(chargeCreateSchema)) body: ChargeCreateInput) {
    return this.payments.addCharge(ctx, id, body);
  }

  /** §6.6 reverse a charge; waives a late fee (§6.3). Owner only. */
  @Can('charge.reverse')
  @Post('charges/:id/reverse')
  @HttpCode(200)
  reverseCharge(@Org() ctx: OrgContext, @Param('id', ParseUUIDPipe) id: string, @Body(new ZodPipe(reverseSchema)) body: ReverseInput) {
    return this.payments.reverseCharge(ctx, id, body);
  }

  /** FR-6.3 */
  @Get('stays/:id/deposit')
  deposit(@Org() ctx: OrgContext, @Param('id', ParseUUIDPipe) id: string) {
    return this.payments.deposit(ctx, id);
  }

  /** FR-9.2 dues list (also the Collect rent picker). */
  @Get('dues')
  dues(@Org() ctx: OrgContext, @Query(new ZodPipe(propertyQuery)) q: { propertyId?: string }) {
    return this.payments.dues(ctx, q.propertyId);
  }

  /** FR-8.1 / 8.2 */
  @Get('dashboard/today')
  today(@Org() ctx: OrgContext, @Query(new ZodPipe(propertyQuery)) q: { propertyId?: string }) {
    return this.dashboard.today(ctx, q.propertyId);
  }

  /** FR-10.1 / 10.4 */
  @Post('messages/compose')
  @HttpCode(200)
  compose(@Org() ctx: OrgContext, @Body(new ZodPipe(messageComposeSchema)) body: MessageComposeInput) {
    return this.messages.compose(ctx, body);
  }

  @Post('messages/log')
  logMessage(@Org() ctx: OrgContext, @Body(new ZodPipe(messageLogSchema)) body: MessageLogInput) {
    return this.messages.log(ctx, body);
  }
}

/** Public receipt page GET /r/:token (outside /v1, no login). */
@Controller()
export class ReceiptController {
  constructor(private readonly payments: PaymentsService) {}

  @Public()
  @Get('r/:token')
  async receipt(@Param('token') token: string, @Res() res: Response) {
    const data = /^[\w-]{20,64}$/.test(token) ? await this.payments.publicReceipt(token) : null;
    res.setHeader('Cache-Control', 'no-store');
    res.setHeader('X-Robots-Tag', 'noindex');
    if (!data) {
      res.status(404).type('html').send(notFoundPage());
      return;
    }
    res.status(200).type('html').send(renderReceipt(data));
  }
}

/** Daily job endpoint for Vercel Cron (06:00 IST): rent.generate, latefee.apply, then mess (MS-3) and laundry plan (LD-4) bills. */
@Controller('jobs')
export class JobsController {
  constructor(
    private readonly jobs: JobsService,
    private readonly mess: MessService,
    private readonly laundry: LaundryService,
    @Inject(APP_CONFIG) private readonly config: AppConfig,
  ) {}

  @Public()
  @Get('daily')
  async daily(@Headers('authorization') auth: string | undefined) {
    const secret = this.config.CRON_SECRET;
    const given = Buffer.from(auth ?? '');
    const expected = Buffer.from(`Bearer ${secret ?? ''}`);
    if (!secret || given.length !== expected.length || !timingSafeEqual(given, expected)) {
      throw new ApiError('CRON_UNAUTHORIZED', 'Not allowed', undefined, 401);
    }
    const rent = await this.jobs.runDaily();
    return { ...rent, ...(await this.mess.runDaily(rent.date)), ...(await this.laundry.runDaily(rent.date)) };
  }
}
