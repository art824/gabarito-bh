# Estética das artes da home: "a maquete"

Todas as artes ao lado dos banners parecem fotos da MESMA maquete de papel, na mesma mesa. Se uma arte parecer de outro site, está errada.

1. **Moldura**: `<figure class="arte">`, sempre papel claro (`#FBF8EE`), mesmo no banner escuro e no tema escuro. Borda 1.5px `#14202C`, canto reto, sem sombra. Proporção 4:3 no computador (largura da coluna) e no celular. Nada de moldura dentro de moldura.
2. **Cores**: papel `#F3ECDD`/`#FBF8EE`, tinta `#14202C`, prédios `#DDD5BF` (topo) com lados `#BDB398`/`#A59B80`, ruas `#FBF8EE`, linhas `#CFC5AD`. Um só destaque: terracota `#B0402C`, para o lote e para a resposta. Nada de verde, roxo, rosa, azul, laranja ou gradiente. Para graduar: terracota com opacidade sobre papel.
3. **Cena**: maquete em perspectiva, vista de cima em ângulo (~50°), luz vinda do noroeste, sombra suave. O mesmo lote de exemplo em todas (R. Célio de Castro, 777, Floresta) quando o assunto permitir; ele é sempre a peça terracota.
4. **Texto na arte**: no máximo UM número grande (Fraunces 600, tinta ou terracota, ~56px na coluna de computador), uma linha de rótulo (Inter/sans 600 14px) e etiquetas curtas (caixa papel, borda tinta 1.5px, sans 600 12px). O número fica sempre no canto superior esquerdo. Nada de texto menor que 12px.
5. **Legenda**: `<figcaption>` fora da cena, embaixo, mono 11px, mesma faixa em todas, uma linha quando couber: fonte e data.
6. **Controles**, quando houver: uma só fila de abas no pé da arte, iguais às da ficha (caixa reta, ativa em tinta com texto papel, hover em papel vivo).
7. **Movimento**: lento e contínuo, a mesma curva `cubic-bezier(.2,.7,.2,1)`; giro de no máximo 3°/s; troca de passo por dissolução de 400 a 600 ms. Pausa fora da tela. Nunca usar `prefers-reduced-motion`.
8. **Vídeo ou ao vivo**: tanto faz, desde que siga o resto. Vídeo com fundo papel igual ao da moldura, sem emenda visível, 30 fps ou mais.
9. **Verdade**: números vêm dos mesmos dados das abas da ficha. O que é ilustração diz que é.
