export interface FlowNodeSpec {
  id: string;
  code: string;
  label: string;
  type: 'trigger' | 'decision' | 'bot_action' | 'human_gate' | 'panel_view';
  actor: 'Conecta (3001/3006)' | 'Bot Atual (Fonte de Verdade)' | 'Aprovador Humano' | 'Painel Conecta.Bot (:8098)';
  description: string;
  inputs: string[];
  outputs: string[];
  rules: string[];
  relatedContextId: string;
  samplePayload: Record<string, unknown>;
}

export interface FlowEdgeSpec {
  from: string;
  to: string;
  condition?: string;
}

export interface OperationalFlowSpec {
  id: string;
  number: string;
  title: string;
  subtitle: string;
  category: string;
  mermaidCode: string;
  relatedContextId: string;
  nodes: FlowNodeSpec[];
  edges: FlowEdgeSpec[];
}

export const MANDATORY_FLOWS: OperationalFlowSpec[] = [
  {
    id: 'incidente-ate-analise',
    number: '7.1',
    title: 'Incidente até análise',
    subtitle: 'Recebimento de evento do Conecta, deduplicação, abertura de chamado GLPI e solicitação de parecer AGY pelo bot atual.',
    category: 'Triagem & Diagnóstico IA',
    relatedContextId: 'governanca-aprovacoes-producao',
    mermaidCode: `flowchart TD
  A[Evento do Conecta] --> B{Incidente repetido?}
  B -->|Sim| C[Agrupar e atualizar contador]
  B -->|Não| D[Bot atual abre chamado GLPI]
  D --> E[Bot atual solicita análise AGY]
  E --> F[Bot atual registra parecer]
  F --> G[Painel exibe resultado]
  C --> G`,
    nodes: [
      {
        id: 'A',
        code: 'A',
        label: 'Evento do Conecta',
        type: 'trigger',
        actor: 'Conecta (3001/3006)',
        description: 'O serviço Conecta (Produção 3001 ou Homologação 3006) emite um alerta ou exceção operacional capturada pelo Bot Atual.',
        inputs: ['HTTP Webhook / Log Stream do Conecta', 'Ambiente de origem (3001 ou 3006)', 'Assinatura de erro (fingerprint)'],
        outputs: ['Payload bruto normalizado no Bot Atual'],
        rules: ['O painel não recebe eventos diretamente do Conecta; o Bot Atual é o receptor único.'],
        relatedContextId: 'topologia-ambientes-conecta',
        samplePayload: {
          source: 'conecta-prod-3001',
          fingerprint: 'ORA-00020-TASY-POOL-EXHAUSTED',
          timestamp: '2026-12-02T09:14:22-03:00',
          severity: 'HIGH',
        },
      },
      {
        id: 'B',
        code: 'B',
        label: 'Incidente repetido?',
        type: 'decision',
        actor: 'Bot Atual (Fonte de Verdade)',
        description: 'O Bot Atual verifica se já existe um incidente ativo com o mesmo fingerprint dentro da janela de correlação.',
        inputs: ['Fingerprint do evento', 'Janela de deduplicação ativa no Bot Atual'],
        outputs: ['Decisão booleana: Sim (agrupar) ou Não (novo incidente)'],
        rules: ['Evita tempestade de chamados no GLPI e alertas duplicados no Telegram.'],
        relatedContextId: 'governanca-aprovacoes-producao',
        samplePayload: {
          fingerprint: 'ORA-00020-TASY-POOL-EXHAUSTED',
          existingIncidentId: 'INC-2026-0142',
          isDuplicate: true,
          occurrenceCount: 14,
        },
      },
      {
        id: 'C',
        code: 'C',
        label: 'Agrupar e atualizar contador',
        type: 'bot_action',
        actor: 'Bot Atual (Fonte de Verdade)',
        description: 'Quando o incidente é repetido, o Bot Atual incrementa o contador de ocorrências e atualiza o timestamp da última ocorrência no chamado existente.',
        inputs: ['ID do incidente ativo', 'Timestamp da nova ocorrência'],
        outputs: ['Contador atualizado', 'Nota de recorrência anexada ao chamado GLPI'],
        rules: ['Mantém uma única fila oficial no Bot Atual.'],
        relatedContextId: 'governanca-aprovacoes-producao',
        samplePayload: {
          incidentId: 'INC-2026-0142',
          glpiTicket: 'GLPI-2026-8904',
          occurrences: 15,
          lastSeenAt: '2026-12-02T09:18:05-03:00',
        },
      },
      {
        id: 'D',
        code: 'D',
        label: 'Bot atual abre chamado GLPI',
        type: 'bot_action',
        actor: 'Bot Atual (Fonte de Verdade)',
        description: 'Para incidentes inéditos, o Bot Atual cria automaticamente o chamado no GLPI com logs iniciais, ambiente afetado e severidade.',
        inputs: ['Dados do evento inicial', 'Classificação de serviço e ambiente'],
        outputs: ['Número oficial do chamado GLPI (ex.: GLPI-2026-8904)'],
        rules: ['Nenhuma análise ou ação corretiva prossegue sem vínculo a um ticket GLPI.'],
        relatedContextId: 'governanca-aprovacoes-producao',
        samplePayload: {
          glpiTicket: 'GLPI-2026-8904',
          category: 'Infraestrutura > Conecta > Integração TASY',
          priority: 'Alta',
          status: 'Em Atendimento (Atribuído ao Conecta.Bot)',
        },
      },
      {
        id: 'E',
        code: 'E',
        label: 'Bot atual solicita análise AGY',
        type: 'bot_action',
        actor: 'Bot Atual (Fonte de Verdade)',
        description: 'O Bot Atual envia o contexto técnico e os logs sanitizados do incidente para o motor AGY diagnosticar a causa raiz.',
        inputs: ['Stack trace / logs sanitizados', 'Documentos relevantes de context_conecta'],
        outputs: ['Diagnóstico estruturado do AGY', 'Runbook sugerido e plano de rollback'],
        rules: ['O painel nunca chama o AGY diretamente; solicita reanálise via POST /api/incidents/:id/analyze.'],
        relatedContextId: 'catalogo-runbooks-operacionais',
        samplePayload: {
          agyAnalysisId: 'AGY-AN-9921',
          confidence: 0.94,
          rootCause: 'Saturação de conexões inativas no pool Oracle TASY após pico de troca de plantão.',
          recommendedRunbook: 'RB-CONECTA-POOL-02',
        },
      },
      {
        id: 'F',
        code: 'F',
        label: 'Bot atual registra parecer',
        type: 'bot_action',
        actor: 'Bot Atual (Fonte de Verdade)',
        description: 'O parecer devolvido pelo AGY é gravado pelo Bot Atual como acompanhamento oficial dentro do chamado GLPI e notificado no Telegram.',
        inputs: ['Parecer AGY', 'ID do chamado GLPI'],
        outputs: ['Follow-up registrado no GLPI', 'Referência pronta para simulação'],
        rules: ['Toda evidência fica persistida no GLPI como fonte histórica.'],
        relatedContextId: 'governanca-aprovacoes-producao',
        samplePayload: {
          glpiTicket: 'GLPI-2026-8904',
          followupId: 44812,
          telegramNotified: true,
        },
      },
      {
        id: 'G',
        code: 'G',
        label: 'Painel exibe resultado',
        type: 'panel_view',
        actor: 'Painel Conecta.Bot (:8098)',
        description: 'O painel Conecta.Bot consulta a API do Bot Atual, indexa a referência local em bot_refs e apresenta o agrupamento, o chamado GLPI e o parecer AGY.',
        inputs: ['GET /api/incidents', 'GET /api/incidents/:id'],
        outputs: ['Visualização consolidada com botões para Simular em Homologação ou Reanalisar'],
        rules: ['Exibe claramente a origem do dado e o requestId da consulta.'],
        relatedContextId: 'README',
        samplePayload: {
          panelView: 'Incidentes',
          syncedRef: 'INC-2026-0142',
          availableActions: ['ANALYZE', 'SIMULATE_HML'],
        },
      },
    ],
    edges: [
      { from: 'A', to: 'B' },
      { from: 'B', to: 'C', condition: 'Sim' },
      { from: 'B', to: 'D', condition: 'Não' },
      { from: 'D', to: 'E' },
      { from: 'E', to: 'F' },
      { from: 'F', to: 'G' },
      { from: 'C', to: 'G' },
    ],
  },
  {
    id: 'correcao-com-aprovacao',
    number: '7.2',
    title: 'Correção com aprovação',
    subtitle: 'Fluxo completo de governança: investigação IA, simulação obrigatória em homologação (3006), dupla aprovação humana e execução em produção (3001).',
    category: 'Mudança & Execução Controlada',
    relatedContextId: 'governanca-aprovacoes-producao',
    mermaidCode: `flowchart TD
  A[Chamado + analisar IA] --> B[Investigar causa]
  B --> C[Simular em homologação]
  C --> D[Registrar evidência]
  D --> E[Aprovação humana]
  E -->|Recusada| F[Registrar recusa]
  E -->|Aprovada| G[Executar em homologação]
  G --> H[Validar homologação]
  H --> I[Aprovar produção]
  I --> J[Executar produção]
  J --> K[Registrar solução e fechar]`,
    nodes: [
      {
        id: 'A',
        code: 'A',
        label: 'Chamado + analisar IA',
        type: 'trigger',
        actor: 'Bot Atual (Fonte de Verdade)',
        description: 'Início do fluxo corretivo a partir de um chamado GLPI ativo que já possui recomendação técnica do motor AGY.',
        inputs: ['Ticket GLPI aberto', 'Parecer inicial AGY'],
        outputs: ['Plano candidato de correção associado a um Runbook homologado'],
        rules: ['Não é permitido iniciar correção sem ticket GLPI vinculado.'],
        relatedContextId: 'governanca-aprovacoes-producao',
        samplePayload: {
          glpiTicket: 'GLPI-2026-8904',
          candidateRunbook: 'RB-CONECTA-POOL-02',
        },
      },
      {
        id: 'B',
        code: 'B',
        label: 'Investigar causa',
        type: 'bot_action',
        actor: 'Bot Atual (Fonte de Verdade)',
        description: 'Correlação de métricas do serviço Conecta, verificação de pré-condições e identificação do impacto e comando de rollback.',
        inputs: ['Métricas de saúde 3001/3006', 'Catálogo de runbooks em context_conecta'],
        outputs: ['Matriz de impacto e plano de rollback validado'],
        rules: ['O documento Markdown correspondente é vinculado via checksum SHA-256.'],
        relatedContextId: 'catalogo-runbooks-operacionais',
        samplePayload: {
          contextDoc: 'runbooks/catalogo-runbooks-operacionais.md',
          checksum: 'sha256:verified',
          rollbackPlan: 'rb-conecta-pool --restore-baseline --env=prod',
        },
      },
      {
        id: 'C',
        code: 'C',
        label: 'Simular em homologação',
        type: 'bot_action',
        actor: 'Bot Atual (Fonte de Verdade)',
        description: 'Execução em modo dry-run/simulação contra o ambiente Conecta Homologação (http://192.168.4.20:3006).',
        inputs: ['POST /api/incidents/:id/simulate ou POST /api/actions/simulate', 'Ambiente alvo: HML (3006)'],
        outputs: ['Log completo da simulação sem alterar Produção (3001)'],
        rules: ['Simulação jamais altera estado do ambiente produtivo 3001.'],
        relatedContextId: 'governanca-aprovacoes-producao',
        samplePayload: {
          targetUrl: 'http://192.168.4.20:3006',
          mode: 'SIMULATION_DRY_RUN',
          simulatedDurationMs: 1420,
          exitCode: 0,
        },
      },
      {
        id: 'D',
        code: 'D',
        label: 'Registrar evidência',
        type: 'bot_action',
        actor: 'Bot Atual (Fonte de Verdade)',
        description: 'O Bot Atual anexa o log de saída da simulação ao chamado GLPI e gera o pacote de aprovação.',
        inputs: ['Output da simulação em 3006', 'Checksum do contexto'],
        outputs: ['ID de aprovação criado (ex.: APR-2026-0311)'],
        rules: ['As evidências devolvidas pelo bot atual ficam visíveis na tela Aprovações do painel.'],
        relatedContextId: 'governanca-aprovacoes-producao',
        samplePayload: {
          approvalId: 'APR-2026-0311',
          evidenceHash: 'sha256:8f9d2a1c4b7e',
          glpiAttachmentId: 99102,
        },
      },
      {
        id: 'E',
        code: 'E',
        label: 'Aprovação humana',
        type: 'human_gate',
        actor: 'Aprovador Humano',
        description: 'O operador analisa parecer, evidências, ambiente, impacto e rollback no painel Conecta.Bot (ou Telegram) e decide aprovar ou recusar.',
        inputs: ['Parecer AGY', 'Evidência de simulação', 'Plano de rollback'],
        outputs: ['Comando POST /api/approvals/:id/approve ou /reject encaminhado ao Bot Atual'],
        rules: ['Exige token interno X-Conecta-Bot-Token e chave de idempotência para evitar duplo disparo.'],
        relatedContextId: 'governanca-aprovacoes-producao',
        samplePayload: {
          approvalId: 'APR-2026-0311',
          stage: 'HML_EXECUTION_GATE',
          reviewer: 'coord.operacoes@conecta.local',
        },
      },
      {
        id: 'F',
        code: 'F',
        label: 'Registrar recusa',
        type: 'bot_action',
        actor: 'Bot Atual (Fonte de Verdade)',
        description: 'Caso recusada, o Bot Atual registra o motivo da recusa no chamado GLPI, encerra a janela de execução e mantém o ambiente inalterado.',
        inputs: ['Motivo da recusa informado pelo operador', 'requestId'],
        outputs: ['Status REJECTED no GLPI e na trilha de auditoria'],
        rules: ['Nenhuma ação residual é executada após recusa.'],
        relatedContextId: 'governanca-aprovacoes-producao',
        samplePayload: {
          status: 'REJECTED',
          reason: 'Aguardar janela de menor movimento assistencial às 22h.',
        },
      },
      {
        id: 'G',
        code: 'G',
        label: 'Executar em homologação',
        type: 'bot_action',
        actor: 'Bot Atual (Fonte de Verdade)',
        description: 'Após aprovação, o Bot Atual aplica efetivamente o runbook no ambiente de Homologação (http://192.168.4.20:3006).',
        inputs: ['Aprovação Nível 1 registrada', 'Runbook homologado'],
        outputs: ['Execução real em 3006 concluída'],
        rules: ['O painel aguarda o retorno oficial do Bot Atual antes de atualizar o estado na tela.'],
        relatedContextId: 'catalogo-runbooks-operacionais',
        samplePayload: {
          environment: 'HOMOLOGAÇÃO (3006)',
          runbook: 'RB-CONECTA-POOL-02',
          executionStatus: 'SUCCESS',
        },
      },
      {
        id: 'H',
        code: 'H',
        label: 'Validar homologação',
        type: 'bot_action',
        actor: 'Bot Atual (Fonte de Verdade)',
        description: 'Verificação automática e humana dos healthchecks do Conecta 3006 pós-aplicação do runbook.',
        inputs: ['Healthcheck HTTP 3006', 'Métricas de erro pós-mudança'],
        outputs: ['Certificação de homologação validada'],
        rules: ['Se a validação em 3006 falhar, o fluxo aborta e aciona rollback em homologação.'],
        relatedContextId: 'topologia-ambientes-conecta',
        samplePayload: {
          hmlHealth: 'HEALTHY',
          errorRateAfter: '0.00%',
          readyForProdGate: true,
        },
      },
      {
        id: 'I',
        code: 'I',
        label: 'Aprovar produção',
        type: 'human_gate',
        actor: 'Aprovador Humano',
        description: 'Segundo gate de aprovação humana específico para promover a alteração validada em 3006 para Produção (http://192.168.4.20:3001).',
        inputs: ['Evidência de sucesso em Homologação 3006', 'Confirmação de janela produtiva'],
        outputs: ['Autorização final de produção registrada no Bot Atual'],
        rules: ['A execução de produção exige aprovação registrada pelo Bot Atual; callbacks repetidos são bloqueados.'],
        relatedContextId: 'governanca-aprovacoes-producao',
        samplePayload: {
          stage: 'PROD_EXECUTION_GATE',
          targetEnvironment: 'PRODUÇÃO (3001)',
          idempotencyLock: 'ACTIVE',
        },
      },
      {
        id: 'J',
        code: 'J',
        label: 'Executar produção',
        type: 'bot_action',
        actor: 'Bot Atual (Fonte de Verdade)',
        description: 'O Bot Atual executa o runbook aprovado em Produção (http://192.168.4.20:3001) com monitoramento de rollback imediato.',
        inputs: ['POST /api/actions/execute encaminhado ao Bot Atual', 'Token e RequestId'],
        outputs: ['Resultado produtivo + telemetria pós-execução'],
        rules: ['O painel exibe o comando como originado e executado no Bot Atual.'],
        relatedContextId: 'catalogo-runbooks-operacionais',
        samplePayload: {
          environment: 'PRODUÇÃO (3001)',
          runbook: 'RB-CONECTA-POOL-02',
          result: 'EXECUTED_OK',
        },
      },
      {
        id: 'K',
        code: 'K',
        label: 'Registrar solução e fechar',
        type: 'bot_action',
        actor: 'Bot Atual (Fonte de Verdade)',
        description: 'O Bot Atual documenta a solução final, o checksum do Markdown, o requestId e fecha o chamado no GLPI.',
        inputs: ['Evidência final de Produção', 'Checksum SHA-256 do contexto'],
        outputs: ['Chamado GLPI solucionado', 'Evento consolidado na Auditoria'],
        rules: ['Trilha completa disponível na tela Auditoria do painel.'],
        relatedContextId: 'governanca-aprovacoes-producao',
        samplePayload: {
          glpiTicket: 'GLPI-2026-8904',
          finalStatus: 'SOLVED',
          auditRecordId: 'AUD-2026-9940',
        },
      },
    ],
    edges: [
      { from: 'A', to: 'B' },
      { from: 'B', to: 'C' },
      { from: 'C', to: 'D' },
      { from: 'D', to: 'E' },
      { from: 'E', to: 'F', condition: 'Recusada' },
      { from: 'E', to: 'G', condition: 'Aprovada' },
      { from: 'G', to: 'H' },
      { from: 'H', to: 'I' },
      { from: 'I', to: 'J' },
      { from: 'J', to: 'K' },
    ],
  },
  {
    id: 'reconciliacao-tasy-ldap',
    number: '7.3',
    title: 'Reconciliação TASY x LDAP',
    subtitle: 'Sincronização auditada de grupos LDAP baseada na comparação exata de CD_PERFIL nas Notes com perfis ativos no Oracle TASY.',
    category: 'Identidade & Controle de Acesso',
    relatedContextId: 'reconciliacao-tasy-ldap',
    mermaidCode: `flowchart TD
  A[Login ou auditoria] --> B[Ler CD_PERFIL das Notes]
  B --> C[Consultar perfis ativos no TASY]
  C --> D{Usuário TASY e LDAP ativos?}
  D -->|Não| E[Remover grupos gerenciados]
  D -->|Sim| F[Comparar códigos exatos]
  F --> G[Adicionar grupos autorizados]
  F --> H[Remover grupos não autorizados]
  G --> I[Bot atual registra auditoria]
  H --> I`,
    nodes: [
      {
        id: 'A',
        code: 'A',
        label: 'Login ou auditoria',
        type: 'trigger',
        actor: 'Conecta (3001/3006)',
        description: 'Disparo iniciado no login do profissional no Conecta ou durante a varredura programada de conformidade executada pelo Bot Atual.',
        inputs: ['Identificador do usuário (username / matrícula)', 'Evento de autenticação ou job de auditoria'],
        outputs: ['Requisição de verificação de identidade no Bot Atual'],
        rules: ['O painel não autentica diretamente no LDAP nem consulta o TASY.'],
        relatedContextId: 'reconciliacao-tasy-ldap',
        samplePayload: {
          trigger: 'USER_LOGIN_CONECTA_3001',
          username: 'enf.mariana.costa',
          timestamp: '2026-12-02T08:45:10-03:00',
        },
      },
      {
        id: 'B',
        code: 'B',
        label: 'Ler CD_PERFIL das Notes',
        type: 'bot_action',
        actor: 'Bot Atual (Fonte de Verdade)',
        description: 'O Bot Atual lê o atributo Notes do usuário no LDAP procurando as chaves CD_PERFIL e PERFIS.',
        inputs: ['Atributo Notes do objeto de usuário LDAP'],
        outputs: ['Lista numérica CD_PERFIL=[1918, 1941, 1963]', 'Rótulos visuais PERFIS=[Enfermeiros, PA - Enfermeiros]'],
        rules: ['CD_PERFIL é a fonte principal de autorização; PERFIS é usado para exibição e conferência.'],
        relatedContextId: 'reconciliacao-tasy-ldap',
        samplePayload: {
          rawNotes: 'CD_PERFIL=1918,1941,1963\nPERFIS=Enfermeiros, PA - Enfermeiros',
          parsedCodes: ['1918', '1941', '1963'],
          parsedLabels: ['Enfermeiros', 'PA - Enfermeiros'],
        },
      },
      {
        id: 'C',
        code: 'C',
        label: 'Consultar perfis ativos no TASY',
        type: 'bot_action',
        actor: 'Bot Atual (Fonte de Verdade)',
        description: 'O Bot Atual consulta o Oracle TASY para verificar a situação cadastral do usuário e seus códigos CD_PERFIL ativos.',
        inputs: ['Login/CPF do profissional no TASY'],
        outputs: ['Status cadastral TASY (Ativo/Inativo)', 'Lista de CD_PERFIL ativos no banco Oracle TASY'],
        rules: ['Consulta executada exclusivamente pelo Bot Atual.'],
        relatedContextId: 'reconciliacao-tasy-ldap',
        samplePayload: {
          tasyUserStatus: 'ACTIVE',
          tasyActiveProfiles: ['1918', '1941'],
        },
      },
      {
        id: 'D',
        code: 'D',
        label: 'Usuário TASY e LDAP ativos?',
        type: 'decision',
        actor: 'Bot Atual (Fonte de Verdade)',
        description: 'Verifica se a conta está simultaneamente ativa no Oracle TASY e habilitada no Active Directory / LDAP.',
        inputs: ['Status TASY (IE_SITUACAO)', 'UserAccountControl no LDAP'],
        outputs: ['Sim (prosseguir para comparação exata) ou Não (revogar grupos gerenciados)'],
        rules: ['Usuário inativo no TASY ou LDAP não recebe nenhum grupo gerenciado.'],
        relatedContextId: 'reconciliacao-tasy-ldap',
        samplePayload: {
          tasyActive: true,
          ldapEnabled: true,
          decision: 'Sim',
        },
      },
      {
        id: 'E',
        code: 'E',
        label: 'Remover grupos gerenciados',
        type: 'bot_action',
        actor: 'Bot Atual (Fonte de Verdade)',
        description: 'Se o usuário estiver inativo em qualquer uma das pontas, todos os grupos gerenciados GRP_CONECTA_* são removidos imediatamente.',
        inputs: ['Lista atual de grupos do usuário no LDAP'],
        outputs: ['Remoção de todos os grupos GRP_CONECTA_*', 'Preservação de grupos não gerenciados'],
        rules: ['Grupos não gerenciados (ex.: VPN, O365, Impressoras) são sempre preservados.'],
        relatedContextId: 'reconciliacao-tasy-ldap',
        samplePayload: {
          removedManagedGroups: ['GRP_CONECTA_ENFERMAGEM', 'GRP_CONECTA_PA_ENF'],
          preservedUnmanagedGroups: ['VPN-Corporativa', 'O365-Licenca-E3'],
        },
      },
      {
        id: 'F',
        code: 'F',
        label: 'Comparar códigos exatos',
        type: 'bot_action',
        actor: 'Bot Atual (Fonte de Verdade)',
        description: 'Interseção estrita e comparação exata entre os códigos numéricos de CD_PERFIL das Notes LDAP e os códigos ativos no TASY.',
        inputs: ['CD_PERFIL (Notes): [1918, 1941, 1963]', 'Perfis Ativos (TASY): [1918, 1941]'],
        outputs: ['Autorizados: [1918, 1941]', 'Não autorizados/divergentes: [1963]'],
        rules: ['Nenhuma correspondência parcial por nome é aceita; apenas código numérico exato.'],
        relatedContextId: 'reconciliacao-tasy-ldap',
        samplePayload: {
          matchedExactCodes: ['1918', '1941'],
          revokedDivergentCodes: ['1963'],
        },
      },
      {
        id: 'G',
        code: 'G',
        label: 'Adicionar grupos autorizados',
        type: 'bot_action',
        actor: 'Bot Atual (Fonte de Verdade)',
        description: 'Concede ou mantém no LDAP os grupos gerenciados correspondentes aos códigos CD_PERFIL validados.',
        inputs: ['Códigos autorizados [1918, 1941]'],
        outputs: ['Grupos GRP_CONECTA_ENFERMAGEM e GRP_CONECTA_PA_ENF aplicados'],
        rules: ['Operação idempotente no LDAP.'],
        relatedContextId: 'reconciliacao-tasy-ldap',
        samplePayload: {
          grantedGroups: ['GRP_CONECTA_ENFERMAGEM', 'GRP_CONECTA_PA_ENF'],
        },
      },
      {
        id: 'H',
        code: 'H',
        label: 'Remover grupos não autorizados',
        type: 'bot_action',
        actor: 'Bot Atual (Fonte de Verdade)',
        description: 'Remove do LDAP qualquer grupo gerenciado cujo código CD_PERFIL não esteja ativo simultaneamente nas Notes e no TASY.',
        inputs: ['Código divergente [1963]'],
        outputs: ['Grupo GRP_CONECTA_PRESCRICAO removido', 'Grupos não gerenciados preservados'],
        rules: ['Garante princípio de privilégio mínimo sem afetar grupos corporativos externos.'],
        relatedContextId: 'reconciliacao-tasy-ldap',
        samplePayload: {
          removedGroups: ['GRP_CONECTA_PRESCRICAO'],
          preservedGroups: ['VPN-Corporativa', 'Impressoras-Ala-Sul'],
        },
      },
      {
        id: 'I',
        code: 'I',
        label: 'Bot atual registra auditoria',
        type: 'panel_view',
        actor: 'Bot Atual (Fonte de Verdade)',
        description: 'O Bot Atual grava o evento de auditoria com snapshot antes/depois, código CD_PERFIL, chamado GLPI (se aplicável) e disponibiliza para o painel.',
        inputs: ['Snapshot antes/depois', 'Checksum do documento reconciliacao-tasy-ldap.md'],
        outputs: ['Registro visível na tela Auditoria do painel Conecta.Bot'],
        rules: ['Cada reconciliação possui requestId, ator, ambiente e checksum rastreáveis.'],
        relatedContextId: 'reconciliacao-tasy-ldap',
        samplePayload: {
          auditId: 'AUD-2026-9938',
          documentRef: 'ajustes/2026-12-02-reconciliacao-tasy-ldap.md',
          result: 'RECONCILED_OK',
        },
      },
    ],
    edges: [
      { from: 'A', to: 'B' },
      { from: 'B', to: 'C' },
      { from: 'C', to: 'D' },
      { from: 'D', to: 'E', condition: 'Não' },
      { from: 'D', to: 'F', condition: 'Sim' },
      { from: 'F', to: 'G' },
      { from: 'F', to: 'H' },
      { from: 'G', to: 'I' },
      { from: 'H', to: 'I' },
      { from: 'E', to: 'I' },
    ],
  },
];

export function getAllFlows(): OperationalFlowSpec[] {
  return MANDATORY_FLOWS;
}

export function getFlowById(id: string): OperationalFlowSpec | null {
  return MANDATORY_FLOWS.find((f) => f.id === id) || null;
}
