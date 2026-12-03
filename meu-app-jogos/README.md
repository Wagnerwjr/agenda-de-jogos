# Agenda de Jogos (app)

App Expo (SDK 58, expo-router). Instruções completas, decisões e backend: veja [../README.md](../README.md).

```bash
npm install
npx expo start
npx tsc --noEmit && npx expo lint
```

Estrutura:

- `src/app/`: telas (abas Jogos, Ligas, Times, Seguindo; detalhes de partida, liga e time)
- `src/api/`: cliente HTTP e tipos espelhados do backend
- `src/hooks/queries.ts`: dados (React Query), seguir/notificar com atualização otimista
- `src/lib/`: sessão anônima, push (permissão com explicação prévia), datas no fuso local
- `src/components/`: cartão de partida, botões de seguir/sino, estados de carregando/erro/vazio/offline
