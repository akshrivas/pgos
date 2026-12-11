import { formatINR, type PriceUnit } from '@pgos/shared';
import type { TFunction } from 'i18next';

/** "₹3,200 / month" in the app's language. */
export function priceText(t: TFunction, paise: number | null, unit: PriceUnit): string | null {
  return paise === null ? null : t('partner.priceFrom', { price: formatINR(paise), unit: t(`partner.unit.${unit}`) });
}
