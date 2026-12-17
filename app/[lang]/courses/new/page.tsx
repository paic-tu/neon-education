import { redirect } from "next/navigation"
import { getCurrentUser } from "@/lib/auth"

export default async function NewCoursePage({ params }: { params: Promise<{ lang: string }> }) {
  const lang = (await params).lang === "en" ? "en" : "ar"
  const user = await getCurrentUser()
  if (!user) redirect(`/${lang}/auth/login?callbackUrl=/${lang}/courses/new`)
  if (user.role === "instructor") redirect(`/${lang}/instructor/courses/new`)
  if (user.role === "admin" || user.role === "manager") redirect(`/${lang}/admin/courses/new`)
  redirect(`/${lang}/courses`)
}
