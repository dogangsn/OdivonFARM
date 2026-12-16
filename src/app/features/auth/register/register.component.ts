import { Component, computed, inject, signal } from '@angular/core';
import { CommonModule } from '@angular/common';
import { FormsModule } from '@angular/forms';
import { Router, RouterLink } from '@angular/router';
import { MatButtonModule } from '@angular/material/button';
import { MatIconModule } from '@angular/material/icon';
import { AuthService } from '../../../core/auth/auth.service';
import { pendingPartner, setPartnerCodeFromForm } from '../../../core/partner/partner-code';
import { AuthLayoutComponent } from '../shared/auth-layout.component';

export interface CountryOption {
  code: string;
  name: string;
  dialCode: string;
  flag: string;
  defaultLang: string;
  phonePlaceholder: string;
}

export interface LanguageOption {
  code: string;
  name: string;
  nativeName: string;
  flag: string;
}

export const COUNTRIES: CountryOption[] = [
  { code: 'TR', name: 'Türkiye', dialCode: '+90', flag: '🇹🇷', defaultLang: 'tr', phonePlaceholder: '5XX XXX XX XX' },
  { code: 'DE', name: 'Deutschland (Almanya)', dialCode: '+49', flag: '🇩🇪', defaultLang: 'de', phonePlaceholder: '151 23456789' },
  { code: 'NL', name: 'Nederland (Hollanda)', dialCode: '+31', flag: '🇳🇱', defaultLang: 'nl', phonePlaceholder: '6 12345678' },
  { code: 'RU', name: 'Россия (Rusya)', dialCode: '+7', flag: '🇷🇺', defaultLang: 'ru', phonePlaceholder: '900 123 45 67' },
  { code: 'GB', name: 'United Kingdom (İngiltere)', dialCode: '+44', flag: '🇬🇧', defaultLang: 'en', phonePlaceholder: '7911 123456' },
  { code: 'US', name: 'United States (ABD)', dialCode: '+1', flag: '🇺🇸', defaultLang: 'en', phonePlaceholder: '(555) 000-0000' },
  { code: 'AZ', name: 'Azərbaycan (Azerbaycan)', dialCode: '+994', flag: '🇦🇿', defaultLang: 'tr', phonePlaceholder: '50 XXX XX XX' },
  { code: 'FR', name: 'France (Fransa)', dialCode: '+33', flag: '🇫🇷', defaultLang: 'en', phonePlaceholder: '6 12 34 56 78' },
  { code: 'BE', name: 'België / Belgique (Belçika)', dialCode: '+32', flag: '🇧🇪', defaultLang: 'nl', phonePlaceholder: '470 12 34 56' },
  { code: 'AT', name: 'Österreich (Avusturya)', dialCode: '+43', flag: '🇦🇹', defaultLang: 'de', phonePlaceholder: '664 1234567' },
  { code: 'CH', name: 'Schweiz (İsviçre)', dialCode: '+41', flag: '🇨🇭', defaultLang: 'de', phonePlaceholder: '79 123 45 67' },
  { code: 'ES', name: 'España (İspanya)', dialCode: '+34', flag: '🇪🇸', defaultLang: 'en', phonePlaceholder: '612 34 56 78' },
  { code: 'IT', name: 'Italia (İtalya)', dialCode: '+39', flag: '🇮🇹', defaultLang: 'en', phonePlaceholder: '320 123 4567' },
  { code: 'KZ', name: 'Kazakhstan (Kazakistan)', dialCode: '+7', flag: '🇰🇿', defaultLang: 'ru', phonePlaceholder: '701 123 4567' },
  { code: 'UZ', name: 'Uzbekistan (Özbekistan)', dialCode: '+998', flag: '🇺🇿', defaultLang: 'ru', phonePlaceholder: '90 123 45 67' },
  { code: 'SA', name: 'Saudi Arabia (Suudi Arabistan)', dialCode: '+966', flag: '🇸🇦', defaultLang: 'en', phonePlaceholder: '50 123 4567' },
  { code: 'AE', name: 'United Arab Emirates (BAE)', dialCode: '+971', flag: '🇦🇪', defaultLang: 'en', phonePlaceholder: '50 123 4567' },
  { code: 'OTHER', name: 'Diğer / Other', dialCode: '+1', flag: '🌍', defaultLang: 'en', phonePlaceholder: 'Phone number' },
];

export const LANGUAGES: LanguageOption[] = [
  { code: 'tr', name: 'Türkçe', nativeName: 'Türkçe', flag: '🇹🇷' },
  { code: 'en', name: 'İngilizce', nativeName: 'English', flag: '🇬🇧' },
  { code: 'de', name: 'Almanca', nativeName: 'Deutsch', flag: '🇩🇪' },
  { code: 'nl', name: 'Felemenkçe', nativeName: 'Nederlands', flag: '🇳🇱' },
  { code: 'ru', name: 'Rusça', nativeName: 'Русский', flag: '🇷🇺' },
  { code: 'fr', name: 'Fransızca', nativeName: 'Français', flag: '🇫🇷' },
  { code: 'es', name: 'İspanyolca', nativeName: 'Español', flag: '🇪🇸' },
  { code: 'ar', name: 'Arapça', nativeName: 'العربية', flag: '🇸🇦' },
  { code: 'az', name: 'Azerbaycanca', nativeName: 'Azərbaycan', flag: '🇦🇿' },
];

@Component({
  selector: 'app-register',
  standalone: true,
  imports: [
    CommonModule,
    FormsModule,
    RouterLink,
    MatButtonModule,
    MatIconModule,
    AuthLayoutComponent,
  ],
  templateUrl: './register.component.html',
  styleUrl: '../shared/auth-form.scss',
})
export class RegisterComponent {
  private auth = inject(AuthService);
  private router = inject(Router);

  countries = COUNTRIES;
  languages = LANGUAGES;
  selectedCountry = signal<CountryOption>(COUNTRIES[0]);
  phone = signal('');
  language = signal<string>('tr');

  selectedLanguageOption = computed(() => {
    return this.languages.find((l) => l.code === this.language()) || this.languages[0];
  });

  name = signal('');
  farmName = signal('');
  email = signal('');
  password = signal('');
  showPassword = signal(false);
  /** Satış ortağı kodu: odivon.com bağlantısından gelir ya da burada yazılır. Kayıt isteğine eklenmez. */
  partnerCode = signal(pendingPartner()?.code ?? '');
  setPartnerCode(value: string): void {
    this.partnerCode.set(setPartnerCodeFromForm(value));
  }
  termsAccepted = signal(true);
  error = signal<string | null>(null);
  loading = signal(false);

  /** Basit şifre gücü göstergesi (sadece görsel geri bildirim). */
  passwordStrength = computed(() => {
    const p = this.password();
    let score = 0;
    if (p.length >= 6) score++;
    if (p.length >= 10) score++;
    if (/[A-Z]/.test(p) && /[a-z]/.test(p)) score++;
    if (/\d/.test(p) && /[^A-Za-z0-9]/.test(p)) score++;
    if (p.length < 6) score = Math.min(score, 1);
    const levels = [
      { label: 'Çok kısa', barClass: 'bg-rose-500', textClass: 'text-rose-600 dark:text-rose-400' },
      { label: 'Zayıf', barClass: 'bg-rose-500', textClass: 'text-rose-600 dark:text-rose-400' },
      { label: 'Orta', barClass: 'bg-amber-500', textClass: 'text-amber-600 dark:text-amber-400' },
      { label: 'İyi', barClass: 'bg-emerald-500', textClass: 'text-emerald-700 dark:text-emerald-400' },
      { label: 'Güçlü', barClass: 'bg-emerald-500', textClass: 'text-emerald-700 dark:text-emerald-400' },
    ];
    const lvl = p.length < 6 ? levels[0] : levels[score];
    return { score: Math.max(score, 1), ...lvl };
  });

  /** Kayıt adımı: 1 = hesap bilgileri, 2 = çiftlik bilgileri */
  step = signal<1 | 2>(1);

  /** Hızlı seçim için öne çıkan diller */
  readonly quickLanguages = ['tr', 'en', 'de', 'nl', 'ru'];

  nextStep() {
    const nameVal = this.name().trim();
    const emailVal = this.email().trim();
    if (!nameVal || !emailVal || !this.password()) {
      this.error.set('Lütfen adınızı, e-posta adresinizi ve şifrenizi girin.');
      return;
    }
    if (!/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(emailVal)) {
      this.error.set('Geçerli bir e-posta adresi girin.');
      return;
    }
    if (this.password().length < 6) {
      this.error.set('Şifre en az 6 karakter olmalıdır.');
      return;
    }
    this.error.set(null);
    this.step.set(2);
  }

  prevStep() {
    this.error.set(null);
    this.step.set(1);
  }

  togglePasswordVisibility() {
    this.showPassword.update((v) => !v);
  }

  getFlagUrl(countryCode: string): string {
    if (!countryCode || countryCode === 'OTHER') {
      return 'https://flagcdn.com/w40/un.png';
    }
    const codeMap: Record<string, string> = {
      TR: 'tr', DE: 'de', NL: 'nl', RU: 'ru', GB: 'gb', US: 'us',
      AZ: 'az', FR: 'fr', BE: 'be', AT: 'at', CH: 'ch', ES: 'es',
      IT: 'it', KZ: 'kz', UZ: 'uz', SA: 'sa', AE: 'ae'
    };
    const c = codeMap[countryCode.toUpperCase()] || countryCode.toLowerCase();
    return `https://flagcdn.com/w40/${c}.png`;
  }

  getLangFlagUrl(langCode: string): string {
    const map: Record<string, string> = {
      tr: 'tr', en: 'gb', de: 'de', nl: 'nl', ru: 'ru',
      fr: 'fr', es: 'es', ar: 'sa', az: 'az'
    };
    const c = map[langCode.toLowerCase()] || 'un';
    return `https://flagcdn.com/w40/${c}.png`;
  }

  onCountryChange(code: string) {
    const found = this.countries.find((c) => c.code === code) || this.countries[0];
    this.selectedCountry.set(found);
    if (found.defaultLang) {
      this.language.set(found.defaultLang);
    }
  }

  setLanguage(lang: string) {
    this.language.set(lang);
  }

  async submit() {
    if (this.loading()) return;
    const nameVal = this.name().trim();
    const emailVal = this.email().trim();
    const passVal = this.password();

    if (!nameVal || !emailVal || !passVal) {
      this.error.set('Lütfen adınızı, e-posta adresinizi ve şifrenizi girin.');
      this.step.set(1);
      return;
    }

    if (!this.termsAccepted()) {
      this.error.set('Lütfen kullanım koşullarını kabul edin.');
      return;
    }

    this.error.set(null);
    this.loading.set(true);

    try {
      const farmName = this.farmName().trim() || `${nameVal} Çiftliği`;
      const fullPhone = this.phone().trim()
        ? `${this.selectedCountry().dialCode} ${this.phone().trim()}`
        : '';

      const result = await this.auth.register(emailVal, passVal, nameVal, farmName, {
        phone: fullPhone,
        countryCode: this.selectedCountry().code,
        country: this.selectedCountry().name,
        language: this.language(),
      });

      if (result.verificationRequired) {
        await this.router.navigate(['/auth/verify-email'], { queryParams: { email: emailVal, new: 1 } });
      } else {
        await this.router.navigateByUrl('/anasayfa');
      }
    } catch (e: any) {
      console.error('Kayıt hatası:', e);
      let msg = 'Kayıt başarısız: ' + (e?.message ?? 'bilinmeyen hata');
      if (e?.code === 'auth/email-already-in-use') {
        msg = 'Bu e-posta adresi zaten kullanımda.';
        this.step.set(1);
      } else if (e?.code === 'auth/weak-password') {
        msg = 'Şifre çok zayıf. En az 6 karakter olmalıdır.';
      } else if (e?.code === 'auth/invalid-email') {
        msg = 'Geçersiz e-posta formatı.';
      }
      this.error.set(msg);
    } finally {
      this.loading.set(false);
    }
  }
}

