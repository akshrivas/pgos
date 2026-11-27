import { formatINR, renderTemplate, templateFor, vacantBedLines, waMeUrl, type Language, type VacantBedLine } from '@pgos/shared';
import type { Property, RoomGrid } from '../lib/types';

/** FR-10.3: vacant beds message, built on the phone from the room grid. */
export function vacancyShareUrl(property: Property, grid: RoomGrid, ownerPhone: string, language: Language): string | null {
  const lines = grid.rooms.flatMap((room): VacantBedLine[] => {
    const free = room.beds.filter((b) => b.occupancy === 'VACANT' || b.occupancy === 'NOTICE');
    if (room.billingMode === 'ROOM') {
      return free.length === room.beds.length && room.roomRentPaise != null
        ? [{ room: room.number, bed: null, sharing: room.sharing, rentText: formatINR(room.roomRentPaise), amenities: room.amenities }]
        : [];
    }
    return free.map((b) => ({
      room: room.number,
      bed: b.label,
      sharing: room.sharing,
      rentText: formatINR(b.bedRentPaise),
      amenities: room.amenities,
      availableFrom: b.occupancy === 'NOTICE' ? b.stay?.expectedCheckoutDate ?? null : null,
    }));
  });
  if (lines.length === 0) return null;
  const text = renderTemplate(templateFor('VACANCY_SHARE', language), {
    pg_name: property.name,
    beds: vacantBedLines(lines, language),
    phone: ownerPhone,
    address: [property.address, property.city].filter(Boolean).join(', '),
  });
  return waMeUrl(null, text);
}
