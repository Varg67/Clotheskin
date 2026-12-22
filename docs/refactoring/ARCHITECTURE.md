# Arquitetura do Clotheskin

O Clotheskin acompanha a cena do Kin selecionado. O app consulta o Kin, mantém a última leitura útil no cartão, acompanha o ciclo de sono e envia fatos de visual ou sonho quando o usuário permite.

```mermaid
flowchart TD
    cron["Cron do Workshop"] --> entry["main.js"]
    panel["Painel"] -->|update_status| entry
    entry --> engine["Motor de atualização"]
    engine --> core["Regras de leitura e estado"]
    engine --> storage["Persistência do status"]
    engine --> sharing["Política de compartilhamento"]
    sharing -->|nota ou resultado autorizado| host["Kindroid"]
    storage -->|status.json| panel
    panel -->|settings.json| sharing
```

## Fronteiras de execução

| Camada | Responsabilidade |
| --- | --- |
| [`kin.json`](../../kin.json) | Gatilho `*/15 * * * *` no fuso do usuário, entrada Node com limite de 2 min, painel e ação `update_status` reservada ao usuário. A ação aceita `read` ou `wake`. |
| [`main.js`](../../main.js) e [`run/kin.js`](../../run/kin.js) | Processam o evento JSON, adaptam chamadas ao CLI e tentam emitir uma única conclusão. `main.js` tem vigia de 110 s. O motor limita perguntas e novas tentativas dentro do seu orçamento lógico de 100 s. |
| [`run/program.js`](../../run/program.js) | Filtra o evento, delega I/O, seleciona o Kin anexado e coordena a próxima leitura ou etapa da noite. Valida respostas e pode emitir uma segunda pergunta em caso de formato inadequado. Recebe relógio de cena, logger e adaptador de plataforma. |
| [`run/storage.js`](../../run/storage.js) | Abre os documentos, aplica expiração, relê e mescla a última versão válida antes de gravar. Um 429 explícito na escrita permite uma nova tentativa com releitura, se houver orçamento. Outros erros de armazenamento seguem para o resultado da operação. |
| [`run/disclosure.js`](../../run/disclosure.js) | Decide se o detalhe pode sair, relendo as preferências atuais para cada nota e para o resultado final. Encaminha dados autorizados pela finalidade da opção. O motor mantém os resultados públicos sem detalhes privados. |
| [`src/core/`](../../src/core) | Parser JSON, vocabulário, normalização de cena e guarda-roupa, continuidade, agenda, tempo, estado e sono. `dream.js` contém vocabulário, apresentação e validade do sonho compartilhados com a tela. |
| [`src/screen/`](../../src/screen) | Estado do painel, controles, acessibilidade e canal com a página hospedeira. O bundle [`screen/app.js`](../../screen/app.js) é gerado dos módulos ESM. |

Na 0.6.1, o motor reunia também as operações persistentes e os critérios de envio no mesmo módulo. Na candidata 0.6.2, o módulo de orquestração chama as duas fronteiras explícitas. O motor executa no Workshop por `main.js`, no navegador por `dev/harness.js` e em Node com I/O de teste. O adaptador do CLI é a fronteira de produção que depende de Node. Ferramentas e testes ficam fora da lista de instalação.

## Dados e transições

| Documento / conceito | Invariante |
| --- | --- |
| `settings.json` | Pertence ao painel. Guarda Kin selecionado, fuso, intervalo, modo da automação, tema e consentimentos. O painel distingue gravação confirmada de alteração rejeitada. A decisão de envio usa a configuração persistida. |
| `status.json` | Pertence ao motor. Guarda por Kin a última leitura, marcas de observação, diagnóstico, estado da noite e último sonho. O esquema continua em `v: 1` e normaliza atributos opcionais de instalações antigas. Falha de I/O ou documento ilegível impede sua substituição por um status vazio. |
| Observação | O que a resposta atual efetivamente afirmou. Omissão e remoção explícita têm efeitos diferentes. Dados do guarda-roupa carregados de rodadas anteriores podem compor o cartão. Mensagens ao Kin se apoiam no que a rodada atual confirmou. |
| Automação | `Start` agenda conforme o intervalo, `Pause` conserva a noite e `Stop` registra uma marca que invalida noite, sonho e recuo anteriores a ela. Em qualquer modo, o cron pode limpar um sonho expirado. |
| Sono e sonho | Um relato de sono pode abrir uma noite depois da confirmação. Durante a noite há uma leitura por hora, ou no intervalo escolhido se for maior, e um Kin acordado encerra a noite e responde sobre o sonho, no máximo a cada 6 horas (`dreamAskedAt`). As palavras de sono voltam a valer em `quietUntil`: 12 horas depois de uma noite, 3 horas depois de uma soneca ou de um sono sem horário, e 1 hora depois de o Kin negar que dorme. A pergunta de sonho ocorre perto da hora prevista de despertar ou com `Wake now`. O sonho expira após 24 horas. Compartilhar e estimular uma mensagem proativa exigem suas respectivas opções. |
| Ordenação | A mesclagem por Kin conserva leituras mais recentes. A escrita releitura–mesclagem–gravação depende dos contratos do Workshop. Ela não oferece, por si só, uma transação compare-and-swap. |

## Contratos do Workshop

O guia técnico oficial *Making things for a Kin with your own coding tool* foi consultado na revisão. Ele descreve Node 22, evento em JSON pelo stdin, cron em cinco campos, uma execução comum por vez, cron que pode ser pulado durante execução ativa e fila de uma ação. Descreve também mensagens do painel ao frame pai, JSON de ação com até 16.000 caracteres, resultado de `kin end` até 4.000 caracteres, pergunta `kin ask` até 8.000, resposta em um parágrafo de cerca de 1.900 caracteres e nota `kin tell` de até 1.000 caracteres. Os limites menores adotados pelo código são decisões do app. O guia descreve ainda a possibilidade de 429 em escritas no mesmo arquivo a cerca de um segundo de distância.

A cópia compartilhada roda de uma pasta somente para leitura e persiste via `kin files`. O guia descreve fila de ações e custo de execução, que também se aplica a um início ocioso. O Clotheskin usa os recursos existentes e continua com cron de 15 min. A aceitação na conta e a resposta do Polaris ao `kin ask` dependem do [roteiro com um Kin real](../real-kin-test-script.md). A tentativa autenticada da rodada anterior recebeu 403. Ganhos em testes locais, em mocks ou em contagens de chamadas medem comportamento reproduzível localmente.

Consulte [decisões arquiteturais](ARCHITECTURAL_DECISIONS.md) e [instalação por commit](../../COMO-INSTALAR.md) para a justificativa e a distribuição. O guia técnico é acessível em **Apps → configurações → Your own coding tools**. O [anúncio oficial do Kindroid Apps](https://kindroid.ai/v2/docs/update-log/) descreve o fluxo de permissões, Activity e custos.

## Runtime and panel contracts since 0.6.3

The panel owns settings.json. A settings read timeout closes the read channel for that file for the lifetime of the frame. The panel asks the user to close and reopen it so a late reply cannot supply an obsolete consent value to a later request. A completed read with malformed content can be retried in the same frame after the host returns a valid file.

Reads, writes and actions carry an id, and the panel drops a late reply whose id no longer waits. A reply without an id answers the oldest request for that path or action. An action waits up to 5 minutes for its reply, enough for a run already going on and its own. After 30 seconds, or at once behind another Kin's action, the button says "Waiting for Kindroid…".

The run owns status.json. It reads v1 and legacy unversioned documents. An unknown explicit version stops processing before a model call or a write. An early manual wake keeps the current sleep reading until the dream step finishes. A deferral records the next cron boundary, and a service failure uses the retry schedule. The host serializes runs in the documented deployment model. Overlapping external writers can lose a status update or duplicate a note.
