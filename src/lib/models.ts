export type CatStatus =
  | "no_campus"
  | "em_tratamento"
  | "adotado"
  | "falecido"
  | "desconhecido";
export type CatSex = "macho" | "femea" | "desconhecido";

export interface Protetor {
  id: string;
  nome: string;
  email: string;
  campus: string;
  data_cadastro: string;
  gatos_cadastrados: number;
  gatos_editados: number;
  foto_url: string | null;
  forma_de_contato: string | null;
  is_admin: boolean;
}

export interface Atividade {
  data_referencia: string;
  gatos_cadastrados_mes: number;
  gatos_editados_mes: number;
}

export interface Cat {
  id: string;
  nome: string;
  sexo: string;
  status: CatStatus;
  castrado: boolean;
  vacinado: boolean;
  data_ultima_vacinacao: string | null;
  local_encontrado: string | null;
  caracteristicas: string | null;
  fotos: string[];
  data_adocao_falecimento: string | null;
  mensagem: string | null;
  protetor: string | null;
  created: string;
}

export interface PedidoAdocao {
  id: string;
  data_pedido: string;
  nome_candidato: string;
  contato_candidato: string;
  status: "Pendente" | "Aprovado" | "Rejeitado";
  gatos: {
    id: string;
    nome: string | null;
    fotos: string[];
  } | null;
}
