# Dados de mercado para o Gabarito (gerados em 25/12/2026)

No site (aba "Mercado" da ficha, `webapp/mercado.py`) entram só os três `*_itbi_bairro.json`, `habitese_bairro.json` e `projetos_aprovados_bairro.json`. Índices (IPCA, SINAPI), IPTU e outorga não vão para a tela. Os scripts estão em `scripts/mercado/`.

Só agregados. Nenhum arquivo em `mercado/` tem endereço, nome ou registro individual. Grupo com menos de 5 casos vem como `{"n": null, "suficiente": false}`. De 5 a 9 casos, vem com `"poucos_casos": true`.

## Regras de proteção (25/12/2026)
Valem para o resumo e para cada ano de cada bairro, não para a cidade. Implementadas em `scripts/mercado/gerar.py`.

1. **Mínimo:** 5 compras; em **casa, 10** (o valor inclui o terreno, às vezes comprado para demolir, e é dividido só pela área construída).
2. **Concentração** (`"concentrado": true`, sem número): um mesmo endereço (rua e número; em terreno, a rua) tem 40% ou mais das compras, **ou** tirar as compras dele muda a mediana em mais de 20% ou deixa menos de 5. Não pega um empreendimento espalhado em vários números.
3. **Terreno:** mesmo bairro, rua e dia de quitação contam como uma compra (mediana do R$/m²). É aproximação: o dado não identifica o negócio.
4. **Série por ano:** começa no primeiro ano que o bruto cobre inteiro. Com o histórico consolidado (`baixar.py`), 2019; a geração atual não tinha o histórico em disco, então a série ITBI é **2024-2026**.

Bairros com número, antes -> depois: apartamento 205 -> 158 (47 concentrados), terreno 84 -> 50 (16 com poucos casos), casa 219 -> 158. São Cristóvão apartamento (8.840, 56% num só endereço) saiu; São Bento terreno foi de 5.782 (16 linhas) para 2.484 (9 compras).

## Arquivos

| Arquivo | O que tem | Período | Tamanho |
|---|---|---|---|
| `terreno_itbi_bairro.json` | R$/m² de terreno: n, p25, mediana, p75, valor total e área medianos; série anual | resumo 12/2023 a 11/2026; série 2024-2026 | 22 KB |
| `apartamento_itbi_bairro.json` | idem, por m² de área construída | resumo 12/2024 a 11/2026; série 2024-2026 | 62 KB |
| `casa_itbi_bairro.json` | idem (o valor inclui o terreno; mínimo 10) | idem | 48 KB |
| `habitese_bairro.json` | baixas de construção: quantidade, unidades residenciais, área | 2021 a 10/2026 | 24 KB |
| `projetos_aprovados_bairro.json` | projetos novos aprovados | 2021 até a data em `meta.dados_ate` | 35 KB |
| `iptu_bairro.json` | IPTU e taxas lançados: quantidade, total, média | 2021-2026 | 199 KB |
| `outorga_cidade.json` | m² de outorga reservados e arrecadação por ano (cidade inteira) | 2019-2026 (3º tri) | 1 KB |
| `indices.json` | IPCA, IVG-R e custo SINAPI de MG, mensais | 2019 a 10 ou 11/2026 | 5 KB |

Total: 572 KB. Estrutura dos três ITBI: `meta`, `periodo`, `cidade{r_m2, valor_total_mediano, area_mediana_m2, por_ano}`, `bairros{CHAVE:{nome, r_m2, ..., por_ano{ano:{n,p25,mediana,p75}}}}`.

## Fontes e licenças

| Fonte | Link | Licença | Data do dado |
|---|---|---|---|
| ITBI Relatórios (PBH) | https://dados.pbh.gov.br/dataset/itbi-relatorios | CC BY (conferida na API) | quitações até 27/11/2026 |
| Baixas de construção (PBH) | https://dados.pbh.gov.br/dataset/baixas-de-construcao-concedidas | CC BY (API) | até 10/2026 |
| Projeto de edificação licenciado (PBH) | https://dados.pbh.gov.br/dataset/projeto-edificacao-licenciado | CC BY (API) | arquivo de 01/12/2026 |
| IPTU por bairro (PBH) | https://dados.pbh.gov.br/dataset/iptu-bairro | CC BY (API) | exercícios 2021-2026 |
| Outorga: reservas e arrecadação (PBH) | https://dados.pbh.gov.br/dataset/smpu-outorga-onerosa-de-direito-de-construir-odc e https://dados.pbh.gov.br/dataset/smpu-redirecionamento-da-outorga-onerosa | CC BY (API) | 3º tri 2026 |
| IVG-R (Banco Central, SGS 21340) | https://dadosabertos.bcb.gov.br/dataset/21340-indice-de-valores-de-garantia-de-imoveis-residenciais-financiados-ivg-r | ODbL (conferida na API) | 10/2026 |
| IPCA (SGS 433, índice do IBGE) | https://api.bcb.gov.br/dados/serie/bcdata.sgs.433/dados?formato=json | **registro da série 433 não localizado**; as outras séries de IPCA no portal do BCB são ODbL | 11/2026 |
| SINAPI MG (IBGE/Caixa, SIDRA 2296) | https://sidra.ibge.gov.br/tabela/2296 | **página de termos do IBGE não aberta (erro 403); não confirmada** | 11/2026 |

Crédito obrigatório (CC BY), para aparecer na tela junto do número: "Fonte: Prefeitura de Belo Horizonte, Portal de Dados Abertos (CC BY). Agregado pelo Gabarito." Se o IVG-R for exibido, citar o Banco Central.

### Ficaram de fora
- **CUB/m² (Sinduscon-MG):** o site só mostra "Copyright", sem licença de reuso. Use link para a fonte. Tabela mais recente: https://sinduscon-mg.org.br/wp-content/uploads/2026/12/tabela_cub_novembro_2026.pdf. O SINAPI **não é** o CUB: é outro cálculo e dá valor menor.
- **INCC e IGP-M:** séries da FGV; não achei licença aberta.
- **Planta de valores do IPTU:** não achei os valores por m² em dado aberto. O dataset `zona-homogenea-iptu` só traz os polígonos e o código da zona; os valores estariam em anexos da lei (não extraídos).
- **Preço da outorga por m²:** não há dado pronto. Depende de fórmula sobre o valor do terreno, e a regra tem disputa judicial. Não calculei.
- **Preço de anúncio, VGV, velocidade de vendas, terrenos à venda:** não há fonte pública reutilizável. Nenhum portal foi raspado.

## O que cada número significa

**ITBI.** É a *base de cálculo* do imposto quitado. O dicionário da PBH a define como valor venal em condições normais de mercado, mas na prática é o valor que o fisco usou: a base ficou **acima** do valor declarado em 51% das compras de terreno, 49% das de casa e 38% das de apartamento (janelas do resumo), e em nenhuma ficou abaixo. Não é preço de anúncio nem avaliação do lote.

Frase sugerida: "Referência fiscal do ITBI quitado no bairro (N transações, mês/ano a mês/ano). Não é avaliação nem preço de venda."

Filtros:
- Terreno: tipo `LV`, ocupação `TERRITORIAL`, padrão `TE`, fração ideal 1. R$/m² = base ÷ área do terreno.
- Apartamento e casa: tipo `AP` ou `CA`, residencial, área adquirida de 20 m² ou mais. R$/m² = base ÷ "área adquirida unidades somadas".
- Cortados valores abaixo de 50 ou acima de 100.000 R$/m², e linhas idênticas repetidas (7 em 214.775).

**Habite-se.** Obra concluída com baixa (total ou parcial), sem regularizações. Área e unidades são do projeto; cada baixa parcial conta como uma baixa, mas unidades e área somam uma vez por processo, na primeira.

**Projetos aprovados.** Só licenciamento, "aprovação inicial". Aprovado não quer dizer construído nem à venda.

**IPTU.** Média por lançamento, somando taxas, e misturando casa, apartamento, loja e lote vago. Não é o IPTU de um imóvel nem o valor venal.

**Outorga.** Quanto se reservou e arrecadou. Não é preço. A arrecadação por ano mistura fundos, e a PBH avisa que a fonte mudou em 2025.

## Limitações e o que não dá para saber
- Não dá para dizer quanto vale **um lote**. O ITBI não traz índice cadastral nem coordenada.
- Terreno tem base fraca: só **50 de 493 bairros populares** têm número. Apartamento: 158. Casa: 158. A fração dos lotes coberta não foi recalculada depois das regras de proteção.
- Terreno mistura lotes de tamanhos, zonas e topografias muito diferentes.
- Natureza da transação não é informada (permuta, adjudicação etc. entram).
- Sem quebra por zona: o campo "Zona Uso ITBI" usa códigos de leis antigas (ZA, ZAP, ZAR2), que não batem com a Lei 11.181. Mostrar isso confundiria.
- Sem quebra por padrão de acabamento nem idade do imóvel (dá para fazer depois). Apartamento novo e de 1970 estão juntos.
- A área é a construída do cadastro, não a privativa: o R$/m² tende a ser menor que o de anúncios.
- Valores nominais, sem correção. 2026 vai só até novembro, e o mês mais recente pode ser revisado pela PBH.

## Como ligar um lote ao número
1. O site já calcula o **bairro popular** do ponto (`bairro_popular` em `engine/consulta.py`). Use esse, **não** o oficial: 100,0% das linhas recentes do ITBI casam com a lista popular e só 51,5% com a oficial.
2. Transforme o nome em chave: tirar acentos, maiúsculas, tudo que não for letra ou número vira um espaço (função `chave` em `gerar.py`). Ex.: "Santa Amélia" vira `SANTA AMELIA`.
3. `json["bairros"].get(chave)`. Se não existir ou `n` for `null`, mostrar "sem transações suficientes no bairro". Não substituir pela média da cidade sem dizer.

O índice cadastral não ajuda aqui: a tabela local dele não tem bairro. O habite-se usa o nome do bairro **oficial** segundo o dicionário da PBH, então pode não casar em alguns lotes. Os projetos aprovados foram ligados ao bairro popular pela posição.

Não multiplicar a mediana do terreno pela área do lote e apresentar como valor dele.

Referência da cidade (ITBI): terreno 1.069 [750 a 1.445], n=1.520; apartamento 4.912 [4.050 a 6.170], n=41.806; casa 3.761 [2.549 a 5.298], n=6.280.

## Conferência
`conferir.py` relê os CSVs brutos sem pandas e sem importar `gerar.py`, e recalcula. Resultado em 25/12/2026:

| Número | Do bruto (n, p25, mediana, p75) | JSON |
|---|---|---|
| Terreno, cidade, 36 meses | 1520, 750, 1069, 1445 | igual |
| Terreno, Castelo | 32, 1558, 2130, 2538 | igual |
| Apartamento, Buritis | 1911, 4111, 4940, 5801 | igual |
| Apartamento, Lourdes | 1068, 6152, 7876, 9132 | igual |
| Casa, Santa Amélia | 229, 3893, 5559, 6948 | igual |
| Apartamento, Savassi, 2024 | 410, 5523, 6546, 8006 | igual |
| Terreno, cidade, 2025 | 504, 717, 1040, 1419 | igual |
| Habite-se, cidade, 2025 (baixas, unidades) | 512, 7650 | igual |

A regra de concentração não é recalculada por `conferir.py`. IPTU, projetos, outorga e índices não foram regenerados.

Isso prova que os JSON batem com o bruto sob as mesmas regras. Não prova que as regras representam o mercado: nenhum número foi comparado com anúncio, laudo ou corretor.

## Como atualizar
```
python baixar.py <pasta_raw_fora_do_projeto>
python gerar.py <pasta_raw> <pasta_com_BAIRRO_*.parquet>
python conferir.py <pasta_raw> <pasta_com_parquets_e_lotes.duckdb>
```
Os parquets e o `lotes.duckdb` estão em `_cache/` dentro de `lote-bh/dados_producao_novo.zip`.

- O CSV histórico do ITBI (até 05/2024) **vem cortado** no download direto (20 de 80 MB, sem erro). Por isso `baixar.py` usa a API paginada.
- `baixar.py` reúne os passos usados hoje, mas **não foi rodado do zero** como está (os brutos já tinham sido baixados na exploração).
- Ao atualizar, conferir se as colunas mudaram: os nomes já variam entre arquivos.
