import { formatINR } from '@pgos/shared';
import { router } from 'expo-router';
import { ChevronRight } from 'lucide-react-native';
import { useTranslation } from 'react-i18next';
import { Pressable, View } from 'react-native';
import type { TenantRow } from '../lib/types';
import { Avatar, colors, Num, Pill, T, tap, type PillTone } from '../ui';

const STATUS_TONE: Record<TenantRow['status'], PillTone> = { ACTIVE: 'occupied', NOTICE: 'notice', PAST: 'vacant', NEW: 'ink' };

export function TenantRowCard({ row, last }: { row: TenantRow; last?: boolean }) {
  const { t } = useTranslation();
  const where = row.roomNumber ? (row.bedLabel ? t('tenant.roomBed', { room: row.roomNumber, bed: row.bedLabel }) : t('tenant.roomWhole', { room: row.roomNumber })) : null;
  const due = row.balancePaise ?? 0;
  return (
    <Pressable
      accessibilityRole="button"
      onPress={() => {
        tap();
        router.push({ pathname: '/tenant/[id]', params: { id: row.id } });
      }}
      className="flex-row items-center px-4 active:bg-surface-sunken"
    >
      <Avatar name={row.name} size={42} />
      <View className={`ml-3 flex-1 flex-row items-center py-3.5 ${last ? '' : 'border-b border-line'}`}>
        <View className="flex-1 pr-2">
          <T w="semibold" numberOfLines={1} className="text-[15px]">
            {row.name}
          </T>
          <T numberOfLines={1} className="mt-0.5 text-[13px] text-ink-muted">
            {where ?? row.phone}
          </T>
        </View>
        <View className="items-end">
          {row.status === 'ACTIVE' || row.status === 'NOTICE' ? (
            due > 0 ? (
              <Num w="semibold" className="text-[15px] text-notice">
                {formatINR(due)}
              </Num>
            ) : (
              <T w="medium" className="text-[13px] text-occupied">
                {due < 0 ? t('tenant.credit', { amount: formatINR(-due) }) : t('tenant.noDues')}
              </T>
            )
          ) : null}
          <View className="mt-1">
            <Pill tone={STATUS_TONE[row.status]} label={t(`tenant.status.${row.status}`)} />
          </View>
        </View>
        <ChevronRight size={18} color={colors.ink.faint} style={{ marginLeft: 6 }} />
      </View>
    </Pressable>
  );
}
