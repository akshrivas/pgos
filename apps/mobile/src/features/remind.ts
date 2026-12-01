import type { MessageRecipient } from '@pgos/shared';
import { Linking } from 'react-native';
import { api } from '../lib/api';

/** FR-10.1 / 10.4: compose on the server, open WhatsApp, then log the send. */
export async function sendReminder(stayId: string, to: MessageRecipient = 'TENANT'): Promise<void> {
  const msg = await api<{ url: string }>('/messages/compose', { method: 'POST', body: { kind: 'RENT_REMINDER', stayId, to } });
  await Linking.openURL(msg.url);
  await api('/messages/log', { method: 'POST', body: { kind: 'RENT_REMINDER', stayId } });
}

export async function sendReceipt(stayId: string, url: string): Promise<void> {
  await Linking.openURL(url);
  await api('/messages/log', { method: 'POST', body: { kind: 'RECEIPT', stayId } });
}

/** "today", "yesterday", "3 days ago". */
export function agoKey(iso: string, now = new Date()): { key: string; count?: number } {
  const days = Math.floor((now.getTime() - new Date(iso).getTime()) / 86_400_000);
  if (days <= 0) return { key: 'ago.today' };
  if (days === 1) return { key: 'ago.yesterday' };
  return { key: 'ago.days', count: days };
}
