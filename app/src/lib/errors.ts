// Traduz códigos de erro do banco/servidor para mensagens claras. Nunca esconde o erro: mostra o original se não conhecer.
const MAP: Record<string, string> = {
  NAO_AUTENTICADO: "Entre na sua conta para continuar.",
  PERFIL_INCOMPLETO: "Complete seu cadastro para participar.",
  CAMPANHA_INDISPONIVEL: "Esta rifa não está aceitando participações.",
  VENDAS_ENCERRADAS: "As vendas desta rifa foram encerradas.",
  IDADE_MINIMA: "Você não atende à idade mínima desta rifa.",
  MUITAS_TENTATIVAS: "Muitas tentativas em pouco tempo. Aguarde alguns minutos.",
  PEDIDOS_PENDENTES: "Você já tem 3 Pix pendentes. Pague ou cancele um deles antes.",
  NUMERO_INVALIDO: "Número fora do intervalo da rifa.",
  QUANTIDADE_INVALIDA: "Quantidade fora do limite permitido por compra.",
  NUMEROS_INDISPONIVEIS: "Alguém reservou um desses números agora há pouco. Atualizamos a grade — escolha de novo.",
  NUMEROS_INSUFICIENTES: "Não há números livres suficientes.",
  PEDIDO_NAO_PENDENTE: "Este pedido não está mais aguardando pagamento.",
  PAGAMENTO_EM_ANDAMENTO: "Este pedido já tem pagamento aprovado.",
  PAYMENT_NOT_CONFIGURED: "Pagamento Pix pendente de configuração pelo administrador. Nenhuma cobrança foi gerada.",
  GATEWAY_ERROR: "O Mercado Pago não respondeu como esperado. Tente novamente em instantes.",
  SEM_PERMISSAO: "Você não tem permissão para isso.",
  CAMPO_PROTEGIDO: "Este dado não pode ser alterado por aqui. Fale com o suporte.",
  HA_PEDIDOS_PENDENTES: "Há Pix pendentes. Encerre as vendas e aguarde expirarem antes de sortear.",
  SORTEIO_JA_REGISTRADO: "O sorteio desta campanha já foi registrado e não pode ser alterado.",
  RESULTADO_IMUTAVEL: "Resultados de sorteio não podem ser alterados.",
  CAMPANHA_COM_VENDAS: "Quantidade, valor e modalidade não mudam depois da primeira reserva.",
};

export function errorMessage(e: any): string {
  const raw: string = e?.message || e?.error_description || String(e ?? "Erro desconhecido");
  if (e?.code && MAP[e.code]) return MAP[e.code];
  const key = Object.keys(MAP).find((k) => raw.includes(k));
  if (key) return MAP[key];
  if (raw.startsWith("PUBLICACAO_BLOQUEADA")) return "Publicação bloqueada — " + raw.split(":").slice(1).join(":").trim();
  if (/Invalid login credentials/i.test(raw)) return "E-mail ou senha incorretos.";
  if (/Email not confirmed/i.test(raw)) return "Confirme seu e-mail pelo link que enviamos antes de entrar.";
  if (/User already registered/i.test(raw)) return "Este e-mail já está cadastrado.";
  if (/Database error saving new user/i.test(raw)) return "Não foi possível concluir o cadastro: CPF já cadastrado ou dados inválidos.";
  if (/rate limit/i.test(raw)) return "Muitas tentativas. Aguarde um pouco e tente de novo.";
  if (/Password should be/i.test(raw)) return "A senha precisa ter pelo menos 8 caracteres.";
  if (/Failed to fetch|NetworkError/i.test(raw)) return "Sem conexão. Verifique sua internet.";
  return raw;
}
