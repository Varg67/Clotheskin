# Histórico do Clotheskin 2

## 2.0.0, em construção

- **Relógio:** envio automático a cada 15, 30, 45 minutos ou 1 hora. Play, Pause e Stop. O Pause guarda o ritmo, o Stop zera a contagem. Proteção contra conexão ruim, Kindroid atualizando, respostas lentas e envios cortados no meio.
- **Tela:** relógio, estado, régua, lugar e ação, roupa, último e próximo envio e lista dos envios. A resposta do Kin em texto só aparece quando nada nela pôde ser usado.
- **Comunicação:** perguntas em JSON fechado, com "não sei" quando a resposta não é clara, sempre com a mesma diretiva no começo: é uma checagem privada e a cena não muda. Os avisos ao Kin com key estão prontos, à espera do sono e do sonho: num envio, o app tenta retirar antes da pergunta do lugar, em até 8 segundos, o aviso que não vale mais; um erro no módulo não retira um aviso bom; e um prazo mais de 1 hora além do possível, por causa da hora errada do servidor, não é aceito.
- **Conexão:** semáforo com o motivo em palavras, ping, tempo da resposta e dois testes, um da conexão e um com o Kin.
- **Trava de segurança:** quando três envios falham seguidos, ou falta a permissão ou o Kin, o app para os envios normais sozinho, tenta no máximo uma vez por hora e volta sozinho quando dá certo. Um toque no Play solta a trava antes disso.
- **Escolhas salvas na hora:** Play, régua e Kin ficam em três arquivos separados. Cada toque é salvo na hora, e a tela diz "Saving" até estar salvo. Nenhuma tentativa sai mais de 8 segundos depois do toque, nem quando um celular que dormiu acorda. Uma que já tinha saído ainda pode ser salva tarde pelo Kindroid; com a tela aberta, ela salva a nova outra vez ou avisa.
- **Chat em grupo:** aberta de um grupo, a tela avisa que só vê os Kins dele, e os envios continuam.
- **Lugar e ação:** a cada envio, uma mensagem pergunta se o Kin ainda está no mesmo lugar, onde está e o que faz. Em uma cena ele relata; sem cena, decide pela rotina e pela hora.
- **Roupa:** depois da resposta, uma segunda mensagem pergunta se a roupa ainda é a mesma e qual é: parte de cima, parte de baixo, sapatos e acessórios. Um vestido conta como peça única. Cada Kin tem o seu lugar e a sua roupa, e a tela mostra se estão confirmados.
- **Sono:** a mensagem do lugar também pergunta se o Kin está dormindo, e ele responde sim ou não: o app não adivinha pelas palavras. Quando dorme, o app pergunta a que horas ele acorda. No segundo sim seguido, para de perguntar até essa hora; um toque no Play acorda o app antes. A roupa de dormir é perguntada uma vez por sono. Só depois de acordar o Kin recebe o aviso de quando dormiu. A tela tem um cartão com o sono.
- **Resposta incompleta:** se o Kin escreve o lugar ou a roupa mas esquece de dizer se é o mesmo, vale o que ele escreveu. Resposta pouco clara não troca o que estava salvo.
- **Testes:** uma bateria de 15 tipos de teste para o relógio e a conexão, com tempo acelerado, caos, falhas provocadas, rede lenta, três navegadores e comparação com a versão anterior. Os avisos ao Kin passam pelos tipos que valem para eles; a rede lenta do celular e os três navegadores são só da tela.
- **Organização:** uma pasta por módulo, um lugar só para cada valor, testes que acusam quando isso se perde, documentação e guias próprios.
