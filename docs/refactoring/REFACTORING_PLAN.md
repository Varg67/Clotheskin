# Plano de refatoração

A iniciativa parte do `main` 0.6.1 em `20aab88`, na branch `refactor/professionalization`. A candidata 0.6.2 preserva o produto atual, o esquema de dados e a instalação por commit. O [plano anterior](../plano-de-refatoracao.md) registra a primeira rodada de reestruturação. Esta rodada toma como base o merge das correções de persistência e consentimento e avalia os defeitos restantes da auditoria.

| Etapa | Trabalho e critério de saída |
| --- | --- |
| 01–02 · Baseline e caracterização | Fixar a revisão, executar os checks canônicos e caracterizar contrato de persistência, consentimento, roupas parciais, mensagens e desempenho. Registrar separadamente falhas do produto e da preparação do ambiente. |
| 03 · Correções | Reproduzir cada falha relevante antes da mudança. Proteger correções de leitura parcial, ordenação do estado e integridade da cópia com asserções sobre os resultados observáveis. |
| 04–05 · Código e dependências | Rastrear referências estáticas e de execução, inclusive manifesto e geradores. Remover somente caminhos obsoletos demonstrados. Comparar módulos, imports, ciclos e dependências com o baseline. |
| 06–08 · Arquitetura e documentação | Separar I/O persistente e comunicação da orquestração e explicitar responsabilidades de leitura, formatação e noite. Registrar decisões e critérios de manutenção em [arquitetura](ARCHITECTURE.md), [decisões](ARCHITECTURAL_DECISIONS.md), [padrões](CODE_STANDARDS.md) e [AGENTS.md](../../AGENTS.md). |
| 09 · Desempenho | Repetir medições com a mesma revisão de ferramenta, ambiente, corpus e sementes. Registrar chamadas, tempo, tamanho distribuído e crescimento do estado. |
| 10–11 · Regressão e revisão | Executar suites canônicas, navegador, simulações e comparação com o baseline. Rever diferenças intencionais e buscar regressões nos contratos reais. Informar separadamente qualquer bloqueio do Workshop ou Polaris. |
| 12 · Preparação da versão | Atualizar versão, lockfile, gerados, changelog e notas. Preparar commits focados e artefato revisável. A preparação de release e a validação na plataforma são etapas distintas. |

Os caminhos prioritários são a escrita de `status.json`, a atualização de permissões, a leitura parcial com memória entre rodadas e o resultado final da ação. As mudanças devem continuar passando pelas entradas existentes da tela e do motor. O passo de aceitação final usa o [roteiro para um Kin real](../real-kin-test-script.md) e exige a versão identificada pelo commit em uma instalação de teste.
