import { Injectable, inject } from '@angular/core';
import { Animal } from '../models/animal.model';
import { AlertService } from './alert.service';
import { TreatmentService } from './treatment.service';
import { WithdrawalProduct, activeWithdrawal, formatDay } from './treatment-schedule';

/** Satış, kesim ve süt kaydından önce ilaç arınma süresini denetler. */
@Injectable({ providedIn: 'root' })
export class WithdrawalGuardService {
  private treatmentService = inject(TreatmentService);
  private alert = inject(AlertService);

  /** Arınma yoksa sormadan true; varsa kullanıcı uyarıyı görüp yine de devam ederse true döner. */
  async confirm(
    animals: Pick<Animal, 'id' | 'farmTagNo'>[],
    product: WithdrawalProduct,
    onDay: string,
    action: string,
  ): Promise<boolean> {
    let treatments;
    try {
      treatments = await this.treatmentService.fetchAll();
    } catch {
      return this.alert.confirm(
        'Arınma süresi denetlenemedi',
        `Tedavi kayıtları okunamadı. Hayvanın ilaç arınma süresinde olmadığından eminseniz ${action} devam edebilirsiniz.`,
        'Yine de Devam Et',
      );
    }

    const active = animals
      .map((animal) => ({ animal, hit: activeWithdrawal(treatments, animal.id || '', product, onDay) }))
      .filter((x) => x.hit);
    if (active.length === 0) return true;

    const list = active
      .slice(0, 5)
      .map((x) => `${x.animal.farmTagNo} (${formatDay(x.hit!.clearDate)})`)
      .join(', ');
    const more = active.length > 5 ? ` ve ${active.length - 5} hayvan daha` : '';
    return this.alert.confirm(
      product === 'meat' ? 'Et arınma süresi dolmadı' : 'Süt arınma süresi dolmadı',
      `İlaç arınması süren hayvan ve temiz olacağı gün: ${list}${more}. ${
        product === 'meat' ? 'Bu tarihten önce eti tüketime sunulmamalıdır.' : 'Bu tarihten önce sütü tüketime sunulmamalıdır.'
      }`,
      'Yine de Devam Et',
    );
  }
}
