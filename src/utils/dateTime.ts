export const APP_TIMEZONE = 'Asia/Karachi';

export function getLocalDateKey(input?: string | Date | number): string {
  const d = input !== undefined ? new Date(input) : new Date();
  if (Number.isNaN(d.getTime())) return '';
  return d.toLocaleDateString('en-CA', { timeZone: APP_TIMEZONE });
}

export function formatDatePK(input?: string | Date | number): string {
  const d = input !== undefined ? new Date(input) : new Date();
  if (Number.isNaN(d.getTime())) return '';
  return d.toLocaleDateString('en-GB', {
    timeZone: APP_TIMEZONE,
    day: '2-digit',
    month: 'short',
    year: 'numeric',
  });
}

export function formatTimePK(input?: string | Date | number): string {
  const d = input !== undefined ? new Date(input) : new Date();
  if (Number.isNaN(d.getTime())) return '';
  return d.toLocaleTimeString('en-US', {
    timeZone: APP_TIMEZONE,
    hour: '2-digit',
    minute: '2-digit',
    hour12: true,
  });
}
