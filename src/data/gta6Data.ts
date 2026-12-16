
/**
 * FICG - GTA VI Data
 * Shared data and types for the GTA VI archive components.
 * Unconfirmed information must never be presented as official.
 */

// ==========================================
// TYPES
// ==========================================

export type NewsCategory =
  | 'أخبار رسمية'
  | 'تسريبات تقنية'
  | 'تحليل الخريطة'
  | 'الشخصيات والقصة';

export type CredibilityLevel =
  | 'مؤكد رسمياً'
  | 'تسريب موثوق'
  | 'قيد التحقق';

export type TimelinePhase =
  | 'الماضي والأرشيف'
  | 'الإعلانات الرسمية'
  | 'تحديثات 2026';

export type CheatCategory =
  | 'القدرات والصحة'
  | 'الأسلحة والقتال'
  | 'المركبات'
  | 'الشرطة والمطاردة'
  | 'الطقس والبيئة';

export type PlatformType = 'ps5' | 'xbox' | 'pc' | 'phone';

// ==========================================
// DOSSIER ITEMS
// ==========================================

export interface DossierItem {
  id: string;
  title: string;
  category: NewsCategory;
  credibility: CredibilityLevel;
  date: string;
  image: string;
  summary: string;
  keyFacts: string[];
  source?: string;
  readTime?: string;
  imageCaption?: string;
  fullContent?: string[];
}

// ==========================================
// SECRET CODES
// ==========================================

export interface SecretCodeItem {
  id: string;
  name: string;
  category: CheatCategory;
  status: string;
  effect: string;
  pc: string;
  phone: string;
  ps5: string[];
  xbox: string[];
  note?: string;
}

// No GTA VI cheat codes are added until they are verified.
// Do not copy GTA V codes into this list.

export const SECRET_CODES: SecretCodeItem[] = [];

// ==========================================
// HIDDEN MYSTERIES
// ==========================================

export interface HiddenMystery {
  id: string;
  discoveryType: string;
  coordinates: string;
  title: string;
  region: string;
  summary: string;
  clue: string;
}

export const HIDDEN_MYSTERIES: HiddenMystery[] = [];

// ==========================================
// LEONIDA REGIONS
// ==========================================

export interface LeonidaRegion {
  id: string;
  nameAr: string;
  nameEn: string;
  image: string;
  biome: string;
  coordinates: string;
  description: string;
  landmarks: string[];
  secretNote: string;
}

const PLACEHOLDER_IMAGE =
  'https://placehold.co/1200x800/121216/F4F2ED?text=GTA+VI+Archive';

export const LEONIDA_REGIONS: LeonidaRegion[] = [
  {
    id: 'leonida-overview',
    nameAr: 'ليونيدا - نظرة عامة',
    nameEn: 'Leonida - Overview',
    image: PLACEHOLDER_IMAGE,
    biome: 'مناطق متنوعة',
    coordinates: 'Coordinates not confirmed',
    description:
      'ولاية ليونيدا هي العالم الخيالي الذي تدور فيه أحداث GTA VI. هذه البطاقة تعريفية وليست خريطة تفصيلية مؤكدة.',
    landmarks: [
      'Vice City',
      'مناطق طبيعية',
      'مناطق ريفية',
      'مناطق ساحلية',
    ],
    secretNote:
      'سيتم إضافة تفاصيل المناطق والمعالم بعد التحقق من المعلومات الرسمية.',
  },
];

// ==========================================
// TIMELINE EVENTS
// ==========================================

export interface TimelineEvent {
  id: string;
  dateLabel: string;
  phase: TimelinePhase;
  title: string;
  description: string;
  impact: string;
}

export const TIMELINE_EVENTS: TimelineEvent[] = [
  {
    id: 'gta6-development',
    dateLabel: 'فبراير 2022',
    phase: 'الماضي والأرشيف',
    title: 'تأكيد تطوير GTA VI',
    description:
      'أكدت Rockstar Games أن تطوير الجزء القادم من سلسلة Grand Theft Auto جارٍ.',
    impact: 'التأكيد الرسمي على استمرار تطوير اللعبة.',
  },
  {
    id: 'gta6-trailer-one',
    dateLabel: 'ديسمبر 2023',
    phase: 'الإعلانات الرسمية',
    title: 'إصدار العرض الأول',
    description:
      'نشرت Rockstar Games العرض الرسمي الأول للعبة GTA VI.',
    impact: 'تقديم أول نظرة رسمية على عالم اللعبة وشخصياتها.',
  },
  {
    id: 'gta6-trailer-two',
    dateLabel: 'مايو 2025',
    phase: 'الإعلانات الرسمية',
    title: 'إصدار العرض الثاني',
    description:
      'نشرت Rockstar Games العرض الرسمي الثاني للعبة.',
    impact: 'عرض المزيد من الشخصيات والمشاهد والعالم.',
  },
];

// ==========================================
// HERO MEDIA
// ==========================================
export const DOSSIER_ITEMS: DossierItem[] = [];

export const HERO_MEDIA = {
  image: PLACEHOLDER_IMAGE,
  caption: 'أرشيف مجتمع FICG - GTA VI',
};
