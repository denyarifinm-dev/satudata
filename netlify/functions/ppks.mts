import type { Config } from "@netlify/functions";
import { and, desc, eq, ilike, or, sql, count } from "drizzle-orm";
import { getStore } from "@netlify/blobs";
import { db } from "../../db/index.js";
import { asesmen, dokumen, ppks } from "../../db/schema.js";
import { handle, HttpError, json, parseId, readJson, str, dateStr, userLabel } from "../lib/http.js";

const STATUS = ["Aktif", "Dalam Layanan", "Dirujuk", "Terminasi"];

function toValues(body: Record<string, unknown>) {
  const nama = str(body.nama, 200);
  const kategori = str(body.kategori, 200);
  if (!nama) throw new HttpError(400, "Nama wajib diisi.");
  if (!kategori) throw new HttpError(400, "Kategori PPKS wajib dipilih.");
  const nik = str(body.nik, 16);
  if (nik && !/^\d{16}$/.test(nik)) throw new HttpError(400, "NIK harus 16 digit angka.");
  const noKk = str(body.noKk, 16);
  if (noKk && !/^\d{16}$/.test(noKk)) throw new HttpError(400, "No. KK harus 16 digit angka.");
  const status = str(body.status, 50) ?? "Aktif";
  if (!STATUS.includes(status)) throw new HttpError(400, "Status tidak valid.");
  return {
    nik,
    noKk,
    nama,
    kategori,
    status,
    jenisKelamin: str(body.jenisKelamin, 20),
    tempatLahir: str(body.tempatLahir, 100),
    tanggalLahir: dateStr(body.tanggalLahir),
    agama: str(body.agama, 50),
    pendidikan: str(body.pendidikan, 100),
    pekerjaan: str(body.pekerjaan, 100),
    statusPerkawinan: str(body.statusPerkawinan, 50),
    alamat: str(body.alamat, 500),
    rtRw: str(body.rtRw, 20),
    desa: str(body.desa, 100),
    kecamatan: str(body.kecamatan, 100),
    kabupaten: str(body.kabupaten, 100),
    telepon: str(body.telepon, 30),
    sumberRujukan: str(body.sumberRujukan, 200),
    catatan: str(body.catatan, 5000),
  };
}

export default handle(async (req, user, params) => {
  if (!params.id) {
    if (req.method === "GET") {
      const url = new URL(req.url);
      const q = str(url.searchParams.get("q"), 100);
      const kategori = str(url.searchParams.get("kategori"), 200);
      const status = str(url.searchParams.get("status"), 50);
      const page = Math.max(1, Number(url.searchParams.get("page")) || 1);
      const limit = Math.min(100, Math.max(1, Number(url.searchParams.get("limit")) || 20));
      const conds = [];
      if (q) {
        const like = `%${q.replace(/[%_\\]/g, "\\$&")}%`;
        conds.push(or(ilike(ppks.nama, like), ilike(ppks.nik, like), ilike(ppks.desa, like), ilike(ppks.kecamatan, like)));
      }
      if (kategori) conds.push(eq(ppks.kategori, kategori));
      if (status) conds.push(eq(ppks.status, status));
      const where = conds.length ? and(...conds) : undefined;

      const [rows, [{ total }]] = await Promise.all([
        db
          .select({
            id: ppks.id,
            nik: ppks.nik,
            nama: ppks.nama,
            jenisKelamin: ppks.jenisKelamin,
            tanggalLahir: ppks.tanggalLahir,
            kategori: ppks.kategori,
            status: ppks.status,
            desa: ppks.desa,
            kecamatan: ppks.kecamatan,
            updatedAt: ppks.updatedAt,
            jumlahAsesmen: sql<number>`(select count(*)::int from ${asesmen} where ${asesmen.ppksId} = ${ppks.id})`,
          })
          .from(ppks)
          .where(where)
          .orderBy(desc(ppks.updatedAt))
          .limit(limit)
          .offset((page - 1) * limit),
        db.select({ total: count() }).from(ppks).where(where),
      ]);
      return json({ rows, total, page, limit });
    }
    if (req.method === "POST") {
      const values = toValues(await readJson(req));
      const [row] = await db
        .insert(ppks)
        .values({ ...values, createdBy: userLabel(user) })
        .returning();
      return json(row, 201);
    }
    throw new HttpError(405, "Metode tidak didukung.");
  }

  const id = parseId(params.id);
  if (req.method === "GET") {
    const [row] = await db.select().from(ppks).where(eq(ppks.id, id));
    if (!row) throw new HttpError(404, "Data PPKS tidak ditemukan.");
    const [riwayat, docs] = await Promise.all([
      db
        .select({
          id: asesmen.id,
          jenis: asesmen.jenis,
          tanggal: asesmen.tanggal,
          petugas: asesmen.petugas,
          tingkatKebutuhan: asesmen.tingkatKebutuhan,
          status: asesmen.status,
        })
        .from(asesmen)
        .where(eq(asesmen.ppksId, id))
        .orderBy(desc(asesmen.tanggal), desc(asesmen.id)),
      db
        .select({
          id: dokumen.id,
          judul: dokumen.judul,
          kategori: dokumen.kategori,
          fileName: dokumen.fileName,
          size: dokumen.size,
          createdAt: dokumen.createdAt,
        })
        .from(dokumen)
        .where(eq(dokumen.ppksId, id))
        .orderBy(desc(dokumen.createdAt)),
    ]);
    return json({ ...row, asesmen: riwayat, dokumen: docs });
  }
  if (req.method === "PUT") {
    const values = toValues(await readJson(req));
    const [row] = await db
      .update(ppks)
      .set({ ...values, updatedAt: new Date() })
      .where(eq(ppks.id, id))
      .returning();
    if (!row) throw new HttpError(404, "Data PPKS tidak ditemukan.");
    return json(row);
  }
  if (req.method === "DELETE") {
    // Hapus juga berkas dokumen milik klien agar data pribadi tidak tertinggal
    const docs = await db.select({ blobKey: dokumen.blobKey }).from(dokumen).where(eq(dokumen.ppksId, id));
    const store = getStore("dokumen");
    await Promise.all(docs.map((d) => store.delete(d.blobKey)));
    await db.delete(dokumen).where(eq(dokumen.ppksId, id));
    const [row] = await db.delete(ppks).where(eq(ppks.id, id)).returning({ id: ppks.id });
    if (!row) throw new HttpError(404, "Data PPKS tidak ditemukan.");
    return json({ ok: true });
  }
  throw new HttpError(405, "Metode tidak didukung.");
});

export const config: Config = {
  path: ["/api/ppks", "/api/ppks/:id"],
};
