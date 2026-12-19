import type { Config } from "@netlify/functions";
import { and, count, desc, eq, ilike, or } from "drizzle-orm";
import { db } from "../../db/index.js";
import { asesmen, ppks } from "../../db/schema.js";
import { handle, HttpError, json, parseId, readJson, str, dateStr, userLabel } from "../lib/http.js";

const JENIS = ["Asesmen PPKS", "Asesmen Terintegrasi"];
const STATUS = ["Draf", "Final"];
const TINGKAT = ["Rendah", "Sedang", "Tinggi", "Sangat Tinggi"];

/** Skor 1 (tidak bermasalah) – 5 (sangat berat) per aspek; rata-rata menentukan tingkat kebutuhan. */
function hitungSkor(data: Record<string, unknown>) {
  const skor = (data.skor ?? {}) as Record<string, unknown>;
  const nilai = Object.values(skor)
    .map(Number)
    .filter((n) => Number.isInteger(n) && n >= 1 && n <= 5);
  if (!nilai.length) return { rata: null, tingkat: null };
  const rata = Math.round((nilai.reduce((a, b) => a + b, 0) / nilai.length) * 100) / 100;
  const tingkat = rata <= 1.8 ? "Rendah" : rata <= 2.6 ? "Sedang" : rata <= 3.4 ? "Tinggi" : "Sangat Tinggi";
  return { rata, tingkat };
}

async function toValues(body: Record<string, unknown>) {
  const ppksId = parseId(String(body.ppksId ?? ""));
  const [klien] = await db.select({ id: ppks.id }).from(ppks).where(eq(ppks.id, ppksId));
  if (!klien) throw new HttpError(400, "Klien PPKS tidak ditemukan.");
  const jenis = str(body.jenis, 50) ?? "";
  if (!JENIS.includes(jenis)) throw new HttpError(400, "Jenis asesmen tidak valid.");
  const tanggal = dateStr(body.tanggal);
  if (!tanggal) throw new HttpError(400, "Tanggal asesmen wajib diisi.");
  const status = str(body.status, 20) ?? "Draf";
  if (!STATUS.includes(status)) throw new HttpError(400, "Status tidak valid.");
  const data = body.data && typeof body.data === "object" && !Array.isArray(body.data) ? (body.data as Record<string, unknown>) : {};
  if (JSON.stringify(data).length > 200_000) throw new HttpError(400, "Isian asesmen terlalu panjang.");
  const { rata, tingkat } = hitungSkor(data);
  const override = str(body.tingkatKebutuhan, 30);
  if (override && !TINGKAT.includes(override)) throw new HttpError(400, "Tingkat kebutuhan tidak valid.");
  return {
    ppksId,
    jenis,
    tanggal,
    status,
    data,
    petugas: str(body.petugas, 200),
    ringkasan: str(body.ringkasan, 5000),
    skorRata: rata,
    tingkatKebutuhan: override ?? tingkat,
  };
}

export default handle(async (req, user, params) => {
  if (!params.id) {
    if (req.method === "GET") {
      const url = new URL(req.url);
      const q = str(url.searchParams.get("q"), 100);
      const jenis = str(url.searchParams.get("jenis"), 50);
      const tingkat = str(url.searchParams.get("tingkat"), 30);
      const page = Math.max(1, Number(url.searchParams.get("page")) || 1);
      const limit = Math.min(100, Math.max(1, Number(url.searchParams.get("limit")) || 20));
      const conds = [];
      if (q) {
        const like = `%${q.replace(/[%_\\]/g, "\\$&")}%`;
        conds.push(or(ilike(ppks.nama, like), ilike(ppks.nik, like), ilike(asesmen.petugas, like)));
      }
      if (jenis) conds.push(eq(asesmen.jenis, jenis));
      if (tingkat) conds.push(eq(asesmen.tingkatKebutuhan, tingkat));
      const where = conds.length ? and(...conds) : undefined;
      const [rows, [{ total }]] = await Promise.all([
        db
          .select({
            id: asesmen.id,
            ppksId: asesmen.ppksId,
            nama: ppks.nama,
            nik: ppks.nik,
            kategori: ppks.kategori,
            jenis: asesmen.jenis,
            tanggal: asesmen.tanggal,
            petugas: asesmen.petugas,
            tingkatKebutuhan: asesmen.tingkatKebutuhan,
            skorRata: asesmen.skorRata,
            status: asesmen.status,
          })
          .from(asesmen)
          .innerJoin(ppks, eq(asesmen.ppksId, ppks.id))
          .where(where)
          .orderBy(desc(asesmen.tanggal), desc(asesmen.id))
          .limit(limit)
          .offset((page - 1) * limit),
        db.select({ total: count() }).from(asesmen).innerJoin(ppks, eq(asesmen.ppksId, ppks.id)).where(where),
      ]);
      return json({ rows, total, page, limit });
    }
    if (req.method === "POST") {
      const values = await toValues(await readJson(req));
      const [row] = await db
        .insert(asesmen)
        .values({ ...values, createdBy: userLabel(user) })
        .returning();
      return json(row, 201);
    }
    throw new HttpError(405, "Metode tidak didukung.");
  }

  const id = parseId(params.id);
  if (req.method === "GET") {
    const [row] = await db
      .select({ asesmen, klien: ppks })
      .from(asesmen)
      .innerJoin(ppks, eq(asesmen.ppksId, ppks.id))
      .where(eq(asesmen.id, id));
    if (!row) throw new HttpError(404, "Asesmen tidak ditemukan.");
    return json({ ...row.asesmen, klien: row.klien });
  }
  if (req.method === "PUT") {
    const values = await toValues(await readJson(req));
    const [row] = await db
      .update(asesmen)
      .set({ ...values, updatedAt: new Date() })
      .where(eq(asesmen.id, id))
      .returning();
    if (!row) throw new HttpError(404, "Asesmen tidak ditemukan.");
    return json(row);
  }
  if (req.method === "DELETE") {
    const [row] = await db.delete(asesmen).where(eq(asesmen.id, id)).returning({ id: asesmen.id });
    if (!row) throw new HttpError(404, "Asesmen tidak ditemukan.");
    return json({ ok: true });
  }
  throw new HttpError(405, "Metode tidak didukung.");
});

export const config: Config = {
  path: ["/api/asesmen", "/api/asesmen/:id"],
};
