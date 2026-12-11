import { Body, Controller, Get, Param, ParseUUIDPipe, Post, Put, Query } from '@nestjs/common';
import {
  LANGUAGES,
  laundryCustomerCreateSchema,
  laundryCustomerSchema,
  laundryOrderSchema,
  laundryOrdersQuerySchema,
  laundryPaymentSchema,
  laundryPlanChangeSchema,
  laundryPlanSchema,
  laundryServiceSchema,
  laundryStatusSchema,
  reverseSchema,
  type Language,
  type LaundryCustomerCreateInput,
  type LaundryCustomerInput,
  type LaundryOrderInput,
  type LaundryPaymentInput,
  type LaundryPlanChangeInput,
  type LaundryPlanInput,
  type LaundryServiceInput,
  type LaundryStatus,
  type LaundryStatusInput,
  type ReverseInput,
} from '@pgos/shared';
import { z } from 'zod';
import { AllowNoOrg, Auth, type AuthContext } from '../common/auth.context';
import { Idempotency, type IdempotencyContext } from '../common/idempotency';
import { ZodPipe } from '../common/zod.pipe';
import { LaundryService } from './laundry.service';

const langQuery = z.object({ lang: z.enum(LANGUAGES).default('en') });
const settingsSchema = z.object({ upiId: z.string().trim().max(80).transform((v) => v || null).nullable().default(null) });
const Pid = () => Param('partnerId', ParseUUIDPipe);
const Id = () => Param('id', ParseUUIDPipe);

/** Laundry Manager (LD-x) for the partner's own laundry. No organisation needed. */
@Controller('laundry/:partnerId')
export class LaundryController {
  constructor(private readonly laundry: LaundryService) {}

  @AllowNoOrg()
  @Get('home')
  home(@Auth() ctx: AuthContext, @Pid() pid: string) {
    return this.laundry.home(ctx.userId, pid);
  }

  @AllowNoOrg()
  @Put('settings')
  settings(@Auth() ctx: AuthContext, @Pid() pid: string, @Body(new ZodPipe(settingsSchema)) body: { upiId: string | null }) {
    return this.laundry.settings(ctx.userId, pid, body.upiId);
  }

  @AllowNoOrg()
  @Get('services')
  services(@Auth() ctx: AuthContext, @Pid() pid: string) {
    return this.laundry.services(ctx.userId, pid);
  }

  @AllowNoOrg()
  @Post('services')
  createService(@Auth() ctx: AuthContext, @Pid() pid: string, @Body(new ZodPipe(laundryServiceSchema)) body: LaundryServiceInput) {
    return this.laundry.saveService(ctx.userId, pid, body);
  }

  @AllowNoOrg()
  @Put('services/:id')
  updateService(@Auth() ctx: AuthContext, @Pid() pid: string, @Id() id: string, @Body(new ZodPipe(laundryServiceSchema)) body: LaundryServiceInput) {
    return this.laundry.saveService(ctx.userId, pid, body, id);
  }

  @AllowNoOrg()
  @Get('plans')
  plans(@Auth() ctx: AuthContext, @Pid() pid: string) {
    return this.laundry.plans(ctx.userId, pid);
  }

  @AllowNoOrg()
  @Post('plans')
  createPlan(@Auth() ctx: AuthContext, @Pid() pid: string, @Body(new ZodPipe(laundryPlanSchema)) body: LaundryPlanInput) {
    return this.laundry.savePlan(ctx.userId, pid, body);
  }

  @AllowNoOrg()
  @Put('plans/:id')
  updatePlan(@Auth() ctx: AuthContext, @Pid() pid: string, @Id() id: string, @Body(new ZodPipe(laundryPlanSchema)) body: LaundryPlanInput) {
    return this.laundry.savePlan(ctx.userId, pid, body, id);
  }

  @AllowNoOrg()
  @Get('customers')
  customers(@Auth() ctx: AuthContext, @Pid() pid: string) {
    return this.laundry.customers(ctx.userId, pid);
  }

  @AllowNoOrg()
  @Post('customers')
  createCustomer(@Auth() ctx: AuthContext, @Pid() pid: string, @Body(new ZodPipe(laundryCustomerCreateSchema)) body: LaundryCustomerCreateInput, @Idempotency() idem: IdempotencyContext) {
    return this.laundry.createCustomer(ctx.userId, pid, body, idem);
  }

  @AllowNoOrg()
  @Get('customers/:id')
  customer(@Auth() ctx: AuthContext, @Pid() pid: string, @Id() id: string) {
    return this.laundry.customerDetail(ctx.userId, pid, id);
  }

  @AllowNoOrg()
  @Put('customers/:id')
  updateCustomer(@Auth() ctx: AuthContext, @Pid() pid: string, @Id() id: string, @Body(new ZodPipe(laundryCustomerSchema)) body: LaundryCustomerInput) {
    return this.laundry.updateCustomer(ctx.userId, pid, id, body);
  }

  @AllowNoOrg()
  @Put('customers/:id/plan')
  changePlan(@Auth() ctx: AuthContext, @Pid() pid: string, @Id() id: string, @Body(new ZodPipe(laundryPlanChangeSchema)) body: LaundryPlanChangeInput) {
    return this.laundry.changePlan(ctx.userId, pid, id, body);
  }

  @AllowNoOrg()
  @Get('orders')
  orders(@Auth() ctx: AuthContext, @Pid() pid: string, @Query(new ZodPipe(laundryOrdersQuerySchema)) q: { status?: LaundryStatus; customerId?: string }) {
    return this.laundry.orders(ctx.userId, pid, q);
  }

  @AllowNoOrg()
  @Post('orders')
  createOrder(
    @Auth() ctx: AuthContext,
    @Pid() pid: string,
    @Body(new ZodPipe(laundryOrderSchema)) body: LaundryOrderInput,
    @Idempotency() idem: IdempotencyContext,
    @Query(new ZodPipe(langQuery)) q: { lang: Language },
  ) {
    return this.laundry.createOrder(ctx.userId, pid, body, idem, q.lang);
  }

  @AllowNoOrg()
  @Get('orders/:id')
  order(@Auth() ctx: AuthContext, @Pid() pid: string, @Id() id: string, @Query(new ZodPipe(langQuery)) q: { lang: Language }) {
    return this.laundry.orderDetail(ctx.userId, pid, id, q.lang);
  }

  @AllowNoOrg()
  @Put('orders/:id/status')
  status(@Auth() ctx: AuthContext, @Pid() pid: string, @Id() id: string, @Body(new ZodPipe(laundryStatusSchema)) body: LaundryStatusInput, @Query(new ZodPipe(langQuery)) q: { lang: Language }) {
    return this.laundry.setStatus(ctx.userId, pid, id, body.status, q.lang);
  }

  @AllowNoOrg()
  @Post('orders/:id/cancel')
  cancel(@Auth() ctx: AuthContext, @Pid() pid: string, @Id() id: string, @Body(new ZodPipe(reverseSchema)) body: ReverseInput) {
    return this.laundry.cancelOrder(ctx.userId, pid, id, body.reason);
  }

  @AllowNoOrg()
  @Post('payments')
  pay(
    @Auth() ctx: AuthContext,
    @Pid() pid: string,
    @Body(new ZodPipe(laundryPaymentSchema)) body: LaundryPaymentInput,
    @Idempotency() idem: IdempotencyContext,
    @Query(new ZodPipe(langQuery)) q: { lang: Language },
  ) {
    return this.laundry.pay(ctx.userId, pid, body, idem, q.lang);
  }

  @AllowNoOrg()
  @Post('payments/:id/reverse')
  reversePayment(@Auth() ctx: AuthContext, @Pid() pid: string, @Id() id: string, @Body(new ZodPipe(reverseSchema)) body: ReverseInput) {
    return this.laundry.reversePayment(ctx.userId, pid, id, body.reason);
  }

  @AllowNoOrg()
  @Post('charges/:id/reverse')
  reverseCharge(@Auth() ctx: AuthContext, @Pid() pid: string, @Id() id: string, @Body(new ZodPipe(reverseSchema)) body: ReverseInput) {
    return this.laundry.reverseCharge(ctx.userId, pid, id, body.reason);
  }

  @AllowNoOrg()
  @Get('dues')
  dues(@Auth() ctx: AuthContext, @Pid() pid: string, @Query(new ZodPipe(langQuery)) q: { lang: Language }) {
    return this.laundry.dues(ctx.userId, pid, q.lang);
  }
}
