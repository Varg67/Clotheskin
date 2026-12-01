# Código morto, experimental e legado

Base da comparação: `20aab88cd2f5a64dee6b1edf3a4664d76fd5441e`. A análise combinou as regras de variáveis e ramos do ESLint, `npm run unused-exports`, inventário de imports executáveis, comparação com HTML e CSS e revisão de pontos de entrada dinâmicos.

| Classificação | Elemento | Evidência e decisão |
| --- | --- | --- |
| `CONFIRMED_DEAD` | Opção `cls` de `icon()` | Os chamadores do ícone passam apenas `size`. O módulo do ícone é privado ao bundle e o HTML só carrega o bundle. A opção sem uso foi removida. O elemento mantém a classe efetiva `icon`. |
| `CONFIRMED_DEAD` | Classe auxiliar `dreams` nas seções de visual e sonho | Nenhum seletor, consulta DOM, controle do host ou teste referencia a classe. Foram removidas duas ocorrências. A classe que dá estilo ao cartão e os identificadores acessíveis continuam sendo usados. |
| `CONFIRMED_DEAD` no caminho da tela | Cópias de `src/core/sleep.js` e `src/core/json.js` em `screen/app.js` | O painel formata dados persistidos. O parsing de respostas é responsabilidade do motor. A tela passou a importar a apresentação do sonho de `src/core/dream.js`. Um teste confere a ausência dos parsers no bundle. Ambos os módulos continuam ativos no motor. |
| `PROBABLY_DEAD` nas rotas rastreadas | Entrada MIME de `.mjs` em `server.mjs` | Os diretórios que o servidor local expõe não continham arquivo `.mjs` na base. A rota genérica é parte do harness de desenvolvimento e pode servir arquivos locais adicionados durante um teste. Foi mantida. |
| `DYNAMICALLY_REFERENCED` | `boot()`, `main.js`, `update_status`, marcas de automação, `window.dev` e classe `tag` | O bundler invoca `boot`, o manifesto identifica a entrada e a ação por texto, o host envia eventos, o E2E chama `window.dev` e `views/kinList.js` aplica `tag` ao Kin selecionado. A falta de uma chamada direta de JS em alguns desses caminhos só descreve o mecanismo de entrada. |
| `LEGACY_REQUIRED` | Leitura de status antigo, roupa serializada como frase e diagnóstico legado | São formatos gravados em instalações anteriores. Testes protegem recuperação de roupa, retenção do status e saneamento de diagnóstico. |
| `DEPRECATED_ACTIVE` | Nenhum item identificado com contrato de depreciação vigente | O histórico serve como contexto para as remoções já feitas. |
| `UNKNOWN` | Uso externo das imagens de `prints/` e da linha experimental `origin/claude/novidades-kindroid` | As imagens são referência de interface. A linha de fotos de aparência não pertence à ancestralidade de `main` na base auditada. Preservadas. |

O inventário de exclusões conta dois mecanismos sem uso removidos do código-fonte e dois módulos excluídos somente da distribuição da tela. A verificação de imports nomeados conta os testes como consumidores, de acordo com a política atual. Uma API interna exercitada somente por teste pode exigir revisão de contrato para remoção.

O [plano de refatoração histórico](../plano-de-refatoracao.md) registra eliminações anteriores de Mini, pacote de instalação alternativo e seletores da UI antiga. As contagens anteriores pertencem aos commits indicados naquele plano.
