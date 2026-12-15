import type { ClientRecord } from '../types/studio';

function normalizeName(value: string) {
  return value.normalize('NFD').replace(/[\u0300-\u036f]/g, '').toLowerCase().trim();
}

// Normalize the query once per filter. A name with no digits must never
// match a phone by testing whether it contains the empty string.
export function bookingClientFilter(query: string) {
  const name = normalizeName(query);
  const digits = query.replace(/\D/g, '');
  return (client: Pick<ClientRecord, 'name' | 'phone'>) =>
    !name || normalizeName(client.name).includes(name) ||
    (digits.length > 0 && (client.phone || '').replace(/\D/g, '').includes(digits));
}

export function selectedBookingClient<T extends { id: string }>(visible: T[], selectedId: string): T | null {
  return visible.find(client => client.id === selectedId) ?? visible[0] ?? null;
}
