import { formatINR, type FoodOption, type GenderType, type ListingAmenity } from '@pgos/shared';

export const rupees = (paise: number) => formatINR(paise);

export const GENDER_LABEL: Record<GenderType, string> = { BOYS: 'Boys', GIRLS: 'Girls', COED: 'Boys and girls' };
export const FOOD_LABEL: Record<FoodOption, string> = { NONE: 'Food not included', VEG: 'Veg food', VEG_NONVEG: 'Veg and non-veg food' };
export const AMENITY_LABEL: Record<ListingAmenity, string> = {
  WIFI: 'Wi-Fi', AC: 'AC', FOOD: 'Meals', LAUNDRY: 'Laundry', HOUSEKEEPING: 'Housekeeping', POWER_BACKUP: 'Power backup',
  CCTV: 'CCTV', WARDEN: 'Warden', RO_WATER: 'RO water', HOT_WATER: 'Hot water', STUDY_ROOM: 'Study room', GYM: 'Gym',
  PARKING: 'Parking', LIFT: 'Lift',
};

export const SHARING_LABEL = (n: number) => (n === 1 ? 'Single room' : `${n} sharing`);

/** "kota" → "Kota", "navi-mumbai" → "Navi Mumbai". */
export const cityName = (slug: string) =>
  decodeURIComponent(slug)
    .split(/[-\s]+/)
    .map((w) => w.charAt(0).toUpperCase() + w.slice(1).toLowerCase())
    .join(' ');
export const citySlug = (city: string) => city.trim().toLowerCase().replace(/\s+/g, '-');
