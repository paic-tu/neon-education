import { NextRequest, NextResponse } from "next/server"
import { db } from "@/lib/db"
import { courses, fileChunks, files, lessons, modules } from "@/lib/db/schema"
import { and, eq, sql } from "drizzle-orm"
import { getCurrentUser } from "@/lib/auth"
import { getMobileUser } from "@/lib/mobile/auth"
import { checkEnrollmentStatus } from "@/lib/db/queries"
import { getS3Bucket, getS3KeyForFileId, isS3StorageEnabled, signGetObjectUrl } from "@/lib/storage/s3"

export const runtime = "nodejs"

function toAsciiFilename(name: string) {
  const cleaned = name.replace(/[\r\n"]/g, "_").slice(0, 180)
  const ascii = cleaned.replace(/[^\x20-\x7E]+/g, "_").replace(/[\\"]/g, "_").trim() || "file"
  return ascii
}

function contentDispositionInline(originalName: string) {
  const original = originalName.replace(/[\r\n"]/g, "_").slice(0, 180) || "file"
  const ascii = toAsciiFilename(original)
  const encoded = encodeURIComponent(original)
  return `inline; filename="${ascii}"; filename*=UTF-8''${encoded}`
}

function decodeBase64(base64: string): Uint8Array {
  if (typeof Buffer !== "undefined") return Buffer.from(base64, "base64")
  const bin = atob(base64)
  const out = new Uint8Array(bin.length)
  for (let i = 0; i < bin.length; i++) out[i] = bin.charCodeAt(i)
  return out
}

function parseRangeHeader(range: string, size: number) {
  const normalized = range.trim()
  if (!normalized.toLowerCase().startsWith("bytes=")) return null
  const first = normalized.slice(6).split(",")[0]?.trim() || ""
  const m = first.match(/^(\d*)-(\d*)$/)
  if (!m) return null
  const startRaw = m[1]
  const endRaw = m[2]

  if (startRaw === "" && endRaw === "") return null

  if (startRaw === "" && endRaw !== "") {
    const suffix = Number.parseInt(endRaw, 10)
    if (!Number.isFinite(suffix) || suffix <= 0) return null
    const start = Math.max(0, size - suffix)
    const end = size > 0 ? size - 1 : 0
    return { start, end }
  }

  const start = Number.parseInt(startRaw, 10)
  if (!Number.isFinite(start) || start < 0) return null

  if (endRaw === "") {
    const end = size > 0 ? size - 1 : 0
    return { start, end }
  }

  const end = Number.parseInt(endRaw, 10)
  if (!Number.isFinite(end) || end < 0) return null
  return { start, end: Math.min(end, Math.max(0, size - 1)) }
}

function streamBase64Range(base64: string, start: number, end: number) {
  const bytesTotal = Math.max(0, end - start + 1)
  const base64Start = Math.floor(start / 3) * 4
  const base64End = Math.ceil((end + 1) / 3) * 4
  const firstBlockByteStart = Math.floor(start / 3) * 3
  let bytesToSkip = start - firstBlockByteStart
  let remaining = bytesTotal
  let pos = base64Start
  const stepChars = 4 * 65536

  return new ReadableStream<Uint8Array>({
    pull(controller) {
      if (remaining <= 0) {
        controller.close()
        return
      }

      const nextPos = Math.min(base64End, pos + stepChars)
      if (nextPos <= pos) {
        controller.close()
        return
      }

      const slice = base64.slice(pos, nextPos)
      pos = nextPos

      let buf = decodeBase64(slice)
      if (bytesToSkip > 0) {
        buf = buf.subarray(bytesToSkip)
        bytesToSkip = 0
      }

      if (buf.length > remaining) buf = buf.subarray(0, remaining)
      remaining -= buf.length
      controller.enqueue(buf)
    },
  })
}

async function getFileMeta(id: string) {
  const rows = await db
    .select({
      id: files.id,
      name: files.name,
      storage: files.storage,
      type: files.type,
      size: files.size,
      data: files.data,
      storageKey: files.storageKey,
      storageBucket: files.storageBucket,
      isComplete: files.isComplete,
      chunkSize: files.chunkSize,
      chunkCount: files.chunkCount,
    })
    .from(files)
    .where(eq(files.id, id))
    .limit(1)
  return rows[0] || null
}

async function tryRedirectToS3(fileId: string, file?: any) {
  const wantsS3 = file?.storage === "s3" || Boolean(file?.storageBucket) || Boolean(file?.storageKey)
  if (!wantsS3) return null

  if (!isS3StorageEnabled()) {
    return new NextResponse("External storage not configured", { status: 500, headers: { "Cache-Control": "no-store" } })
  }

  const bucket = String(file?.storageBucket || getS3Bucket())
  const key = String(file?.storageKey || getS3KeyForFileId(fileId))
  if (!bucket || !key) {
    return new NextResponse("File storage metadata missing", { status: 500, headers: { "Cache-Control": "no-store" } })
  }

  const filename = String(file?.name || fileId)
  const type = file?.type ? String(file.type) : undefined
  const url = await signGetObjectUrl({ bucket, key, filename, contentType: type })
  return NextResponse.redirect(url, { status: 307, headers: { "Cache-Control": "private, no-store" } })
}

async function checkLessonVideo(req: NextRequest, file: { id: string; type: string }) {
  if (!file.type?.startsWith("video/")) return null
  const courseId = sql<string>`coalesce(${lessons.courseId}, ${modules.courseId})`
  const links = await db.select({ courseId, instructorId: courses.instructorId, preview: lessons.isPreview })
    .from(lessons).leftJoin(modules, eq(modules.id, lessons.moduleId))
    .leftJoin(courses, eq(courses.id, courseId))
    .where(sql`split_part(split_part(lower(${lessons.videoUrl}), '?', 1), '#', 1)
      ~ ${'/api/files/' + file.id + '/?$'}`)
  if (!links.length || links.some((l: { preview: boolean }) => l.preview)) return null
  const user = req.headers.has("authorization") ? await getMobileUser(req) : await getCurrentUser()
  if (user?.role === "admin") return null
  if (user) {
    for (const link of links) {
      if (link.instructorId === user.id || (link.courseId && await checkEnrollmentStatus(user.id, link.courseId))) return null
    }
  }
  return new NextResponse(null, { status: user ? 403 : 401, headers: { "Cache-Control": "private, no-store" } })
}

export async function HEAD(req: NextRequest, props: { params: Promise<{ id: string }> }) {
  try {
    const { id } = await props.params
    const file = await getFileMeta(id)
    if (!file) return new NextResponse(null, { status: 404 })
    const denied = await checkLessonVideo(req, file)
    if (denied) return denied
    const redirect = await tryRedirectToS3(id, file)
    if (redirect) return redirect

    const fileSize = Number(file.size || 0)
    const disposition = contentDispositionInline(String(file.name || "file"))
    return new NextResponse(null, {
      status: 200,
      headers: {
        "Content-Type": file.type,
        "Content-Length": fileSize.toString(),
        "Accept-Ranges": "bytes",
        "Cache-Control": "no-store",
        "Content-Disposition": disposition,
        "X-File-Storage": String(file.storage),
      },
    })
  } catch {
    return new NextResponse(null, { status: 500 })
  }
}

export async function GET(
  req: NextRequest,
  props: { params: Promise<{ id: string }> }
) {
  try {
    const params = await props.params
    const { id } = params
    
    // Find file in database
    const file = await getFileMeta(id)

    if (!file) {
      return new NextResponse("File not found", { status: 404, headers: { "Cache-Control": "no-store" } })
    }

    const denied = await checkLessonVideo(req, file)
    if (denied) return denied
    const redirect = await tryRedirectToS3(id, file)
    if (redirect) return redirect

    const fileSize = Number(file.size || 0)
    const range = req.headers.get("range")
    const disposition = contentDispositionInline(String(file.name || "file"))
    const rangeParsed = range && fileSize > 0 ? parseRangeHeader(range, fileSize) : null
    const maxRangeBytesRaw = Number.parseInt(process.env.MAX_FILE_RANGE_BYTES || "", 10)
    const maxRangeBytes = Number.isFinite(maxRangeBytesRaw) && maxRangeBytesRaw > 0 ? maxRangeBytesRaw : 5 * 1024 * 1024
    const isOpenEndedRange = typeof range === "string" && /^bytes=\d+-\s*$/i.test(range.trim())
    const effectiveRange =
      rangeParsed && isOpenEndedRange
        ? { start: rangeParsed.start, end: Math.min(rangeParsed.end, rangeParsed.start + maxRangeBytes - 1) }
        : rangeParsed

    if (file.storage === "chunked") {
      if (!file.isComplete || !file.chunkSize || !file.chunkCount) {
        return new NextResponse("File not ready", { status: 404, headers: { "Cache-Control": "no-store" } })
      }

      const chunkSize = Number(file.chunkSize)
      const chunkCount = Number(file.chunkCount)
      if (fileSize <= 0 || !chunkSize || !chunkCount) {
        return new NextResponse("File not found", { status: 404, headers: { "Cache-Control": "no-store" } })
      }

      const start = effectiveRange ? effectiveRange.start : 0
      const end = effectiveRange ? effectiveRange.end : fileSize - 1
      if (start >= fileSize || start < 0 || end < start) {
        return new NextResponse(null, {
          status: 416,
          headers: {
            "Content-Range": `bytes */${fileSize}`,
            "Accept-Ranges": "bytes",
            "Content-Type": file.type,
            "Cache-Control": "no-store",
          },
        })
      }

      const firstChunk = Math.floor(start / chunkSize)
      const lastChunk = Math.floor(end / chunkSize)
      if (firstChunk < 0 || lastChunk >= chunkCount) {
        return new NextResponse("File not found", { status: 404, headers: { "Cache-Control": "no-store" } })
      }

      let currentChunk = firstChunk
      let offsetInFirst = start - firstChunk * chunkSize
      let remaining = end - start + 1
      const cache = new Map<number, string>()

      const stream = new ReadableStream<Uint8Array>({
        async pull(controller) {
          if (remaining <= 0) {
            controller.close()
            return
          }
          let data = cache.get(currentChunk)
          if (!data) {
            const row = await db
              .select({ data: fileChunks.data })
              .from(fileChunks)
              .where(and(eq(fileChunks.fileId, id), eq(fileChunks.chunkIndex, currentChunk)))
              .limit(1)
            data = row[0]?.data ? String(row[0].data) : ""
            if (!data) {
              controller.error(new Error("Missing chunk"))
              return
            }
            cache.set(currentChunk, data)
            if (cache.size > 3) {
              const firstKey = cache.keys().next().value
              if (firstKey !== undefined) cache.delete(firstKey)
            }
          }

          let buf = decodeBase64(data)
          if (currentChunk === firstChunk && offsetInFirst > 0) {
            buf = buf.subarray(offsetInFirst)
            offsetInFirst = 0
          }

          if (buf.length > remaining) buf = buf.subarray(0, remaining)
          remaining -= buf.length
          currentChunk += 1
          controller.enqueue(buf)
        },
      })

      const headers: Record<string, string> = {
        "Content-Type": file.type,
        "Accept-Ranges": "bytes",
        "Content-Disposition": disposition,
        "Cache-Control": "no-store",
        "Content-Length": (end - start + 1).toString(),
      }

      if (rangeParsed) {
        headers["Content-Range"] = `bytes ${start}-${end}/${fileSize}`
        return new NextResponse(stream, { status: 206, headers })
      }

      return new NextResponse(stream, { headers })
    }

    const base64 = String(file.data || "")
    const size = fileSize || Math.floor((base64.length * 3) / 4)
    
    // Handle Range requests (required for video seek/streaming)
    if (size <= 0) return new NextResponse("File not found", { status: 404, headers: { "Cache-Control": "no-store" } })
    if (rangeParsed) {
      let start = effectiveRange ? effectiveRange.start : rangeParsed.start
      let end = effectiveRange ? effectiveRange.end : rangeParsed.end
      if (start >= size || start < 0 || end < start) {
        return new NextResponse(null, {
          status: 416,
          headers: {
            "Content-Range": `bytes */${size}`,
            "Accept-Ranges": "bytes",
            "Content-Type": file.type,
            "Cache-Control": "no-store",
            "X-File-Storage": "inline",
          },
        })
      }
      if (end >= size) end = size - 1

      const stream = streamBase64Range(base64, start, end)
      return new NextResponse(stream, {
        status: 206,
        headers: {
          "Content-Range": `bytes ${start}-${end}/${size}`,
          "Accept-Ranges": "bytes",
          "Content-Length": (end - start + 1).toString(),
          "Content-Type": file.type,
          "Content-Disposition": disposition,
          "Cache-Control": "no-store",
          "X-File-Storage": "inline",
          "X-File-Size": size.toString(),
          "X-Range-Request": range ? range : "",
          "X-Range-Applied": `bytes ${start}-${end}/${size}`,
        },
      })
    }

    // Return full file
    const stream = streamBase64Range(base64, 0, size - 1)
    return new NextResponse(stream, {
      headers: {
        "Content-Type": file.type,
        "Content-Length": size.toString(),
        "Cache-Control": "no-store",
        "Accept-Ranges": "bytes", // Announce range support
        "Content-Disposition": disposition,
        "X-File-Storage": "inline",
        "X-File-Size": size.toString(),
      },
    })
  } catch (error) {
    console.error("Error serving file:", error)
    return new NextResponse("Internal Server Error", { status: 500 })
  }
}
