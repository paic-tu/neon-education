"use client"

import { Sheet, SheetContent, SheetTitle, SheetTrigger } from "@/components/ui/sheet"
import { Button } from "@/components/ui/button"
import { Menu } from "lucide-react"
import { CurriculumSidebar } from "@/components/learn/curriculum-sidebar"
import { useState } from "react"

interface MobileCurriculumSidebarProps {
  course: any
  currentLessonId: string
  lang: string
  progress?: number
}

export function MobileCurriculumSidebar({
  course,
  currentLessonId,
  lang,
  progress,
}: MobileCurriculumSidebarProps) {
  const [isOpen, setIsOpen] = useState(false)
  const isAr = lang === "ar"

  return (
    <Sheet open={isOpen} onOpenChange={setIsOpen}>
      <SheetTrigger asChild>
        <Button variant="outline" size="sm" className="min-h-10 shrink-0 rounded-full">
          <Menu className="h-5 w-5" />
          {isAr ? "المنهج" : "Syllabus"}
        </Button>
      </SheetTrigger>
      <SheetContent side={isAr ? "right" : "left"} className="w-80 max-w-[90vw] p-0">
        <SheetTitle className="sr-only">{isAr ? "منهج الدورة" : "Course syllabus"}</SheetTitle>
        <CurriculumSidebar
          course={course}
          currentLessonId={currentLessonId}
          lang={lang}
          className="w-full h-full pt-12"
          onLessonSelect={() => setIsOpen(false)}
          progress={progress}
          showFooterNav={false}
        />
      </SheetContent>
    </Sheet>
  )
}
