import { getUser, refreshSession, verifyRequestOrigin } from "@netlify/identity";
import type { User } from "@netlify/identity";

export class HttpError extends Error {
  constructor(public status: number, message: string) {
    super(message);
  }
}

export const json = (data: unknown, status = 200) =>
  Response.json(data, { status, headers: { "Cache-Control": "no-store" } });

/** Pastikan request berasal dari petugas yang sudah login. */
export async function requireUser(req: Request): Promise<User> {
  if (req.method !== "GET" && req.method !== "HEAD") {
    try {
      verifyRequestOrigin(req);
    } catch {
      throw new HttpError(403, "Permintaan ditolak.");
    }
  }
  try {
    await refreshSession();
  } catch {
    // abaikan; getUser() di bawah menentukan status login
  }
  const user = await getUser();
  if (!user) throw new HttpError(401, "Sesi berakhir. Silakan masuk kembali.");
  return user;
}

export const userLabel = (u: User) => u.name || (u.userMetadata?.full_name as string | undefined) || u.email || u.id;

/** Bungkus handler agar error berubah menjadi respons JSON yang rapi. */
export function handle(fn: (req: Request, user: User, params: Record<string, string>) => Promise<Response>) {
  return async (req: Request, context: { params: Record<string, string> }) => {
    try {
      const user = await requireUser(req);
      return await fn(req, user, context.params ?? {});
    } catch (err) {
      if (err instanceof HttpError) return json({ error: err.message }, err.status);
      const code = (err as { code?: string })?.code ?? (err as { cause?: { code?: string } })?.cause?.code;
      if (code === "23505") return json({ error: "Data dengan NIK tersebut sudah terdaftar." }, 409);
      console.error(err);
      return json({ error: "Terjadi kesalahan pada server." }, 500);
    }
  };
}

export async function readJson<T = Record<string, unknown>>(req: Request): Promise<T> {
  try {
    return (await req.json()) as T;
  } catch {
    throw new HttpError(400, "Format data tidak valid.");
  }
}

export function parseId(v: string | undefined): number {
  const n = Number(v);
  if (!Number.isInteger(n) || n <= 0) throw new HttpError(400, "ID tidak valid.");
  return n;
}

/** Ambil string terpangkas; kosong menjadi null. */
export function str(v: unknown, max = 2000): string | null {
  if (v === undefined || v === null) return null;
  const s = String(v).trim();
  return s ? s.slice(0, max) : null;
}

export function dateStr(v: unknown): string | null {
  const s = str(v, 10);
  if (!s) return null;
  if (!/^\d{4}-\d{2}-\d{2}$/.test(s) || Number.isNaN(Date.parse(s))) throw new HttpError(400, "Format tanggal tidak valid.");
  return s;
}
