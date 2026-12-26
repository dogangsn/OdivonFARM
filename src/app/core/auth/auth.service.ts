import { inject, Injectable } from '@angular/core';
import {
  getAuth,
  signInWithEmailAndPassword,
  createUserWithEmailAndPassword,
  signOut,
  onAuthStateChanged,
  User,
} from 'firebase/auth';
import { Observable, switchMap, of, catchError, from, shareReplay } from 'rxjs';
import { AppRole, AppUser, Farm, FarmMember } from '../models/farm.model';
import { FarmSubscription } from '../models/subscription.model';
import { ApiService } from '../http/api.service';
import { ApiError } from '../http/api-error';
import { FarmContextService } from '../services/farm-context.service';
import { SeedService } from '../services/seed.service';
import { AuditService } from '../services/audit.service';
import { PasswordLinks } from './password-links';

/** Giriş/kayıt sonrası e-posta doğrulanmamışsa fırlatılır; ekran doğrulama sayfasına yönlendirir. */
export class EmailNotVerifiedError extends Error {
  constructor(public readonly email: string) {
    super('E-posta adresinizi doğrulamadan devam edemezsiniz.');
  }
}

/** Main API, e-postası doğrulanmamış çiftlik sahibine `/farm/*` uçlarında bu kodu döner. */
export function isEmailNotVerified(err: unknown): boolean {
  return err instanceof ApiError && err.apiCode === 'EMAIL_NOT_VERIFIED';
}

export interface RegisterDetails {
  phone?: string;
  countryCode?: string;
  country?: string;
  language?: string;
}

/** `GET /farm/me` yanıtı */
export interface FarmSession {
  uid: string;
  email: string;
  displayName: string | null;
  tenantId: string;
  isOwner: boolean;
  role: AppRole | null;
  member: FarmMember | null;
  farm: Farm & { id: string };
  subscription: FarmSubscription | null;
}

interface OnboardingInput {
  farmName?: string;
  displayName?: string;
  details?: RegisterDetails;
}

@Injectable({ providedIn: 'root' })
export class AuthService {
  private api = inject(ApiService);
  private farmContext = inject(FarmContextService);
  private seedService = inject(SeedService);
  private auditService = inject(AuditService);
  private passwordLinks = inject(PasswordLinks);
  private get auth() {
    return getAuth();
  }

  /** Aynı kullanıcı için oturum yüklemesini (me/onboarding) tek sefere indirir. */
  private session: { uid: string; promise: Promise<FarmSession> } | null = null;
  /** Kayıt formundan gelen çiftlik bilgisi; ilk oturum yüklemesinde onboarding'e aktarılır. */
  private pendingOnboarding: OnboardingInput | null = null;

  get currentUser(): User | null {
    return this.auth.currentUser;
  }

  /** Firebase Auth kullanıcı durumu */
  readonly authState$: Observable<User | null> = new Observable<User | null>((subscriber) => {
    return onAuthStateChanged(
      this.auth,
      (user) => subscriber.next(user),
      (err) => {
        console.warn('[AuthStateChanged Warning]:', err?.message || err);
        subscriber.next(null);
      }
    );
  }).pipe(catchError(() => of(null)));

  /** Main API'deki çiftlik oturumu — rol ve çiftlik üyeliği buradan gelir */
  readonly appUser$: Observable<AppUser | null> = this.authState$.pipe(
    switchMap((user) => {
      if (!user) {
        this.session = null;
        this.farmContext.setUser(null);
        return of(null);
      }
      return from(this.ensureFarm(user)).pipe(
        switchMap((session) => of(session ? this.toAppUser(session) : this.fallbackUser(user))),
        catchError((err) => {
          console.warn('[appUser$ session warning]:', err?.message || err);
          return of(this.fallbackUser(user));
        })
      );
    }),
    catchError((err) => {
      console.warn('[appUser$ stream warning]:', err?.message || err);
      return of(null);
    }),
    shareReplay({ bufferSize: 1, refCount: true })
  );

  async login(email: string, password: string) {
    const cred = await signInWithEmailAndPassword(this.auth, email, password);
    try {
      await this.ensureFarm(cred.user);
    } catch (e) {
      if (isEmailNotVerified(e)) {
        await this.logout();
        throw new EmailNotVerifiedError(cred.user.email || email);
      }
      console.warn('ensureFarm skipped or failed:', e);
    }

    // Başarılı giriş logunu kaydet
    await this.auditService.recordLoginLog();

    return cred;
  }

  /** E-postadaki bağlantının jetonunu Main API'de onaylatır (oturum gerekmez). */
  verifyEmail(token: string) {
    return this.api.post<{ success: boolean; email: string }>('/identity/verify-email', { token });
  }

  /** Doğrulama bağlantısını yeniden gönderir (oturum gerekmez). */
  resendVerification(email: string) {
    return this.api.post<{ success: boolean }>('/identity/resend-verification', { email });
  }

  /** Şifre sıfırlama e-postasını Main API gönderir; hesap olmasa da aynı yanıt döner. */
  resetPassword(email: string) {
    return this.passwordLinks.request(email);
  }

  /**
   * Oturumu Main API'den yükler. Kullanıcının henüz profili yoksa (ilk giriş/kayıt)
   * kendisi için bir çiftlik açar; çiftlik sahibi her zaman Admin kabul edilir.
   */
  ensureFarm(user: User, customFarmName?: string): Promise<FarmSession | null> {
    if (customFarmName && !this.pendingOnboarding) {
      this.pendingOnboarding = { farmName: customFarmName };
    }
    if (this.session?.uid !== user.uid) {
      const promise = this.loadSession(user);
      this.session = { uid: user.uid, promise };
      // Hata sonrası bir sonraki denemede yeniden yüklenebilsin
      promise.catch(() => {
        if (this.session?.promise === promise) this.session = null;
      });
    }
    return this.session!.promise;
  }

  private async loadSession(user: User): Promise<FarmSession> {
    let session: FarmSession;
    let created = false;
    try {
      session = await this.api.get<FarmSession>('/farm/me');
    } catch (err) {
      if (!(err instanceof ApiError) || err.apiCode !== 'USER_NOT_FOUND') throw err;
      const input = this.pendingOnboarding ?? {};
      const displayName = input.displayName || user.displayName || user.email?.split('@')[0] || 'admin';
      await this.api.post('/farm/onboarding', {
        farmName: input.farmName || `${displayName} Çiftliği`,
        displayName,
        phone: input.details?.phone || undefined,
        countryCode: input.details?.countryCode || undefined,
        country: input.details?.country || undefined,
        language: input.details?.language || undefined,
      });
      created = true;
      session = await this.api.get<FarmSession>('/farm/me');
    } finally {
      this.pendingOnboarding = null;
    }

    this.applySession(session);

    // Tanımları kontrol et, boş ise otomatik tohumla (yazma yetkisi olanlar için, arka planda)
    if (!created && session.role && session.role !== 'okuyucu') {
      // Yeni kayıtlarda tanımlar, e-posta doğrulandıktan sonraki ilk girişte buradan yüklenir.
      this.seedService.checkAndSeedIfEmpty(session.tenantId, session.farm.language || 'tr').catch(() => {});
    }
    return session;
  }

  private applySession(session: FarmSession) {
    this.farmContext.applyFarm(session.farm);
    // Üye kartı olmayan veya çıkarılmış kullanıcılar salt okunur görünür; sunucu zaten erişimi reddeder.
    this.farmContext.setUserRole(session.role ?? 'okuyucu');
    this.farmContext.setUser(session.uid);
  }

  private toAppUser(session: FarmSession): AppUser {
    return {
      uid: session.uid,
      email: session.email,
      displayName: session.displayName || session.member?.displayName || session.email.split('@')[0],
      phone: session.member?.phone || session.farm.phone || '',
      country: session.farm.country || '',
      countryCode: session.farm.countryCode || '',
      language: session.farm.language || 'tr',
      lastLoginAt: session.member?.lastLoginAt,
      memberships: [{ farmId: session.tenantId, role: session.role ?? 'okuyucu' }],
      activeFarmId: session.tenantId,
      createdAt: session.member?.createdAt,
    };
  }

  /** Main API'ye ulaşılamazsa arayüzün kilitlenmemesi için geçici profil */
  private fallbackUser(user: User): AppUser {
    const farmId = this.farmContext.activeFarmId() || 'odivon-farm-default';
    return {
      uid: user.uid,
      email: user.email || '',
      displayName: user.displayName || user.email?.split('@')[0] || 'admin',
      memberships: [{ farmId, role: this.farmContext.userRole() }],
      activeFarmId: farmId,
      createdAt: new Date(),
    };
  }

  /**
   * Kayıt akışı: Firebase Auth kullanıcısını oluşturur ve Main API'de kendisi için bir çiftlik
   * (14 günlük deneme, Admin üyelik) açar. Main API doğrulama bağlantısını e-postayla gönderir;
   * hesap doğrulanana kadar çiftliğe erişilemez, bu yüzden oturum kapatılır ve
   * `verificationRequired: true` döner. Varsayılan tanımlar doğrulamadan sonraki ilk girişte,
   * Hoş Geldiniz e-postası da doğrulama anında Main API tarafından gönderilir.
   */
  async register(
    email: string,
    password: string,
    displayName: string,
    farmName: string,
    details?: RegisterDetails
  ): Promise<{ verificationRequired: boolean }> {
    const language = details?.language || 'tr';
    if (details?.language) {
      try {
        localStorage.setItem('odivon_language', details.language);
      } catch {}
    }

    this.pendingOnboarding = { farmName, displayName, details: { ...details, language } };
    const cred = await createUserWithEmailAndPassword(this.auth, email, password);
    try {
      await this.ensureFarm(cred.user);
    } catch (err) {
      if (isEmailNotVerified(err)) {
        await this.logout();
        return { verificationRequired: true };
      }
      throw err;
    }

    // Doğrulama gerektirmeyen (eski) hesaplar: doğrudan içeri al
    await this.auditService.recordLoginLog();
    return { verificationRequired: false };
  }

  logout() {
    this.session = null;
    this.farmContext.setUser(null);
    return signOut(this.auth);
  }
}
