# Clotheskin 2

App do Kindroid que acompanha o seu Kin: onde está, o que faz, o que veste, quando dorme e com o que sonha.

É a versão 2, refeita do zero, um módulo por vez. A versão 0.6.8, na pasta principal do repositório, continua intacta até esta ser aprovada no Kindroid real.

## Situação

| Módulo | Situação |
|---|---|
| Relógio | **Beta** (25/12/2026), com a trava de segurança. Passou nos 15 tipos de teste em simulação; o teste às cegas foi numa versão anterior às últimas correções |
| Comunicação | **Beta** (26/12/2026). As perguntas já passam por ela. O sono e o sonho já usam os avisos ao Kin. O teste às cegas foi na versão anterior às últimas correções. Os casos dos três defeitos corrigidos foram repetidos na versão de 26/12 e passaram; outros pontos que ele achou ficaram como limites conhecidos |
| Conexão (o semáforo) | **Beta** (25/12/2026). Passou nos mesmos 15 tipos de teste, com a mesma ressalva |
| Roupa | **Beta** (01/01/2027). Passou em simulação na rodada final da revisão geral. O teste às cegas foi antes das correções de 31/12, por um agente que já tinha lido parte do código: o caso corrigido foi repetido depois, e os outros pontos que ele achou ficaram como limites conhecidos |
| Lugar e ação | **Beta** (01/01/2027). Passou em simulação na rodada final da revisão geral. O teste às cegas foi antes das correções de 31/12, por um agente que já tinha lido parte do código: os pontos que ele achou ficaram como limites conhecidos |
| Sono | **Beta** (28/12/2026). Lê também respostas com o JSON mal escrito. A rodada final em simulação passou: as 96 partes, sete delas rodadas à parte, depois de duas correções nos testes ou por falta de tempo. Os dois testes às cegas foram em versões anteriores às últimas correções, e os casos deles foram repetidos na versão final. Os casos pequenos que ficaram estão nos limites conhecidos |
| Sonho | **Beta** (30/12/2026). A rodada final teve 112 partes: 106 passaram na primeira vez, e as outras seis passaram depois: três com correções nos testes, três rodadas de novo, uma delas em duas metades. O teste às cegas foi antes das sete últimas correções, e os casos dos 11 pontos que ele achou foram repetidos depois delas. A leitura das respostas foi repetida no fim, com 5,4 milhões de respostas sorteadas, depois de mais correções só nos testes. Os casos raros que ficaram estão nos limites conhecidos |

**Beta** quer dizer: aprovado em tudo o que dá para testar em simulação.

**Instalada no Kindroid do dono em 01/01/2027**, como app separado, no commit `fff4a5648108cef495b841e988b9623fcd04be8d`. O dono contou que os primeiros envios funcionaram, com poucos segundos de atraso. O [teste de um dia e uma noite](docs/guides/testar.md) ainda está por fazer: sono, sonho e avisos ao Kin ainda não foram vistos com um Kin real. A próxima atualização parte desse commit.

**Rodada final da revisão geral** (01/01/2027), com o app inteiro e um Kin simulado: 158 partes em umas 3 horas e meia. 155 passaram na primeira vez. As outras três passaram depois de correções só nos testes: uma olhava a tela cedo demais com a máquina muito cheia, e duas passavam do tempo. As 715 cópias do app com uma regra quebrada foram todas percebidas. A bateria já corrigida ainda não rodou inteira de uma vez.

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
- [docs/guides/aprendizados.md](docs/guides/aprendizados.md): o que aprendemos, para o próximo app.
- O guia de instalação é gerado no fim, com os endereços da versão aprovada.
