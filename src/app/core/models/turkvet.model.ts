export type TurkvetNotificationType = 'dogum' | 'sevk_satis' | 'dusum_olum';

export interface TurkvetNotificationItem {
  id: string;
  animalId: string;
  nationalTagNo?: string;
  farmTagNo: string;
  notificationType: TurkvetNotificationType;
  /** YYYY-MM-DD; kayıtta tarih yoksa null */
  eventDate: string | null;
  gender: 'disi' | 'erkek';
  breed?: string;
  note: string;
  /** Kullanıcının "bildirdim" dediği gün; yoksa hâlâ bekliyor */
  reportedAt?: string;
}
