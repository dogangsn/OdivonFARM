import { Component, computed, inject, signal, HostListener } from '@angular/core';
import { CommonModule } from '@angular/common';
import { FormsModule } from '@angular/forms';
import { MatIconModule } from '@angular/material/icon';
import { MatButtonModule } from '@angular/material/button';
import { MatTooltipModule } from '@angular/material/tooltip';
import { toSignal } from '@angular/core/rxjs-interop';
import { TreatmentService } from '../../core/services/treatment.service';
import { AnimalService } from '../../core/services/animal.service';
import { TreatmentTypeService } from '../../core/services/definitions/treatment-type.service';
import { DiseaseService } from '../../core/services/definitions/disease.service';
import { Treatment, TreatmentType, Disease } from '../../core/models/health.model';
import { Animal } from '../../core/models/animal.model';
import { AlertService } from '../../core/services/alert.service';

import { VetAssistantModalComponent } from './components/vet-assistant-modal/vet-assistant-modal.component';
import { AccountingTransactionService } from '../../core/services/accounting-transaction.service';
import {
  ActiveWithdrawal,
  DueDose,
  activeWithdrawal,
  addDays,
  dueDoses,
  dueLabel,
  formatDay,
  toDay,
  today,
} from '../../core/services/treatment-schedule';

interface TreatmentForm {
  animalId: string;
  treatmentTypeId: string;
  diseaseId?: string;
  date: string;
  dosage?: string;
  performedBy?: string;
  cost?: number;
  addToAccounting: boolean;
  note?: string;
  meatWithdrawalDays: number | null;
  milkWithdrawalDays: number | null;
  repeatIntervalDays: number | null;
  nextDueDate: string;
}

@Component({
  selector: 'app-treatments',
  standalone: true,
  imports: [
    CommonModule,
    FormsModule,
    MatIconModule,
    MatButtonModule,
    MatTooltipModule,
    VetAssistantModalComponent,
  ],
  templateUrl: './treatments.component.html',
  styleUrls: ['./treatments.component.scss'],
})
export class TreatmentsComponent {
  private treatmentService = inject(TreatmentService);
  private animalService = inject(AnimalService);
  private treatmentTypeService = inject(TreatmentTypeService);
  private diseaseService = inject(DiseaseService);
  private alertService = inject(AlertService);
  private accountingService = inject(AccountingTransactionService);

  // Raw data streams
  readonly treatments = toSignal(this.treatmentService.list(), { initialValue: [] as Treatment[] });
  readonly animals = toSignal(this.animalService.list(), { initialValue: [] as Animal[] });
  readonly treatmentTypes = toSignal(this.treatmentTypeService.list(), { initialValue: [] as TreatmentType[] });
  readonly diseases = toSignal(this.diseaseService.list(), { initialValue: [] as Disease[] });

  // AI Vet Assistant
  readonly isVetAssistantOpen = signal(false);

  openVetAssistant() {
    this.isVetAssistantOpen.set(true);
  }

  closeVetAssistant() {
    this.isVetAssistantOpen.set(false);
  }

  onTriageStartTreatment(event: { animalId?: string; scenario: any; note: string }) {
    this.closeVetAssistant();
    this.isEditing.set(false);
    this.editingId.set(null);
    this.errorMessage.set(null);

    let matchedDiseaseId = '';
    if (event.scenario?.name) {
      const match = this.diseases().find(
        (d) =>
          d.name.toLowerCase().includes(event.scenario.id) ||
          event.scenario.name.toLowerCase().includes(d.name.toLowerCase())
      );
      if (match) matchedDiseaseId = match.id!;
    }

    this.completing.set(null);
    this.form.set(
      this.emptyForm({
        animalId: event.animalId || this.animals()[0]?.id || '',
        treatmentTypeId: this.treatmentTypes()[0]?.id || '',
        diseaseId: matchedDiseaseId,
        performedBy: 'Veteriner Kliniği / Acil Triyaj',
        note: event.note,
      }),
    );

    this.showDrawer.set(true);
  }

  // UI State
  readonly searchTerm = signal('');
  readonly typeFilter = signal<string>('');
  readonly animalFilter = signal<string>('');
  readonly diseaseFilter = signal<string>('');
  readonly showDrawer = signal(false);
  readonly isEditing = signal(false);
  readonly editingId = signal<string | null>(null);
  readonly isSaving = signal(false);
  readonly errorMessage = signal<string | null>(null);

  // Form Model
  readonly form = signal<TreatmentForm>(this.emptyForm());

  private emptyForm(change: Partial<TreatmentForm> = {}): TreatmentForm {
    return {
      animalId: '',
      treatmentTypeId: '',
      diseaseId: '',
      date: today(),
      dosage: '',
      performedBy: '',
      cost: undefined,
      addToAccounting: true,
      note: '',
      meatWithdrawalDays: null,
      milkWithdrawalDays: null,
      repeatIntervalDays: null,
      nextDueDate: '',
      ...change,
    };
  }

  // Aşı takvimi ve arınma
  readonly view = signal<'records' | 'calendar'>('records');
  /** Takvimden "Uygulandı" ile açılan formun dayandığı önceki doz */
  readonly completing = signal<Treatment | null>(null);
  readonly dueLabel = dueLabel;
  readonly formatDay = formatDay;

  readonly dueDoses = computed(() => {
    const active = new Set(this.animals().filter((a) => a.status === 'aktif').map((a) => a.id!));
    return dueDoses(this.treatments() || [], active);
  });
  readonly overdueCount = computed(() => this.dueDoses().filter((d) => d.daysLeft < 0).length);

  readonly activeWithdrawals = computed(() => {
    const list = this.treatments() || [];
    const treated = new Set(list.filter((t) => t.meatWithdrawalDays || t.milkWithdrawalDays).map((t) => t.animalId));
    return this.animals()
      .filter((a) => a.status === 'aktif' && treated.has(a.id!))
      .map((animal) => ({
        animal,
        meat: activeWithdrawal(list, animal.id!, 'meat'),
        milk: activeWithdrawal(list, animal.id!, 'milk'),
      }))
      .filter((x) => x.meat || x.milk);
  });

  clearLabel(w: ActiveWithdrawal | null): string {
    return w ? formatDay(w.clearDate) : '—';
  }

  // Map helpers
  readonly animalMap = computed(() => {
    const map = new Map<string, Animal>();
    for (const a of this.animals()) {
      if (a.id) map.set(a.id, a);
    }
    return map;
  });

  readonly treatmentTypeMap = computed(() => {
    const map = new Map<string, string>();
    for (const t of this.treatmentTypes()) {
      if (t.id) map.set(t.id, t.name);
    }
    return map;
  });

  readonly diseaseMap = computed(() => {
    const map = new Map<string, string>();
    for (const d of this.diseases()) {
      if (d.id) map.set(d.id, d.name);
    }
    return map;
  });

  // Filtered List
  readonly filteredTreatments = computed(() => {
    let list = this.treatments() || [];
    const query = (this.searchTerm() || '').trim().toLowerCase();
    const typeF = this.typeFilter();
    const animalF = this.animalFilter();
    const diseaseF = this.diseaseFilter();

    if (typeF) {
      list = list.filter((t) => t && t.treatmentTypeId === typeF);
    }
    if (animalF) {
      list = list.filter((t) => t && t.animalId === animalF);
    }
    if (diseaseF) {
      list = list.filter((t) => t && t.diseaseId === diseaseF);
    }

    if (query) {
      list = list.filter((t) => {
        if (!t) return false;
        const animal = this.animalMap().get(t.animalId);
        const typeName = this.treatmentTypeMap().get(t.treatmentTypeId) || '';
        const diseaseName = t.diseaseId ? this.diseaseMap().get(t.diseaseId) || '' : '';
        const performed = t.performedBy || '';
        const note = t.note || '';

        return (
          (animal?.farmTagNo && animal.farmTagNo.toLowerCase().includes(query)) ||
          (animal?.name && animal.name.toLowerCase().includes(query)) ||
          typeName.toLowerCase().includes(query) ||
          diseaseName.toLowerCase().includes(query) ||
          performed.toLowerCase().includes(query) ||
          note.toLowerCase().includes(query)
        );
      });
    }

    // Sort descending by date
    return [...(list || [])].sort((a, b) => {
      const dateA = a && a.date ? (typeof a.date === 'string' ? new Date(a.date).getTime() : a.date.seconds ? a.date.seconds * 1000 : 0) : 0;
      const dateB = b && b.date ? (typeof b.date === 'string' ? new Date(b.date).getTime() : b.date.seconds ? b.date.seconds * 1000 : 0) : 0;
      return dateB - dateA;
    });
  });

  // Statistics
  readonly totalTreatments = computed(() => (this.treatments() || []).length);

  readonly totalCost = computed(() => {
    return (this.treatments() || []).reduce((sum, t) => sum + (Number(t?.cost) || 0), 0);
  });

  readonly vaccineCount = computed(() => {
    return (this.treatments() || []).filter((t) => {
      if (!t) return false;
      const name = (this.treatmentTypeMap().get(t.treatmentTypeId) || '').toLowerCase();
      return name.includes('aşı') || name.includes('asi') || name.includes('vaccin');
    }).length;
  });

  readonly antibioticCount = computed(() => {
    return (this.treatments() || []).filter((t) => {
      if (!t) return false;
      const name = (this.treatmentTypeMap().get(t.treatmentTypeId) || '').toLowerCase();
      return name.includes('antibiyotik') || name.includes('tedavi');
    }).length;
  });

  // Helpers
  getAnimalTag(animalId: string): string {
    const animal = this.animalMap().get(animalId);
    return animal ? animal.farmTagNo : animalId;
  }

  getAnimalName(animalId: string): string | undefined {
    return this.animalMap().get(animalId)?.name;
  }

  getTreatmentTypeName(typeId: string): string {
    return this.treatmentTypeMap().get(typeId) || 'Belirtilmemiş';
  }

  getDiseaseName(diseaseId?: string): string {
    if (!diseaseId) return '—';
    return this.diseaseMap().get(diseaseId) || '—';
  }

  formatDate(d: any): string {
    if (!d) return '—';
    if (typeof d === 'string') return d.substring(0, 10);
    if (d.seconds) {
      return new Date(d.seconds * 1000).toISOString().substring(0, 10);
    }
    if (d instanceof Date) {
      return d.toISOString().substring(0, 10);
    }
    return String(d);
  }

  // Actions
  isDirty = signal(false);
  private initialSnapshot = '';

  markDirty() {
    this.isDirty.set(true);
  }

  @HostListener('document:keydown.escape')
  onEscapeKey() {
    if (this.showDrawer()) {
      this.requestCloseDrawer();
    }
  }

  openAddDrawer() {
    this.isEditing.set(false);
    this.editingId.set(null);
    this.errorMessage.set(null);
    this.isDirty.set(false);
    this.completing.set(null);
    const initial = this.emptyForm({
      animalId: this.animals()[0]?.id || '',
      treatmentTypeId: this.treatmentTypes()[0]?.id || '',
    });
    this.form.set(initial);
    this.initialSnapshot = JSON.stringify(initial);
    this.showDrawer.set(true);
  }

  openEditDrawer(treatment: Treatment) {
    this.isEditing.set(true);
    this.editingId.set(treatment.id || null);
    this.errorMessage.set(null);
    this.isDirty.set(false);
    this.completing.set(null);
    const initial: TreatmentForm = {
      animalId: treatment.animalId,
      treatmentTypeId: treatment.treatmentTypeId,
      diseaseId: treatment.diseaseId || '',
      date: this.formatDate(treatment.date),
      dosage: treatment.dosage || '',
      performedBy: treatment.performedBy || '',
      cost: treatment.cost,
      addToAccounting: !treatment.isAccountingSynced,
      note: treatment.note || '',
      meatWithdrawalDays: treatment.meatWithdrawalDays ?? null,
      milkWithdrawalDays: treatment.milkWithdrawalDays ?? null,
      repeatIntervalDays: treatment.repeatIntervalDays ?? null,
      nextDueDate: toDay(treatment.nextDueDate) || '',
    };
    this.form.set(initial);
    this.initialSnapshot = JSON.stringify(initial);
    this.showDrawer.set(true);
  }

  /** Takvimdeki doz uygulandı: önceki kaydın bilgileriyle yeni kayıt formu açar. */
  openDoseDrawer(dose: DueDose) {
    const prev = dose.treatment;
    const repeat = prev.repeatIntervalDays ?? null;
    this.isEditing.set(false);
    this.editingId.set(null);
    this.errorMessage.set(null);
    this.isDirty.set(false);
    this.completing.set(prev);
    const initial = this.emptyForm({
      animalId: prev.animalId,
      treatmentTypeId: prev.treatmentTypeId,
      diseaseId: prev.diseaseId || '',
      dosage: prev.dosage || '',
      performedBy: prev.performedBy || '',
      meatWithdrawalDays: prev.meatWithdrawalDays ?? null,
      milkWithdrawalDays: prev.milkWithdrawalDays ?? null,
      repeatIntervalDays: repeat,
      nextDueDate: repeat ? addDays(today(), repeat) : '',
    });
    this.form.set(initial);
    this.initialSnapshot = JSON.stringify(initial);
    this.showDrawer.set(true);
  }

  async removeFromCalendar(dose: DueDose) {
    const confirmed = await this.alertService.confirm(
      'Takvimden Çıkar',
      `${this.getAnimalTag(dose.treatment.animalId)} için planlanan doz takvimden çıkarılacak. Tedavi kaydı silinmez.`,
      'Çıkar',
    );
    if (!confirmed) return;
    try {
      await this.treatmentService.update(dose.treatment.id!, { nextDueDate: null, repeatIntervalDays: null });
    } catch (err: any) {
      this.alertService.error('Hata', err?.message || 'Takvim güncellenemedi.');
    }
  }

  /** Uygulama tarihi veya tekrar aralığı değişince sonraki doz gününü yeniden hesaplar. */
  updateSchedule(field: 'date' | 'repeatIntervalDays', value: any) {
    this.updateFormField(field, value);
    const { date, repeatIntervalDays } = this.form();
    if (date && Number(repeatIntervalDays) > 0) {
      this.updateFormField('nextDueDate', addDays(date, Math.floor(Number(repeatIntervalDays))));
    }
  }

  hasUnsavedChanges(): boolean {
    if (!this.showDrawer()) return false;
    if (this.isDirty()) return true;
    if (this.initialSnapshot && JSON.stringify(this.form()) !== this.initialSnapshot) {
      return true;
    }
    const f = this.form();
    return !this.isEditing() && (!!f.diseaseId || !!f.dosage?.trim() || !!f.performedBy?.trim() || f.cost != null || !!f.note?.trim());
  }

  async requestCloseDrawer() {
    if (this.hasUnsavedChanges()) {
      const confirmed = await this.alertService.confirm(
        'Kaydetmeden Çıkış',
        'Girdiğiniz bilgiler henüz kaydedilmedi. Çıkmak istediğinizden emin misiniz?',
        'Evet, Çık',
        'Vazgeç'
      );
      if (!confirmed) return;
    }
    this.closeDrawer();
  }

  closeDrawer() {
    this.showDrawer.set(false);
    this.isDirty.set(false);
    this.errorMessage.set(null);
  }

  updateFormField<K extends keyof ReturnType<typeof this.form>>(field: K, value: any) {
    this.isDirty.set(true);
    this.form.update((prev) => ({ ...prev, [field]: value }));
  }

  async saveTreatment() {
    const f = this.form();
    if (!f.animalId) {
      this.errorMessage.set('Lütfen bir hayvan seçiniz.');
      return;
    }
    if (!f.treatmentTypeId) {
      this.errorMessage.set('Lütfen bir tedavi / aşı türü seçiniz.');
      return;
    }

    if (!f.date) {
      this.errorMessage.set('Lütfen uygulama tarihini giriniz.');
      return;
    }
    const dayFields = [f.meatWithdrawalDays, f.milkWithdrawalDays, f.repeatIntervalDays];
    if (dayFields.some((d) => d !== null && (!Number.isInteger(Number(d)) || Number(d) < 0))) {
      this.errorMessage.set('Arınma ve tekrar süreleri tam gün sayısı olmalıdır.');
      return;
    }
    if (f.nextDueDate && f.nextDueDate <= f.date) {
      this.errorMessage.set('Sonraki doz tarihi, uygulama tarihinden sonra olmalıdır.');
      return;
    }

    this.isSaving.set(true);
    this.errorMessage.set(null);

    try {
      const payload: Partial<Treatment> = {
        meatWithdrawalDays: f.meatWithdrawalDays,
        milkWithdrawalDays: f.milkWithdrawalDays,
        repeatIntervalDays: f.repeatIntervalDays || null,
        nextDueDate: f.nextDueDate || null,
        animalId: f.animalId,
        treatmentTypeId: f.treatmentTypeId,
        diseaseId: f.diseaseId || undefined,
        date: f.date,
        dosage: f.dosage || undefined,
        performedBy: f.performedBy || undefined,
        cost: f.cost ? Number(f.cost) : undefined,
        note: f.note || undefined,
      };

      // Muhasebe gider kaydı entegrasyonu
      if (payload.cost && payload.cost > 0 && f.addToAccounting) {
        try {
          const animal = this.animalMap().get(f.animalId);
          const typeName = this.treatmentTypeMap().get(f.treatmentTypeId) || 'Tedavi/Aşı';
          const txId = await this.accountingService.create({
            accountingItemId: 'veteriner-tedavi-gideri',
            amount: payload.cost,
            date: new Date(f.date),
            description: `Tedavi Gideri: ${animal?.farmTagNo || ''} (${typeName}) - ${f.performedBy || 'Veteriner'}`,
            type: 'gider',
          } as any);
          payload.isAccountingSynced = true;
          payload.accountingTransactionId = txId;
        } catch (accErr) {
          console.warn('[Tedavi] Muhasebe gideri oluşturulamadı:', accErr);
        }
      }

      if (this.isEditing() && this.editingId()) {
        // Sonraki doz günü değiştiyse yeni tarih yeniden takvime girer
        const before = this.treatments().find((t) => t.id === this.editingId());
        if (toDay(before?.nextDueDate) !== payload.nextDueDate) payload.nextDoseTreatmentId = null;
        await this.treatmentService.update(this.editingId()!, payload);
      } else {
        const newId = await this.treatmentService.create(payload as any);
        const previous = this.completing();
        if (previous?.id) {
          try {
            await this.treatmentService.update(previous.id, { nextDoseTreatmentId: newId });
          } catch {
            this.closeDrawer();
            this.alertService.warning(
              'Takvim güncellenemedi',
              'Yeni doz kaydedildi, ancak önceki doz takvimde bekliyor görünüyor. Tekrar "Uygulandı" demeyin; "Takvimden çıkar" ile kapatın.',
            );
            return;
          }
        }
      }

      this.closeDrawer();
      this.alertService.toastSuccess('Tedavi kaydı başarıyla kaydedildi');
    } catch (err: any) {
      this.errorMessage.set(err.message || 'Kayıt sırasında bir hata oluştu.');
    } finally {
      this.isSaving.set(false);
    }
  }

  async syncToAccounting(t: Treatment) {
    if (!t.cost || t.cost <= 0) {
      this.alertService.error('Hata', 'Bu tedavide kaydedilmiş bir maliyet bulunmuyor.');
      return;
    }
    if (t.isAccountingSynced) {
      this.alertService.toastSuccess('Bu tedavi maliyeti zaten muhasebeye aktarılmış.');
      return;
    }

    try {
      const animal = this.animalMap().get(t.animalId);
      const typeName = this.treatmentTypeMap().get(t.treatmentTypeId) || 'Tedavi/Aşı';
      const txId = await this.accountingService.create({
        accountingItemId: 'veteriner-tedavi-gideri',
        amount: Number(t.cost),
        date: t.date ? new Date(this.formatDate(t.date)) : new Date(),
        description: `Tedavi Gideri: ${animal?.farmTagNo || ''} (${typeName}) - ${t.performedBy || 'Veteriner'}`,
        type: 'gider',
      } as any);

      await this.treatmentService.update(t.id!, {
        isAccountingSynced: true,
        accountingTransactionId: txId,
      });

      this.alertService.toastSuccess('Tedavi maliyeti Muhasebe Giderlerine başarıyla işlendi!');
    } catch (err: any) {
      this.alertService.error('Hata', 'Muhasebeye aktarılırken bir sorun oluştu.');
    }
  }

  async deleteTreatment(id: string) {
    const confirmed = await this.alertService.confirmDelete(
      'Tedavi / Aşı Kaydını Sil',
      'Bu tedavi veya aşı kaydını silmek istediğinize emin misiniz?'
    );
    if (!confirmed) return;
    try {
      await this.treatmentService.softDelete(id);
      // Silinen kayıt planlı bir dozun uygulamasıysa o doz yeniden takvime döner
      const previous = this.treatments().find((t) => t.nextDoseTreatmentId === id);
      if (previous?.id) await this.treatmentService.update(previous.id, { nextDoseTreatmentId: null });
      this.alertService.toastSuccess('Tedavi kaydı başarıyla silindi');
    } catch (err: any) {
      this.alertService.error('Silme Başarısız', err.message);
    }
  }
}
