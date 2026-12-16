import { HttpClient } from '@angular/common/http';
import { Injectable, inject } from '@angular/core';
import { firstValueFrom } from 'rxjs';
import { environment } from '../../../environments/environment';
import { AuthService } from '../auth/auth.service';
import { PartnerClaimResult, claimPendingPartner, pendingPartner } from './partner-code';

/** Sends a pending sales partner code (see partner-code.ts) for the signed-in farm owner. */
@Injectable({ providedIn: 'root' })
export class PartnerClaim {
  private readonly http = inject(HttpClient);
  private readonly session = inject(AuthService);

  async run(): Promise<PartnerClaimResult> {
    if (!pendingPartner()) return { status: 'none' };
    const user = this.session.currentUser;
    const farm = user ? await this.session.ensureFarm(user).catch(() => null) : null;
    if (!farm?.isOwner) return { status: 'none' };
    return claimPendingPartner((body) =>
      firstValueFrom(this.http.post(`${environment.apiBaseUrl}/partners/attribution/claim`, body)),
    );
  }
}
