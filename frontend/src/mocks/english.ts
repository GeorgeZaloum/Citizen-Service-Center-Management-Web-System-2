// English of the mock data. The real server stores it when the Arabic is written (machine
// translation reviewed by its author); the mock reads it from a copy of the backend's reviewed
// translation memory (backend/seed_assets/translation_memory.json) plus the mock-only names below.
import memory from "./translation-memory.json";

const MOCK_ONLY: Record<string, string> = {
  البلدية: "Municipality",
  المرور: "Traffic",
  "السجل المدني": "Civil Registry",
  "الشؤون الاجتماعية": "Social Affairs",
  "الأملاك العامة": "Public Property",
  "الخدمات الفنية": "Technical Services",
  "مديرية البلدية": "Municipality Directorate",
  "مديرية النقل والمرور": "Transport and Traffic Directorate",
  "مديرية الشؤون المدنية": "Civil Affairs Directorate",
  "مديرية الشؤون الاجتماعية": "Social Affairs Directorate",
  "مديرية الأملاك": "Property Directorate",
  "مديرية الخدمات الفنية": "Technical Services Directorate",
  "عقود الإيجار ورخص البناء والخدمات المحلية.": "Lease contracts, building permits and local services.",
  "تسجيل المركبات ورخص القيادة.": "Vehicle registration and driving licences.",
  "قيود الأحوال المدنية والبيانات العائلية.": "Civil status records and family statements.",
  "قسم تجريبي موقوف بلا حسابات، يمكن حذفه.":
    "A suspended demo department without accounts; it can be deleted.",
  "قسم تجريبي موقوف مرتبط بطلبات، يُؤرشف بدل حذفه.":
    "A suspended demo department with requests; it is archived instead of deleted.",
  "قسم جديد لم يُعيَّن له مدير بعد.": "A new department without a manager yet.",
};

const MEMORY = memory as Record<string, string>;

/** The English of an Arabic text of the mock data, or "" when it has none (the page then shows the Arabic). */
export function en(text: string | null | undefined): string {
  const key = (text ?? "").trim();
  if (!key) return "";
  return MEMORY[key] ?? MOCK_ONLY[key] ?? "";
}

export const enList = (items: readonly string[]) => items.map((item) => en(item));
