import { ExternalLink, MapPin } from "lucide-react"
import { safeEventMapUrl } from "@/lib/event-map-url"

export function EventMapLink({ mapUrl, isAr }: { mapUrl?: string | null; isAr: boolean }) {
  const url = safeEventMapUrl(mapUrl)
  if (!url) return null

  return (
    <a
      href={url}
      target="_blank"
      rel="noopener noreferrer"
      referrerPolicy="no-referrer"
      dir={isAr ? "rtl" : "ltr"}
      className="group flex w-full min-w-0 items-center gap-3 rounded-2xl border border-primary/20 bg-gradient-to-br from-primary/10 via-card to-card p-4 text-start shadow-sm outline-none transition-[border-color,box-shadow] hover:border-primary/50 hover:shadow-md focus-visible:ring-2 focus-visible:ring-primary focus-visible:ring-offset-2 focus-visible:ring-offset-background"
    >
      <span className="flex size-11 shrink-0 items-center justify-center rounded-xl border border-primary/15 bg-primary/10 text-primary">
        <MapPin className="size-5" aria-hidden="true" />
      </span>
      <span className="min-w-0 flex-1 space-y-1">
        <span className="block text-[10px] font-semibold tracking-widest text-primary" lang="en">
          GOOGLE MAPS
        </span>
        <span className="block break-words text-sm font-semibold leading-6 text-foreground">
          {isAr ? "موقع الفعالية على خرائط Google" : "Event Location on Google Maps"}
        </span>
        <span className="block text-xs leading-5 text-muted-foreground">
          {isAr ? "اعرض الموقع وخطّط طريقك إلى الفعالية" : "View the venue and plan your route"}
        </span>
      </span>
      <span className="flex size-8 shrink-0 items-center justify-center rounded-full border border-border/70 bg-background/70 text-muted-foreground transition-colors group-hover:border-primary/30 group-hover:text-primary">
        <ExternalLink className="size-3.5" aria-hidden="true" />
      </span>
      <span className="sr-only">{isAr ? "يفتح في تبويب جديد" : "Opens in a new tab"}</span>
    </a>
  )
}
