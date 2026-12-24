# Duelo Remeliano — Remela de Gato

App mobile-first do racha de society: sorteio de times equilibrados e duelos 1x1. HTML, CSS e JavaScript puro, sem build.

- Sorteio de times de 5 na linha pela média de estrelas (1 a 5). Qualidades e defeitos só desempatam, e a marca "Remela de Gato" aumenta a chance de cair no mesmo time. Goleiros são fixos e não entram no sorteio. Quem sobra forma o último time, que completa revezando com os outros por uma fila sorteada.
- Troca manual de jogadores entre os times e imagem pronta para o WhatsApp.
- Imagem do resultado de cada duelo, com todas as notas dos jurados.
- Até 5 duelos, com 2 jurados cada. Se der empate, o 3º jurado é liberado.
- MVP da Noite, resumo geral e texto pronto para o WhatsApp.
- O administrador cria os duelos escolhendo jogadores e jurados do cadastro. Cada um recebe um código e vota só no lugar dele, em segredo até os dois votarem.
- Rachas encerrados vão para o histórico, no Resumo.
- Tudo fica salvo no Firebase e aparece ao vivo. Estrelas, qualidades, defeitos e códigos só o administrador vê.

## Banco

Firebase Realtime Database. As regras do projeto estão em `database.rules.json`: `publico` é de leitura aberta, `privado` é só do administrador, o voto só é aceito de quem usou o código daquele jurado, e `votos` só abre quando os dois jurados votaram.
Para trocar a senha do administrador, use Authentication > Usuários no painel do Firebase.

## Nota

Média dos 5 fundamentos (0 a 10) + 0,5 por gol + 0,3 por assistência + 0,3 por boa jogada − 0,3 por erro, limitada entre 0 e 10.
Os pesos ficam no início do `app.js`.

## Rodar localmente

Sirva a pasta com qualquer servidor estático (ex.: `python3 -m http.server`).

Fonte Saira Condensed sob licença OFL (`fonts/OFL.txt`).
