# Resultados V-PCC — fase 2 (gh-pages)

Site estático da bateria V-PCC publicado como segunda página do branch
`gh-pages` de `gustavohubner/kvazaar-occupSkip`.

- URL: https://gustavohubner.github.io/kvazaar-occupSkip/vpcc/
- Página do kvazaar: https://gustavohubner.github.io/kvazaar-occupSkip/

## Conteúdo

- 225 células: 5 sequências × 9 configurações × R1–R5, 64 quadros, vox10.
- Qualidade (D1/D2/Y/U/V/PCQM), bits por substream V3C (GVD/AVD/OVD/AD) e
  tempo médio de 10 repetições.
- BD-rate calculado em runtime no navegador: PCHIP cúbico monotônico +
  Simpson, com os pares fork → baseline.

Os dados vêm de
`_output/2026-11-29-061945_vpcc_fase2_qualidade_5seq_vox10_9config_r1-r5/`
na pasta de experimentos. Para regerar `data.js`, use o `make_data.py` do site
local em `sites/resultados_vpcc_fase2/`.
