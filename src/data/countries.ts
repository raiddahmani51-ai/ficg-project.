
import type { CountryOption } from "../types/ficg";

export const DEFAULT_COUNTRIES: CountryOption[] = [
  {
    code: "DZ",
    nameAr: "الجزائر",
    nameEn: "Algeria",
    flag: "🇩🇿",
    neighbors: ["MA", "TN", "LY", "NE", "ML", "MR"],
    states: [
      "الجزائر العاصمة",
      "وهران",
      "تلمسان",
      "قسنطينة",
      "سطيف",
      "بجاية",
      "عنابة",
      "تيزي وزو",
      "باتنة",
      "البليدة",
      "مستغانم",
      "سيدي بلعباس",
      "تيارت",
      "بسكرة",
      "ورقلة",
      "الشلف",
      "جيجل",
      "غرداية"
    ]
  },
  {
    code: "MA",
    nameAr: "المغرب",
    nameEn: "Morocco",
    flag: "🇲🇦",
    neighbors: ["DZ", "EH"],
    states: ["الدار البيضاء", "الرباط", "مراكش", "طنجة", "فاس", "أكادير", "مكناس", "وجدة"]
  },
  {
    code: "TN",
    nameAr: "تونس",
    nameEn: "Tunisia",
    flag: "🇹🇳",
    neighbors: ["DZ", "LY"],
    states: ["تونس العاصمة", "سوسة", "صفاقس", "المنستير", "بنزرت", "القيروان", "قابس", "نابل"]
  },
  {
    code: "LY",
    nameAr: "ليبيا",
    nameEn: "Libya",
    flag: "🇱🇾",
    neighbors: ["DZ", "TN", "EG", "SD", "NE", "TD"],
    states: ["طرابلس", "بنغازي", "مصراتة", "سبها", "البيضاء", "طبرق", "زليتن"]
  },
  {
    code: "EG",
    nameAr: "مصر",
    nameEn: "Egypt",
    flag: "🇪🇬",
    neighbors: ["LY", "SD", "PS", "IL"],
    states: ["القاهرة", "الإسكندرية", "الجيزة", "الأقصر", "أسوان", "بورسعيد", "المنصورة", "شرم الشيخ"]
  },
  {
    code: "SA",
    nameAr: "السعودية",
    nameEn: "Saudi Arabia",
    flag: "🇸🇦",
    neighbors: ["JO", "IQ", "KW", "QA", "BH", "AE", "OM", "YE"],
    states: ["الرياض", "جدة", "مكة المكرمة", "المدينة المنورة", "الدمام", "الخبر", "الطائف", "أبها", "تبوك"]
  },
  {
    code: "AE",
    nameAr: "الإمارات",
    nameEn: "United Arab Emirates",
    flag: "🇦🇪",
    neighbors: ["SA", "OM"],
    states: ["دبي", "أبوظبي", "الشارقة", "عجمان", "العين", "رأس الخيمة", "الفجيرة"]
  },
  {
    code: "FR",
    nameAr: "فرنسا",
    nameEn: "France",
    flag: "🇫🇷",
    neighbors: ["BE", "DE", "CH", "IT", "ES", "LU"],
    states: ["باريس", "مارسيليا", "ليون", "نيس", "تولوز", "بوردو", "ليل", "نانت"]
  },
  {
    code: "US",
    nameAr: "الولايات المتحدة",
    nameEn: "United States",
    flag: "🇺🇸",
    neighbors: ["CA", "MX"],
    states: ["نيويورك", "كاليفورنيا", "تكساس", "فلوريدا", "واشنطن", "نيفادا", "إلينوي", "هاواي"]
  },
  {
    code: "GB",
    nameAr: "المملكة المتحدة",
    nameEn: "United Kingdom",
    flag: "🇬🇧",
    neighbors: ["IE"],
    states: ["لندن", "مانشستر", "ليفربول", "برمنغهام", "لندن الكبرى", "غلاسكو", "إدنبرة", "بريستول"]
  },
  {
    code: "TR",
    nameAr: "تركيا",
    nameEn: "Turkey",
    flag: "🇹🇷",
    neighbors: ["GR", "BG", "GE", "AM", "AZ", "IR", "IQ", "SY"],
    states: ["إسطنبول", "أنقرة", "إزمير", "أنطاليا", "بورصة", "طرابزون", "قونية", "أضنة"]
  },
  {
    code: "JP",
    nameAr: "اليابان",
    nameEn: "Japan",
    flag: "🇯🇵",
    neighbors: [],
    states: ["طوكيو", "أوساكا", "كيوتو", "يوكوهاما", "هيروشيما", "ناغويا", "سابورو", "فوكوكا"]
  },
  {
    code: "CN",
    nameAr: "الصين",
    nameEn: "China",
    flag: "🇨🇳",
    neighbors: ["RU", "MN", "KP", "VN", "LA", "MM", "IN", "NP", "BT", "PK", "AF", "TJ", "KG", "KZ"],
    states: ["بكين", "شنغهاي", "شنتشن", "قوانغتشو", "تشنغدو", "ووهان", "هانغتشو", "تشونغتشينغ"]
  }
];
