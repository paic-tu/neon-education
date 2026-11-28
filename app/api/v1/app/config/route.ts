import { NextResponse } from "next/server"

export const dynamic = "force-dynamic"

/** إعدادات الإقلاع: أقل إصدار مدعوم وحالة الصيانة ومفاتيح الميزات */
export async function GET() {
  return NextResponse.json({
    minSupportedVersion: process.env.MOBILE_MIN_VERSION || "1.0.0",
    latestVersion: process.env.MOBILE_LATEST_VERSION || "1.0.0",
    maintenance: process.env.MOBILE_MAINTENANCE === "1",
    maintenanceMessage: process.env.MOBILE_MAINTENANCE_MESSAGE || null,
    features: {
      community: process.env.MOBILE_FEATURE_COMMUNITY === "1",
      iap: Boolean(process.env.MOBILE_IAP_COURSE_IDS),
      downloads: false,
    },
  })
}
