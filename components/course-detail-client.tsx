"use client"

import { useState } from "react"
import { useRouter } from "next/navigation"
import Link from "next/link"
import Image from "next/image"
import { Button } from "@/components/ui/button"
import { Card, CardContent } from "@/components/ui/card"
import { Badge } from "@/components/ui/badge"
import {
  Breadcrumb,
  BreadcrumbItem,
  BreadcrumbLink,
  BreadcrumbList,
  BreadcrumbPage,
  BreadcrumbSeparator,
} from "@/components/ui/breadcrumb"
import { Avatar, AvatarFallback, AvatarImage } from "@/components/ui/avatar"
import { useLanguage } from "@/lib/language-context"
import { useAuth } from "@/lib/auth-context"
import { t } from "@/lib/i18n"
import { Clock, BookOpen, Share2, PlayCircle, Lock, Star, ChevronRight, ShoppingCart } from "lucide-react"
import { useToast } from "@/hooks/use-toast"

import { enrollAction, addToCartAction, checkoutAction } from "@/lib/actions"

import { BookmarkButton } from "@/components/bookmark-button"

import {
  Accordion,
  AccordionContent,
  AccordionItem,
  AccordionTrigger,
} from "@/components/ui/accordion"
import { Tabs, TabsContent, TabsList, TabsTrigger } from "@/components/ui/tabs"
import { CheckCircle2, Play, FileText, HelpCircle } from "lucide-react"

export function CourseDetailClient({ course, initialBookmarked, initialEnrolled = false }: { course: any, initialBookmarked: boolean, initialEnrolled?: boolean }) {
  const router = useRouter()
  const { language } = useLanguage()
  const { user } = useAuth()
  const { toast } = useToast()
  const [isEnrolled, setIsEnrolled] = useState(initialEnrolled)
  const [loading, setLoading] = useState(false)
  const [addingToCart, setAddingToCart] = useState(false)
  const [isPlaying, setIsPlaying] = useState(false)

  // Helper to safely access properties that might be camelCase or snake_case
  const getProp = (obj: any, camel: string, snake: string) => {
    if (!obj) return undefined
    return obj[camel] !== undefined ? obj[camel] : obj[snake]
  }

  const title = language === "ar" ? getProp(course, "titleAr", "title_ar") : getProp(course, "titleEn", "title_en")
  const description = language === "ar" ? getProp(course, "descriptionAr", "description_ar") : getProp(course, "descriptionEn", "description_en")
  const subtitle = language === "ar" ? getProp(course, "subtitleAr", "subtitle_ar") : getProp(course, "subtitleEn", "subtitle_en")
  const learningOutcomes = getProp(course, "learningOutcomes", "learning_outcomes") || []
  const requirements = getProp(course, "requirements", "requirements") || []
  const modules = getProp(course, "modules", "modules") || []
  const lessons = modules.length ? modules.flatMap((m: any) => m.lessons ?? []) : (course.lessons ?? [])
  const duration = getProp(course, "duration", "duration") || 0
  const rating = getProp(course, "rating", "rating")
  const level = getProp(course, "difficulty", "difficulty")
  const instructor = getProp(course, "instructor", "instructor")
  const instructorName = instructor?.name || getProp(course, "instructorName", "instructor_name")
  const instructorAvatar = instructor?.avatarUrl || getProp(course, "instructorAvatar", "instructor_avatar")
  const thumbnailUrl = getProp(course, "thumbnailUrl", "thumbnail_url")
  const videoUrl = getProp(course, "videoUrl", "video_url") || getProp(course, "previewVideoUrl", "preview_video_url")
  const isFree = getProp(course, "isFree", "is_free")
  const price = getProp(course, "price", "price")

  const getEmbedUrl = (url: string) => {
    if (!url) return null
    
    // YouTube
    const youtubeRegex = /(?:youtube\.com\/(?:[^\/]+\/.+\/|(?:v|e(?:mbed)?)\/|.*[?&]v=)|youtu\.be\/)([^"&?\/\s]{11})/
    const youtubeMatch = url.match(youtubeRegex)
    if (youtubeMatch) {
      return `https://www.youtube.com/embed/${youtubeMatch[1]}`
    }
    
    // Vimeo
    const vimeoRegex = /(?:vimeo\.com\/)([0-9]+)/
    const vimeoMatch = url.match(vimeoRegex)
    if (vimeoMatch) {
      return `https://player.vimeo.com/video/${vimeoMatch[1]}`
    }
    
    return url
  }

  const handleShare = async () => {
    const url = window.location.href
    try { await navigator.clipboard.writeText(url) } catch {
      toast({ title: language === "ar" ? "رابط الدورة" : "Course link", description: url })
      return
    }
    toast({
      title: t("copiedToClipboard", language),
      description: url,
    })
  }

  const handleAddToCart = async () => {
    if (!user) {
      router.push(`/${language}/auth/login`)
      return
    }

    setAddingToCart(true)
    try {
      const result = await addToCartAction(course.id)
      
      if (result.success) {
        toast({
          title: language === "ar" ? "تمت الإضافة" : "Added",
          description: language === "ar" ? "تمت إضافة الدورة للسلة" : "Course added to cart",
        })
        router.refresh()
      } else {
        toast({
          title: language === "ar" ? "ملاحظة" : "Note",
          description: result.message || "Already in cart",
        })
      }
    } catch (error) {
      console.error(error)
      toast({
        variant: "destructive",
        title: language === "ar" ? "خطأ" : "Error",
        description: language === "ar" ? "حدث خطأ غير متوقع" : "An unexpected error occurred",
      })
    } finally {
      setAddingToCart(false)
    }
  }

  const handleEnroll = async () => {
    if (!user) {
      router.push(`/${language}/auth/login`)
      return
    }

    setLoading(true)
    try {
      const result = await enrollAction(course.id)
      
      if (result.error) {
        toast({
          variant: "destructive",
          title: language === "ar" ? "خطأ" : "Error",
          description:
            result.error === "Paid course requires checkout"
              ? language === "ar"
                ? "هذه دورة مدفوعة. استخدم شراء الآن لإتمام الدفع."
                : "This is a paid course. Use Buy Now to checkout."
              : language === "ar"
                ? "فشل التسجيل في الدورة"
                : "Failed to enroll",
        })
      } else {
        setIsEnrolled(true)
        toast({
          title: t("enrolled", language),
          description: language === "ar" ? "تم التسجيل بنجاح، جاري التوجيه..." : "Successfully enrolled, redirecting...",
        })
        router.refresh()
        router.push(`/${language}/student/dashboard`)
      }
    } catch (error) {
      console.error(error)
      toast({
        variant: "destructive",
        title: language === "ar" ? "خطأ" : "Error",
        description: language === "ar" ? "حدث خطأ غير متوقع" : "An unexpected error occurred",
      })
    } finally {
      setLoading(false)
    }
  }

  const handleBuyNow = async () => {
    if (!user) {
      router.push(`/${language}/auth/login`)
      return
    }

    setLoading(true)
    try {
      const add = await addToCartAction(course.id)
      if (!add.success) {
        toast({
          variant: "destructive",
          title: language === "ar" ? "خطأ" : "Error",
          description: add.error || add.message || "Failed",
        })
        return
      }

      const checkout = await checkoutAction(undefined, undefined, language)
      if (checkout?.checkoutUrl) {
        window.location.href = checkout.checkoutUrl
        return
      }
      if (checkout?.success) {
        router.refresh()
        router.push(`/${language}/student/dashboard`)
        return
      }

      toast({
        variant: "destructive",
        title: language === "ar" ? "خطأ" : "Error",
        description: checkout?.error || "Checkout failed",
      })
    } catch (e) {
      toast({
        variant: "destructive",
        title: language === "ar" ? "خطأ" : "Error",
        description: e instanceof Error ? e.message : "Failed",
      })
    } finally {
      setLoading(false)
    }
  }

  // Format duration from minutes to hours and minutes
  const formatDuration = (minutes: number) => {
    const hours = Math.floor(minutes / 60)
    const mins = minutes % 60
    return [hours ? `${hours} ${language === "ar" ? "س" : "h"}` : "", mins ? `${mins} ${language === "ar" ? "د" : "min"}` : ""].filter(Boolean).join(" ")
  }

  const ar = language === "ar"
  const levelLabel = ({ beginner: ar ? "مبتدئ" : "Beginner", intermediate: ar ? "متوسط" : "Intermediate", advanced: ar ? "متقدم" : "Advanced" } as Record<string,string>)[level]
  const categoryName = ar ? course.category?.nameAr : course.category?.nameEn
  return (
    <main dir={ar ? "rtl" : "ltr"} className="relative mx-auto min-h-screen max-w-7xl px-3 pb-[calc(7rem+env(safe-area-inset-bottom))] pt-20 sm:px-6 sm:pb-20 sm:pt-24">
      <div className="flex min-w-0 items-center justify-between gap-2 py-2 sm:py-4">
          <Breadcrumb>
            <BreadcrumbList>
              <BreadcrumbItem>
                <BreadcrumbLink href={`/${language}/courses`}>{t("courses", language)}</BreadcrumbLink>
              </BreadcrumbItem>
              <BreadcrumbSeparator className="max-sm:hidden">
                <ChevronRight className="h-4 w-4 rtl:rotate-180" />
              </BreadcrumbSeparator>
              <BreadcrumbItem className="max-sm:hidden">
                <BreadcrumbPage className="font-semibold">{title}</BreadcrumbPage>
              </BreadcrumbItem>
            </BreadcrumbList>
          </Breadcrumb>
          <div className="flex shrink-0 items-center gap-1">
            <Button variant="ghost" size="sm" onClick={handleShare} className="min-h-11"><Share2 />{ar ? "مشاركة" : "Share"}</Button>
            {user && <BookmarkButton courseId={course.id} initialBookmarked={initialBookmarked} variant="ghost" size="sm" className="min-h-11" showLabel />}
          </div>
      </div>
      <header className="relative isolate grid items-center overflow-hidden rounded-3xl border border-violet-200 bg-gradient-to-br from-violet-50 via-background to-teal-50 sm:gap-7 sm:p-9 lg:grid-cols-[1.1fr_1fr] lg:p-12 dark:border-violet-400/20 dark:from-[#211c40] dark:to-[#102629]">
        <div aria-hidden="true" className="pointer-events-none absolute -start-32 -top-48 -z-10 size-96 rounded-full border border-primary/10 ring-[40px] ring-primary/5" />
        <div className="min-w-0 space-y-3 px-5 py-5 sm:space-y-5 sm:p-0">
          <div className="flex flex-wrap items-center gap-3 text-xs font-semibold text-violet-800 dark:text-violet-200"><bdi className="tracking-[0.2em]">NEON EDUCATION</bdi>{categoryName && <Badge variant="secondary">{categoryName}</Badge>}</div>
          <h1 className="break-words text-[1.65rem] font-bold leading-snug sm:text-5xl">{title}</h1>
          {subtitle && <p className="max-w-xl break-words text-base leading-relaxed text-muted-foreground sm:text-lg">{subtitle}</p>}
          <div className="flex flex-wrap gap-2">
            {levelLabel && <Badge variant="outline">{levelLabel}</Badge>}
            {duration > 0 && <Badge variant="outline"><Clock />{formatDuration(duration)}</Badge>}
            {lessons.length > 0 && <Badge variant="outline"><BookOpen />{lessons.length} {t("lessons", language)}</Badge>}
            {Number(rating) > 0 && <Badge variant="outline"><Star />{Number(rating).toFixed(1)}</Badge>}
          </div>
          {instructorName && <div className="flex items-center gap-3"><Avatar className="size-10"><AvatarImage src={instructorAvatar} /><AvatarFallback>{instructorName[0]}</AvatarFallback></Avatar><div><p className="text-xs text-muted-foreground">{t("instructor", language)}</p><p className="font-semibold">{instructorName}</p></div></div>}
        </div>
            <div className={`group relative order-first overflow-hidden border-b bg-card sm:order-none sm:aspect-video sm:rounded-2xl sm:border sm:shadow-md ${thumbnailUrl || videoUrl ? "aspect-video" : "aspect-[3/1]"}`}>
              {!isPlaying ? (
                <div 
                  className={`w-full h-full relative ${videoUrl ? "cursor-pointer" : ""}`}
                >
                  {thumbnailUrl ? (
                    <Image
                      src={thumbnailUrl}
                      alt={title}
                      fill
                      className="object-cover transition-transform duration-700 group-hover:scale-105"
                      unoptimized
                    />
                  ) : (
                    <div aria-hidden="true" className="relative grid h-full place-content-center gap-3 overflow-hidden bg-gradient-to-br from-slate-950 via-violet-950 to-teal-900 text-center text-violet-100">
                      <div className="absolute -end-12 -top-24 size-72 rounded-full border border-cyan-200/25 ring-[32px] ring-white/5" />
                      <BookOpen className="mx-auto size-10" /><bdi className="text-xs font-semibold tracking-[0.3em]">NEON EDUCATION</bdi>
                    </div>
                  )}
                  {videoUrl && (
                    <button type="button" onClick={() => setIsPlaying(true)} className="absolute inset-0 flex items-end justify-start bg-gradient-to-t from-black/70 via-transparent to-transparent p-4 focus-visible:outline-offset-[-4px]">
                      <span className="flex items-center gap-2 rounded-full bg-white px-4 py-2 text-sm font-semibold text-slate-900"><Play className="size-4 fill-current" />{ar ? "شاهد مقدمة الدورة" : "Watch course preview"}</span>
                    </button>
                  )}
                </div>
              ) : (
                <div className="w-full h-full bg-black">
                  {videoUrl && (videoUrl.includes("youtube.com") || videoUrl.includes("youtu.be") || videoUrl.includes("vimeo.com")) ? (
                    <iframe
                      title={ar ? "مقدمة الدورة" : "Course preview"}
                      src={getEmbedUrl(videoUrl) || ""}
                      className="w-full h-full"
                      allow="accelerometer; autoplay; clipboard-write; encrypted-media; gyroscope; picture-in-picture"
                      allowFullScreen
                    />
                  ) : (
                    <video
                      src={videoUrl}
                      className="w-full h-full"
                      controls
                      playsInline
                      autoPlay
                    />
                  )}
                </div>
              )}
            </div>
      </header>
      <div className="mt-4 grid items-start gap-6 sm:mt-6 lg:grid-cols-[minmax(0,1fr)_minmax(280px,350px)]">
          <div className="order-2 min-w-0 rounded-3xl border bg-card p-4 shadow-sm sm:p-7 lg:order-1">
            {/* Tabs for Content */}
            <Tabs defaultValue="overview" className="w-full">
              <TabsList className="grid h-auto w-full grid-cols-3 rounded-xl bg-muted p-1 [&>button]:min-h-11 [&>button]:px-1">
                <TabsTrigger value="overview" className="px-6 py-2.5">{language === "ar" ? "نظرة عامة" : "Overview"}</TabsTrigger>
                <TabsTrigger value="curriculum" className="px-6 py-2.5">{language === "ar" ? "المنهج" : "Curriculum"}</TabsTrigger>
                <TabsTrigger value="instructor" className="px-6 py-2.5">{t("instructor", language)}</TabsTrigger>
              </TabsList>

              <TabsContent value="overview" className="space-y-8 mt-6">
                 {/* Description */}
                <div className="prose dark:prose-invert max-w-none">
                   <h3 className="text-xl font-bold mb-4">{t("description", language)}</h3>
                   <p className="whitespace-pre-wrap break-words leading-8 text-muted-foreground">{description}</p>
                </div>

                {/* What You Will Learn */}
                {learningOutcomes && learningOutcomes.length > 0 && (
                  <div className="border rounded-xl p-6 bg-card/50">
                    <h3 className="text-xl font-bold mb-4 flex items-center gap-2">
                      <CheckCircle2 className="w-5 h-5 text-green-500" />
                      {language === "ar" ? "ماذا ستتعلم" : "What you'll learn"}
                    </h3>
                    <div className="grid sm:grid-cols-2 gap-3">
                      {learningOutcomes.map((item: string, i: number) => (
                        <div key={i} className="flex gap-2 items-start">
                          <CheckCircle2 className="w-4 h-4 text-green-500 mt-1 shrink-0" />
                          <span className="text-sm">{item}</span>
                        </div>
                      ))}
                    </div>
                  </div>
                )}

                {/* Requirements */}
                {requirements && requirements.length > 0 && (
                  <div className="border rounded-xl p-6 bg-card/50">
                    <h3 className="text-xl font-bold mb-4 flex items-center gap-2">
                      <HelpCircle className="w-5 h-5 text-blue-500" />
                      {language === "ar" ? "المتطلبات" : "Requirements"}
                    </h3>
                    <ul className="list-disc list-inside space-y-2 text-muted-foreground">
                      {requirements.map((item: string, i: number) => (
                        <li key={i}>{item}</li>
                      ))}
                    </ul>
                  </div>
                )}
              </TabsContent>

              <TabsContent value="curriculum" className="mt-6">
                <div className="border rounded-xl overflow-hidden bg-card">
                  <div className="p-4 border-b bg-muted/30 flex justify-between items-center">
                    <h3 className="font-semibold">{language === "ar" ? "محتوى الدورة" : "Course Content"}</h3>
                    <div className="text-sm text-muted-foreground">
                       {modules.length > 0 ? `${modules.length} ${language === "ar" ? "وحدات" : "modules"}` : ""} • {lessons.length} {t("lessons", language)}
                    </div>
                  </div>
                  
                  {modules.length > 0 ? (
                    <Accordion type="multiple" defaultValue={[modules[0].id]} className="w-full">
                      {modules.map((module: any, index: number) => (
                        <AccordionItem key={module.id} value={module.id} className="border-b last:border-0">
                          <AccordionTrigger className="px-4 hover:no-underline hover:bg-muted/50">
                            <div className="text-start">
                              <div className="font-medium">{language === "ar" ? getProp(module, "titleAr", "title_ar") : getProp(module, "titleEn", "title_en")}</div>
                              <div className="text-xs text-muted-foreground font-normal mt-1">
                                {module.lessons?.length || 0} {t("lessons", language)}
                              </div>
                            </div>
                          </AccordionTrigger>
                          <AccordionContent className="pt-0 pb-0">
                            <div className="divide-y">
                              {module.lessons?.map((lesson: any) => (
                                <div key={lesson.id} className="flex items-center justify-between p-3 pl-8 hover:bg-muted/30 transition-colors">
                                  <div className="flex items-center gap-3">
                                    {lesson.type === 'video' ? <PlayCircle className="w-4 h-4 text-muted-foreground" /> : <FileText className="w-4 h-4 text-muted-foreground" />}
                                    <span className="text-sm">{language === "ar" ? getProp(lesson, "titleAr", "title_ar") : getProp(lesson, "titleEn", "title_en")}</span>
                                  </div>
                                  <div className="flex items-center gap-3">
                                    {(lesson.isFree || lesson.is_free) ? <Badge variant="secondary" className="text-[10px]">{language === "ar" ? "معاينة" : "Preview"}</Badge> : (
                                        !isEnrolled && <Lock className="w-3 h-3 text-muted-foreground" />
                                    )}
                                    <span className="text-xs text-muted-foreground">{lesson.duration ? formatDuration(lesson.duration) : ""}</span>
                                  </div>
                                </div>
                              ))}
                            </div>
                          </AccordionContent>
                        </AccordionItem>
                      ))}
                    </Accordion>
                  ) : (
                    <div className="divide-y">
                      {!lessons.length && <p className="p-5 text-sm text-muted-foreground">{ar ? "لم تُضف دروس إلى المنهج بعد." : "No lessons have been added yet."}</p>}
                      {lessons.map((lesson: any) => (
                        <div key={lesson.id} className="flex items-center justify-between p-4 hover:bg-muted/30">
                          <div className="flex items-center gap-3">
                            <PlayCircle className="w-4 h-4 text-primary" />
                            <span className="font-medium">{language === "ar" ? getProp(lesson, "titleAr", "title_ar") : getProp(lesson, "titleEn", "title_en")}</span>
                          </div>
                           <div className="flex items-center gap-3">
                              {(lesson.isFree || lesson.is_free) ? <Badge variant="secondary" className="text-[10px]">{language === "ar" ? "معاينة" : "Preview"}</Badge> : (
                                  !isEnrolled && <Lock className="w-3 h-3 text-muted-foreground" />
                              )}
                           </div>
                        </div>
                      ))}
                    </div>
                  )}
                </div>
              </TabsContent>

              <TabsContent value="instructor" className="mt-6">
                 <Card>
                    <CardContent className="p-6">
                       <div className="flex items-start gap-4">
                          <Avatar className="w-16 h-16 border-2 border-primary/10">
                             <AvatarImage src={instructorAvatar} />
                             <AvatarFallback>{instructorName?.[0]}</AvatarFallback>
                          </Avatar>
                          <div className="space-y-2">
                             <h3 className="text-xl font-bold">{instructorName}</h3>
                             <p className="text-muted-foreground text-sm">{instructor?.headline}</p>
                             <p className="text-sm leading-relaxed mt-4">
                                {instructor?.bio || (ar ? "لم تُضف نبذة عن المدرب بعد." : "No instructor biography has been added yet.")}
                             </p>
                          </div>
                       </div>
                    </CardContent>
                 </Card>
              </TabsContent>
            </Tabs>
          </div>

          {/* Right Column: Sidebar (Sticky) */}
          <aside aria-label={ar ? "التسجيل في الدورة" : "Course enrollment"} className="fixed inset-x-0 bottom-0 z-40 order-1 min-w-0 sm:static sm:z-auto lg:sticky lg:top-24 lg:order-2">
              <Card className="gap-0 rounded-none border-x-0 border-b-0 border-t border-primary/20 bg-card py-0 shadow-[0_-6px_28px_rgba(0,0,0,0.08)] sm:rounded-3xl sm:border sm:border-t-4 sm:border-t-primary sm:shadow-sm">
                <CardContent className="grid grid-cols-[auto_minmax(0,1fr)] items-center gap-x-3 px-4 pt-2.5 pb-[calc(0.625rem+env(safe-area-inset-bottom))] sm:block sm:space-y-6 sm:p-6">
                   <div>
                   <h2 className="text-xs font-semibold text-muted-foreground sm:text-sm">{ar ? "التسجيل في الدورة" : "Course enrollment"}</h2>
                   <div className="flex items-baseline gap-2 sm:mt-4">
                      {isFree ? (
                         <span className="text-xl font-bold text-emerald-700 sm:text-3xl dark:text-emerald-400">{language === "ar" ? "مجاني" : "Free"}</span>
                      ) : (
                         <div className="space-y-1">
                            <span className="text-lg font-bold tabular-nums sm:text-3xl">
                              {price} {language === "ar" ? "ر.س" : "SAR"}
                            </span>
                         </div>
                      )}
                   </div>
                   </div>

                   <div className="space-y-3">
                      {isEnrolled ? (
                         <Button className="w-full text-lg h-12" asChild>
                            <Link href={`/${language}/student/dashboard`}>
                               {language === "ar" ? "اذهب للوحة التحكم" : "Go to Dashboard"}
                            </Link>
                         </Button>
                      ) : (
                        <>
                           {isFree ? (
                              <Button className="w-full text-lg h-12" onClick={handleEnroll} disabled={loading}>
                                 {loading ? (language === "ar" ? "جاري التسجيل..." : "Enrolling...") : (language === "ar" ? "سجل الآن مجاناً" : "Enroll for Free")}
                              </Button>
                           ) : (
                              <div className="flex items-center gap-2 sm:block sm:space-y-2">
                                 <Button aria-label={ar ? "أضف للسلة" : "Add to Cart"} className="size-11 shrink-0 rounded-xl max-sm:border max-sm:bg-secondary max-sm:text-secondary-foreground sm:h-12 sm:w-full sm:text-lg" onClick={handleAddToCart} disabled={addingToCart || loading}>
                                    <ShoppingCart className="sm:hidden" /><span className="max-sm:sr-only">{addingToCart ? (language === "ar" ? "جاري الإضافة..." : "Adding...") : (language === "ar" ? "أضف للسلة" : "Add to Cart")}</span>
                                 </Button>
                                 <Button className="min-h-11 flex-1 rounded-xl sm:w-full" onClick={handleBuyNow} disabled={loading || addingToCart}>
                                    {language === "ar" ? "شراء الآن" : "Buy Now"}
                                 </Button>
                              </div>
                           )}
                        </>
                      )}
                   </div>
                </CardContent>
              </Card>
          </aside>
      </div>

    </main>
  )
}
