const dateTime = new Intl.DateTimeFormat('es-CO', { dateStyle: 'medium', timeStyle: 'short' });
const time = new Intl.DateTimeFormat('es-CO', { timeStyle: 'medium' });
const integer = new Intl.NumberFormat('es-CO', { maximumFractionDigits: 0 });
const percent = new Intl.NumberFormat('es-CO', { style: 'percent', maximumFractionDigits: 1 });

export const formatDateTime = (iso: string) => dateTime.format(new Date(iso));
export const formatTime = (iso: string) => time.format(new Date(iso));
export const formatInteger = (n: number) => integer.format(n);
export const formatPercent = (ratio: number) => percent.format(ratio);
