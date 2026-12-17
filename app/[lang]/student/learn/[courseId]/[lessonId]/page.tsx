import { getCurrentUser } from "@/lib/auth"
import { getLearningData, getUserLessonNotes, getQuizById, getQuizSubmission } from "@/lib/db/queries"
import { redirect, notFound } from "next/navigation"
import { CurriculumSidebar } from "@/components/learn/curriculum-sidebar"
import { MobileCurriculumSidebar } from "@/components/learn/mobile-curriculum-sidebar"
import { LessonNavButtons } from "@/components/learn/lesson-nav-buttons"
import { LessonContent } from "@/components/learn/lesson-content"

export default async function LearningPage({ 
  params 
}: { 
  params: Promise<{ lang: string; courseId: string; lessonId: string }> 
}) {
  const { lang, courseId, lessonId } = await params
  const user = await getCurrentUser()
  
  if (!user || !["student", "instructor", "admin"].includes(user.role)) {
    // redirect(`/${lang}/auth/login`)
    return null
  }

  const [data, lessonNotes] = await Promise.all([
    getLearningData(user.id, courseId, lessonId, user.role),
    getUserLessonNotes(user.id, lessonId)
  ])

  if (data.error || !data.course || !data.currentLesson) {
    // Handle specific errors (not enrolled vs not found)
    if (data.error === "Not enrolled") {
      redirect(`/${lang}/courses/${courseId}`)
    }
    return notFound()
  }

  const { course, courseContent, currentLesson, userProgress, navigation } = data
  const isAr = lang === "ar"
  const courseAny = course as any
  const currentLessonAny = currentLesson as any
  const completedLessons = (userProgress as any)?.completedLessons ?? []
  const progress = (userProgress as any)?.progress ?? 0
  const prevLessonId = (navigation as any)?.prev?.id ?? null
  const nextLessonId = (navigation as any)?.next?.id ?? null
  const isCurrentLessonCompleted = completedLessons.includes(currentLessonAny.id)
  const canAdvance = Boolean(nextLessonId)

  // const lessonNotes = await getUserLessonNotes(user.id, currentLessonAny.id)

  let quiz = null
  let quizSubmission = null

  if (currentLessonAny.contentType === 'quiz' || currentLessonAny.type === 'quiz') {
    const quizId = currentLessonAny.quizConfig?.quizId
    if (quizId) {
      quiz = await getQuizById(quizId)
      quizSubmission = await getQuizSubmission(quizId, user.id)
    }
  }

  const currentLessonMapped = {
    ...currentLessonAny,
    type: currentLessonAny.contentType || currentLessonAny.type,
    titleEn: currentLessonAny.title_en ?? currentLessonAny.titleEn,
    titleAr: currentLessonAny.title_ar ?? currentLessonAny.titleAr,
    descriptionEn: currentLessonAny.description_en ?? currentLessonAny.descriptionEn,
    descriptionAr: currentLessonAny.description_ar ?? currentLessonAny.descriptionAr,
    contentEn: currentLessonAny.content_en ?? currentLessonAny.contentEn,
    contentAr: currentLessonAny.content_ar ?? currentLessonAny.contentAr,
    videoUrl: currentLessonAny.video_url ?? currentLessonAny.videoUrl,
    thumbnailUrl: currentLessonAny.thumbnail_url ?? currentLessonAny.thumbnailUrl,
    durationMinutes: currentLessonAny.duration_minutes ?? currentLessonAny.durationMinutes,
  }

  // Transform data for CurriculumSidebar
  const sidebarCourse = {
    id: courseAny.id,
    isLive: courseAny.isLive,
    titleEn: courseAny.title_en ?? courseAny.titleEn,
    titleAr: courseAny.title_ar ?? courseAny.titleAr,
    modules: courseContent.map((module: any) => ({
      id: module.id,
      titleEn: module.title_en ?? module.titleEn,
      titleAr: module.title_ar ?? module.titleAr,
      lessons: module.lessons.map((lesson: any) => ({
        id: lesson.id,
        type: lesson.type,
        titleEn: lesson.title_en ?? lesson.titleEn,
        titleAr: lesson.title_ar ?? lesson.titleAr,
        durationMinutes: lesson.duration_minutes ?? lesson.durationMinutes,
        progress: completedLessons.includes(lesson.id) ? [{ isCompleted: true }] : []
      }))
    }))
  }

  return (
    <div dir={isAr ? "rtl" : "ltr"} className="flex h-full min-h-0 overflow-hidden bg-gradient-to-b from-primary/5 via-muted/30 to-background">
      {/* Sidebar - Desktop */}
      <CurriculumSidebar
        course={sidebarCourse}
        currentLessonId={currentLessonAny.id}
        lang={lang}
        className="hidden w-72 border-e xl:flex 2xl:w-80"
        progress={progress}
        prevLessonId={prevLessonId}
        nextLessonId={nextLessonId}
        isCurrentLessonCompleted={isCurrentLessonCompleted}
        canAdvance={canAdvance}
      />

      {/* Main Content Area */}
      <div className="flex-1 flex flex-col min-w-0 overflow-hidden">
        {/* Mobile-only: module list lives inside the sheet; prev/complete/next
            live in this row now, opposite the hamburger trigger (dir-aware
            via the flex justify-between + the RTL/LTR dir set on the page). */}
        <header className="flex shrink-0 items-center justify-between gap-2 border-b bg-card px-3 py-2 sm:px-5 xl:hidden">
          <MobileCurriculumSidebar
            course={sidebarCourse}
            currentLessonId={currentLessonAny.id}
            lang={lang}
            progress={progress}
          />
          <LessonNavButtons
            lang={lang}
            courseId={courseAny.id}
            currentLessonId={currentLessonAny.id}
            prevLessonId={prevLessonId}
            nextLessonId={nextLessonId}
            isCurrentLessonCompleted={isCurrentLessonCompleted}
            canAdvance={canAdvance}
          />
        </header>

        {/* Content Scroll Area */}
        <div className="min-h-0 flex-1 overflow-y-auto px-3 pb-[calc(2rem+env(safe-area-inset-bottom))] pt-3 sm:p-6 lg:p-8">
          <div className="mx-auto w-full max-w-5xl">
            <LessonContent 
              key={currentLessonAny.id}
              lesson={currentLessonMapped} 
              lang={lang} 
              userId={user.id}
              initialNotes={lessonNotes}
              quiz={quiz}
              quizSubmission={quizSubmission}
              nextUrl={nextLessonId ? `/${lang}/student/learn/${courseAny.id}/${nextLessonId}` : `/${lang}/student/course/${courseAny.id}`}
              courseId={courseAny.id}
            />
          </div>
        </div>
      </div>
    </div>
  )
}
