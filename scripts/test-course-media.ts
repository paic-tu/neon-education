import test from "node:test"
import assert from "node:assert/strict"
import Module from "node:module"
import { readFileSync } from "node:fs"
import { NextRequest } from "next/server"
import { PGlite } from "@electric-sql/pglite"
import { drizzle } from "drizzle-orm/pglite"

test("course thumbnail and preview video round-trip through upload and playback handlers", async () => {
  const pg = new PGlite()
  const db = drizzle(pg)
  const loader = Module as any, load = loader._load
  let s3 = false
  let viewer: { id: string; role: string } | null = null
  const mocks: Record<string, unknown> = {
    "@/lib/db": { db },
    "@/lib/auth": { auth: async () => ({ user: { id: "test", email: "test@example.invalid" } }), getCurrentUser: async () => viewer },
    "@/lib/mobile/auth": { getMobileUser: async () => null },
    "@/lib/db/queries": { getSiteSettings: async () => ({ siteName: "Test" }), checkEnrollmentStatus: async (u: string,c: string) => u === "buyer" && c === "course" },
    "@/lib/emails": { renderFilesProcessedEmail: async () => ({ html: "", text: "" }) },
    "@/lib/mail": { sendMail: async () => {} },
    "@/lib/storage/s3": {
      isS3StorageEnabled: () => s3,
      signGetObjectUrl: async ({ filename }: { filename: string }) => {
        assert.equal(filename, "preview.webm")
        return "https://storage.example.invalid/test"
      },
    },
  }
  try {
    await pg.exec(`create table courses(id text, instructor_id text); insert into courses values('course','teacher');
      create table modules(id text,course_id text); create table lessons(video_url text,module_id text,course_id text,is_preview boolean);`)
    await pg.exec("create table files(id uuid primary key default gen_random_uuid(), name varchar(255) not null, type varchar(100) not null, data text not null, size int not null, created_at timestamp default now())")
    for (const migration of ["0007_add_chunked_files", "0008_add_storage_columns"]) {
      await pg.exec(readFileSync(`lib/db/migrations/${migration}.sql`, "utf8"))
    }
    loader._load = function (key: string, ...args: unknown[]) {
      return Object.hasOwn(mocks, key) ? mocks[key] : load.call(this, key, ...args)
    }
    const imageUpload = await import("../app/api/upload/route")
    const init = await import("../app/api/upload/init/route")
    const chunk = await import("../app/api/upload/chunk/[fileId]/[index]/route")
    const complete = await import("../app/api/upload/complete/[fileId]/route")
    const playback = await import("../app/api/files/[id]/route")
    const req = (init?: RequestInit) => new NextRequest("http://localhost/api/test", init)
    const get = (id: string, range?: string) => playback.GET(req(range ? { headers: { range } } : {}), { params: Promise.resolve({ id }) })
    const png = Buffer.from("iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAQAAAC1HAwCAAAAC0lEQVR42mP8/x8AAwMCAO+j1ZkAAAAASUVORK5CYII=", "base64")
    const form = new FormData()
    form.append("file", new File([png], "cover.png", { type: "image/png" }))
    const image = await imageUpload.POST(req({ method: "POST", body: form }))
    assert.equal(image.status, 200)
    const { id, url } = await image.json()
    assert.equal(url, `/api/files/${id}`)
    const thumb = await get(id)
    assert.equal(thumb.headers.get("content-type"), "image/png")
    assert.deepEqual(Buffer.from(await thumb.arrayBuffer()), png)

    // Single-frame VP8 WebM fixture.
    const video = Buffer.from("GkXfo59ChoEBQveBAULygQRC84EIQoKEd2VibUKHgQJChYECGFOAZwH/////////EU2bdKtNu4tTq4QVSalmU6yBoU27i1OrhBZUrmtTrIHLTbuMU6uEElTDZ1OsggEc7AEAAAAAAABoAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAVSalmpSrXsYMPQkBNgIxMYXZmNjEuMS4xMDBXQYxMYXZmNjEuMS4xMDAWVK5rzK4BAAAAAAAAQ9eBAXPFiBiCe0hHA/pUnIEAIrWcg3VuZIiBAIaFVl9WUDiDgQEj44OEAmJaAOCUsIEQuoEQmoECVbCIVbeBAlW4gQISVMNn1nNzn2PAgGfImUWjh0VOQ09ERVJEh4xMYXZmNjEuMS4xMDBzc7FjwItjxYgYgntIRwP6VGfIoEWjh0VOQ09ERVJEh5NMYXZjNjEuMy4xMDAgbGlidnB4H0O2dcLngQCjvYEAAIDwAgCdASoQABAAAEcIhYWIhYSIAgICdaoD+AP6Ag1NGAD+/W7z/+OZNzDE/45t//FhPA4oyP/xUQA=", "base64")
    const post = (body: unknown) => req({ method: "POST", body: JSON.stringify(body) })
    const started = await init.POST(post({ name: "preview.webm", type: "video/webm", size: video.length }))
    const { fileId } = await started.json()
    assert.equal(started.status, 200)
    const part = await chunk.PUT(req({ method: "PUT", body: video }), { params: Promise.resolve({ fileId, index: "0" }) })
    assert.equal(part.status, 200)
    const finished = await complete.POST(post({ chunkCount: 1 }), { params: Promise.resolve({ fileId }) })
    assert.equal(finished.status, 200)
    assert.equal((await finished.json()).url, `/api/files/${fileId}`)
    assert.deepEqual(Buffer.from(await (await get(fileId)).arrayBuffer()), video)
    const range = await get(fileId, "bytes=10-39")
    assert.equal(range.status, 206)
    assert.deepEqual(Buffer.from(await range.arrayBuffer()), video.subarray(10, 40))
    await pg.query("update files set storage='s3',storage_bucket='test',storage_key='test' where id=$1", [fileId])
    s3 = true
    await pg.query("insert into lessons values ($1,null,'course',false)", [`/api/files/${fileId}`])
    assert.equal((await get(fileId)).status, 401)
    assert.equal((await playback.HEAD(req(), { params: Promise.resolve({ id: fileId }) })).status, 401)
    viewer = { id: "other", role: "student" }
    assert.equal((await get(fileId, "bytes=0-1")).status, 403)
    viewer = { id: "buyer", role: "student" }
    const redirect = await get(fileId)
    assert.equal(redirect.status, 307)
    assert.equal(redirect.headers.get("location"), "https://storage.example.invalid/test")
  } finally {
    loader._load = load
    await pg.close()
  }
})
