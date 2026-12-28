// Sprint 2 demo data of the mock server, mirroring the backend: the stamp kinds of seed_data and the
// transactions of backend/apps/services/demo_catalog.py (seed_demo_services, seed_demo_requests).
// Amounts are in new Syrian pounds. IN_PROGRESS requests are assigned to the first employee of the
// owning department.
import type { FieldType, FileType, RequestStatus, StampEmblem, StampType } from "@/api/contracts";

import type { MockService, MockServiceRequest, MockStampType, MockVersion } from "./db";

const hoursAgo = (hours: number) => new Date(Date.now() - hours * 3_600_000).toISOString();

const STAMP_SEED: [string, string, string, number, string, string, string, string, boolean][] = [
  [
    "FISCAL",
    "طابع مالي",
    "Fiscal stamp",
    3,
    "رسم الطابع المالي (المرسوم التشريعي 44 لعام 2005)؛ 300 ل.س قديمة في جدول رسوم السجل المدني.",
    "Fiscal stamp duty (Legislative Decree 44 of 2005); 300 old SYP in the civil-registry fee table.",
    "#1A9FB0",
    "column",
    true,
  ],
  [
    "LOCAL",
    "طابع الإدارة المحلية",
    "Local administration stamp",
    1,
    "رسم محلي لصالح الوحدة الإدارية؛ 100 ل.س قديمة في جدول رسوم السجل المدني.",
    "Local fee for the administrative unit; 100 old SYP in the civil-registry fee table.",
    "#2F8FD0",
    "tower",
    true,
  ],
  [
    "RED_CRESCENT",
    "طابع الهلال الأحمر",
    "Red Crescent stamp",
    2,
    "القانون 8 لعام 2004؛ 200 ل.س قديمة في جدول رسوم السجل المدني.",
    "Law 8 of 2004; 200 old SYP in the civil-registry fee table.",
    "#B3261E",
    "crescent",
    true,
  ],
  [
    "MILITARY_SUPPORT",
    "طابع المساهمة العسكرية",
    "Military support stamp",
    5,
    "طابع دعم المجهود الحربي على المعاملات الرسمية. قيمة تجريبية.",
    "Military support stamp on official transactions. Demonstration value.",
    "#C2185B",
    "eagle",
    true,
  ],
  [
    "RECONSTRUCTION",
    "طابع إعادة الإعمار",
    "Reconstruction stamp",
    5,
    "رسم إعادة الإعمار على المعاملات. قيمة تجريبية.",
    "Reconstruction levy on transactions. Demonstration value.",
    "#AD1457",
    "column",
    true,
  ],
  [
    "BAR_ASSOCIATION",
    "طابع نقابة المحامين",
    "Bar Association stamp",
    5,
    "طابع صندوق التقاعد والوفاة لنقابة المحامين على الوكالات والدعاوى. قيمة تجريبية.",
    "Bar Association retirement and death fund stamp on powers of attorney and lawsuits. Demonstration value.",
    "#33415C",
    "scales",
    true,
  ],
  [
    "CONSULAR",
    "طابع قنصلي",
    "Consular stamp",
    25,
    "رسم تصديق الوثائق للاستعمال خارج سوريا. قيمة تجريبية.",
    "Fee for certifying documents for use outside Syria. Demonstration value.",
    "#D81B60",
    "shield",
    true,
  ],
  [
    "GENERAL_SECURITY",
    "طابع الأمن العام",
    "General Security stamp",
    10,
    "رسم معاملات الهجرة والجوازات والإقامة. قيمة تجريبية.",
    "Fee for immigration, passport and residence transactions. Demonstration value.",
    "#2E7D32",
    "shield",
    true,
  ],
];

/** The stamp kinds of seed_data; the photos are copies of backend/seed_assets/stamps in public/stamps. */
export function createStampTypesSeed(): MockStampType[] {
  return STAMP_SEED.map(
    ([code, name, nameEn, price, description, descriptionEn, color, emblem, photo], index) => ({
      id: index + 1,
      code,
      name,
      name_en: nameEn,
      price,
      description,
      description_en: descriptionEn,
      image_url: photo ? `/stamps/${code.toLowerCase()}.jpg` : null,
      color,
      emblem: emblem as StampEmblem,
      is_active: true,
      order: index + 1,
      service_count: 0,
      active_service_count: 0,
      updated_at: hoursAgo(24 * 30),
    }),
  );
}

const STAMP_ID: Record<string, number> = { FISCAL: 1, LOCAL: 2, RED_CRESCENT: 3 };
const ALL: FileType[] = ["PDF", "JPG", "PNG"];
const PHOTO: FileType[] = ["JPG", "PNG"];
const PURPOSES = ["معاملة رسمية", "سفر", "زواج", "تسجيل في مدرسة أو جامعة", "أخرى"];

type FieldSeed = [
  label: string,
  type: FieldType,
  required: boolean,
  options: string[],
  sample: string | number,
];
type AttachmentSeed = [
  name: string,
  description: string,
  types: FileType[],
  sizeMb: number,
  required: boolean,
];
interface ServiceSeed {
  department: number;
  name: string;
  description: string;
  days: number;
  fee: number;
  stamps: Record<string, number>;
  fields: FieldSeed[];
  attachments: AttachmentSeed[];
}

const CATALOG: ServiceSeed[] = [
  {
    department: 1,
    name: "تسجيل عقد إيجار",
    description:
      "تسجيل عقد إيجار سكني أو تجاري أو مهني أو صناعي لدى الوحدة الإدارية، وفق قرار وزارة الداخلية 951 الذي يوجب تسجيل عقود الإيجار.",
    days: 3,
    fee: 15,
    stamps: { FISCAL: 2, LOCAL: 1, RED_CRESCENT: 1 },
    fields: [
      ["عنوان العقار", "TEXT", true, [], "دمشق - المزة - شارع الجلاء - بناء 12"],
      ["المنطقة العقارية ورقم العقار", "TEXT", true, [], "المزة - العقار 2154/3"],
      ["نوع الإيجار", "LIST", true, ["سكني", "تجاري", "مهني", "صناعي"], "سكني"],
      ["مدة العقد بالأشهر", "NUMBER", true, [], 12],
      ["الأجرة الشهرية بالليرة السورية", "NUMBER", true, [], 3500],
      ["تاريخ بدء العقد", "DATE", true, [], "2026-11-01"],
    ],
    attachments: [
      ["عقد الإيجار موقّعاً من الطرفين", "", ALL, 5, true],
      ["إثبات ملكية العقار", "بيان قيد عقاري، أو عقد الجمعية السكنية أو مؤسسة الإسكان", ALL, 5, true],
      ["صورة البطاقة الشخصية للمؤجر", "", ALL, 3, true],
      ["صورة البطاقة الشخصية للمستأجر", "", ALL, 3, true],
      ["آخر إيصال كهرباء أو براءة ذمة من مؤسسة الكهرباء", "", ALL, 3, true],
      ["براءة ذمة مالية للطرفين", "من مديرية المالية", ALL, 3, true],
      ["وكالة مصدّقة", "إن كان أحد الطرفين وكيلاً، على ألا يتجاوز تصديقها ثلاثة أشهر", ALL, 5, false],
    ],
  },
  {
    department: 1,
    name: "ترخيص مؤقت لمحل تجاري",
    description: "ترخيص مؤقت لممارسة نشاط تجاري في محل ضمن حدود المدينة إلى حين صدور الترخيص الدائم.",
    days: 10,
    fee: 100,
    stamps: { FISCAL: 2, RED_CRESCENT: 1 },
    fields: [
      ["اسم المحل التجاري", "TEXT", true, [], "بقالية الياسمين"],
      ["نوع النشاط", "LIST", true, ["مواد غذائية", "ألبسة", "مطعم أو مقهى", "خدمات", "أخرى"], "مواد غذائية"],
      ["عنوان المحل", "TEXT", true, [], "دمشق - ركن الدين - شارع أسد الدين"],
      ["مساحة المحل بالمتر المربع", "NUMBER", true, [], 40],
    ],
    attachments: [
      ["وثيقة حق الانتفاع", "سند ملكية المحل أو عقد إيجار مسجل", ALL, 5, true],
      ["صورة البطاقة الشخصية", "", ALL, 3, true],
      ["البطاقة الصحية", "", ALL, 3, true],
      ["براءة ذمة", "", ALL, 3, true],
      ["سند تعهد موثّق لدى الكاتب بالعدل", "", ALL, 5, true],
    ],
  },
  {
    department: 1,
    name: "سند إقامة",
    description: "وثيقة تثبت مكان سكن المواطن ضمن حدود الوحدة الإدارية.",
    days: 2,
    fee: 3,
    stamps: { FISCAL: 1, LOCAL: 1 },
    fields: [
      ["الحي", "TEXT", true, [], "باب توما"],
      ["العنوان التفصيلي", "TEXT", true, [], "دمشق - باب توما - حارة الجوّانية - بناء 4"],
      ["مدة الإقامة بالسنوات", "NUMBER", false, [], 6],
      ["الغاية من السند", "LIST", true, PURPOSES, "معاملة رسمية"],
    ],
    attachments: [
      ["إثبات السكن", "عقد إيجار مسجل أو سند ملكية", ALL, 5, true],
      ["فاتورة كهرباء أو مياه حديثة", "", ALL, 3, false],
    ],
  },
  {
    department: 2,
    name: "تجديد إجازة السوق",
    description: "تجديد إجازة سوق منتهية أو قاربت على الانتهاء، بعد فحص طبي للنظر والسمع في مركز معتمد.",
    days: 7,
    fee: 2000,
    stamps: { FISCAL: 2, RED_CRESCENT: 1 },
    fields: [
      ["رقم إجازة السوق", "TEXT", true, [], "1234567"],
      ["فئة الإجازة", "LIST", true, ["خاصة", "عامة", "دراجة نارية", "آليات ثقيلة"], "خاصة"],
      ["تاريخ انتهاء الإجازة", "DATE", true, [], "2026-12-15"],
    ],
    attachments: [
      ["صورة البطاقة الشخصية", "سارية المفعول", ALL, 3, true],
      ["صورتان شخصيتان حديثتان", "بخلفية بيضاء", PHOTO, 2, true],
      ["إجازة السوق القديمة", "", ALL, 3, true],
      ["تقرير الفحص الطبي", "فحص النظر والسمع من مركز معتمد", ALL, 5, true],
    ],
  },
  {
    department: 2,
    name: "بدل ضائع لإجازة السوق",
    description: "إصدار إجازة سوق بدل الإجازة الضائعة أو التالفة.",
    days: 7,
    fee: 1500,
    stamps: { FISCAL: 2, RED_CRESCENT: 1 },
    fields: [
      ["رقم إجازة السوق المفقودة", "TEXT", false, [], "7654321"],
      ["فئة الإجازة", "LIST", true, ["خاصة", "عامة", "دراجة نارية", "آليات ثقيلة"], "عامة"],
      ["سبب الطلب", "LIST", true, ["ضياع", "تلف"], "ضياع"],
    ],
    attachments: [
      ["صورة البطاقة الشخصية", "سارية المفعول", ALL, 3, true],
      ["صورتان شخصيتان حديثتان", "بخلفية بيضاء", PHOTO, 2, true],
      ["ضبط الشرطة بالضياع أو الإجازة التالفة", "", ALL, 5, true],
    ],
  },
  {
    department: 3,
    name: "بيان عائلي",
    description: "بيان بأفراد الأسرة المسجلين على قيد رب الأسرة في السجل المدني.",
    days: 1,
    fee: 5,
    stamps: { FISCAL: 1, LOCAL: 2, RED_CRESCENT: 1 },
    fields: [
      ["اسم رب الأسرة", "TEXT", true, [], "محمود المصري"],
      ["محل القيد ورقمه", "TEXT", false, [], "دمشق - الميدان - 215"],
      ["الغاية من البيان", "LIST", true, PURPOSES, "معاملة رسمية"],
    ],
    attachments: [["صورة البطاقة الأسرية", "إن وُجدت", ALL, 3, false]],
  },
  {
    department: 3,
    name: "إخراج قيد فردي",
    description: "وثيقة بالبيانات المدنية لشخص واحد كما هي مسجلة في السجل المدني.",
    days: 1,
    fee: 5,
    stamps: { FISCAL: 1, LOCAL: 2, RED_CRESCENT: 1 },
    fields: [
      ["اسم الأم", "TEXT", true, [], "فاطمة"],
      ["محل القيد ورقمه", "TEXT", false, [], "دمشق - الميدان - 215"],
      ["الغاية من الإخراج", "LIST", true, PURPOSES, "سفر"],
    ],
    attachments: [],
  },
  {
    department: 3,
    name: "بيان زواج",
    description: "بيان بواقعة الزواج المسجلة في السجل المدني.",
    days: 1,
    fee: 5,
    stamps: { FISCAL: 1, LOCAL: 2, RED_CRESCENT: 1 },
    fields: [
      ["اسم الزوج", "TEXT", true, [], "أحمد المصري"],
      ["اسم الزوجة", "TEXT", true, [], "سلمى يوسف"],
      ["تاريخ تسجيل الزواج", "DATE", false, [], "2020-06-14"],
    ],
    attachments: [],
  },
];

const SAMPLES = new Map<number, Map<string, string | number>>();

/** ServiceVersionService.definition: the form, the documents, the fee and the stamps, frozen (FR-SRV-05). */
export function snapshot(service: MockService, number: number, stampTypes: StampType[]): MockVersion {
  return {
    number,
    fields: structuredClone(service.fields),
    attachments: structuredClone(service.attachments),
    fee: service.fee,
    stamps: service.stamps.flatMap((choice) => {
      const stamp = stampTypes.find((candidate) => candidate.id === choice.stamp_type_id);
      return stamp
        ? [{ code: stamp.code, name: stamp.name, price: stamp.price, quantity: choice.quantity }]
        : [];
    }),
  };
}

export function createServicesSeed(): MockService[] {
  let itemId = 1;
  SAMPLES.clear();
  const stampTypes = createStampTypesSeed();
  return CATALOG.map((seed, index) => {
    const id = index + 1;
    SAMPLES.set(id, new Map(seed.fields.map(([label, , , , sample]) => [label, sample])));
    const fields = seed.fields.map(([label, field_type, is_required, options], order) => ({
      id: itemId++,
      label,
      field_type,
      is_required,
      help_text: "",
      options,
      order: order + 1,
    }));
    const stamps = Object.entries(seed.stamps).map(([code, quantity]) => ({
      stamp_type_id: STAMP_ID[code],
      quantity,
    }));
    const service: MockService = {
      id,
      department_id: seed.department,
      name: seed.name,
      description: seed.description,
      completion_days: seed.days,
      fee: seed.fee,
      stamps,
      status: "ACTIVE",
      suspended_by_admin: false,
      suspension_reason: "",
      current_version: 1,
      created_at: hoursAgo(24 * 10),
      updated_at: hoursAgo(24 * 10),
      fields,
      attachments: seed.attachments.map(
        ([name, description, allowed_types, max_size_mb, is_required], order) => ({
          id: itemId++,
          name,
          description,
          allowed_types,
          max_size_mb,
          is_required,
          order: order + 1,
        }),
      ),
      versions: [],
    };
    service.versions.push(snapshot(service, 1, stampTypes));
    return service;
  });
}

// The first employee of each department (createSeedState): Municipality 5, Traffic 8, Civil Registry 10.
const FIRST_EMPLOYEE: Record<number, number> = { 1: 5, 2: 8, 3: 10 };
const STATUSES: RequestStatus[] = ["IN_PROGRESS", "IN_PROGRESS", "NEW"];

export function createRequestsSeed(services: MockService[]): MockServiceRequest[] {
  const requests: MockServiceRequest[] = [];
  let id = 0;
  let attachmentId = 1;
  for (const item of services) {
    const samples = SAMPLES.get(item.id) ?? new Map<string, string | number>();
    STATUSES.forEach((status, index) => {
      id += 1;
      const citizen = index % 2 ? 12 : 11;
      const submitted = hoursAgo(24 * (30 - id));
      const employee = status === "IN_PROGRESS" ? FIRST_EMPLOYEE[item.department_id] : null;
      requests.push({
        id,
        reference_number: `REQ-${new Date().getFullYear()}-${String(id).padStart(6, "0")}`,
        citizen_id: citizen,
        service_id: item.id,
        version: 1,
        department_id: item.department_id,
        status,
        assigned_to: employee,
        form_data: Object.fromEntries(
          item.fields.map((field) => [
            String(field.id),
            samples.get(field.label) ?? field.options[0] ?? "قيمة تجريبية",
          ]),
        ),
        rejection_reason: "",
        has_result_document: false,
        appointment_at: null,
        appointment_notes: "",
        created_at: submitted,
        submitted_at: submitted,
        closed_at: null,
        due_at: addWorkingDays(submitted, item.completion_days),
        overdue_alerted_at: null,
        attachments: item.attachments
          .filter((attachment) => attachment.is_required)
          .map((attachment) => ({
            id: attachmentId++,
            name: attachment.name,
            uploaded_at: submitted,
            requirement_id: attachment.id,
            document_request_id: null,
            item_index: null,
          })),
        history: [
          { from_status: null, to_status: "NEW", changed_by: citizen, note: "", created_at: submitted },
          ...(employee
            ? [
                {
                  from_status: "NEW" as const,
                  to_status: status,
                  changed_by: employee,
                  note: "",
                  created_at: hoursAgo(24 * (29 - id)),
                },
              ]
            : []),
        ],
        document_requests: [],
        notes: [],
      });
    });
  }
  return requests;
}

const WEEKEND = [5, 6]; // the center works Sunday to Thursday (shared/utils/working_days.py)

/** The due date of a request (FR-NTF-04): its submission plus the service's completion time in working days. */
export function addWorkingDays(start: string, days: number): string {
  const current = new Date(start);
  for (let remaining = days; remaining > 0;) {
    current.setDate(current.getDate() + 1);
    if (!WEEKEND.includes(current.getDay())) remaining -= 1;
  }
  return current.toISOString();
}
