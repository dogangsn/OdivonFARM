import { Component, computed, inject, signal } from '@angular/core';
import { CommonModule } from '@angular/common';
import { FormsModule } from '@angular/forms';
import { MatIconModule } from '@angular/material/icon';
import { NOTIFICATION_LABELS, TurkvetService } from '../../core/services/turkvet.service';
import { AlertService } from '../../core/services/alert.service';
import { TurkvetNotificationItem } from '../../core/models/turkvet.model';
import { OffspringStatus, SUBSIDY_2026 } from '../../core/services/subsidy-2026';

@Component({
  selector: 'app-turkvet',
  standalone: true,
  imports: [CommonModule, FormsModule, MatIconModule],
  templateUrl: './turkvet.component.html',
})
export class TurkvetComponent {
  readonly turkvet = inject(TurkvetService);
  private alert = inject(AlertService);

  readonly cfg = SUBSIDY_2026;
  readonly labels = NOTIFICATION_LABELS;
  readonly activeTab = signal<'notifications' | 'subsidies'>('notifications');
  readonly showReported = signal(false);
  readonly savingId = signal<string | null>(null);

  readonly rows = computed(() =>
    this.showReported() ? this.turkvet.reportedNotifications() : this.turkvet.pendingNotifications(),
  );

  readonly statusLabels: Record<OffspringStatus, string> = {
    uygun: 'Uygun',
    bekliyor: 'Bekliyor',
    eksik: 'Eksik bilgi',
    uygun_degil: 'Uygun değil',
  };

  format(value: number): string {
    return value.toLocaleString('tr-TR');
  }

  countOf(status: OffspringStatus): number {
    return this.turkvet.subsidy().offspring.filter((o) => o.status === status).length;
  }

  setBreeders(field: 'breederSheep' | 'breederGoats', value: number | null) {
    this.turkvet.updateProfile({ [field]: value === null || value < 0 ? null : Math.floor(value) });
  }

  setOption(key: 'womanOrYoung' | 'organization' | 'diseaseFree' | 'shepherd', value: boolean) {
    this.turkvet.updateProfile({ [key]: value });
  }

  async setReported(item: TurkvetNotificationItem, reported: boolean) {
    this.savingId.set(item.id);
    try {
      await this.turkvet.setReported(item, reported);
      this.alert.toastSuccess(reported ? 'Bildirildi olarak işaretlendi' : 'Bekleyenlere geri alındı');
    } catch (err: any) {
      this.alert.error('Kaydedilemedi', err?.message);
    } finally {
      this.savingId.set(null);
    }
  }
}
