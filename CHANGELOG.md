# Changelog

## 0.6.2 · candidata

- O cartão mantém a pose e a atividade compatíveis quando só uma delas aparece na leitura seguinte. Localizações conflitantes deixam o último local válido no cartão.
- O guarda-roupa mantém itens anteriores no cartão. Notas e retornos compartilham apenas o que foi confirmado na rodada, conforme a autorização atual. Marcadores de continuidade deixam de virar peças de roupa.
- O motor preserva leituras mais novas diante de respostas atrasadas ou retrocesso do relógio e pode repetir uma gravação explicitamente rejeitada por limite de frequência.
- Persistência, compartilhamento e normalização da leitura têm módulos próprios. O painel deixa de carregar o parser de respostas e o processamento de sono.
- O instalador vincula arquivo, URL e hash à mesma revisão Git. O teste de fumaça usa os Kins que o CLI simulado reporta e verifica o resultado registrado no Workshop.

## 0.6.1

- Diagnósticos de serviço passaram a usar categorias seguras. O compartilhamento verifica as preferências salvas nos pontos de saída.
- O PR #3 acrescentou preservação de arquivos inválidos e recuperação após uma alteração de preferência recusada.
