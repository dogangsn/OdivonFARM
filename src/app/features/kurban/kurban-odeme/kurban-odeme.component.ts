import { Component, inject, signal, computed, OnInit } from '@angular/core';
import { CommonModule, registerLocaleData } from '@angular/common';
import localeTr from '@angular/common/locales/tr';
import { ActivatedRoute, RouterModule } from '@angular/router';
import { MatIconModule } from '@angular/material/icon';
import { ApiService } from '../../../core/http/api.service';

registerLocaleData(localeTr);

/** Main API `GET /farm/public/kurban/:farmId/:kurbanId/:shareId` yanıtı */
export interface PublicKurbanShare {
  farm: { name: string; phone: string; iban: string; ibanHolder: string; bankName: string };
  kurban: {
    tagNo: string;
    category: string;
    shareCount: number;
    estimatedMeatPerShareKg: number | null;
    slaughterDay: number | null;
    slaughterTime: string;
    slaughterOrder: number | null;
  };
  share: {
    id: string;
    hissedarName: string;
    sharePrice: number;
    depositPaid: number;
    remainingPayment: number;
    isPaid: boolean;
    paymentStatus: string;
  };
}

/**
 * Hissedarın girişsiz açtığı ödeme sayfası: hisse özeti ve çiftliğin havale bilgileri.
 * Ödeme havale/EFT ile yapılır; çiftçi ödemeyi panelden onaylar.
 */
@Component({
  selector: 'app-kurban-odeme',
  standalone: true,
  imports: [CommonModule, RouterModule, MatIconModule],
  templateUrl: './kurban-odeme.component.html',
  styleUrls: ['./kurban-odeme.component.scss'],
})
export class KurbanOdemeComponent implements OnInit {
  private route = inject(ActivatedRoute);
  private api = inject(ApiService);

  readonly isLoading = signal(true);
  readonly error = signal<string | null>(null);
  readonly data = signal<PublicKurbanShare | null>(null);
  readonly copied = signal<'iban' | 'note' | null>(null);

  /** Havale açıklaması: çiftçinin ödemeyi eşleştirebilmesi için */
  readonly transferNote = computed(() => {
    const d = this.data();
    if (!d) return '';
    return `Kurban ${d.kurban.tagNo} - Hisse ${d.share.id} - ${d.share.hissedarName}`.trim();
  });

  readonly formattedIban = computed(() => (this.data()?.farm.iban || '').replace(/(.{4})/g, '$1 ').trim());

  readonly phoneHref = computed(() => {
    const digits = (this.data()?.farm.phone || '').replace(/[^\d+]/g, '');
    return digits ? `tel:${digits}` : '';
  });

  ngOnInit() {
    const params = this.route.snapshot.queryParamMap;
    const farmId = params.get('farmId') || params.get('f');
    const kurbanId = params.get('kurbanId') || params.get('k');
    const hisseId = params.get('hisseId') || params.get('h');

    if (!farmId || !kurbanId || !hisseId) {
      this.error.set(
        'Bu ödeme bağlantısı eksik veya eski. Lütfen çiftlikten güncel ödeme bağlantısını isteyin.'
      );
      this.isLoading.set(false);
      return;
    }
    this.load(farmId, kurbanId, hisseId);
  }

  private async load(farmId: string, kurbanId: string, hisseId: string) {
    try {
      const path = [farmId, kurbanId, hisseId].map((p) => encodeURIComponent(p)).join('/');
      this.data.set(await this.api.get<PublicKurbanShare>(`/farm/public/kurban/${path}`));
    } catch (err: any) {
      this.error.set(err?.message || 'Hisse bilgileri yüklenemedi. Lütfen daha sonra tekrar deneyin.');
    } finally {
      this.isLoading.set(false);
    }
  }

  async copy(kind: 'iban' | 'note') {
    const text = kind === 'iban' ? this.data()?.farm.iban || '' : this.transferNote();
    if (!text) return;
    try {
      await navigator.clipboard.writeText(text);
      this.copied.set(kind);
      setTimeout(() => this.copied.set(null), 2000);
    } catch {
      // panoya erişim yoksa kullanıcı metni elle seçebilir
    }
  }
}
