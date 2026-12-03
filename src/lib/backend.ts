// Camada de dados — substitui o antigo src/lib/supabase.ts.
// Toda a aplicação deve usar estes helpers (e o `pb` de "@/lib/pb")
// em vez de falar com o backend diretamente.
import { pb, fileUrl, fileUrls } from "@/lib/pb";
import type { Protetor, Cat, Atividade, PedidoAdocao } from "@/lib/models";
import type { RecordModel } from "pocketbase";

// ---------------------------------------------------------------------------
// Mapeamentos (registros PocketBase -> tipos da aplicação)
// ---------------------------------------------------------------------------

export function mapProtetor(rec: RecordModel): Protetor {
  return {
    id: rec.id,
    nome: rec.nome ?? "",
    email: rec.email ?? "",
    campus: rec.campus ?? "",
    data_cadastro: rec.created ?? "",
    gatos_cadastrados: rec.gatos_cadastrados ?? 0,
    gatos_editados: rec.gatos_editados ?? 0,
    foto_url: rec.foto ? fileUrl("users", rec.id, rec.foto, "120x120") : null,
    forma_de_contato: rec.forma_de_contato ?? null,
    is_admin: !!rec.is_admin,
  };
}

export function mapCat(rec: RecordModel): Cat {
  return {
    id: rec.id,
    nome: rec.nome ?? "",
    sexo: rec.sexo ?? "desconhecido",
    status: rec.status ?? "desconhecido",
    castrado: !!rec.castrado,
    vacinado: !!rec.vacinado,
    data_ultima_vacinacao: rec.data_ultima_vacinacao || null,
    local_encontrado: rec.local_encontrado || null,
    caracteristicas: rec.caracteristicas || null,
    fotos: fileUrls("gatos", rec.id, rec.fotos),
    data_adocao_falecimento: rec.data_adocao_falecimento || null,
    mensagem: rec.mensagem || null,
    protetor: rec.protetor || null,
    created: rec.created ?? "",
  };
}

export function mapAtividade(rec: RecordModel): Atividade {
  return {
    data_referencia: rec.data_referencia ?? "",
    gatos_cadastrados_mes: rec.gatos_cadastrados_mes ?? 0,
    gatos_editados_mes: rec.gatos_editados_mes ?? 0,
  };
}

export function mapPedido(rec: RecordModel): PedidoAdocao {
  const gato = rec.expand?.gato;
  return {
    id: rec.id,
    data_pedido: rec.created ?? "",
    nome_candidato: rec.nome_candidato ?? "",
    contato_candidato: rec.contato_candidato ?? "",
    status: (rec.status ?? "Pendente") as PedidoAdocao["status"],
    gatos: gato
      ? {
          id: gato.id,
          nome: gato.nome ?? null,
          fotos: fileUrls("gatos", gato.id, gato.fotos),
        }
      : null,
  };
}

// ---------------------------------------------------------------------------
// Auth
// ---------------------------------------------------------------------------

export const signIn = async (email: string, password: string) => {
  try {
    await pb.collection("users").authWithPassword(email, password);
    return { data: true, error: null };
  } catch (error: unknown) {
    return { data: null, error };
  }
};

/**
 * Cria um protetor (usado pelo CadastroProtetor, restrito a admins) e envia
 * o e-mail de verificação. No PocketBase o registro de usuário É o perfil,
 * então não há insert em tabela separada.
 */
export const signUp = async (
  email: string,
  password: string,
  nome: string,
  campus: string,
  isAdmin: boolean
) => {
  try {
    await pb.collection("users").create({
      email,
      password,
      passwordConfirm: password,
      nome,
      campus,
      is_admin: isAdmin,
    });
    await pb.collection("users").requestVerification(email);
    return { error: null };
  } catch (error: unknown) {
    return { error };
  }
};

export const signOut = async () => {
  pb.authStore.clear();
  return { error: null };
};

// Enviar email de redefinição de senha
export const resetPassword = async (email: string) => {
  try {
    await pb.collection("users").requestPasswordReset(email);
    return { data: true, error: null };
  } catch (error: unknown) {
    return { data: null, error };
  }
};

// Confirmação de e-mail (token recebido no link de /confirmar-email)
export const confirmEmail = async (token: string) => {
  try {
    await pb.collection("users").confirmVerification(token);
    return { error: null };
  } catch (error: unknown) {
    return { error };
  }
};

// Redefinição de senha (token recebido no link de /redefinir-senha)
export const confirmPassword = async (token: string, senha: string) => {
  try {
    await pb
      .collection("users")
      .confirmPasswordReset(token, senha, senha);
    return { error: null };
  } catch (error: unknown) {
    return { error };
  }
};

// ---------------------------------------------------------------------------
// Gatos
// ---------------------------------------------------------------------------

export async function fetchGatos(): Promise<Cat[]> {
  const recs = await pb.collection("gatos").getFullList({
    sort: "-created",
  });
  return recs.map(mapCat);
}

/**
 * Ano de adoção exibível, ou null quando a data não existe/é inválida
 * (o prod antigo tinha gatos marcados adotados sem data; `new Date(null)`
 * renderizava "1969").
 */
export function adoptionYear(date: string | null | undefined): number | null {
  if (!date) return null;
  const d = new Date(date);
  if (isNaN(d.getTime()) || d.getFullYear() < 1971) return null;
  return d.getFullYear();
}

export async function fetchGato(id: string): Promise<Cat | null> {
  try {
    return mapCat(await pb.collection("gatos").getOne(id));
  } catch {
    return null;
  }
}

export async function fetchGatoStatus(id: string): Promise<string | null> {
  try {
    return (await pb.collection("gatos").getOne(id)).status ?? null;
  } catch {
    return null;
  }
}

/**
 * Cria/atualiza um gato. Fotos existentes são enviadas como nomes de
 * arquivo (o PocketBase preserva o arquivo); fotos novas vão como File.
 */
export async function saveGato(
  id: string | null,
  data: {
    nome: string;
    sexo: string;
    status: string;
    castrado: boolean;
    vacinado: boolean;
    data_ultima_vacinacao: string | null;
    local_encontrado: string | null;
    caracteristicas: string | null;
    data_adocao_falecimento: string | null;
    mensagem: string | null;
  },
  fotosExistentes: string[],
  fotosNovas: File[]
) {
  const form = new FormData();
  Object.entries(data).forEach(([k, v]) => {
    if (v === null || v === undefined) return;
    form.append(k, String(v));
  });
  // Nomes existentes preservam os arquivos já salvos; File faz o upload.
  fotosExistentes.filter(Boolean).forEach((f) => form.append("fotos", f));
  fotosNovas.filter(Boolean).forEach((f) => form.append("fotos", f));
  if (fotosExistentes.length === 0 && fotosNovas.length === 0) {
    form.append("fotos", "");
  }

  if (id) {
    await pb.collection("gatos").update(id, form);
  } else {
    await pb.collection("gatos").create(form);
  }
}

export async function deleteGato(id: string) {
  await pb.collection("gatos").delete(id);
}

// ---------------------------------------------------------------------------
// Protetores
// ---------------------------------------------------------------------------

export async function fetchProtetores(): Promise<Protetor[]> {
  const recs = await pb.collection("users").getFullList({ sort: "-created" });
  return recs.map(mapProtetor);
}

export async function fetchProtetor(id: string): Promise<Protetor | null> {
  try {
    return mapProtetor(await pb.collection("users").getOne(id));
  } catch {
    return null;
  }
}

export async function saveProtetor(
  id: string,
  data: {
    nome: string;
    campus: string;
    forma_de_contato: string | null;
  },
  foto: File | null,
  isAdmin: boolean | null
) {
  const form = new FormData();
  form.append("nome", data.nome);
  form.append("campus", data.campus);
  if (data.forma_de_contato) form.append("forma_de_contato", data.forma_de_contato);
  if (foto) form.append("foto", foto);
  if (isAdmin !== null) form.append("is_admin", String(isAdmin));
  await pb.collection("users").update(id, form);
}

/** Foto removida: enviar o campo vazio apaga o arquivo no PocketBase. */
export async function saveProtetorSemFoto(id: string, data: {
  nome: string;
  campus: string;
  forma_de_contato: string | null;
  isAdmin: boolean | null;
}) {
  const body: Record<string, unknown> = {
    nome: data.nome,
    campus: data.campus,
    forma_de_contato: data.forma_de_contato,
    foto: null,
  };
  if (data.isAdmin !== null) body.is_admin = data.isAdmin;
  await pb.collection("users").update(id, body);
}

export async function deleteProtetor(id: string) {
  await pb.collection("users").delete(id);
}

// ---------------------------------------------------------------------------
// Atividade (protetor_atividade_historico) e censo
// ---------------------------------------------------------------------------

export async function fetchAtividade(protetorId: string): Promise<Atividade[]> {
  const recs = await pb
    .collection("protetor_atividade_historico")
    .getFullList({
      filter: `protetor = "${protetorId}"`,
      sort: "data_referencia",
    });
  return recs.map(mapAtividade);
}

export async function fetchCensos() {
  const recs = await pb.collection("censo_mensal").getFullList({
    sort: "mes_ano",
  });
  return recs.map((c) => ({
    id: c.id,
    mes_ano: c.mes_ano ?? "",
    total_gatos: c.total_gatos ?? 0,
    por_sexo: c.por_sexo ?? {},
    por_status: c.por_status ?? {},
    total_castrados: c.total_castrados ?? 0,
    total_vacinados: c.total_vacinados ?? 0,
    criado_em: c.created ?? "",
  }));
}

// ---------------------------------------------------------------------------
// Pedidos de adoção
// ---------------------------------------------------------------------------

export async function fetchPedidos(): Promise<PedidoAdocao[]> {
  const recs = await pb.collection("pedidos_adocao").getFullList({
    expand: "gato",
    sort: "-created",
  });
  return recs.map(mapPedido);
}

export async function createPedido(input: {
  gatoId: string;
  nomeCandidato: string;
  contatoCandidato: string;
  termoAceito: boolean;
}) {
  await pb.collection("pedidos_adocao").create({
    gato: input.gatoId,
    nome_candidato: input.nomeCandidato,
    contato_candidato: input.contatoCandidato,
    termo_compromisso_aceito: input.termoAceito,
  });
}

export async function updatePedidoStatus(id: string, status: string) {
  await pb.collection("pedidos_adocao").update(id, { status });
}

export async function aprovarPedido(pedido: PedidoAdocao, mensagem: string) {
  if (pedido.gatos?.id) {
    await pb.collection("gatos").update(pedido.gatos.id, {
      status: "adotado",
      data_adocao_falecimento: new Date().toISOString(),
      mensagem: mensagem || null,
    });
  }
  await updatePedidoStatus(pedido.id, "Aprovado");
}

export async function reassignPedido(pedido: PedidoAdocao, novoStatusPedido: string, novoStatusGato: string) {
  if (pedido.gatos?.id) {
    await pb.collection("gatos").update(pedido.gatos.id, {
      status: novoStatusGato,
      ...(novoStatusGato === "adotado"
        ? { data_adocao_falecimento: new Date().toISOString() }
        : { data_adocao_falecimento: null }),
    });
  }
  await updatePedidoStatus(pedido.id, novoStatusPedido);
}

// ---------------------------------------------------------------------------
// Carrossel
// ---------------------------------------------------------------------------

export interface CarouselSlide {
  id: string;
  imagem_url: string;
  descricao: string | null;
  ordem: number;
  ativo: boolean;
}

function mapSlide(rec: RecordModel): CarouselSlide {
  return {
    id: rec.id,
    imagem_url: rec.imagem ? fileUrl("carrossel_home", rec.id, rec.imagem) : "",
    descricao: rec.descricao || null,
    ordem: rec.ordem ?? 0,
    ativo: !!rec.ativo,
  };
}

export async function fetchSlides(onlyAtivos: boolean): Promise<CarouselSlide[]> {
  const recs = await pb.collection("carrossel_home").getFullList({
    filter: onlyAtivos ? 'ativo = true' : "",
    sort: "ordem",
  });
  return recs.map(mapSlide);
}

export async function saveSlide(
  id: string | null,
  data: { descricao: string; ordem: number; ativo: boolean },
  imagem: File | null,
  imagemExistente: string | null
) {
  const form = new FormData();
  form.append("descricao", data.descricao);
  form.append("ordem", String(data.ordem));
  form.append("ativo", String(data.ativo));
  if (imagem) form.append("imagem", imagem);
  else if (imagemExistente) form.append("imagem", imagemExistente);
  if (id) {
    await pb.collection("carrossel_home").update(id, form);
  } else {
    await pb.collection("carrossel_home").create(form);
  }
}

export async function deleteSlide(id: string) {
  await pb.collection("carrossel_home").delete(id);
}
