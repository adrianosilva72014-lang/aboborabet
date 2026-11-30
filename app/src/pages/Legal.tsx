import { useAuth } from "../lib/auth";
import { PageHeader } from "../components/ui";

function Doc({ title, children }: { title: string; children: React.ReactNode }) {
  return (
    <div className="mx-auto max-w-2xl animate-rise">
      <PageHeader title={title} back="/perfil" />
      <div className="card space-y-4 p-5 text-sm leading-relaxed text-mute [&_h2]:mt-2 [&_h2]:font-semibold [&_h2]:text-white">{children}</div>
      <p className="mt-3 text-xs text-mute">Modelo base — deve ser revisado pelo jurídico do organizador antes da operação comercial. Versão 1.0.</p>
    </div>
  );
}

export function Terms() {
  const { platform } = useAuth();
  return (
    <Doc title="Termos de uso">
      <p>Estes termos regem o uso da plataforma {platform.name}. Ao criar uma conta você declara ter lido e aceito estas regras.</p>
      <h2>1. Quem pode participar</h2>
      <p>Somente pessoas físicas maiores de 18 anos, com CPF válido e dados verdadeiros. Cada campanha pode ter restrições adicionais descritas em seu regulamento.</p>
      <h2>2. Campanhas</h2>
      <p>Cada campanha possui regulamento próprio, organizador identificado, modalidade de sorteio e a autorização aplicável informados na página da campanha. A plataforma só publica campanhas que apresentem esses requisitos. O regulamento da campanha prevalece sobre estes termos no que for específico.</p>
      <h2>3. Reserva e pagamento</h2>
      <p>Ao confirmar a participação, os números ficam reservados por até 30 minutos. A participação só é confirmada após a aprovação oficial do pagamento Pix pelo Mercado Pago, verificada pelo nosso servidor. Reservas não pagas no prazo são liberadas automaticamente. Pagamentos recebidos após o prazo são confirmados se os mesmos números ainda estiverem livres; caso contrário, o valor é estornado integralmente.</p>
      <h2>4. Sorteio</h2>
      <p>O resultado é apurado conforme a modalidade descrita no regulamento (ex.: resultado da Loteria Federal), registrado com data, hora, concurso e prova da lista de participações, e publicado na área Ganhadores. Resultados registrados não podem ser alterados.</p>
      <h2>5. Conduta</h2>
      <p>É proibido usar meios automatizados, dados de terceiros sem autorização ou qualquer tentativa de fraude. Contas envolvidas podem ser suspensas e os casos comunicados às autoridades.</p>
      <h2>6. Contato</h2>
      <p>Dúvidas, reclamações e pedidos devem ser feitos pela Central de atendimento no seu perfil.</p>
    </Doc>
  );
}

export function Privacy() {
  const { platform } = useAuth();
  return (
    <Doc title="Política de privacidade">
      <p>{platform.name} trata seus dados pessoais conforme a Lei Geral de Proteção de Dados (Lei nº 13.709/2018).</p>
      <h2>Dados coletados</h2>
      <p>Nome completo, CPF, data de nascimento, telefone, e-mail, histórico de participações e pagamentos e registros técnicos de acesso.</p>
      <h2>Para que usamos</h2>
      <p>Identificar o participante e verificar a idade mínima; processar pagamentos Pix junto ao Mercado Pago; entregar prêmios; cumprir obrigações legais e regulatórias; prevenir fraudes; enviar avisos sobre suas participações.</p>
      <h2>Compartilhamento</h2>
      <p>Somente com o processador de pagamento (Mercado Pago), com o provedor de infraestrutura (Supabase) e com autoridades quando exigido por lei. Na lista pública de ganhadores exibimos apenas o primeiro nome e a inicial do sobrenome.</p>
      <h2>Segurança</h2>
      <p>Acesso restrito por regras no banco de dados (cada cliente vê apenas os próprios dados), conexões criptografadas e segredos de pagamento guardados apenas no servidor.</p>
      <h2>Seus direitos</h2>
      <p>Você pode solicitar acesso, correção, portabilidade ou eliminação dos seus dados pela Central de atendimento. Alguns registros (compras, pagamentos e sorteios) são mantidos pelo prazo legal.</p>
    </Doc>
  );
}
