# V-PCC final: qualidade, bitrate e tempo

Página estática com o **mesmo formato e padrão** do site dos 80.000 encodes do
kvazaar (`sites/resultados_interativos/`): mesmas abas, gráficos e tabelas. Também
publicada em https://gustavohubner.github.io/kvazaar-occupSkip/vpcc/.

## Abrir

Abra `index.html` no navegador (duplo clique ou `file://.../index.html`),
ou sirva a pasta com `python3 -m http.server`. Não há dependências ou build.

## Abas (iguais às do kvazaar)

- **Curvas RD** — qualidade × taxa (eixo log) para velocidade/modo atuais,
  com pontos R1…R5, legenda por configuração, pontos RD por taxa e
  Δ contra o baseline por taxa.
- **Visão geral** — mapa de calor Δ contra o baseline (configuração × célula
  slow/fast × RA/AI), mapa de compensações bits/qualidade/tempo e leitura rápida.
  Clique no cabeçalho de uma célula para abrir sua curva RD.
- **Pareto (BD × tempo)** — frente de Pareto BD-rate × ganho de tempo, com
  peso λ, IC95% do ganho por bootstrap, decisão, BD por sequência, tabela das
  4 células e ordenação por E = T% − λ·BD%.
- **Tabelas** — subtabs **Agregados** (resumo por config, com Δ de bits,
  D1/D2/Y/U/V/PCQM, user/wall e BDs) e **Células brutas** (225 linhas
  ordenáveis, filtráveis e exportáveis).
- **Tempos** — Δ de user/wall em escala fixa −50% a +25%, tempo × qualidade,
  tempo × bitrate, repetições de uma célula, estatísticas e ganho de tempo
  contra o baseline.
- **Sobre** — metodologia e proveniência.

O BD-rate é calculado **em runtime no navegador**: PCHIP cúbico monotônico +
Simpson com 1000 intervalos sobre a interseção dos domínios de qualidade.

## Filtros

Velocidade (slow/fast), modo (RA/AI), qualidade (D1/D2/Y/U/V/PCQM), eixo X
(total/GVD/AVD), sequências, forks e taxas. Marcadores de fork e baseline são
pareados (mesmo formato). A lista de configurações tem só os 5 forks; cada um
traz seu baseline automaticamente.

## Dados

`data.js` é gerado por:

```bash
python3 make_data.py
```

Ele lê de `_output/2026-11-29-061945_vpcc_fase2_qualidade_5seq_vox10_9config_r1-r5/`:

- `bd_inputs.csv` — 225 linhas com bits/kbps por tipo de unidade V3C e qualidade;
- `baseline_pairs.json` — pares fork → baseline;
- `raw/*_encodings.csv` — 2250 repetições de tempo.

Rodar o gerador novamente não altera os resultados, apenas reescreve `data.js`.

## Validação

O BD em JavaScript foi comparado com `bd_reference_mean.csv` (Python,
`scipy.interpolate.PchipInterpolator` + `scipy.integrate.simpson`): 90 combinações,
erro máximo 0,000072 ponto percentual (arredondamento do CSV de referência).
A página foi aberta em Chrome headless nas 6 abas e subtabs, com todos os
controles exercitados e nenhum erro de JavaScript.
