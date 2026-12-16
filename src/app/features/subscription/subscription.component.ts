import { Component, inject, signal, computed, OnInit, OnDestroy } from '@angular/core';
import { CommonModule } from '@angular/common';
import { FormsModule } from '@angular/forms';
import { MatIconModule } from '@angular/material/icon';
import { MatButtonModule } from '@angular/material/button';
import { MatTooltipModule } from '@angular/material/tooltip';
import { Subscription } from 'rxjs';
import { SubscriptionService } from '../../core/services/subscription.service';
import { AnimalService } from '../../core/services/animal.service';
import { FarmMemberService } from '../../core/services/farm-member.service';
import { FarmContextService } from '../../core/services/farm-context.service';
import { AlertService } from '../../core/services/alert.service';
import { ApiService } from '../../core/http/api.service';
import { AuthService } from '../../core/auth/auth.service';
import { ActivatedRoute, Router } from '@angular/router';
import { firstValueFrom } from 'rxjs';
import {
  PlanId,
  BillingCycle,
  PLAN_CATALOG,
  PlanDefinition,
} from '../../core/models/subscription.model';

@Component({
  selector: 'app-subscription',
  standalone: true,
  imports: [CommonModule, FormsModule, MatIconModule, MatButtonModule, MatTooltipModule],
  templateUrl: './subscription.component.html',
  styleUrl: './subscription.component.scss',
})
export class SubscriptionComponent implements OnInit, OnDestroy {
  protected subService = inject(SubscriptionService);
  protected farmContext = inject(FarmContextService);
  private animalService = inject(AnimalService);
  private memberService = inject(FarmMemberService);
  private alertService = inject(AlertService);
  private api = inject(ApiService);
  private auth = inject(AuthService);
  private route = inject(ActivatedRoute);
  private router = inject(Router);
  private pollTimer: ReturnType<typeof setTimeout> | null = null;

  private subs: Subscription[] = [];

  // Billing Cycle Toggle (Monthly vs Yearly)
  billingCycle = signal<BillingCycle>('yearly');

  // Live Usage Counts
  animalCount = signal<number>(0);
  memberCount = signal<number>(0);

  // Upgrade Modal State
  isUpgradeModalOpen = signal<boolean>(false);
  selectedPlanForUpgrade = signal<PlanDefinition | null>(null);
  isProcessing = signal<boolean>(false);
  formError = signal<string>('');

  /** PayTR dönüşünde gösterilen sonuç: succeeded | pending | failed */
  paymentResult = signal<'succeeded' | 'pending' | 'failed' | null>(null);

  /** Fatura / alıcı bilgileri (kart bilgisi PayTR sayfasında girilir) */
  buyer = {
    name: '',
    surname: '',
    identityNumber: '',
    email: '',
    gsmNumber: '',
    address: '',
    city: '',
  };

  // Plan Catalog (excluding trial for direct purchase)
  readonly plans: PlanDefinition[] = [
    PLAN_CATALOG.starter,
    PLAN_CATALOG.pro,
    PLAN_CATALOG.enterprise,
  ];

  // Quota Computeds
  animalUsagePercent = computed(() => {
    const limit = this.subService.animalLimit();
    if (!limit || limit >= 999999) return 0;
    return Math.min(100, Math.round((this.animalCount() / limit) * 100));
  });

  memberUsagePercent = computed(() => {
    const limit = this.subService.userLimit();
    if (!limit || limit >= 9999) return 0;
    return Math.min(100, Math.round((this.memberCount() / limit) * 100));
  });

  // FAQs Accordion
  faqs = [
    {
      q: '14 günlük deneme sürem bittiğinde ne olur?',
      a: 'Deneme süreniz sona erdiğinde çiftlik verileriniz, hayvan kayıtlarınız ve tedavileriniz asla silinmez. Ancak yeni veri ekleyebilmek için uygun bir abonelik paketine geçiş yapmanız gerekir.',
      open: true,
    },
    {
      q: 'Paketimi dilediğim zaman yükseltebilir veya düşürebilir miyim?',
      a: 'Evet, çiftliğiniz büyüdükçe istediğiniz an tek tıkla üst pakete geçiş yapabilirsiniz. Yıllık aboneliklerde kalan günleriniz hesaplanarak mahsup edilir.',
      open: false,
    },
    {
      q: 'Yıllık ödemede ne kadar tasarruf ederim?',
      a: 'Yıllık ödeme seçeneğinde 2 ay kullanım hediye edilmekte olup, aylık plana göre yaklaşık %17 - %20 net tasarruf sağlarsınız.',
      open: false,
    },
    {
      q: 'Faturam kurumsal şirketim adına kesilebilir mi?',
      a: 'Faturanız ödeme sırasında girdiğiniz fatura bilgileriyle düzenlenir.',
      open: false,
    },
  ];

  ngOnInit() {
    // PayTR ödeme sayfasından dönüş: /abonelik?paymentSession=...&status=...
    const params = this.route.snapshot.queryParamMap;
    const sessionId = params.get('paymentSession');
    if (sessionId) {
      this.paymentResult.set('pending');
      this.router.navigate([], { queryParams: {}, replaceUrl: true });
      this.pollPayment(sessionId, 0);
    }

    // 1. Hayvan sayısını dinle
    this.subs.push(
      this.animalService.list().subscribe({
        next: (animals) => this.animalCount.set(animals.length),
        error: () => {},
      })
    );

    // 2. Kullanıcı/Üye sayısını dinle
    this.subs.push(
      this.memberService.list().subscribe({
        next: (members) => this.memberCount.set(members.length),
        error: () => {},
      })
    );
  }

  ngOnDestroy() {
    this.subs.forEach((s) => s.unsubscribe());
    if (this.pollTimer) clearTimeout(this.pollTimer);
  }

  toggleFaq(index: number) {
    this.faqs[index].open = !this.faqs[index].open;
  }

  isCurrentPlan(planId: PlanId): boolean {
    const currentId = this.subService.subscription()?.planId;
    return currentId === planId;
  }

  getPrice(plan: PlanDefinition): number {
    return this.billingCycle() === 'yearly' ? plan.yearlyPrice : plan.monthlyPrice;
  }

  getEquivalentMonthlyPrice(plan: PlanDefinition): number {
    if (this.billingCycle() === 'yearly') {
      return Math.round(plan.yearlyPrice / 12);
    }
    return plan.monthlyPrice;
  }

  async openUpgradeModal(plan: PlanDefinition) {
    this.selectedPlanForUpgrade.set(plan);
    this.formError.set('');
    if (!this.buyer.email) {
      const user = await firstValueFrom(this.auth.authState$).catch(() => null);
      const parts = (user?.displayName || '').trim().split(/\s+/).filter(Boolean);
      this.buyer.email = user?.email || '';
      if (!this.buyer.name && parts.length) {
        this.buyer.surname = parts.length > 1 ? parts.pop()! : '';
        this.buyer.name = parts.join(' ');
      }
    }
    this.isUpgradeModalOpen.set(true);
  }

  closeUpgradeModal() {
    this.isUpgradeModalOpen.set(false);
    this.selectedPlanForUpgrade.set(null);
  }

  private validateBuyer(): string {
    const b = this.buyer;
    if (!b.name.trim() || !b.surname.trim()) return 'Ad ve soyad zorunludur.';
    if (!/^[1-9]\d{10}$/.test(b.identityNumber.trim())) return 'T.C. kimlik numarası 11 haneli olmalıdır.';
    if (!/^[^@\s]+@[^@\s]+\.[^@\s]+$/.test(b.email.trim())) return 'Geçerli bir e-posta adresi giriniz.';
    if (b.gsmNumber.replace(/\D/g, '').length < 10) return 'Geçerli bir cep telefonu giriniz.';
    if (b.address.trim().length < 5) return 'Fatura adresi zorunludur.';
    if (!b.city.trim()) return 'Şehir zorunludur.';
    return '';
  }

  /** Sunucuda sipariş açar, PayTR ödeme sayfasını oluşturur ve kullanıcıyı oraya yönlendirir. */
  async confirmUpgrade() {
    const plan = this.selectedPlanForUpgrade();
    if (!plan) return;
    const error = this.validateBuyer();
    this.formError.set(error);
    if (error) return;

    this.isProcessing.set(true);
    try {
      const order = await this.api.post<{ id: string }>('/payments/saas-orders', {
        planId: plan.id,
        billingCycle: this.billingCycle(),
      });
      const b = this.buyer;
      const session = await this.api.post<{ id: string; paymentPageUrl?: string | null }>('/payments/checkout', {
        source: 'saas_subscription',
        sourceId: order.id,
        name: b.name.trim(),
        surname: b.surname.trim(),
        identityNumber: b.identityNumber.trim(),
        email: b.email.trim(),
        gsmNumber: b.gsmNumber.trim(),
        address: b.address.trim(),
        city: b.city.trim(),
        country: 'Turkey',
      });
      if (!session?.paymentPageUrl) throw new Error('Ödeme sayfası oluşturulamadı.');
      window.location.href = session.paymentPageUrl;
    } catch (err: any) {
      this.isProcessing.set(false);
      const message = String(err?.message || '');
      this.alertService.error(
        'Ödeme başlatılamadı',
        /owner/i.test(message)
          ? 'Paket satın alma işlemini yalnızca çiftlik sahibi yapabilir.'
          : /not available yet/i.test(message)
            ? 'Online ödeme şu anda kullanılamıyor. Lütfen daha sonra tekrar deneyin.'
            : message || 'Ödeme sayfası açılırken bir hata oluştu.'
      );
    }
  }

  /** PayTR sonucu bildirimle gelir; oturum durumunu birkaç kez kontrol eder. */
  private async pollPayment(sessionId: string, attempt: number) {
    try {
      const session = await this.api.get<{ status: string }>(`/payments/sessions/${encodeURIComponent(sessionId)}`);
      if (session.status === 'succeeded') {
        this.paymentResult.set('succeeded');
        await this.subService.load();
        return;
      }
      if (session.status === 'failed' || session.status === 'abandoned') {
        this.paymentResult.set('failed');
        return;
      }
    } catch {
      // geçici hata: tekrar dene
    }
    if (attempt < 20) {
      this.pollTimer = setTimeout(() => this.pollPayment(sessionId, attempt + 1), 3000);
    }
  }
}
