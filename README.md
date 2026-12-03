# Agenda de Jogos

App mobile de agenda de futebol masculino: jogos de hoje e dos próximos dias, resultados, seguir ligas e times,
lembretes push antes das partidas e aviso de resultado ao final.

```
projeto-mobile/
├── meu-app-jogos/   App (Expo SDK 58 + expo-router, TypeScript) — Android agora, iOS pronto para depois
└── server/          Backend (Node 24+ / TypeScript nativo, Fastify, SQLite embutido, Expo Push)
```

## Decisões tomadas (seção 14 da especificação)

| Pergunta | Decisão |
|---|---|
| Esporte | Somente futebol masculino. As ligas suportadas ficam numa lista configurável (`SUPPORTED_LEAGUE_IDS`). |
| Plataforma | Android primeiro. Expo/React Native e Expo Push (FCM + APNs) deixam o iOS pronto para um build futuro. |
| Conta | Conta anônima automática na primeira abertura (sem cadastro). Login pode ser vinculado depois. |
| Fonte de dados | **API-Football** (api-sports.io). O SofaScore não oferece API oficial: o uso é só por scraping não autorizado e instável. Há um provider **mock** para desenvolver sem chave. Trocar de provedor = implementar `server/src/providers/types.ts`. |
| Lembrete padrão | 1 hora antes. O usuário pode escolher **um ou mais** horários (15 min, 30 min, 1 h, 2 h, 3 h, 1 dia) na aba Seguindo. |
| Resultados | Sim: placar na agenda (atualiza ao vivo) e push "Fim de jogo: A 2 x 0 B" para os itens com sino ativo (pode ser desligado). |

## Rodando o backend

```bash
cd server
npm install
cp .env.example .env      # Windows: copy .env.example .env
npm run dev               # http://localhost:3333  (GET /health)
npm test                  # testes das regras de notificação
```

Com `DATA_PROVIDER=mock` (padrão) os dados são **fictícios** e o relógio do mock simula partidas:
uma começa ~62 min após o servidor subir (o lembrete de 1 h sai em ~2 min) e outra termina ~10 min
após subir (gera o push de resultado). Para testar, siga um desses times e ative o sino.

### Dados reais (API-Football)

1. Crie uma chave em https://dashboard.api-football.com.
2. No `.env`: `DATA_PROVIDER=api-football` e `API_FOOTBALL_KEY=...`.
3. Atenção ao plano: o gratuito tem 100 requisições/dia e, segundo relatos de 2026, **não inclui a temporada atual**.
   Para uso real, conte com um plano pago. No gratuito, aumente `SCHEDULE_SYNC_SECONDS` e `LIVE_POLL_SECONDS`.
4. Confira os IDs das ligas em `server/src/config.ts` (lista padrão: Brasileirão A/B, Copa do Brasil, Libertadores,
   Sul-Americana, Champions, Europa, Conference, Premier League, La Liga, Serie A, Bundesliga, Ligue 1, Primeira Liga e Argentina).

## Rodando o app

```bash
cd meu-app-jogos
npm install
npx expo start
```

- A URL do backend é detectada a partir do IP do Metro (celular e PC na mesma rede Wi-Fi).
  Para outro endereço, crie `meu-app-jogos/.env` com `EXPO_PUBLIC_API_URL=http://SEU_IP:3333`.
- **Push no Android não funciona no Expo Go** (limitação desde o SDK 53). A agenda, seguir e o resto funcionam;
  para notificações, use um *development build*:

```bash
npx eas-cli@latest login
npx eas-cli@latest init                       # grava o projectId no app.json
npx eas-cli@latest credentials                # Android > FCM V1: envie a chave de conta de serviço do Firebase
npx eas-cli@latest build --profile development --platform android
```

Instale o APK gerado, rode `npx expo start` e abra o app.

## Como as notificações funcionam

- **Seguir ≠ notificar**: seguir só destaca os jogos; o sino (por liga/time) ativa os avisos.
- O backend agenda os lembretes (não depende do app aberto). Jobs: catálogo (diário), agenda (30 min),
  jogos em andamento (1 min, só quando há jogo na janela) e envio (30 s).
- **Deduplicação**: chave `usuário + partida + horário de início + antecedência`. Seguir os dois times e a liga gera um aviso só.
- **Mudanças**: horário alterado cancela o lembrete antigo e cria outro; adiado/cancelado cancela; o envio verifica de novo a partida antes de disparar.
- Sem permissão de push, o app continua funcionando normalmente.

### Rotas de desenvolvimento (`ENABLE_DEV_ROUTES=true`)

Requerem o header `Authorization: Bearer <token>` (o token do app fica no SecureStore; ou crie um com `POST /v1/auth/anonymous`).

- `POST /v1/dev/push-test`: envia um push de teste para os aparelhos do usuário.
- `GET /v1/dev/notifications`: notificações agendadas, enviadas e canceladas do usuário.
- `POST /v1/dev/mock/matches/:id/shift` com `{"minutes": 30}`: simula remarcação (só no mock).
- `POST /v1/dev/mock/matches/:id/status` com `{"status": "postponed"}`: simula adiamento ou cancelamento (só no mock).

## Próximos passos sugeridos

- Hospedar o backend (com HTTPS) e trocar o SQLite por Postgres ao escalar (o SQL é padrão; as migrações ficam em `server/src/db.ts`).
- Ler os *receipts* do Expo Push para detectar falhas de entrega tardias.
- Vincular a conta anônima a login (e-mail/Google) para não perder os interesses ao trocar de aparelho.
- Ícone e splash próprios do app.
