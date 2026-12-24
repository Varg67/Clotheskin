# Clotheskin 0.6.8 · candidata

Revisão do aplicativo: [2d6a56c35089d7da818501d6ad182b707062a047](https://github.com/Varg67/Clotheskin/commit/2d6a56c35089d7da818501d6ad182b707062a047). As [mensagens de instalação](2026-12-22-workshop-0.6.8.txt) fixam os 34 arquivos dessa revisão e substituem todas as anteriores.

- **O que mudou:** correções do sono. A lista, com os limites, está no [changelog](../../CHANGELOG.md).
- **Compatibilidade:** esquema `v: 1`, manifesto, permissões e cron sem alteração. O status ganhou dois campos opcionais, `doubtAt` e `awakeAt`, que versões antigas descartam. Dados da 0.6.7, da 0.6.5 e da 0.6.3 foram lidos pela 0.6.8 e de volta em simulação. Ao voltar à 0.6.5 no meio de uma noite iniciada só pela resposta nova, ela termina antes da hora.
- **Evidência local** (22/12/2026, Linux, Kin e host simulados): 1.680 testes principais, 12 de desempenho e 28 verificações do painel. Os 34 arquivos baixados do GitHub coincidem com os SHA-256 das mensagens.
- **Revisões da equipe:** o guarda de regressão barrou a primeira versão da parte da noite e liberou a corrigida. O especialista em Workshop não achou incompatibilidade com o guia. O testador cego a recomenda para um dia e uma noite com um Kin real. Depois dele mudaram duas coisas, revistas pelo guarda: o erro que ele achou e a noite aberta de dia ao apertar Start de manhã, achada pelo verificador de fatos. O registro está no [caso](../team/cases/2026-12-22-sleep.md).
- **Pendente:** instalação no Workshop e o [roteiro](../real-kin-test-script.md) com um Kin real.

## Histórico da 0.6.7 · substituída pela 0.6.8

Revisão do aplicativo: [095e5bc9576de441e736c88106e7a21d354e97f2](https://github.com/Varg67/Clotheskin/commit/095e5bc9576de441e736c88106e7a21d354e97f2). As [mensagens de instalação](2026-12-22-workshop-0.6.7.txt) fixam os 33 arquivos dessa revisão e substituem todas as anteriores.

- **O que mudou:** o app pergunta ao Kin se ele dorme e se a lista de roupas está completa, retira as notas quando o compartilhamento é desligado e separa respostas atrasadas de Kins diferentes. A lista, com os limites, está no [changelog](../../CHANGELOG.md).
- **Compatibilidade:** esquema `v: 1`, manifesto, permissões e cron sem alteração. O status ganhou o campo opcional `notes`. Dados da 0.6.3 e da 0.6.5 foram lidos pela 0.6.7 e de volta, com o Kin acordado e durante uma noite, em simulação. Ao voltar no meio de uma noite iniciada só pela resposta nova, a 0.6.5 a encerra antes da hora. As versões antigas descartam `notes`.
- **Evidência local** (22/12/2026, Linux, Kin e host simulados): 1.107 testes principais, 12 de desempenho e 28 verificações do painel. Os 33 arquivos baixados do GitHub coincidem com os SHA-256 das mensagens.
- **Revisões da equipe:** o guarda de regressão liberou a versão reunida. Depois disso, uma linha da pergunta ao Kin mudou ("coats" voltou) e passou só pelos testes automáticos. O especialista em Workshop não achou incompatibilidade com o guia, e o testador cego a recomenda só para um teste acompanhado. Os achados estão no [caso](../team/cases/2026-12-22-0.6.7.md).
- **Pendente:** instalação no Workshop e o [roteiro](../real-kin-test-script.md) com um Kin real, incluindo "Um dia e uma noite". Só esse teste mostra se o Kin responde às perguntas novas.

## Histórico da 0.6.6 · bloqueada, não instalar

A revisão da equipe encontrou regressões em relação à 0.6.5, e parte das frases abaixo e do changelog é ampla demais. Veja o [caso](../team/cases/2026-12-22-0.6.6.md).

Revisão do aplicativo: [d5906c28383c2a596c22d7edfcd882fdce953f41](https://github.com/Varg67/Clotheskin/commit/d5906c28383c2a596c22d7edfcd882fdce953f41). As [mensagens de instalação](2026-12-22-workshop-0.6.6.txt) fixam os 33 arquivos dessa revisão e substituem as da 0.6.5 e da 0.6.4.

- **O que mudou:** tudo da 0.6.5 e as correções de duas revisões independentes. A lista está no [changelog](../../CHANGELOG.md).
- **Compatibilidade:** esquema `v: 1`, manifesto, permissões e cron sem alteração. Dados da 0.6.3 foram lidos pela 0.6.6 e de volta.
- **Evidência local** (22/12/2026, Linux, Kin e host simulados): 697 testes principais, 12 de desempenho e 26 verificações do painel. Os 33 arquivos baixados do GitHub coincidem com os SHA-256 das mensagens.
- **Limite conhecido:** uma roupa antiga que continua no cartão mantém a hora antiga, mesmo ao lado de uma peça recém-descrita.
- **Pendente:** instalação no Workshop e um dia e uma noite completos com um Kin real, pelo [roteiro](../real-kin-test-script.md).

## Histórico da candidata 0.6.5

Revisão do aplicativo: [a4e7b7500e63fc9d2e57d7483f49bb1e6255e8c8](https://github.com/Varg67/Clotheskin/commit/a4e7b7500e63fc9d2e57d7483f49bb1e6255e8c8). As [mensagens de instalação](2026-12-22-workshop-0.6.5.txt) fixam os 32 arquivos dessa revisão e substituem as da 0.6.4.

- **O que mudou:** tudo da 0.6.4 e a correção dos ciclos que se alimentavam sozinhos (notas repetidas, sono que oscila, pergunta do sonho que nunca funciona). A lista está no [changelog](../../CHANGELOG.md).
- **Compatibilidade:** esquema `v: 1`, manifesto, permissões e cron sem alteração. O status ganhou os campos opcionais `dreamAskedAt` e `told.*.recent`. Dados da 0.6.3 foram lidos pela 0.6.5 e de volta.
- **Evidência local** (22/12/2026, Linux, Kin e host simulados): 516 testes principais, 12 de desempenho e 26 verificações do painel. Os 32 arquivos baixados do GitHub coincidem com os SHA-256 das mensagens.
- **Pendente:** instalação no Workshop e uma noite completa com um Kin real, pelo [roteiro](../real-kin-test-script.md).

## Histórico da candidata 0.6.4

Revisão do aplicativo: [4e470a0579b7979bea0f9371711821e7f1b2617e](https://github.com/Varg67/Clotheskin/commit/4e470a0579b7979bea0f9371711821e7f1b2617e). As [mensagens de instalação](2026-12-22-workshop.txt) fixam os 32 arquivos dessa revisão. Commits posteriores são só de documentação.

- **O que mudou:** ritmo da história, roupa, lugar e movimento, sono e sonho, e leitura de respostas quase certas. A lista está no [changelog](../../CHANGELOG.md).
- **Compatibilidade:** esquema `v: 1`, manifesto, permissões, ação `update_status` e cron de 15 minutos sem alteração. O status ganhou o campo opcional `quietUntil`. Dados salvos pela 0.6.3 foram lidos pela 0.6.4 e de volta, com o Kin acordado, dormindo e após uma resposta inválida.
- **Evidência local** (22/12/2026, Linux, Kin e host simulados): 495 testes principais, 12 de desempenho e 26 verificações do painel. Os 32 arquivos baixados do GitHub coincidem com os SHA-256 das mensagens.
- **Pendente:** instalação no Workshop e uma noite completa com um Kin real, pelo [roteiro](../real-kin-test-script.md).

## Histórico da candidata 0.6.3

A [preparação de 13/12](2026-12-13-release.md) registra o SHA testado, compatibilidade, pendências e evidências. O [prompt de instalação](2026-12-13-workshop.txt) fixa os 31 arquivos da candidata.

## Histórico da candidata 0.6.2

A 0.6.2 corrige continuidade, persistência e distribuição mantendo as ações públicas e o esquema `v: 1`. O campo opcional `reading.motion` guarda pose e atividade com suas marcas. Instalações anteriores continuam a exibir o texto `doing` salvo. Os campos estruturados começam a ser preenchidos com novas observações. O JSON de configuração preserva seu formato.

Os arquivos de produção devem ser instalados juntos, a partir de uma revisão Git publicada, conforme o [guia de instalação](../../COMO-INSTALAR.md). O manifesto continua com a ação `update_status`, cron de 15 minutos e as permissões `kin:read` e `chat:read:2`. A refatoração tem como base a `main` 0.6.1 depois do PR #3. A linha experimental 0.7.0 está em outra branch.

A aceitação no Workshop precisa exercitar atualização manual, cron, sono, opt-out, retomada após rejeição de gravação e respostas reais do Polaris. O [roteiro com um Kin](../real-kin-test-script.md) descreve essa rodada. O resultado do ambiente local está no [relatório final](FINAL_REFACTORING_REPORT.md).
