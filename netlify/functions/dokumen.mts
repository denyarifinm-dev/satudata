import type { Config } from "@netlify/functions";
import { and, count, desc, eq, ilike, isNull, or } from "drizzle-orm";
import { getStore } from "@netlify/blobs";
import { db } from "../../db/index.js";
import { dokumen, ppks } from "../../db/schema.js";
import { handle, HttpError, json, parseId, str, userLabel } from "../lib/http.js";

const MAX_SIZE = 4.5 * 1024 * 1024; // batas body Netlify Functions 6 MB
const KATEGORI = ["KTP", "Kartu Keluarga", "Surat Rujukan", "Laporan Asesmen", "Laporan Sosial", "Surat Pernyataan", "Foto", "Lainnya"];
const ALLOWED = /^(application\/pdf|image\/(png|jpeg|webp)|application\/(msword|vnd\.openxmlformats-officedocument\.(wordprocessingml\.document|spreadsheetml\.sheet))|application\/vnd\.ms-excel)$/;

export default handle(async (req, user, params) => {
  const store = getStore("dokumen");

  if (!params.id) {
    if (req.method === "GET") {
      const url = new URL(req.url);
      const q = str(url.searchParams.get("q"), 100);
      const kategori = str(url.searchParams.get("kategori"), 50);
      const ppksParam = url.searchParams.get("ppksId");
      const page = Math.max(1, Number(url.searchParams.get("page")) || 1);
      const limit = Math.min(100, Math.max(1, Number(url.searchParams.get("limit")) || 20));
      const conds = [];
      if (q) {
        const like = `%${q.replace(/[%_\\]/g, "\\$&")}%`;
        conds.push(or(ilike(dokumen.judul, like), ilike(dokumen.fileName, like), ilike(ppks.nama, like)));
      }
      if (kategori) conds.push(eq(dokumen.kategori, kategori));
      if (ppksParam === "umum") conds.push(isNull(dokumen.ppksId));
      else if (ppksParam) conds.push(eq(dokumen.ppksId, parseId(ppksParam)));
      const where = conds.length ? and(...conds) : undefined;
      const [rows, [{ total }]] = await Promise.all([
        db
          .select({
            id: dokumen.id,
            judul: dokumen.judul,
            kategori: dokumen.kategori,
            keterangan: dokumen.keterangan,
            fileName: dokumen.fileName,
            contentType: dokumen.contentType,
            size: dokumen.size,
            uploadedBy: dokumen.uploadedBy,
            createdAt: dokumen.createdAt,
            ppksId: dokumen.ppksId,
            nama: ppks.nama,
          })
          .from(dokumen)
          .leftJoin(ppks, eq(dokumen.ppksId, ppks.id))
          .where(where)
          .orderBy(desc(dokumen.createdAt))
          .limit(limit)
          .offset((page - 1) * limit),
        db.select({ total: count() }).from(dokumen).leftJoin(ppks, eq(dokumen.ppksId, ppks.id)).where(where),
      ]);
      return json({ rows, total, page, limit });
    }

    if (req.method === "POST") {
      let form: FormData;
      try {
        form = await req.formData();
      } catch {
        throw new HttpError(400, "Unggahan tidak valid.");
      }
      const file = form.get("file");
      if (!(file instanceof File) || file.size === 0) throw new HttpError(400, "Pilih berkas yang akan diunggah.");
      if (file.size > MAX_SIZE) throw new HttpError(413, "Ukuran berkas maksimal 4,5 MB.");
      if (!ALLOWED.test(file.type)) throw new HttpError(415, "Jenis berkas tidak didukung. Gunakan PDF, gambar, Word, atau Excel.");
      const judul = str(form.get("judul"), 200) ?? file.name.slice(0, 200);
      const kategori = str(form.get("kategori"), 50) ?? "Lainnya";
      if (!KATEGORI.includes(kategori)) throw new HttpError(400, "Kategori dokumen tidak valid.");
      const ppksRaw = str(form.get("ppksId"), 20);
      let ppksId: number | null = null;
      if (ppksRaw) {
        ppksId = parseId(ppksRaw);
        const [k] = await db.select({ id: ppks.id }).from(ppks).where(eq(ppks.id, ppksId));
        if (!k) throw new HttpError(400, "Klien PPKS tidak ditemukan.");
      }
      const blobKey = `${ppksId ?? "umum"}/${crypto.randomUUID()}`;
      await store.set(blobKey, await file.arrayBuffer());
      try {
        const [row] = await db
          .insert(dokumen)
          .values({
            ppksId,
            judul,
            kategori,
            keterangan: str(form.get("keterangan"), 1000),
            fileName: file.name.slice(0, 255),
            contentType: file.type,
            size: file.size,
            blobKey,
            uploadedBy: userLabel(user),
          })
          .returning();
        return json(row, 201);
      } catch (err) {
        await store.delete(blobKey);
        throw err;
      }
    }
    throw new HttpError(405, "Metode tidak didukung.");
  }

  const id = parseId(params.id);
  const [row] = await db.select().from(dokumen).where(eq(dokumen.id, id));
  if (!row) throw new HttpError(404, "Dokumen tidak ditemukan.");

  if (req.method === "GET") {
    const data = await store.get(row.blobKey, { type: "arrayBuffer" });
    if (!data) throw new HttpError(404, "Berkas tidak ditemukan.");
    const inline = new URL(req.url).searchParams.get("unduh") !== "1";
    const safeName = row.fileName.replace(/["\\\r\n]/g, "_");
    return new Response(data, {
      headers: {
        "Content-Type": row.contentType,
        "Content-Length": String(data.byteLength),
        "Content-Disposition": `${inline ? "inline" : "attachment"}; filename="${safeName}"; filename*=UTF-8''${encodeURIComponent(row.fileName)}`,
        "Cache-Control": "private, no-store",
        "X-Content-Type-Options": "nosniff",
      },
    });
  }
  if (req.method === "DELETE") {
    await store.delete(row.blobKey);
    await db.delete(dokumen).where(eq(dokumen.id, id));
    return json({ ok: true });
  }
  throw new HttpError(405, "Metode tidak didukung.");
});

export const config: Config = {
  path: ["/api/dokumen", "/api/dokumen/:id"],
};
