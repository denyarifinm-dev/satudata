import type { Config } from "@netlify/functions";
import { count, desc, eq, gte, sql } from "drizzle-orm";
import { db } from "../../db/index.js";
import { asesmen, dokumen, ppks } from "../../db/schema.js";
import { handle, json } from "../lib/http.js";

export default handle(async () => {
  const awalBulan = new Date();
  awalBulan.setUTCDate(1);
  const awal = awalBulan.toISOString().slice(0, 10);

  const [[totalKlien], perStatus, perKategori, [asesmenBulanIni], [totalAsesmen], perTingkat, [totalDokumen], terbaru, klienBaru] =
    await Promise.all([
      db.select({ n: count() }).from(ppks),
      db.select({ status: ppks.status, n: count() }).from(ppks).groupBy(ppks.status),
      db.select({ kategori: ppks.kategori, n: count() }).from(ppks).groupBy(ppks.kategori).orderBy(desc(count())),
      db.select({ n: count() }).from(asesmen).where(gte(asesmen.tanggal, awal)),
      db.select({ n: count() }).from(asesmen),
      // tingkat kebutuhan dari asesmen terakhir tiap klien
      db
        .select({ tingkat: sql<string>`t.tingkat_kebutuhan`, n: sql<number>`count(*)::int` })
        .from(
          sql`(select distinct on (ppks_id) ppks_id, tingkat_kebutuhan from ${asesmen} order by ppks_id, tanggal desc, id desc) as t`,
        )
        .groupBy(sql`t.tingkat_kebutuhan`),
      db.select({ n: count() }).from(dokumen),
      db
        .select({
          id: asesmen.id,
          jenis: asesmen.jenis,
          tanggal: asesmen.tanggal,
          tingkatKebutuhan: asesmen.tingkatKebutuhan,
          status: asesmen.status,
          nama: ppks.nama,
          ppksId: ppks.id,
        })
        .from(asesmen)
        .innerJoin(ppks, eq(asesmen.ppksId, ppks.id))
        .orderBy(desc(asesmen.tanggal), desc(asesmen.id))
        .limit(6),
      db
        .select({ id: ppks.id, nama: ppks.nama, kategori: ppks.kategori, createdAt: ppks.createdAt })
        .from(ppks)
        .orderBy(desc(ppks.createdAt))
        .limit(5),
    ]);

  return json({
    totalKlien: totalKlien.n,
    perStatus,
    perKategori,
    asesmenBulanIni: asesmenBulanIni.n,
    totalAsesmen: totalAsesmen.n,
    perTingkat,
    totalDokumen: totalDokumen.n,
    terbaru,
    klienBaru,
  });
});

export const config: Config = {
  path: "/api/statistik",
};
