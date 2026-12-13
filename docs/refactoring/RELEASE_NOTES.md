# Clotheskin 0.6.3 · candidata

A [preparação de 13/12](2026-12-13-release.md) registra o SHA testado, compatibilidade, pendências e evidências. O [prompt de instalação](2026-12-13-workshop.txt) fixa os 31 arquivos da candidata.

## Histórico da candidata 0.6.2

A 0.6.2 corrige continuidade, persistência e distribuição mantendo as ações públicas e o esquema `v: 1`. O campo opcional `reading.motion` guarda pose e atividade com suas marcas. Instalações anteriores continuam a exibir o texto `doing` salvo. Os campos estruturados começam a ser preenchidos com novas observações. O JSON de configuração preserva seu formato.

Os arquivos de produção devem ser instalados juntos, a partir de uma revisão Git publicada, conforme o [guia de instalação](../../COMO-INSTALAR.md). O manifesto continua com a ação `update_status`, cron de 15 minutos e as permissões `kin:read` e `chat:read:2`. A refatoração tem como base a `main` 0.6.1 depois do PR #3. A linha experimental 0.7.0 está em outra branch.

A aceitação no Workshop precisa exercitar atualização manual, cron, sono, opt-out, retomada após rejeição de gravação e respostas reais do Polaris. O [roteiro com um Kin](../real-kin-test-script.md) descreve essa rodada. O resultado do ambiente local está no [relatório final](FINAL_REFACTORING_REPORT.md).
