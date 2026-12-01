# Regressão e caracterização

| Verificação | Base 0.6.1 | Candidata 0.6.2 |
| --- | ---: | ---: |
| Suíte principal de `npm run check` | 303/303 | 317/317 |
| Cobertura de linhas | 98,66% | 98,74% |
| Cobertura de branches | 93,46% | 93,18% |
| Cobertura de funções | 97,14% | 97,35% |
| Desempenho | 12/12 | 12/12 |
| Chromium com painel e motor reais, host simulado | 23/23 | 23/23 |
| Casos suplementares de runtime, parser e gravação | 48/58 | 56/58 |
| Mutações dirigidas detectadas pelas asserções | 4/4 | 4/4 |
| Smoke do CLI oficial em modo mock | execução manual dependia de um ID antigo | agenda e ação confirmaram `Status updated.` |

Foram preservados o contrato da tela, o despacho `update_status`, os ciclos de sono e a revogação de consentimento. A suíte ganhou testes para dados parciais, dados antigos, localização ambígua, bloqueio antes de compartilhar sob retrocesso do relógio e recuperação de 429. Conflitos em `location` agora conservam o local anterior mesmo quando havia uma chave duplicada. Uma lista de alegações de lugar só vira observação se as alegações concordarem. O novo campo `motion` tem verificações próprias.

Os 58 casos suplementares incluem o conjunto de semântica e a falha de armazenamento da [auditoria anterior](https://chatgpt.com/library?file_id=libfile_ca29dd885f5481918e95cc4986767e99&account_id=personal). Três expectativas foram ajustadas ao repetir a auditoria. S02 agora exige a marca antiga do visual parcial, S22 exige a versão 0.6.2 e a propriedade do cartão compara a projeção visível, com `motion` validado separadamente. S14 continua vermelho em seus dois casos que forçam escritores paralelos sobre armazenamento sem controle de versão. O contrato do Workshop descreve uma execução ativa por app.

O mesmo simulador e as mesmas sementes foram usados nas duas revisões. A bateria usa 2.592 entradas fatoriais, 125 sequências de três mudanças, 96 rodadas estatísticas de sete dias com tratamento pareado e duas simulações com horizonte de 365 dias. O replay longo com falhas repete sua trilha dentro da revisão. O simulador usa entradas sintéticas e controla o relógio, os retornos do Kin e o armazenamento. A validação no contato real com o Workshop e o Polaris continua pendente.

O ensaio de mutação altera uma condição por vez em uma cópia Git descartável. Ele verifica a preservação de slots de roupa, a tolerância da janela do cron, a antecedência do sonho e a prioridade do registro mais novo. O total mede esses quatro mutantes, sem extrapolação para o projeto inteiro.

Para reproduzir a suíte nativa, instale as ferramentas, execute `npm run check` e `npm run test:e2e`. Para repetir a simulação e a varredura, extraia os scripts `audit/simulation.mjs` e `audit/interval-sweep.mjs` do pacote de evidências e informe o caminho do checkout como primeiro argumento. O navegador usado nesta rodada foi Chromium 158 com Playwright 1.62.1.
