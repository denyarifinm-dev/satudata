CREATE TABLE "asesmen" (
	"id" serial PRIMARY KEY,
	"ppks_id" integer NOT NULL,
	"jenis" text NOT NULL,
	"tanggal" date NOT NULL,
	"petugas" text,
	"tingkat_kebutuhan" text,
	"skor_rata" real,
	"ringkasan" text,
	"data" jsonb DEFAULT '{}' NOT NULL,
	"status" text DEFAULT 'Draf' NOT NULL,
	"created_by" text,
	"created_at" timestamp with time zone DEFAULT now() NOT NULL,
	"updated_at" timestamp with time zone DEFAULT now() NOT NULL
);
--> statement-breakpoint
CREATE TABLE "dokumen" (
	"id" serial PRIMARY KEY,
	"ppks_id" integer,
	"judul" text NOT NULL,
	"kategori" text NOT NULL,
	"keterangan" text,
	"file_name" text NOT NULL,
	"content_type" text NOT NULL,
	"size" integer NOT NULL,
	"blob_key" text NOT NULL UNIQUE,
	"uploaded_by" text,
	"created_at" timestamp with time zone DEFAULT now() NOT NULL
);
--> statement-breakpoint
CREATE TABLE "ppks" (
	"id" serial PRIMARY KEY,
	"nik" text UNIQUE,
	"no_kk" text,
	"nama" text NOT NULL,
	"jenis_kelamin" text,
	"tempat_lahir" text,
	"tanggal_lahir" date,
	"agama" text,
	"pendidikan" text,
	"pekerjaan" text,
	"status_perkawinan" text,
	"alamat" text,
	"rt_rw" text,
	"desa" text,
	"kecamatan" text,
	"kabupaten" text,
	"telepon" text,
	"kategori" text NOT NULL,
	"sumber_rujukan" text,
	"status" text DEFAULT 'Aktif' NOT NULL,
	"catatan" text,
	"created_by" text,
	"created_at" timestamp with time zone DEFAULT now() NOT NULL,
	"updated_at" timestamp with time zone DEFAULT now() NOT NULL
);
--> statement-breakpoint
CREATE INDEX "asesmen_ppks_idx" ON "asesmen" ("ppks_id");--> statement-breakpoint
CREATE INDEX "asesmen_tanggal_idx" ON "asesmen" ("tanggal");--> statement-breakpoint
CREATE INDEX "dokumen_ppks_idx" ON "dokumen" ("ppks_id");--> statement-breakpoint
CREATE INDEX "ppks_kategori_idx" ON "ppks" ("kategori");--> statement-breakpoint
CREATE INDEX "ppks_status_idx" ON "ppks" ("status");--> statement-breakpoint
ALTER TABLE "asesmen" ADD CONSTRAINT "asesmen_ppks_id_ppks_id_fkey" FOREIGN KEY ("ppks_id") REFERENCES "ppks"("id") ON DELETE CASCADE;--> statement-breakpoint
ALTER TABLE "dokumen" ADD CONSTRAINT "dokumen_ppks_id_ppks_id_fkey" FOREIGN KEY ("ppks_id") REFERENCES "ppks"("id") ON DELETE SET NULL;