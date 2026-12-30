import AccountBalanceRounded from "@mui/icons-material/AccountBalanceOutlined";
import AccountBalanceWalletRounded from "@mui/icons-material/AccountBalanceWalletOutlined";
import AgricultureRounded from "@mui/icons-material/AgricultureOutlined";
import ApartmentRounded from "@mui/icons-material/ApartmentOutlined";
import ApprovalRounded from "@mui/icons-material/ApprovalOutlined";
import BadgeRounded from "@mui/icons-material/BadgeOutlined";
import BoltRounded from "@mui/icons-material/BoltOutlined";
import BuildRounded from "@mui/icons-material/BuildOutlined";
import CellTowerRounded from "@mui/icons-material/CellTowerOutlined";
import ChildCareRounded from "@mui/icons-material/ChildCareOutlined";
import ConstructionRounded from "@mui/icons-material/ConstructionOutlined";
import DescriptionRounded from "@mui/icons-material/DescriptionOutlined";
import DirectionsBusRounded from "@mui/icons-material/DirectionsBusOutlined";
import DirectionsCarRounded from "@mui/icons-material/DirectionsCarOutlined";
import ElderlyRounded from "@mui/icons-material/ElderlyOutlined";
import EngineeringRounded from "@mui/icons-material/EngineeringOutlined";
import FactoryRounded from "@mui/icons-material/FactoryOutlined";
import FamilyRestroomRounded from "@mui/icons-material/FamilyRestroomOutlined";
import FingerprintRounded from "@mui/icons-material/FingerprintOutlined";
import FlightTakeoffRounded from "@mui/icons-material/FlightTakeoffOutlined";
import GavelRounded from "@mui/icons-material/GavelOutlined";
import HealthAndSafetyRounded from "@mui/icons-material/HealthAndSafetyOutlined";
import HistoryEduRounded from "@mui/icons-material/HistoryEduOutlined";
import HomeWorkRounded from "@mui/icons-material/HomeWorkOutlined";
import LocalHospitalRounded from "@mui/icons-material/LocalHospitalOutlined";
import LocalPostOfficeRounded from "@mui/icons-material/LocalPostOfficeOutlined";
import LocationCityRounded from "@mui/icons-material/LocationCityOutlined";
import MapRounded from "@mui/icons-material/MapOutlined";
import MilitaryTechRounded from "@mui/icons-material/MilitaryTechOutlined";
import MosqueRounded from "@mui/icons-material/MosqueOutlined";
import MuseumRounded from "@mui/icons-material/MuseumOutlined";
import ParkRounded from "@mui/icons-material/ParkOutlined";
import QueryStatsRounded from "@mui/icons-material/QueryStatsOutlined";
import ReceiptLongRounded from "@mui/icons-material/ReceiptLongOutlined";
import SchoolRounded from "@mui/icons-material/SchoolOutlined";
import ShieldRounded from "@mui/icons-material/ShieldOutlined";
import SportsSoccerRounded from "@mui/icons-material/SportsSoccerOutlined";
import StorefrontRounded from "@mui/icons-material/StorefrontOutlined";
import SupportAgentRounded from "@mui/icons-material/SupportAgentOutlined";
import TranslateRounded from "@mui/icons-material/TranslateOutlined";
import TravelExploreRounded from "@mui/icons-material/TravelExploreOutlined";
import VerifiedRounded from "@mui/icons-material/VerifiedOutlined";
import VolunteerActivismRounded from "@mui/icons-material/VolunteerActivismOutlined";
import WaterDropRounded from "@mui/icons-material/WaterDropOutlined";
import WorkRounded from "@mui/icons-material/WorkOutlined";
import WorkspacePremiumRounded from "@mui/icons-material/WorkspacePremiumOutlined";
import type { SvgIconComponent } from "@mui/icons-material";

import type { Schemas } from "@/api/contracts";

// The signs a department can carry on the public pages. The keys are the server's fixed set
// (backend apps/departments/models/department_icons.py, same order); the System Administrator
// picks one in the department form, and the landing page and the catalog draw it.

export type DepartmentIcon = Schemas["IconEnum"];

export const DEPARTMENT_ICONS: {
  key: DepartmentIcon;
  label: string;
  labelEn: string;
  Icon: SvgIconComponent;
}[] = [
  { key: "general", label: "عام", labelEn: "General", Icon: AccountBalanceRounded },
  { key: "civil_registry", label: "السجل المدني", labelEn: "Civil registry", Icon: BadgeRounded },
  { key: "family", label: "الأسرة", labelEn: "Family", Icon: FamilyRestroomRounded },
  {
    key: "identity",
    label: "الهوية والبصمة",
    labelEn: "Identity and fingerprints",
    Icon: FingerprintRounded,
  },
  {
    key: "passports",
    label: "الهجرة والجوازات",
    labelEn: "Immigration and passports",
    Icon: FlightTakeoffRounded,
  },
  { key: "traffic", label: "المرور والمركبات", labelEn: "Traffic and vehicles", Icon: DirectionsCarRounded },
  { key: "transport", label: "النقل", labelEn: "Transport", Icon: DirectionsBusRounded },
  { key: "municipality", label: "البلدية", labelEn: "Municipality", Icon: LocationCityRounded },
  { key: "housing", label: "الإسكان", labelEn: "Housing", Icon: ApartmentRounded },
  { key: "construction", label: "رخص البناء", labelEn: "Building permits", Icon: ConstructionRounded },
  { key: "engineering", label: "الهندسة", labelEn: "Engineering", Icon: EngineeringRounded },
  { key: "technical_services", label: "الخدمات الفنية", labelEn: "Technical services", Icon: BuildRounded },
  { key: "real_estate", label: "العقارات", labelEn: "Real estate", Icon: HomeWorkRounded },
  { key: "land_registry", label: "السجل العقاري", labelEn: "Land registry", Icon: MapRounded },
  { key: "finance", label: "المالية", labelEn: "Finance", Icon: AccountBalanceWalletRounded },
  { key: "tax", label: "الضرائب والرسوم", labelEn: "Taxes and fees", Icon: ReceiptLongRounded },
  { key: "stamps", label: "الطوابع والتصديق", labelEn: "Stamps and certification", Icon: ApprovalRounded },
  { key: "justice", label: "العدل والقضاء", labelEn: "Justice and courts", Icon: GavelRounded },
  { key: "notary", label: "الكاتب بالعدل", labelEn: "Notary", Icon: HistoryEduRounded },
  { key: "health", label: "الصحة", labelEn: "Health", Icon: LocalHospitalRounded },
  { key: "insurance", label: "التأمينات", labelEn: "Insurance", Icon: HealthAndSafetyRounded },
  { key: "pensions", label: "المعاشات", labelEn: "Pensions", Icon: ElderlyRounded },
  {
    key: "social_affairs",
    label: "الشؤون الاجتماعية",
    labelEn: "Social affairs",
    Icon: VolunteerActivismRounded,
  },
  { key: "childhood", label: "الطفولة", labelEn: "Childhood", Icon: ChildCareRounded },
  { key: "education", label: "التربية والتعليم", labelEn: "Education", Icon: SchoolRounded },
  { key: "labor", label: "العمل", labelEn: "Labour", Icon: WorkRounded },
  { key: "commerce", label: "التجارة", labelEn: "Commerce", Icon: StorefrontRounded },
  { key: "industry", label: "الصناعة", labelEn: "Industry", Icon: FactoryRounded },
  { key: "agriculture", label: "الزراعة", labelEn: "Agriculture", Icon: AgricultureRounded },
  { key: "water", label: "المياه", labelEn: "Water", Icon: WaterDropRounded },
  { key: "electricity", label: "الكهرباء", labelEn: "Electricity", Icon: BoltRounded },
  { key: "telecom", label: "الاتصالات", labelEn: "Telecommunications", Icon: CellTowerRounded },
  { key: "post", label: "البريد", labelEn: "Post", Icon: LocalPostOfficeRounded },
  { key: "environment", label: "البيئة", labelEn: "Environment", Icon: ParkRounded },
  { key: "tourism", label: "السياحة", labelEn: "Tourism", Icon: TravelExploreRounded },
  { key: "culture", label: "الثقافة والآثار", labelEn: "Culture and antiquities", Icon: MuseumRounded },
  { key: "religious_affairs", label: "الأوقاف", labelEn: "Religious endowments", Icon: MosqueRounded },
  { key: "youth_sports", label: "الشباب والرياضة", labelEn: "Youth and sports", Icon: SportsSoccerRounded },
  { key: "security", label: "الأمن العام", labelEn: "Public security", Icon: ShieldRounded },
  { key: "military_service", label: "خدمة العلم", labelEn: "Military service", Icon: MilitaryTechRounded },
  { key: "documents", label: "الوثائق", labelEn: "Documents", Icon: DescriptionRounded },
  { key: "certificates", label: "الشهادات", labelEn: "Certificates", Icon: WorkspacePremiumRounded },
  { key: "licenses", label: "التراخيص", labelEn: "Licences", Icon: VerifiedRounded },
  {
    key: "complaints",
    label: "الشكاوى والاستعلام",
    labelEn: "Complaints and inquiries",
    Icon: SupportAgentRounded,
  },
  { key: "translation", label: "الترجمة", labelEn: "Translation", Icon: TranslateRounded },
  { key: "statistics", label: "الإحصاء", labelEn: "Statistics", Icon: QueryStatsRounded },
];

const BY_KEY = new Map(DEPARTMENT_ICONS.map((item) => [item.key, item]));

/** The icon component of a key; the general sign for an unknown or missing one. */
export function departmentIcon(key: string | null | undefined): SvgIconComponent {
  return BY_KEY.get(key as DepartmentIcon)?.Icon ?? AccountBalanceRounded;
}
