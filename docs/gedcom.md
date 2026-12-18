# GEDCOM 5.5.1 no Linhara

Esta primeira entrega implementa um subconjunto de intercâmbio. Referências
oficiais consultadas em 18/12/2026 — [versões disponíveis](https://gedcom.io/specs/)
e [5.5.1 com erratas](https://gedcom.io/specifications/ged551-with-inline-errata.html).

## Uso seguro

1. Em **Importar e Exportar**, baixe o backup JSON do projeto aberto. Guarde também o GEDCOM original.
2. Clique em **Importar GEDCOM** e selecione um arquivo local. Também é possível começar pela tela inicial.
3. Leia a prévia. Em **Baixar relatório**, salve os avisos antes de continuar. Erros impedem a gravação. Para desistir, clique em **Fechar**.
4. Se aceitar os avisos, clique em **Substituir projeto** e confirme. A importação substitui integralmente a árvore ativa, sem mesclar registros. Nenhuma alteração é feita no arquivo original.
5. Para sair do Linhara com uma cópia de intercâmbio, clique em **Exportar GEDCOM**, leia e baixe o relatório, depois clique em **Baixar GEDCOM**.

Tudo é processado na memória do navegador. Os downloads podem conter dados de
pessoas vivas. Não há anonimização, consulta remota, envio de arquivos ou anexos.
Relatórios podem conter IDs e mensagens de validação. Não são anexados ao projeto.

## Subconjunto

| Área | Leitura e escrita |
| --- | --- |
| Estrutura | HEAD, GEDC, VERS 5.5.1, FORM LINEAGE-LINKED, CHAR, TRLR. A saída cria um SUBM genérico. O gerador e o remetente originais não são preservados. |
| Pessoas | INDI, NAME com sobrenome entre barras, GIVN e SURN na leitura do nome principal, outros NAME como texto, SEX M/F/U. Nomes complexos podem exigir revisão. |
| Famílias | FAM, HUSB, WIFE, CHIL, FAMS, FAMC e PEDI birth/adopted. Sem PEDI, a filiação fica desconhecida. Outros tipos geram aviso. ADOP como evento não muda a filiação automaticamente. |
| Eventos pessoais | BIRT, DEAT, BAPM, CHR, BURI, CREM, ADOP, RESI, EMIG, IMMI, CENS e EVEN com TYPE. O primeiro nascimento e falecimento usam os campos principais. Ocorrências adicionais são eventos genéricos com aviso. |
| Eventos familiares | MARR, DIV, ENGA, ANUL, MARB e EVEN com TYPE. Títulos conhecidos podem voltar como etiquetas específicas. |
| Datas e lugares | DATE e PLAC em texto, inclusive aproximações. Não há conversão de calendário, validação cronológica ou normalização geográfica. Texto livre pode não ser aceito por outro programa. |
| Notas | NOTE local e ponteiro de nota compartilhada, CONT e CONC. Notas compartilhadas são copiadas e notas múltiplas são reunidas. A saída escreve texto local. |
| Fontes | Registro SOUR com TITL, PUBL (referência) e NOTE. Citações SOUR com ponteiro, PAGE e NOTE em pessoas, famílias e eventos. Descrição avulsa vira fonte reutilizável. A falta de avaliação externa resulta em “Não avaliada”. QUAY não é convertido em conclusão científica. |

As referências são resolvidas após a leitura dos registros, independentemente
da ordem. Um mesmo identificador representa uma só pessoa em todos os ramos.
Vínculos unilaterais são completados com aviso. Identificadores duplicados,
ponteiros inexistentes ou de tipo incorreto nos vínculos implementados, ciclos
e níveis quebrados impedem a importação. Na exportação os identificadores são
gerados de novo. O backup JSON preserva os IDs internos, nome e histórico do projeto.

## Limites

- Aceita UTF-8 estrito com ou sem BOM, ASCII de sete bits e CHAR UNICODE com BOM UTF-16 LE ou BE. A saída usa UTF-8 e CRLF. ANSEL, ANSI, bytes inválidos ou declarações incompatíveis são bloqueados. O cabeçalho deve declarar a versão logo após GEDC e a codificação nos primeiros 64 KiB.
- **5.5 e 7.0** são identificados e recusados. Não basta trocar o número da versão. Use uma cópia convertida para 5.5.1 pelo aplicativo de origem. Não há leitura de GEDZIP, SNOTE de 7.0 ou de estruturas específicas dessas versões.
- Etiquetas não utilizadas, por exemplo OBJE, REPO, AUTH, RIN, mídias, atributos e extensões desconhecidas, são apontadas por linha. Não são copiadas para o projeto. A prévia não substitui um validador normativo completo. O primeiro erro estrutural fatal pode interromper a análise.
- Na saída, parceiros com sexo declarado usam HUSB ou WIFE quando o papel está disponível. Sexo ausente ou papel repetido usa FAMS e _LPARENT com aviso. O papel original não é guardado separadamente. Não se atribui sexo por inferência.
- Extensões locais preservam rótulo da família (_LLABEL), avaliação (_LRATING), pendência sem fonte (_LNONE) e o destino específico de citações familiares (_LCHILD e _LPART). Outros programas podem ignorá-las ou mostrar a citação no núcleo inteiro.
- Textos longos de NOTE, TITL e PUBL usam CONT/CONC. Campos simples que excedem o limite de linha ou exigem múltiplas linhas bloqueiam a saída em vez de serem cortados. Limites específicos de cada aplicativo externo podem ser menores.
- Arquivos grandes dependem da memória e da cota local. Não há garantia de ida e volta integral para arquivos de terceiros.

## Verificação

O [arquivo sintético](../tests/fixtures/sintetico.ged) e o [relatório da execução](gedcom-relatorio.txt)
acompanham os [testes automatizados](../tests/gedcom.test.ts). A comparação
é entre duas exportações sucessivas do Linhara, com reimportação entre elas.
A primeira conversão normaliza o original. Testes adicionais exercitam falhas,
caracteres acentuados, notas longas e os destinos de citações.
