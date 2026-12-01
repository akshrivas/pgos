import { now, today as clockToday } from '../common/clock';
import { Inject, Injectable } from '@nestjs/common';
import {
  formatDisplayDate,
  formatINR,
  guardianSalutation,
  receiptUrl,
  renderTemplate,
  resolveOrgSettings,
  templateFor,
  templateKindFor,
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
import { fromLocalDate, toPaise } from '../common/convert';

/** +919876543210 → +91 98765 43210 */
function displayPhone(e164: string): string {
  const m = /^\+91(\d{5})(\d{5})$/.exec(e164);
  return m ? `+91 ${m[1]} ${m[2]}` : e164;
}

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
      const toGuardian = input.to === 'GUARDIAN';
      if (toGuardian && !stay.tenant.emergencyPhone) throw new ApiError('NO_GUARDIAN_PHONE', 'This tenant has no parent or guardian number');
      // A parent reads the tenant's full name; the tenant is greeted by first name.
      const name = toGuardian ? stay.tenant.name : (stay.tenant.name.split(' ')[0] ?? stay.tenant.name);
      // FR-10.1: language follows the tenant's preference, default Hindi.
      const lang = stay.tenant.language;
      const phone = toGuardian ? stay.tenant.emergencyPhone : stay.tenant.phone;
      const guardian = { guardian_name: guardianSalutation(stay.tenant.emergencyName, lang) };

      if (input.kind === 'ABSENCE') {
        // Absence notes go to the parent only, for a day the tenant was marked absent.
        if (!toGuardian || !input.date) throw new ApiError('VALIDATION_FAILED', 'An absence message goes to the parent and needs the date');
        const mark = await tx.attendanceMark.findUnique({ where: { stayId_date: { stayId: stay.id, date: fromLocalDate(input.date) } } });
        if (mark?.status !== 'ABSENT') throw new ApiError('VALIDATION_FAILED', 'The tenant was not marked absent on that date');
        const sender = await tx.user.findUnique({ where: { id: ctx.userId }, select: { phone: true } });
        const text = renderTemplate(templateFor('ABSENCE_GUARDIAN', lang, overrides), {
          ...guardian,
          name,
          date: formatDisplayDate(input.date),
          pg_name: stay.property.name,
          phone: displayPhone(sender?.phone ?? ''),
        });
        return { kind: input.kind, to: input.to, text, url: waMeUrl(phone, text), amountPaise: 0 };
      }

      if (input.kind === 'RENT_REMINDER') {
        const text = renderTemplate(templateFor(templateKindFor('RENT_REMINDER', input.to), lang, overrides), {
          ...guardian,
          name,
          amount: formatINR(state.duesPaise),
          due_date: formatDisplayDate(state.oldestDueDate ?? clockToday()),
          upi_id: stay.property.upiId ?? '',
          pg_name: stay.property.name,
        });
        return { kind: input.kind, to: input.to, text, url: waMeUrl(phone, text), amountPaise: state.duesPaise };
      }

      const payment = input.paymentId ? await tx.payment.findFirst({ where: { id: input.paymentId, stayId: stay.id } }) : null;
      if (!payment?.receiptToken) throw new ApiError('NOT_FOUND', 'Payment not found');
      const text = renderTemplate(templateFor(templateKindFor('RECEIPT', input.to), lang, overrides), {
        ...guardian,
        name,
        amount: formatINR(toPaise(payment.amountPaise)),
        receipt_no: payment.receiptNo ?? '',
        receipt_link: receiptUrl(this.config.PUBLIC_BASE_URL, payment.receiptToken),
        balance: formatINR(Math.max(0, state.balancePaise)),
        pg_name: stay.property.name,
      });
      return { kind: input.kind, to: input.to, text, url: waMeUrl(phone, text), amountPaise: toPaise(payment.amountPaise) };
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
