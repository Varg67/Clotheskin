# Correções verificadas

| Evidência original | Correção | Onde verificar |
| --- | --- | --- |
| Uma peça omitida podia reaparecer em uma nota como observação atual. Uma troca parcial também atualizava a marca do visual inteiro. | O cartão combina o guarda-roupa anterior com a leitura. Notas e retornos usam a projeção da resposta atual. Uma resposta parcial repetida preserva uma nota completa ainda recente. | `tests/look.test.js`, `tests/scene-continuity.test.js` e S02 na auditoria |
| `unchanged` e `same as before` podiam virar roupas. | Marcadores de continuidade são omitidos pelo parser de peças. Remoções explícitas continuam valendo. | `tests/look.test.js` e S34 |
| Atualizar pose apagava a atividade, e atualizar atividade apagava a pose. | `reading.motion` guarda os dois campos e suas marcas. Uma mudança de local encerra a combinação de movimento entre cenas. O texto histórico continua no cartão até aparecer uma observação nova. | `tests/scene-continuity.test.js`, S06 e S10 |
| Dois locais incompatíveis podiam se tornar uma frase ou a última chave podia vencer em silêncio. | A comparação ignora a localização conflitante e conserva outros dados válidos da mesma resposta. | `tests/scene-continuity.test.js` e S37 |
| Uma resposta tardia podia retroceder `lastRunAt`; um relógio que recuasse podia substituir e compartilhar uma leitura mais antiga. | A mesclagem conserva os metadados da execução mais nova. Uma leitura ou despertar cujo horário precede o último registro fica adiado antes de consultar ou enviar qualquer fato. | `tests/core.test.js`, `tests/program.test.js`, S15 e S19 |
| Um 429 na segunda gravação podia deixar a leitura salva sem o registro de sono confirmado. | A persistência faz uma nova tentativa de gravação diante do 429 explícito, dentro do orçamento, depois de reler e mesclar a versão atual. A consulta ao Kin não se repete. | `tests/program.test.js` e cenário de limite de escrita anexado à auditoria |
| O instalador podia combinar links do commit pedido com hashes do checkout atual. O smoke test usava um ID de Kin ausente no CLI oficial. | O instalador resolve a árvore Git e lê todos os bytes da revisão escolhida. O smoke detecta o Kin do mock, usa arquivos temporários separados e verifica o resultado de `kin end`. | `tests/release-tools.test.js` |

Os testes de persistência e consentimento do PR #3 permanecem na suíte. Eles cobrem estado truncado preservado e a nova tentativa da revogação recusada pelo host.

S14 ainda reproduz notas duplicadas e escrita perdida se dois motores forem forçados a escrever simultaneamente contra o mesmo armazenamento sem controle de versão. O Workshop documenta uma execução ativa por app. A mesclagem local não equivale a uma transação entre processos. Se o contrato da plataforma mudar, essa premissa precisa de uma nova validação.
