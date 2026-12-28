import { Animal } from '../models/animal.model';
import { addDays, daysBetween, toDay } from './treatment-schedule';

/**
 * 2026 kuzu/oğlak desteği tahmini.
 * Kaynak: Hayvancılık Desteklemeleri Kararı (8760, 08.09.2026 değişikliğiyle) ve
 * Uygulama Tebliği 2024/23 (24.11.2026 değişikliğiyle).
 */
export const SUBSIDY_2026 = {
  year: 2026,
  basePerHead: 430,
  minDaysOnFarm: 120,
  /** Anaç: yıl sonunda en az 450 günlük dişi */
  breederMinDays: 450,
  /** Destek alan yavru, anaç sayısının bu katını geçemez */
  capPerBreeder: 1.5,
  /** İlave desteğe giren dişi kuzu, temel desteğe giren kuzunun bu oranını geçemez */
  femaleLambShare: 0.55,
  familyFarmMaxBreeders: 100,
  shepherdMinHead: 150,
  factors: { familyFarm: 1, womanOrYoung: 0.7, organization: 0.2, diseaseFree: 2, shepherd: 1.8 },
} as const;

export type SmallRuminant = 'koyun' | 'keci';

export interface SubsidyProfile {
  womanOrYoung: boolean;
  organization: boolean;
  diseaseFree: boolean;
  shepherd: boolean;
  /** TÜRKVET'teki anaç sayısı; boşsa çiftlik kayıtlarından hesaplanır */
  breederSheep: number | null;
  breederGoats: number | null;
}

export type OffspringStatus = 'uygun' | 'bekliyor' | 'eksik' | 'uygun_degil';

export interface OffspringCheck {
  animal: Animal;
  species: SmallRuminant;
  birthDate: string;
  status: OffspringStatus;
  reason: string;
}

export interface SubsidyLine {
  label: string;
  heads: number;
  factor: number;
  amount: number;
}

export interface SubsidyEstimate {
  offspring: OffspringCheck[];
  breeders: Record<SmallRuminant, number>;
  recordedBreeders: Record<SmallRuminant, number>;
  supported: Record<SmallRuminant, number>;
  /** Anaç sınırı yüzünden destek dışında kalan yavru */
  overCap: number;
  lines: SubsidyLine[];
  total: number;
}

/** Hayvan tipi adından (yoksa tür/ırk adından) koyun mu keçi mi olduğunu bulur; diğer türlerde null. */
export function smallRuminantOf(animal: Animal, typeName = ''): SmallRuminant | null {
  for (const text of [typeName, animal.species, animal.breed]) {
    const words = (text || '').toLocaleLowerCase('tr').split(/[^a-zçğıöşü]+/);
    const has = (...stems: string[]) => words.some((w) => stems.some((s) => w.startsWith(s)));
    if (has('keçi', 'keci', 'oğlak', 'oglak', 'teke', 'çebiç')) return 'keci';
    if (has('koyun', 'kuzu', 'toklu', 'şişek', 'marya') || words.includes('koç') || words.includes('koc')) return 'koyun';
  }
  return null;
}

const exitDay = (a: Animal) => toDay(a.deathDate) ?? toDay(a.slaughterDate) ?? toDay(a.saleDate);

function checkOffspring(animal: Animal, species: SmallRuminant, birthDate: string, onDay: string): OffspringCheck {
  const result = (status: OffspringStatus, reason: string) => ({ animal, species, birthDate, status, reason });
  const qualifies = addDays(birthDate, SUBSIDY_2026.minDaysOnFarm);
  if (animal.acquisitionMethod === 'satin_alma') return result('uygun_degil', 'Çiftlikte doğmamış');
  if (animal.status !== 'aktif' && animal.status !== 'pasif') {
    const left = exitDay(animal);
    if (!left || left < qualifies) return result('uygun_degil', '120 gün dolmadan çiftlikten çıkmış');
  } else if (onDay < qualifies) {
    return result('bekliyor', `120 günü ${qualifies.split('-').reverse().join('.')} tarihinde doluyor`);
  }
  if (!animal.nationalTagNo?.trim()) return result('eksik', 'Ulusal küpe numarası girilmemiş');
  return result('uygun', 'Yaş ve küpe şartı tamam');
}

export function estimateSubsidy(
  animals: Animal[],
  typeNames: Map<string, string>,
  profile: SubsidyProfile,
  onDay: string,
): SubsidyEstimate {
  const cfg = SUBSIDY_2026;
  const recorded: Record<SmallRuminant, number> = { koyun: 0, keci: 0 };
  const offspring: OffspringCheck[] = [];

  for (const animal of animals) {
    const species = smallRuminantOf(animal, animal.animalTypeId ? typeNames.get(animal.animalTypeId) : '');
    const birth = toDay(animal.birthDate);
    if (!species || !birth) continue;
    if (animal.status === 'aktif' && animal.gender === 'disi' && daysBetween(birth, `${cfg.year}-12-31`) >= cfg.breederMinDays) {
      recorded[species]++;
    }
    if (birth.startsWith(`${cfg.year}-`)) offspring.push(checkOffspring(animal, species, birth, onDay));
  }

  const breeders = {
    koyun: profile.breederSheep ?? recorded.koyun,
    keci: profile.breederGoats ?? recorded.keci,
  };
  const eligible = (s: SmallRuminant) => offspring.filter((o) => o.status === 'uygun' && o.species === s);
  const capped = (s: SmallRuminant) => Math.min(eligible(s).length, Math.floor(breeders[s] * cfg.capPerBreeder));
  const supported = { koyun: capped('koyun'), keci: capped('keci') };
  const heads = supported.koyun + supported.keci;

  // Aile, kadın/genç ve ari işletme ilaveleri oğlaklara ve sınırlı sayıda dişi kuzuya verilir.
  const femaleLambs = Math.min(
    eligible('koyun').filter((o) => o.animal.gender === 'disi').length,
    Math.floor(supported.koyun * cfg.femaleLambShare),
  );
  const extraHeads = supported.keci + femaleLambs;
  const totalBreeders = breeders.koyun + breeders.keci;

  const lines: SubsidyLine[] = [];
  const add = (label: string, count: number, factor: number) =>
    lines.push({ label, heads: count, factor, amount: Math.round(count * factor * cfg.basePerHead) });

  add('Temel kuzu ve oğlak desteği', heads, 1);
  if (heads > 0) {
    if (totalBreeders <= cfg.familyFarmMaxBreeders) add('Aile işletmesi ilavesi (en fazla 100 anaç)', extraHeads, cfg.factors.familyFarm);
    if (profile.womanOrYoung) add('Kadın veya genç yetiştirici ilavesi', extraHeads, cfg.factors.womanOrYoung);
    if (profile.organization) add('Yetiştirici örgütü üyeliği ilavesi', heads, cfg.factors.organization);
    if (profile.diseaseFree) add('Hastalıktan ari işletme ilavesi', extraHeads, cfg.factors.diseaseFree);
    if (profile.shepherd && heads >= cfg.shepherdMinHead) add('Sürü yöneticisi ilavesi', cfg.shepherdMinHead, cfg.factors.shepherd);
  }

  return {
    offspring: offspring.sort((a, b) => a.birthDate.localeCompare(b.birthDate)),
    breeders,
    recordedBreeders: recorded,
    supported,
    overCap: eligible('koyun').length + eligible('keci').length - heads,
    lines,
    total: lines.reduce((sum, l) => sum + l.amount, 0),
  };
}
