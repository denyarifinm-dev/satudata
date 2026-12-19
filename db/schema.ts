import { pgTable, serial, text, timestamp, integer, date, jsonb, index, real } from "drizzle-orm/pg-core";

// Data klien PPKS (Pemerlu Pelayanan Kesejahteraan Sosial)
export const ppks = pgTable(
  "ppks",
  {
    id: serial().primaryKey(),
    nik: text().unique(),
    noKk: text("no_kk"),
    nama: text().notNull(),
    jenisKelamin: text("jenis_kelamin"),
    tempatLahir: text("tempat_lahir"),
    tanggalLahir: date("tanggal_lahir"),
    agama: text(),
    pendidikan: text(),
    pekerjaan: text(),
    statusPerkawinan: text("status_perkawinan"),
    alamat: text(),
    rtRw: text("rt_rw"),
    desa: text(),
    kecamatan: text(),
    kabupaten: text(),
    telepon: text(),
    kategori: text().notNull(),
    sumberRujukan: text("sumber_rujukan"),
    status: text().notNull().default("Aktif"),
    catatan: text(),
    createdBy: text("created_by"),
    createdAt: timestamp("created_at", { withTimezone: true }).defaultNow().notNull(),
    updatedAt: timestamp("updated_at", { withTimezone: true }).defaultNow().notNull(),
  },
  (t) => [index("ppks_kategori_idx").on(t.kategori), index("ppks_status_idx").on(t.status)],
);

// Asesmen: "Asesmen PPKS" (asesmen cepat) dan "Asesmen Terintegrasi" (lengkap)
export const asesmen = pgTable(
  "asesmen",
  {
    id: serial().primaryKey(),
    ppksId: integer("ppks_id")
      .notNull()
      .references(() => ppks.id, { onDelete: "cascade" }),
    jenis: text().notNull(),
    tanggal: date().notNull(),
    petugas: text(),
    tingkatKebutuhan: text("tingkat_kebutuhan"),
    skorRata: real("skor_rata"),
    ringkasan: text(),
    data: jsonb().$type<Record<string, unknown>>().notNull().default({}),
    status: text().notNull().default("Draf"),
    createdBy: text("created_by"),
    createdAt: timestamp("created_at", { withTimezone: true }).defaultNow().notNull(),
    updatedAt: timestamp("updated_at", { withTimezone: true }).defaultNow().notNull(),
  },
  (t) => [index("asesmen_ppks_idx").on(t.ppksId), index("asesmen_tanggal_idx").on(t.tanggal)],
);

// Metadata dokumen; isi berkas disimpan di Netlify Blobs
export const dokumen = pgTable(
  "dokumen",
  {
    id: serial().primaryKey(),
    ppksId: integer("ppks_id").references(() => ppks.id, { onDelete: "set null" }),
    judul: text().notNull(),
    kategori: text().notNull(),
    keterangan: text(),
    fileName: text("file_name").notNull(),
    contentType: text("content_type").notNull(),
    size: integer().notNull(),
    blobKey: text("blob_key").notNull().unique(),
    uploadedBy: text("uploaded_by"),
    createdAt: timestamp("created_at", { withTimezone: true }).defaultNow().notNull(),
  },
  (t) => [index("dokumen_ppks_idx").on(t.ppksId)],
);
