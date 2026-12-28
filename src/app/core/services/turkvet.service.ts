import { Injectable, computed, effect, inject, signal } from '@angular/core';
import { toSignal } from '@angular/core/rxjs-interop';
import { AnimalService } from './animal.service';
import { FarmContextService } from './farm-context.service';
import { AnimalTypeService } from './definitions/animal-type.service';
import { Animal, AnimalType } from '../models/animal.model';
import { TurkvetNotificationItem, TurkvetNotificationType } from '../models/turkvet.model';
import { SubsidyProfile, estimateSubsidy } from './subsidy-2026';
import { addDays, formatDay, toDay, today } from './treatment-schedule';

const PROFILE_KEY = 'odivon_subsidy_profile_2026';
const EMPTY_PROFILE: SubsidyProfile = {
  womanOrYoung: false,
  organization: false,
  diseaseFree: false,
  shepherd: false,
  breederSheep: null,
  breederGoats: null,
};
/** Bu süreden eski doğumlar bildirim listesine alınmaz. */
const BIRTH_WINDOW_DAYS = 180;

export const NOTIFICATION_LABELS: Record<TurkvetNotificationType, string> = {
  dogum: 'Doğum',
  dusum_olum: 'Ölüm',
  sevk_satis: 'Satış / Kesim',
};

/**
 * TÜRKVET'e elle bildirilecek olayların listesi ve kuzu/oğlak desteği tahmini.
 * TÜRKVET'e buradan veri gönderilmez; bildirim yapıldığını kullanıcı işaretler.
 */
@Injectable({ providedIn: 'root' })
export class TurkvetService {
  private animalService = inject(AnimalService);
  private animalTypeService = inject(AnimalTypeService);
  private farmContext = inject(FarmContextService);

  readonly animals = toSignal(this.animalService.list(), { initialValue: [] as Animal[] });
  private readonly animalTypes = toSignal(this.animalTypeService.list(), { initialValue: [] as AnimalType[] });

  readonly notifications = computed<TurkvetNotificationItem[]>(() => {
    const since = addDays(today(), -BIRTH_WINDOW_DAYS);
    const items: TurkvetNotificationItem[] = [];

    for (const a of this.animals() || []) {
      if (!a.id) continue;
      const push = (type: TurkvetNotificationType, eventDate: string | null, note: string) =>
        items.push({
          id: `${type}-${a.id}`,
          animalId: a.id!,
          nationalTagNo: a.nationalTagNo?.trim() || undefined,
          farmTagNo: a.farmTagNo,
          notificationType: type,
          eventDate,
          gender: a.gender === 'disi' ? 'disi' : 'erkek',
          breed: a.breed,
          note,
          reportedAt: a.turkvetReports?.[type],
        });

      const birth = toDay(a.birthDate);
      if (birth && birth >= since && a.status === 'aktif' && a.acquisitionMethod !== 'satin_alma') {
        push('dogum', birth, 'Yeni doğan küpeleme ve kayıt');
      }
      if (a.status === 'oldu') push('dusum_olum', toDay(a.deathDate), a.deathReason || 'Ölüm nedeni girilmemiş');
      if (a.status === 'kesildi') push('sevk_satis', toDay(a.slaughterDate), 'Kesim');
      if (a.status === 'satildi') push('sevk_satis', toDay(a.saleDate), a.saleAccountTitle ? `Satış: ${a.saleAccountTitle}` : 'Satış');
    }
    return items.sort((x, y) => (y.eventDate || '').localeCompare(x.eventDate || ''));
  });

  readonly pendingNotifications = computed(() => this.notifications().filter((n) => !n.reportedAt));
  readonly reportedNotifications = computed(() => this.notifications().filter((n) => n.reportedAt));

  readonly profile = signal<SubsidyProfile>(EMPTY_PROFILE);

  constructor() {
    effect(() => this.profile.set(this.readProfile(this.farmContext.activeFarmId())));
  }

  readonly subsidy = computed(() => {
    const typeNames = new Map((this.animalTypes() || []).map((t) => [t.id!, t.name] as const));
    return estimateSubsidy(this.animals() || [], typeNames, this.profile(), today());
  });

  updateProfile(change: Partial<SubsidyProfile>): void {
    this.profile.update((p) => ({ ...p, ...change }));
    try {
      localStorage.setItem(this.profileKey(this.farmContext.activeFarmId()), JSON.stringify(this.profile()));
    } catch {
      /* tarayıcı depolaması kapalı olabilir */
    }
  }

  async setReported(item: TurkvetNotificationItem, reported: boolean): Promise<void> {
    const animal = this.animals().find((a) => a.id === item.animalId);
    const reports = { ...(animal?.turkvetReports || {}) };
    if (reported) reports[item.notificationType] = today();
    else delete reports[item.notificationType];
    await this.animalService.update(item.animalId, { turkvetReports: reports });
  }

  /** Bekleyen bildirimleri Excel'de açılabilen listeye döker. */
  exportCsv(): void {
    const cell = (v: string) => `"${(/^[=+\-@]/.test(v) ? `'${v}` : v).replace(/"/g, '""')}"`;
    const rows = this.pendingNotifications().map((n) =>
      [
        NOTIFICATION_LABELS[n.notificationType],
        n.nationalTagNo || '',
        n.farmTagNo || '',
        n.eventDate ? formatDay(n.eventDate) : '',
        n.gender === 'disi' ? 'Dişi' : 'Erkek',
        n.breed || '',
        n.note,
      ]
        .map(cell)
        .join(';'),
    );
    const header = 'Bildirim;Ulusal Küpe No;Çiftlik Küpe No;Olay Tarihi;Cinsiyet;Irk;Açıklama';
    const blob = new Blob(['\uFEFF' + [header, ...rows].join('\r\n')], { type: 'text/csv;charset=utf-8;' });
    const url = URL.createObjectURL(blob);
    const link = document.createElement('a');
    link.href = url;
    link.download = `turkvet-bildirim-listesi-${today()}.csv`;
    link.click();
    URL.revokeObjectURL(url);
  }

  private profileKey(farmId: string | null): string {
    return `${PROFILE_KEY}:${farmId || ''}`;
  }

  private readProfile(farmId: string | null): SubsidyProfile {
    try {
      return { ...EMPTY_PROFILE, ...JSON.parse(localStorage.getItem(this.profileKey(farmId)) || '{}') };
    } catch {
      return { ...EMPTY_PROFILE };
    }
  }
}
