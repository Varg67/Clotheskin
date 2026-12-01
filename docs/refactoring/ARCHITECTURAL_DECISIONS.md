# Decisões arquiteturais

O [plano anterior](../plano-de-refatoracao.md) mantém o histórico até a integração da linha 0.6.0. As decisões abaixo registram o que orienta a candidata 0.6.2.

| Decisão | Contexto e consequência |
| --- | --- |
| **ADR 01 · Separar orquestração, armazenamento e compartilhamento** | Uma atualização reúne várias operações assíncronas no mesmo fluxo. O motor coordena as etapas, `run/storage.js` controla I/O de status e `run/disclosure.js` decide o conteúdo de saída. A extração concentra as regras de recuperação e consentimento. O core conserva regras independentes do CLI. |
| **ADR 02 · Manter o status consolidado e a evidência recente** | Uma descrição incompleta pode ser suficiente para corrigir uma peça, atividade ou localização. O cartão ainda pode usar fatos anteriores. Notas e respostas ao Kin usam evidência recente e remoções identificáveis, sob consentimento salvo. O formato continua em `v: 1` e metadados opcionais passam pela normalização. |
| **ADR 03 · Recuperar falhas com releitura e limite explícito** | A API aceita escritas no mesmo arquivo aproximadamente uma vez por segundo. Ao receber 429 explícito, o motor espera e tenta uma vez, com uma nova leitura e cálculo do status. O orçamento pode impedir a tentativa. Um arquivo ilegível ou uma falha desconhecida interrompe a gravação. A mesclagem compara os horários da leitura inicial, do estado persistido e da atualização pendente. |
| **ADR 04 · Preservar o painel clássico e as dependências de produção zeradas** | O painel empacotado roda com um único script, dentro da compatibilidade exigida pelo projeto. O runtime usa as funções nativas e o CLI que a plataforma fornece. As ferramentas ficam em `tools/`; regras de build e de lint verificam parte dos limites. A divisão de módulos precisa compensar o custo de distribuição e de manutenção. |
| **ADR 05 · Vincular instalação ao conteúdo do commit** | Se o guia aponta para um commit antigo, sua lista, versão, última linha do bundle e hashes devem sair dos blobs daquele commit. O aviso visual por versão cobre a diferença de versões declaradas. A verificação por hash dá identidade aos arquivos quando revisões usam o mesmo número. |
| **ADR 06 · Preservar a cadência e caracterizar o custo antes de alterá-la** | O cron de 15 min viabiliza atualizações e remoção antecipada de estado expirado. A economia em inícios ociosos é limitada pelo requisito de limpeza da noite e do sonho. Mudanças de cadência, uso de `kin end --next` e fontes externas de contexto exigem seus próprios testes e validação em uma instalação real. |

As regras mutáveis do aplicativo e as decisões da plataforma estão descritas no [mapa da arquitetura](ARCHITECTURE.md). Os comandos de verificação estão no [AGENTS.md](../../AGENTS.md).
