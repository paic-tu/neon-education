"use client"

import { Tabs, TabsContent, TabsList, TabsTrigger } from "@/components/ui/tabs"
import { ChatWindow } from "@/components/chat/chat-window"
import { Users, User } from "lucide-react"
import { useCallback, useEffect, useRef, useState } from "react"
import { createPrivateChat, getOrCreateCourseChat } from "@/lib/actions/chat"
import { Button } from "@/components/ui/button"

interface CourseChatTabsProps {
  lang: string
  currentUserId: string
  courseId: string
  groupName: string
  instructor: { id: string; name: string; avatarUrl?: string | null } | null
}

function useConversation(open: () => Promise<{ conversationId?: string }>) {
  const [id, setId] = useState<string>()
  const [failed, setFailed] = useState(false)
  const started = useRef(false)
  const load = useCallback(async () => {
    if (started.current) return
    started.current = true
    setFailed(false)
    try {
      const result = await open()
      if (!result.conversationId) throw new Error("Conversation unavailable")
      setId(result.conversationId)
    } catch {
      started.current = false
      setFailed(true)
    }
  }, [open])
  return { id, failed, load }
}

export function CourseChatTabs({ lang, currentUserId, courseId, groupName, instructor }: CourseChatTabsProps) {
  const isAr = lang === "ar"
  const group = useConversation(useCallback(() => getOrCreateCourseChat(courseId), [courseId]))
  const dm = useConversation(useCallback(() => createPrivateChat(instructor!.id), [instructor]))
  const loadGroup = group.load
  useEffect(() => { void loadGroup() }, [loadGroup])
  const status = (failed: boolean, retry: () => void) => (
    <div role="status" className="space-y-3 rounded-2xl border p-6 text-center text-sm">
      <p>{failed ? (isAr ? "تعذّر فتح المحادثة. تأكد من صلاحية الوصول وحاول مجددًا." : "Could not open chat. Check your access and try again.")
        : (isAr ? "جارٍ فتح المحادثة…" : "Opening chat…")}</p>
      {failed && <Button variant="outline" onClick={retry}>{isAr ? "إعادة المحاولة" : "Retry"}</Button>}
    </div>
  )
  if (!group.id) return status(group.failed, group.load)

  return (
    <Tabs defaultValue="group" onValueChange={value => { if (value === "instructor" && instructor) void dm.load() }} className="flex min-h-0 flex-1 flex-col gap-3">
      <TabsList className="shrink-0">
        <TabsTrigger value="group" className="gap-1.5">
          <Users className="h-4 w-4" />
          {isAr ? "قروب الكورس" : "Course Group"}
        </TabsTrigger>
        {instructor && (
          <TabsTrigger value="instructor" className="gap-1.5">
            <User className="h-4 w-4" />
            {isAr ? "المدرب" : "Instructor"}
          </TabsTrigger>
        )}
      </TabsList>

      <TabsContent value="group" className="min-h-0">
        <div className="flex h-full min-h-0 overflow-hidden rounded-2xl border bg-background shadow-sm" dir={isAr ? "rtl" : "ltr"}>
          <ChatWindow conversationId={group.id} currentUserId={currentUserId} recipientName={groupName} />
        </div>
      </TabsContent>

      {instructor && (
        <TabsContent value="instructor" className="min-h-0">
          <div className="flex h-full min-h-0 overflow-hidden rounded-2xl border bg-background shadow-sm" dir={isAr ? "rtl" : "ltr"}>
            {dm.id ? <ChatWindow
              conversationId={dm.id}
              currentUserId={currentUserId}
              recipientName={instructor.name}
              recipientImage={instructor.avatarUrl || undefined}
            /> : status(dm.failed, dm.load)}
          </div>
        </TabsContent>
      )}
    </Tabs>
  )
}
