import { now, today as clockToday } from '../common/clock';
import { Inject, Injectable } from '@nestjs/common';
import {
  formatDisplayDate,
  formatINR,
  receiptUrl,
  renderTemplate,
  resolveOrgSettings,
  templateFor,
  todayIST,
  waMeUrl,
  type MessageComposeInput,
  type MessageLogInput,
} from '@pgos/shared';
import { ApiError } from '../common/api-error';
import type { OrgContext } from '../common/auth.context';
import { assertPropertyAccess } from '../common/scope';
import { APP_CONFIG, type AppConfig } from '../config';
import { PrismaService } from '../prisma/prisma.service';
import { loadLedger } from '../tenants/ledger';
import { toPaise } from '../common/convert';

/** FR-10.1, 10.4: WhatsApp text + wa.me link built on the server; every send is logged. */
@Injectable()
export class MessagesService {
  constructor(
    private readonly prisma: PrismaService,
    @Inject(APP_CONFIG) private readonly config: AppConfig,
  ) {}

  async compose(ctx: OrgContext, input: MessageComposeInput) {
    return this.prisma.withOrg(ctx.orgId, async (tx) => {
      const stay = await tx.stay.findUnique({ where: { id: input.stayId }, include: { tenant: true, property: true } });
      if (!stay) throw new ApiError('NOT_FOUND', 'Stay not found');
      assertPropertyAccess(ctx, stay.propertyId);
      const org = await tx.organization.findUniqueOrThrow({ where: { id: ctx.orgId } });
      const overrides = resolveOrgSettings(org.settings).messageTemplates;
      const { state } = await loadLedger(tx, stay.id);
      const name = stay.tenant.name.split(' ')[0] ?? stay.tenant.name;
      // FR-10.1: language follows the tenant's preference, default Hindi.
      const lang = stay.tenant.language;

      if (input.kind === 'RENT_REMINDER') {
        const text = renderTemplate(templateFor('RENT_REMINDER', lang, overrides), {
          name,
          amount: formatINR(state.duesPaise),
          due_date: formatDisplayDate(state.oldestDueDate ?? clockToday()),
          upi_id: stay.property.upiId ?? '',
          pg_name: stay.property.name,
        });
        return { kind: input.kind, text, url: waMeUrl(stay.tenant.phone, text), amountPaise: state.duesPaise };
      }

      const payment = input.paymentId ? await tx.payment.findFirst({ where: { id: input.paymentId, stayId: stay.id } }) : null;
      if (!payment?.receiptToken) throw new ApiError('NOT_FOUND', 'Payment not found');
      const text = renderTemplate(templateFor('RECEIPT', lang, overrides), {
        name,
        amount: formatINR(toPaise(payment.amountPaise)),
        receipt_no: payment.receiptNo ?? '',
        receipt_link: receiptUrl(this.config.PUBLIC_BASE_URL, payment.receiptToken),
        balance: formatINR(Math.max(0, state.balancePaise)),
        pg_name: stay.property.name,
      });
      return { kind: input.kind, text, url: waMeUrl(stay.tenant.phone, text), amountPaise: toPaise(payment.amountPaise) };
    });
  }

  /** FR-10.4: the app calls this after opening WhatsApp; the profile shows "Reminded 2 days ago". */
  async log(ctx: OrgContext, input: MessageLogInput) {
    return this.prisma.withOrg(ctx.orgId, async (tx) => {
      let propertyId = input.propertyId ?? null;
      if (input.stayId) {
        const stay = await tx.stay.findUnique({ where: { id: input.stayId } });
        if (!stay) throw new ApiError('NOT_FOUND', 'Stay not found');
        propertyId = stay.propertyId;
      }
      if (propertyId) assertPropertyAccess(ctx, propertyId);
      const row = await tx.messageLog.create({
        data: { orgId: ctx.orgId, stayId: input.stayId ?? null, propertyId, kind: input.kind, createdBy: ctx.userId },
      });
      return { id: row.id, createdAt: row.createdAt.toISOString() };
    });
  }
}
