# Conecta.Bot — Painel Visual e de Controle Operacional

Versão: **1.1.0** — Camada visual, de observabilidade e controle operacional para o serviço atual do **Conecta.Bot**.

---

## 1. Posicionamento e Arquitetura

O **Conecta.Bot (`:8098`)** atua exclusivamente como **camada visual e de controle**. O **Bot Atual (`CURRENT_BOT_URL`)** permanece como a **fonte única de verdade** e único responsável por:

- Receber eventos do Conecta Produção (`3001`) e Homologação (`3006`);
- Agrupar incidentes repetidos por *fingerprint*;
- Solicitar e registrar pareceres de IA no motor **AGY**;
- Abrir, atualizar e anexar snapshots em chamados no **GLPI**;
- Enviar alertas e processar callbacks no **Telegram**;
- Consultar perfis ativos (`CD_PERFIL`) no **Oracle TASY**;
- Ler as `Notes` (`CD_PERFIL` e `PERFIS`) e reconciliar grupos gerenciados no **LDAP**;
- Executar runbooks homologados e registrar evidências.

## Migração do núcleo para o serviço :8098

Na implantação integrada, o núcleo que antes era publicado em `:8099` é iniciado dentro do mesmo container do `conecta-bot`, em `127.0.0.1:8099`. A porta `8099` não é publicada pelo novo container. O painel e o atendimento passam a estar no endereço oficial `:8098`:

- painel operacional: `/`;
- atendimento/chat legado com todas as integrações existentes: `/atendimento/`;
- rotas de chat e callbacks internos: `/api/chat`, `/api/upload`, `/api/internal/*`.

O container antigo `suporte-ia-chat` permanece ativo durante a validação. Ele só deve ser parado após confirmação de paridade funcional do novo serviço, incluindo abertura e atualização de chamado, AGY, Telegram, homologação, produção e fechamento.

```mermaid
flowchart LR
  U[Usuário] --> F[Frontend Conecta.Bot]
  F --> P[Backend fino do painel]
  P -->|consulta e comandos| B[Bot atual / API existente]
  B --> G[GLPI]
  B --> T[Telegram]
  B --> A[AGY]
  B --> O[TASY]
  B --> L[LDAP]
  P --> C[context_conecta/*.md]
  P --> D[(SQLite local: cache e preferências)]
```

---

## 2. Ambientes Conhecidos

| Recurso | Endereço / Porta |
|---|---|
| **Conecta produção** | `http://192.168.4.20:3001` |
| **Conecta homologação** | `http://192.168.4.20:3006` |
| **Bot atual** | Configurável em `CURRENT_BOT_URL` |
| **Novo painel** | `http://192.168.4.20:8098` |
| **Contexto local** | `/home/matrix/context_conecta` |
| **Contexto produção** | `/opt/Conecta_Heal_1.1/context_conecta` |
| **Contexto homologação** | `/opt/HML_Conecta_Heal_1.1/context_conecta` |

---

## 3. Instalação e Subida Paralela (Docker)

O container `conecta-bot` sobe na porta `8098` em paralelo ao bot atual, sem substituir ou interromper nenhum serviço existente:

```bash
cd /home/matrix/Conecta.Bot
cp .env.example .env
# Preencha em .env somente as URLs e o token interno do bot atual (nenhuma credencial de TASY, LDAP, GLPI, Telegram ou AGY vai no painel)
docker compose up -d --build
curl http://127.0.0.1:8098/health
```

---

## 4. Desenvolvimento e Testes Locais

```bash
# Instalar dependências
npm install

# Verificar tipagem (TypeScript)
npm run lint

# Compilar bundle de produção do frontend
npm run build

# Iniciar servidor de desenvolvimento
npm run dev
```

Teste de saúde e endpoints locais:

```bash
curl http://127.0.0.1:8098/health
curl http://127.0.0.1:8098/api/status
curl http://127.0.0.1:8098/api/context/files
curl http://127.0.0.1:8098/api/flows
```

---

## 5. Roteiro de Validação Homologada (6 Passos)

1. **Validar o painel isoladamente**: Subir o container `conecta-bot` na porta `8098` e verificar `GET /health` sem alterar o bot atual;
2. **Conectar ao ambiente 3006**: Apontar as validações iniciais para o Conecta Homologação (`http://192.168.4.20:3006`);
3. **Conferir dados**: Inspecionar as 8 páginas (*Visão Geral*, *O que o bot sabe*, *Fluxos*, *Incidentes*, *Aprovações*, *Auditoria*, *Serviços* e *Configuração*);
4. **Testar simulação**: Acionar uma simulação (`POST /api/incidents/:id/simulate` ou `POST /api/actions/simulate`) e verificar que Produção (`3001`) permanece intacta;
5. **Validar encaminhamento**: Confirmar que todo comando mutável chega ao Bot Atual com `requestId`, `X-Conecta-Bot-Token` e chave de idempotência;
6. **Virada visual de operação**: Somente após os 5 passos acima estarem validados, apontar a operação visual de produção para `http://192.168.4.20:8098`.

---

## 6. Procedimento de Rollback

Como o painel roda em container dedicado (`conecta-bot` na porta `8098`), a montagem de `context_conecta` é somente leitura (`:ro`) e o Bot Atual continua como fonte única de verdade:

```bash
# Para interromper o painel imediatamente sem qualquer impacto no Bot Atual ou no Conecta 3001/3006:
cd /home/matrix/Conecta.Bot
docker compose down
```

Para reverter uma ação operacional executada via Bot Atual, utilize o comando de rollback registrado no respectivo chamado GLPI e exibido na tela de **Aprovações** / **Auditoria** (ex.: `rb-ldap-restore --snapshot-id=SNAP-GLPI-8841`).
