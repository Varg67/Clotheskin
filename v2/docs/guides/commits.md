# Commits do Clotheskin 2

Um commit é um ponto salvo no GitHub, com uma frase que diz o que mudou. Dá para voltar a qualquer um deles.

## Regras

1. Um assunto por commit. Mover arquivos e mudar o comportamento são dois commits.
2. Nada vai para o GitHub com teste falhando.
3. A mensagem é em inglês, curta, e começa com o tipo e o módulo:

| Tipo | Quando | Exemplo |
|---|---|---|
| `feat` | algo novo | `feat(outfit): ask whether the outfit is the same` |
| `fix` | correção | `fix(clock): a late Play no longer undoes Stop` |
| `refactor` | reorganizar sem mudar o comportamento | `refactor(clock): one folder per module` |
| `test` | só testes | `test(sleep): a night without an alarm` |
| `docs` | só documentos | `docs(outfit): the two questions` |

Módulos: `clock`, `communication`, `outfit`, `place`, `sleep`, `screen`, `install`.

4. O que muda para quem usa entra também no `CHANGELOG.md`, em português.
5. Uma decisão do dono entra em `docs/decisoes.md`.
6. Quem escreveu uma mudança não é quem a aprova.
