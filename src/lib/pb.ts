// Cliente PocketBase — único ponto de configuração do backend.
//
// Diferente do Supabase, não há chave pública: o PocketBase usa
// autenticação por token obtido no login e regras por collection.
import PocketBase from "pocketbase";

export const pb = new PocketBase(import.meta.env.VITE_PB_URL);

/**
 * URL pública de um arquivo (foto de gato, avatar, imagem do carrossel).
 * O PocketBase armazena arquivos como campos do registro
 * (/api/files/<collection>/<record>/<filename>), não em buckets avulsos.
 */
export function fileUrl(
  collection: string,
  recordId: string,
  filename: string,
  thumb?: string
): string {
  if (!filename) return "";
  const base = `${pb.baseUrl}/api/files/${collection}/${recordId}/${filename}`;
  return thumb ? `${base}?thumb=${thumb}` : base;
}

/** Mapeia a lista de nomes de arquivo de um registro para URLs públicas. */
export function fileUrls(
  collection: string,
  recordId: string,
  filenames: string[] | null | undefined
): string[] {
  return (filenames ?? [])
    .filter(Boolean)
    .map((f) => fileUrl(collection, recordId, f));
}

/**
 * Anexa `?thumb=<size>` a uma URL de arquivo do PocketBase (os thumbs são
 * gerados no primeiro acesso e servidos com cache de 30 dias). Use somente
 * tamanhos declarados no campo do collection (ex.: "300x300", "600x600").
 */
export function thumbUrl(url: string | null | undefined, thumb = "300x300"): string {
  if (!url) return "";
  return url.includes("?") ? url : `${url}?thumb=${thumb}`;
}
