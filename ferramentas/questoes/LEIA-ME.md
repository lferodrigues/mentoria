# Banco de questões

As questões da página `/questoes` ficam em `Assets/questoes/` (um JSON por assunto e `index.json`).
Foram extraídas do PDF "4.500 Questões de Informática" com estes scripts (Python 3 + pdfplumber):

```
python3 ferramentas/questoes/extrair_pdf.py caminho/do/arquivo.pdf /tmp/questoes.json
python3 ferramentas/questoes/gerar_json.py /tmp/questoes.json Assets/questoes
```

Formato de cada questão: `n` (número), `t` (enunciado; código entre ```), `o` (alternativas A a D)
ou `ce: 1` (Certo/Errado), `g` (gabarito), `e` (explicação), `f` (fonte, quando adaptada), `obs` (gabarito com observação).
