import { Treatment } from '../models/health.model';

/** Aşı takvimi ve ilaç arınma süresi hesapları (yan etkisiz). Günler yerel saatle YYYY-MM-DD tutulur. */

export type WithdrawalProduct = 'meat' | 'milk';

export interface ActiveWithdrawal {
  treatment: Treatment;
  product: WithdrawalProduct;
  /** Ürünün yeniden kullanılabileceği ilk gün (YYYY-MM-DD) */
  clearDate: string;
}

export interface DueDose {
  treatment: Treatment;
  dueDate: string;
  /** Negatif: gecikti, 0: bugün */
  daysLeft: number;
}

/** Tarihi yerel güne çevirir; API ISO metni, eski kayıtlar Firestore Timestamp taşıyabilir. */
export function toDay(value: unknown): string | null {
  if (!value) return null;
  if (typeof value === 'string' && /^\d{4}-\d{2}-\d{2}$/.test(value)) return value;
  const raw = value as { toDate?: () => Date; seconds?: number };
  const date =
    typeof raw.toDate === 'function'
      ? raw.toDate()
      : typeof raw.seconds === 'number'
        ? new Date(raw.seconds * 1000)
        : new Date(value as string | Date);
  if (isNaN(date.getTime())) return null;
  const pad = (n: number) => String(n).padStart(2, '0');
  return `${date.getFullYear()}-${pad(date.getMonth() + 1)}-${pad(date.getDate())}`;
}

export function today(): string {
  return toDay(new Date())!;
}

const utc = (day: string) => Date.parse(`${day}T00:00:00Z`);

export function addDays(day: string, days: number): string {
  return new Date(utc(day) + days * 86_400_000).toISOString().substring(0, 10);
}

export function daysBetween(from: string, to: string): number {
  return Math.round((utc(to) - utc(from)) / 86_400_000);
}

export function formatDay(day: string): string {
  return day.split('-').reverse().join('.');
}

/** `onDay` gününde et veya süt için süren arınmanın en geç biteni; yoksa null. */
export function activeWithdrawal(
  treatments: Treatment[],
  animalId: string,
  product: WithdrawalProduct,
  onDay: string = today(),
): ActiveWithdrawal | null {
  let latest: ActiveWithdrawal | null = null;
  for (const treatment of treatments) {
    if (treatment.animalId !== animalId) continue;
    const days = Number(product === 'meat' ? treatment.meatWithdrawalDays : treatment.milkWithdrawalDays);
    const given = toDay(treatment.date);
    if (!given || !(days > 0) || given > onDay) continue;
    const clearDate = addDays(given, days);
    if (clearDate > onDay && (!latest || clearDate > latest.clearDate)) {
      latest = { treatment, product, clearDate };
    }
  }
  return latest;
}

/** Süren arınmaların okunur özeti; yoksa boş metin. */
export function withdrawalText(treatments: Treatment[], animalId: string, onDay: string = today()): string {
  const meat = activeWithdrawal(treatments, animalId, 'meat', onDay);
  const milk = activeWithdrawal(treatments, animalId, 'milk', onDay);
  return [meat && `Et temiz: ${formatDay(meat.clearDate)}`, milk && `Süt temiz: ${formatDay(milk.clearDate)}`]
    .filter(Boolean)
    .join(', ');
}

/** Uygulanmayı bekleyen sonraki dozlar, en geciken önce. */
export function dueDoses(treatments: Treatment[], activeAnimalIds: Set<string>, onDay: string = today()): DueDose[] {
  return treatments
    .filter((t) => t.nextDueDate && !t.nextDoseTreatmentId && activeAnimalIds.has(t.animalId))
    .map((treatment) => {
      const dueDate = toDay(treatment.nextDueDate)!;
      return { treatment, dueDate, daysLeft: daysBetween(onDay, dueDate) };
    })
    .sort((a, b) => a.daysLeft - b.daysLeft);
}

export function dueLabel(daysLeft: number): string {
  if (daysLeft < 0) return `${-daysLeft} gün gecikti`;
  if (daysLeft === 0) return 'Bugün';
  if (daysLeft === 1) return 'Yarın';
  return `${daysLeft} gün sonra`;
}
