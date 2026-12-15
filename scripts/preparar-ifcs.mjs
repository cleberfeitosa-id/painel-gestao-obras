// node --env-file=.env.local scripts/preparar-ifcs.mjs
import { createClient } from "@supabase/supabase-js";

const { storage } = createClient(
  process.env.NEXT_PUBLIC_SUPABASE_URL,
  process.env.SUPABASE_SECRET_KEY,
  { auth: { persistSession: false, autoRefreshToken: false } },
);
const nome = "modelos-ifc";
const limite = 16 * 1024 ** 2;
const { data, error } = await storage.listBuckets();
if (error) throw error;
if (!data.some((bucket) => bucket.id === nome)) {
  const resultado = await storage.createBucket(nome, {
    public: false,
    allowedMimeTypes: ["application/octet-stream"],
    fileSizeLimit: limite,
  });
  if (resultado.error) throw resultado.error;
}
const { data: bucket, error: falha } = await storage.getBucket(nome);
if (falha) throw falha;
if (
  bucket.public ||
  bucket.file_size_limit !== limite ||
  !bucket.allowed_mime_types?.includes("application/octet-stream")
)
  throw Error("Confira privacidade, limite e MIME do bucket modelos-ifc.");
console.log("Bucket modelos-ifc privado, limite de 16 MiB.");
