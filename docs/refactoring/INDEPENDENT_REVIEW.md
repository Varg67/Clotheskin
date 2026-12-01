# Revisão independente

Um revisor separado inspecionou a preservação de arquivos vazios no CLI, a ordem de persistência, os resultados para o Kin e os testes direcionados. Uma execução parcial de 104 testes registrou duas diferenças esperadas da nova continuidade, o objeto `motion` no estado e a pose mantida no cartão. As asserções do projeto agora explicitam essas duas decisões.

O revisor também reproduziu uma inconsistência da primeira implementação. Depois de recuar o relógio, a escrita preservava o cartão mais novo, mas a nota e o retorno ainda davam a leitura atrasada como atual. A correção adia leituras e despertares cujo relógio preceda `lastRunAt`. Um teste verifica que esse caminho não consulta o Kin, não envia nota e preserva os bytes gravados. A revisão confirmou que o adaptador do PR #3 distingue leitura de zero bytes de um 404.

No retorno do executor, o revisor rodou seis arquivos de teste direcionados no commit `6214e91`, com **107/107** aprovações, e confirmou agenda e ação com o CLI oficial em modo mock. Também verificou a rejeição de localizações duplicadas em objetos encapsulados e a preservação de campos independentes válidos.

Essa rodada identificou outra regressão: a primeira implementação podia combinar uma atividade atual com uma pose incompatível de uma resposta anterior. O commit `21b005f` preserva poses compatíveis e descarta evidência antiga de sono ou repouso quando a atividade confirma o contrário. O revisor repetiu quatro casos depois da correção. Leitura depois de uma pose de sono e corrida depois de uma pose deitada descartaram a pose incompatível. Acordar na cama e continuar sentado enquanto lê preservaram a posição. As quatro verificações passaram. A detecção de deslocamento usa evidência lexical de rota e não cobre toda descrição em linguagem natural.

A revisão independente local foi concluída. Suas verificações complementam a execução da suíte completa pelo responsável pela integração. Permanecem pendentes a validação no Workshop real e a análise de integração com o Polaris.
