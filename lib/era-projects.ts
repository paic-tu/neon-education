import { Activity, HeartPulse, Leaf, Mountain, Thermometer, Watch, Waves } from "lucide-react"

export const eraProjects = [
  { id: "oasis", number: "01", name: "OASIS", icon: Leaf, description: {
    ar: "روبوت ذكي ذاتي التشغيل لرصد البيئة والنباتات ودعم حلول التشجير والاستدامة البيئية.",
    en: "An autonomous robot that monitors the environment and plant life to support tree planting and environmental sustainability.",
  }},
  { id: "endosens", number: "02", name: "EndoSens", icon: HeartPulse, description: {
    ar: "تطبيق تقني يهتم بصحة المرأة ويساهم في التوعية والكشف المبكر عن الأمراض النسائية وتحليل صور الأشعة.",
    en: "A women's health app that supports awareness, early detection of gynecological conditions and analysis of medical images.",
  }},
  { id: "aquaventure", number: "03", name: "Aquaventure", icon: Waves, description: {
    ar: "غواصة ذاتية التشغيل مخصصة للاستكشاف والمراقبة وجمع البيانات البحرية.",
    en: "An autonomous submarine designed for underwater exploration, monitoring and marine data collection.",
  }},
  { id: "myelink", number: "04", name: "Myelink", icon: Activity, description: {
    ar: "منصة ذكية لمتابعة الحالة الصحية لمرضى التصلب المتعدد عن بُعد ودعم مقدمي الرعاية الصحية.",
    en: "A smart platform that helps healthcare providers remotely monitor the health of people living with multiple sclerosis.",
  }},
  { id: "mirsad", number: "05", name: "مِرصاد", icon: Mountain, description: {
    ar: "نظام ذكي للتنبؤ بمخاطر الانهيارات الأرضية وعرض المناطق المعرّضة للخطر عبر خريطة تفاعلية.",
    en: "A system that predicts landslide risks and displays vulnerable areas on an interactive map.",
  }},
  { id: "awj", number: "06", name: "سوار أَوْج – AWJ", icon: Watch, description: {
    ar: "سوار ذكي يتتبّع حركات الصلاة ويحسب الركعات والسجدات وينبّه المصلي عند السهو.",
    en: "A smart wristband that tracks prayer movements, counts prayer cycles and prostrations, and alerts the wearer to an oversight.",
  }},
  { id: "wathq", number: "07", name: "وثق – WATHQ", icon: Thermometer, description: {
    ar: "نظام رقمي لإدارة الجودة وسلامة الغذاء ومراقبة درجات الحرارة وتواريخ الصلاحية.",
    en: "A digital system for quality management and food safety that monitors temperatures and expiry dates.",
  }},
] as const
