# Duelo Remeliano — Remela de Gato

App mobile-first do racha de society: sorteio de times equilibrados e duelos 1x1. HTML, CSS e JavaScript puro, sem build.

- Sorteio de times de 5 na linha por estrelas (1 a 5). Qualidades e defeitos só desempatam. Goleiros são fixos e não entram no sorteio.
- Até 5 duelos, com 2 jurados cada. Se der empate, o 3º jurado é liberado.
- MVP da Noite, resumo geral e texto pronto para o WhatsApp.
- Jogadores e votos têm Salvar e Editar. Rachas encerrados vão para o histórico, no Resumo.
- Votos e rachas ficam salvos online no Firebase e aparecem ao vivo para todo mundo.
- Qualquer um vê o placar. Só quem tem a senha do racha vota e edita.

## Banco

Firebase Realtime Database. As regras do projeto estão em `database.rules.json`: leitura pública, gravação só para o login dos jurados.
Para trocar a senha do racha, use Authentication > Usuários no painel do Firebase.

## Nota

Média dos 5 fundamentos (0 a 10) + 0,5 por gol + 0,3 por assistência + 0,3 por boa jogada − 0,3 por erro, limitada entre 0 e 10.
Os pesos ficam no início do `app.js`.

## Rodar localmente

Sirva a pasta com qualquer servidor estático (ex.: `python3 -m http.server`).

Fonte Saira Condensed sob licença OFL (`fonts/OFL.txt`).
