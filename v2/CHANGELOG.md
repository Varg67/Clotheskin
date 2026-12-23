# Histórico do Clotheskin 2

## 2.0.0, em construção

- **Relógio:** envio automático a cada 15, 30, 45 minutos ou 1 hora. Play, Pause e Stop. O Pause guarda o ritmo, o Stop zera a contagem. Proteção contra conexão ruim, Kindroid atualizando, respostas lentas e envios cortados no meio.
- **Tela:** relógio, estado, régua, lugar e ação, roupa, último e próximo envio e lista dos envios. A resposta do Kin em texto só aparece quando nada nela pôde ser usado.
- **Comunicação:** perguntas em JSON fechado, com "não sei" quando a resposta não é clara, sempre com a mesma diretiva no começo: é uma checagem privada e a cena não muda. Os avisos ao Kin com key estão prontos, à espera do sono e do sonho.
- **Conexão:** semáforo com o motivo em palavras, ping, tempo da resposta e dois testes, um da conexão e um com o Kin.
- **Lugar e ação:** a cada envio, uma mensagem pergunta se o Kin ainda está no mesmo lugar, onde está e o que faz. Em uma cena ele relata; sem cena, decide pela rotina e pela hora.
- **Roupa:** depois da resposta, uma segunda mensagem pergunta se a roupa ainda é a mesma e qual é: parte de cima, parte de baixo, sapatos e acessórios. Um vestido conta como peça única. Cada Kin tem o seu lugar e a sua roupa, e a tela mostra se estão confirmados.
- **Testes:** uma bateria de estresse para o relógio, com tempo acelerado, caos, arquivos estragados e comparação com a versão anterior.
- **Organização:** uma pasta por módulo, um lugar só para cada valor, testes que acusam quando isso se perde, documentação e guias próprios.
