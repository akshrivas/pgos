import { formatINR, type FoodOption, type GenderType, type ListingAmenity, type PartnerCategory, type PriceUnit, type RatingCategory } from '@pgos/shared';

export const rupees = (paise: number) => formatINR(paise);

export const GENDER_LABEL: Record<GenderType, string> = { BOYS: 'Boys', GIRLS: 'Girls', COED: 'Boys and girls' };
export const FOOD_LABEL: Record<FoodOption, string> = { NONE: 'Food not included', VEG: 'Veg food', VEG_NONVEG: 'Veg and non-veg food' };
export const AMENITY_LABEL: Record<ListingAmenity, string> = {
  WIFI: 'Wi-Fi', AC: 'AC', FOOD: 'Meals', LAUNDRY: 'Laundry', HOUSEKEEPING: 'Housekeeping', POWER_BACKUP: 'Power backup',
  CCTV: 'CCTV', WARDEN: 'Warden', RO_WATER: 'RO water', HOT_WATER: 'Hot water', STUDY_ROOM: 'Study room', GYM: 'Gym',
  PARKING: 'Parking', LIFT: 'Lift',
};

export const SHARING_LABEL = (n: number) => (n === 1 ? 'Single room' : `${n} sharing`);

/** "jaipur" → "Jaipur", "navi-mumbai" → "Navi Mumbai". */
export const cityName = (slug: string) =>
  decodeURIComponent(slug)
    .split(/[-\s]+/)
    .map((w) => w.charAt(0).toUpperCase() + w.slice(1).toLowerCase())
    .join(' ');
export const citySlug = (city: string) => city.trim().toLowerCase().replace(/\s+/g, '-');

/** Student services. `plural` heads a directory page, `one` labels a single business. */
export const CATEGORY: Record<PartnerCategory, { plural: string; one: string; icon: string; blurb: string }> = {
  MESS: { plural: 'Mess', one: 'Mess', icon: '🍛', blurb: 'Monthly meal plans near you' },
  TIFFIN: { plural: 'Tiffin', one: 'Tiffin service', icon: '🥡', blurb: 'Home food delivered to your PG' },
  LAUNDRY: { plural: 'Laundry', one: 'Laundry', icon: '🧺', blurb: 'Wash, dry and fold, pickup and drop' },
  LIBRARY: { plural: 'Study spaces', one: 'Library / study space', icon: '📚', blurb: 'Quiet seats with Wi-Fi and AC' },
  TRANSPORT: { plural: 'Transport', one: 'Transport', icon: '🛺', blurb: 'Monthly rides to college or office' },
  ESSENTIALS: { plural: 'Essentials', one: 'Essentials', icon: '🛒', blurb: 'Water, groceries and stationery' },
  OTHER: { plural: 'Other services', one: 'Service', icon: '✨', blurb: 'More help for students' },
};

export const PRICE_UNIT: Record<PriceUnit, string> = { MONTH: 'month', DAY: 'day', MEAL: 'meal', KG: 'kg', TRIP: 'trip', ITEM: 'item' };
export const priceLabel = (paise: number | null, unit: PriceUnit) => (paise === null ? null : `${rupees(paise)} / ${PRICE_UNIT[unit]}`);

/** Rating categories as students read them, with a short hint for the rating form. */
export const RATING_LABEL: Record<RatingCategory, { label: string; hint: string }> = {
  HYGIENE: { label: 'Cleanliness', hint: 'Rooms, bathrooms, kitchen' },
  FOOD: { label: 'Food', hint: 'Taste, quality, on time' },
  SAFETY: { label: 'Safety', hint: 'Warden, CCTV, gate, feels safe' },
  STUDY: { label: 'Study environment', hint: 'Quiet, light, Wi-Fi, study table' },
  MAINTENANCE: { label: 'Maintenance and owner', hint: 'Problems fixed quickly, owner behaviour' },
  VALUE: { label: 'Value for money', hint: 'Worth the rent?' },
};

export const ratingText = (n: number) => n.toFixed(1);
