import { describe, expect, it } from 'vitest';
import {
  formatKg,
  kgToGrams,
  laundryIsLate,
  laundryLineAmount,
  laundryOrderSchema,
  laundryQuotaLeft,
  laundryReadyText,
  laundrySlipText,
  priceLaundryOrder,
} from '../src';

const wash = { serviceId: 'a', name: 'Wash & fold', unit: 'KG' as const, ratePaise: 6000 };
const iron = { serviceId: 'b', name: 'Iron', unit: 'PIECE' as const, ratePaise: 1000 };

describe('LD-2 order pricing', () => {
  it('charges kg to the rupee and pieces by count', () => {
    expect(laundryLineAmount('KG', 6000, 2500)).toBe(15000);
    expect(laundryLineAmount('KG', 6500, 1300)).toBe(8500); // ₹84.5 → ₹85
    expect(laundryLineAmount('PIECE', 1000, 7)).toBe(7000);
  });

  it('takes kg from the plan quota first, never pieces', () => {
    const r = priceLaundryOrder([{ ...wash, qty: 3000 }, { ...iron, qty: 5 }], 2000);
    expect(r.coveredGrams).toBe(2000);
    expect(r.lines[0]).toMatchObject({ coveredQty: 2000, amountPaise: 6000 });
    expect(r.lines[1]).toMatchObject({ coveredQty: 0, amountPaise: 5000 });
    expect(r.totalPaise).toBe(11000);
  });

  it('a fully covered order costs nothing; no plan pays everything', () => {
    expect(priceLaundryOrder([{ ...wash, qty: 1500 }], 12000).totalPaise).toBe(0);
    expect(priceLaundryOrder([{ ...wash, qty: 1500 }], 0).totalPaise).toBe(9000);
    expect(laundryQuotaLeft(12000, 13000)).toBe(0);
  });

  it('rejects the same service twice', () => {
    const base = { customerId: '00000000-0000-4000-8000-000000000001', readyBy: '2026-12-13' };
    const id = '00000000-0000-4000-8000-000000000002';
    expect(laundryOrderSchema.safeParse({ ...base, items: [{ serviceId: id, qty: 1 }, { serviceId: id, qty: 2 }] }).success).toBe(false);
    expect(laundryOrderSchema.safeParse({ ...base, items: [{ serviceId: id, qty: 1 }] }).success).toBe(true);
  });
});

describe('LD helpers', () => {
  it('reads kg typed by the owner', () => {
    expect(kgToGrams('2.5')).toBe(2500);
    expect(kgToGrams('3')).toBe(3000);
    expect(kgToGrams('1,25')).toBe(1300);
    expect(kgToGrams('')).toBeNull();
    expect(kgToGrams('abc')).toBeNull();
    expect(kgToGrams('0')).toBeNull();
    expect(formatKg(2500)).toBe('2.5 kg');
    expect(formatKg(12000)).toBe('12 kg');
    expect(formatKg(800)).toBe('800 g');
  });

  it('is late only while not ready after the promised day', () => {
    expect(laundryIsLate({ status: 'RECEIVED', readyBy: '2026-12-10' }, '2026-12-11')).toBe(true);
    expect(laundryIsLate({ status: 'RECEIVED', readyBy: '2026-12-11' }, '2026-12-11')).toBe(false);
    expect(laundryIsLate({ status: 'READY', readyBy: '2026-12-01' }, '2026-12-11')).toBe(false);
  });

  it('writes the slip and ready messages', () => {
    const slip = laundrySlipText({ business: 'Saaf Kapde', name: 'Aman', orderNo: '#12', pieces: 14, grams: 3500, totalPaise: 9000, coveredGrams: 2000, readyBy: '13 Dec' });
    expect(slip).toBe('Hi Aman, Saaf Kapde received your order #12 (14 clothes, 3.5 kg). Ready by 13 Dec. Amount: ₹90 (2 kg on your plan).');
    expect(laundryReadyText({ business: 'Saaf Kapde', name: 'Aman', orderNo: '#12', pieces: 14, duePaise: 9000, upiId: 'saaf@upi' })).toBe(
      'Hi Aman, Saaf Kapde: your order #12 (14 clothes) is ready. Due: ₹90. UPI: saaf@upi. Thank you!',
    );
    expect(laundryReadyText({ business: 'S', name: 'A', orderNo: '#1', pieces: 0, duePaise: 0 }, 'hi')).toBe('नमस्ते A, S: आपका ऑर्डर #1 तैयार है। धन्यवाद!');
  });
});
