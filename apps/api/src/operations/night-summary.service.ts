import { now, today as clockToday } from '../common/clock';
import { Injectable, Logger } from '@nestjs/common';
import { addDays, formatINR, istStartOfDay, todayIST, type LocalDate } from '@pgos/shared';
import { fromLocalDate, toPaise } from '../common/convert';
import { PrismaService } from '../prisma/prisma.service';
import { loadLedgers } from '../tenants/ledger';

export interface PushMessage {
  to: string;
  title: string;
  body: string;
  data?: Record<string, unknown>;
}

/** Sends through Expo's push service; swapped out in tests. */
export const PUSH_SENDER = Symbol('PUSH_SENDER');
export type PushSender = (messages: PushMessage[]) => Promise<void>;

export const expoPushSender: PushSender = async (messages) => {
  for (let i = 0; i < messages.length; i += 100) {
    const res = await fetch('https://exp.host/--/api/v2/push/send', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json', Accept: 'application/json' },
      body: JSON.stringify(messages.slice(i, i + 100).map((m) => ({ ...m, sound: 'default' }))),
    });
    if (!res.ok) throw new Error(`Expo push responded ${res.status}`);
  }
};

/**
 * FR-8.4 night summary at 21:00 IST to each Owner: today's collection by
 * person, expenses, and tomorrow's dues.
 */
@Injectable()
export class NightSummaryService {
  private readonly logger = new Logger('NightSummary');

  constructor(private readonly prisma: PrismaService) {}

  async build(orgId: string, today: LocalDate = clockToday()) {
    return this.prisma.withOrg(orgId, async (tx) => {
      const from = istStartOfDay(today);
      const to = istStartOfDay(addDays(today, 1));
      const payments = await tx.payment.findMany({
        where: { purpose: 'DUES', method: { not: 'DEPOSIT_ADJUST' }, receivedAt: { gte: from, lt: to } },
        select: { amountPaise: true, receivedBy: true },
      });
      const expenses = await tx.expense.aggregate({ where: { status: 'APPROVED', spentOn: fromLocalDate(today) }, _sum: { amountPaise: true } });
      const users = await this.prisma.user.findMany({ where: { id: { in: [...new Set(payments.map((p) => p.receivedBy))] } }, select: { id: true, name: true } });
      const names = new Map(users.map((u) => [u.id, u.name ?? 'Someone']));
      const byPerson = new Map<string, number>();
      for (const p of payments) byPerson.set(p.receivedBy, (byPerson.get(p.receivedBy) ?? 0) + toPaise(p.amountPaise));

      const tomorrow = addDays(today, 1);
      const stays = await tx.stay.findMany({ where: { status: { in: ['ACTIVE', 'NOTICE'] } }, select: { id: true } });
      let dueTomorrowCount = 0;
      let dueTomorrowPaise = 0;
      const ledgers = await loadLedgers(tx, stays.map((s) => s.id), today);
      for (const s of stays) {
        const { state } = ledgers.get(s.id)!;
        const due = state.charges.filter((c) => c.dueDate === tomorrow && c.outstandingPaise > 0).reduce((sum, c) => sum + c.outstandingPaise, 0);
        if (due > 0) {
          dueTomorrowCount++;
          dueTomorrowPaise += due;
        }
      }
      const collected = [...byPerson.values()].reduce((a, b) => a + b, 0);
      return {
        date: today,
        collectedPaise: collected,
        byPerson: [...byPerson.entries()].map(([userId, amountPaise]) => ({ userId, name: names.get(userId) ?? '', amountPaise })),
        expensesPaise: toPaise(expenses._sum.amountPaise ?? 0n),
        dueTomorrow: { count: dueTomorrowCount, amountPaise: dueTomorrowPaise },
      };
    });
  }

  /** Message text for one organisation. */
  format(s: Awaited<ReturnType<NightSummaryService['build']>>): { title: string; body: string } {
    const people = s.byPerson.map((p) => `${p.name.split(' ')[0]} ${formatINR(p.amountPaise)}`).join(', ');
    const parts = [
      `Collected ${formatINR(s.collectedPaise)}${people ? ` (${people})` : ''}`,
      `Expenses ${formatINR(s.expensesPaise)}`,
      s.dueTomorrow.count ? `Tomorrow: ${s.dueTomorrow.count} due, ${formatINR(s.dueTomorrow.amountPaise)}` : 'Nothing due tomorrow',
    ];
    return { title: "Today's summary", body: parts.join(' · ') };
  }

  /** Cron entry point: one push per Owner device with a token. */
  async run(send: PushSender, today: LocalDate = clockToday()) {
    const owners = await this.prisma.asSystem((tx) => tx.membership.findMany({ where: { role: 'OWNER' }, select: { orgId: true, userId: true } }));
    let sent = 0;
    for (const o of owners) {
      const sessions = await this.prisma.authSession.findMany({ where: { userId: o.userId, revokedAt: null, pushToken: { not: null }, expiresAt: { gt: new Date() } } });
      if (sessions.length === 0) continue;
      const summary = await this.build(o.orgId, today);
      const msg = this.format(summary);
      try {
        await send(sessions.map((s) => ({ to: s.pushToken!, ...msg, data: { kind: 'night-summary', orgId: o.orgId } })));
        sent += sessions.length;
      } catch (e) {
        this.logger.error(`org ${o.orgId}: ${(e as Error).message}`);
      }
    }
    return { date: today, owners: owners.length, sent };
  }
}
