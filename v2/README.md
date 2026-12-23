# Clotheskin 2

App do Kindroid que acompanha o seu Kin: onde está, o que faz, o que veste, quando dorme e com o que sonha.

É a versão 2, refeita do zero, um módulo por vez. A versão 0.6.8, na pasta principal do repositório, continua intacta até esta ser aprovada no Kindroid real.

## Situação

| Módulo | Situação |
|---|---|
| Relógio | Pronto e aprovado em simulação, dividido em partes |
| Comunicação | Pronta e aprovada em simulação. As perguntas já passam por ela; os avisos ao Kin esperam o sono e o sonho |
| Conexão | Pronta e aprovada em simulação |
| Roupa | Pronta e aprovada em simulação |
| Lugar e ação | Pronto e aprovado em simulação |
| Sono e sonho | A fazer |

Nada da versão 2 foi testado ainda no Kindroid real. A instalação vem depois de todos os módulos.

## Pastas

| Pasta | O que tem |
|---|---|
| `src/core/` | As regras, uma pasta por módulo. Um arquivo só se divide quando fica grande ou trata de dois assuntos; não há pastas dentro de um módulo. Não falam com o Kindroid e não chamam o módulo vizinho |
| `src/screen/` | O código da tela |
| `run/` | A execução: chama os módulos, fala com o Kindroid e salva |
| `screen/` | A tela que o Kindroid recebe. `app.js` é gerado: não se edita à mão |
| `scripts/` | Montar a tela e gerar as mensagens de instalação |
| `tests/` | Os testes |
| `docs/` | A documentação |

## Documentos

- [CHANGELOG.md](CHANGELOG.md): o que mudou, em português.
- [docs/decisoes.md](docs/decisoes.md): o que foi decidido e por quê.
- [docs/modules/](docs/modules/): o contrato de cada módulo, em inglês, para quem programa.
- [docs/guides/organizacao.md](docs/guides/organizacao.md): onde fica cada valor e as regras do código.
- [docs/guides/testar.md](docs/guides/testar.md): o dia de teste no Kindroid.
- [docs/guides/commits.md](docs/guides/commits.md): como se salva o trabalho no GitHub.
- O guia de instalação é gerado no fim, com os endereços da versão aprovada.
