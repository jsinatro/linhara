# Linhara

Aplicação web gratuita, local-first e em português para construir genealogias
com privacidade. Este primeiro MVP oferece cadastro de pessoas, famílias,
relações, fontes, backup local e [intercâmbio parcial GEDCOM 5.5.1](docs/gedcom.md).

## Executar

Requisitos: Node.js 22+ e npm.

```sh
npm ci
npm run dev
```

Validação e build:

```sh
npm test
npm run typecheck
npm run build
```

O build estático usa `/linhara/` como caminho base para GitHub Pages. O projeto
não precisa de backend, cadastro ou serviço pago.

## Prévia e publicação

Para testar localmente, execute `npm run dev` ou `npm run preview`. Os
servidores Vite aceitam somente `localhost` e `127.0.0.1`. Não use
`allowedHosts: true`; um proxy temporário externo exige autorização específica
do host antes de ser adicionado à lista.

O workflow `.github/workflows/pages.yml` testa pull requests e, após mudanças
na `main`, executa `npm ci`, testes, verificação TypeScript e build. Somente a
pasta `dist` é enviada ao GitHub Pages. O deploy não roda em pull requests.

Confira a origem do Pages em **Settings → Pages → Build and
deployment → Source → GitHub Actions**. Após integrar a alteração e o workflow
passar, o site ficará em <https://jsinatro.github.io/linhara/>.

O build contém apenas HTML, JavaScript, CSS e recursos estáticos. Os registros
genealógicos ficam no IndexedDB do navegador e não são incluídos no repositório
nem enviados pelo workflow.

## MVP disponível

- Criar um projeto e cadastrar, editar, pesquisar e excluir pessoas com
  confirmação. Pesquisar também por nomes alternativos, eventos pessoais e lugares.
- Em **Pessoas** ou **Famílias**, usar **Adicionar evento** para registrar um
  título, data livre (ex. “entre 1890 e 1895”), lugar e notas. Salvar no
  formulário correspondente.
- Registrar múltiplas famílias, parceiros opcionais e filiação biológica,
  adotiva ou desconhecida. Para outra união, crie outra família selecionando
  a mesma pessoa. Use **Editar família** para corrigir parceiros ou filiações.
  O botão × desfaz apenas um vínculo. **Excluir família** remove o núcleo,
  seus eventos e vínculos, mantendo as pessoas. **Excluir** em Pessoas remove
  a pessoa e seus vínculos em todas as famílias.
- Salvar automaticamente no IndexedDB deste navegador.
- Exportar/restaurar backup JSON após validação e confirmação.
- Visualizar núcleos familiares, usar tema claro/escuro e telas responsivas.

## Fontes e citações

1. Em **Fontes**, registre título, referência e notas. Clique em **Salvar fonte**.
2. Clique em **Citar** e selecione uma pessoa, nascimento, falecimento, evento,
   união, parceiro ou filiação. Informe a página ou termo e justifique sua avaliação.
3. Use **Documentada** para evidência direta, **Inferida** para uma conclusão
   indireta e **Contestada** para uma afirmação em disputa. **Nova citação →
   Sem fonte** permite registrar uma pendência sem selecionar documento.
4. Clique em **Ver citações** para localizar os usos da fonte. Antes de remover
   uma fonte ou registro citado, edite ou exclua as citações que dependem dele.

As avaliações são manuais e podem divergir. Nenhum documento é enviado ou
consultado. O backup JSON inclui as referências, citações e notas.

As telas de Endogamia e Auditoria continuam em desenvolvimento.

## Navegação genealógica (etapa 5)

- Em **Pessoas** ou **Pesquisa**, clique no nome para abrir a ficha individual.
  Em **Árvore**, pesquise outra pessoa por nome, nome alternativo ou ID.
- **Ficha** mostra dados vitais, notas, eventos e até 20 citações; a tela Fontes
  mantém a consulta completa. **Família** separa núcleos de origem e uniões,
  com acesso aos membros e edição existente. **Todos os núcleos** mantém a visão geral.
- **Ascendência** apresenta os pais acima da referência; **Descendência** os
  filhos abaixo. A filiação registrada pode ser filtrada sem inferir parentesco.
- Selecione até 10 gerações; a árvore começa com até 40 ocorrências, carrega
  mais 40 por vez, até 120. Uma pessoa em mais de um caminho conserva o
  mesmo ID; não é criado outro cadastro. Um ciclo defensivo encerra o ramo.
- Arraste com mouse ou toque, use os botões de zoom, roda do mouse ou
  teclas +/−, setas e Home na área da árvore. Centralizar reposiciona a referência.
- A visão familiar abre 8 núcleos por lote; cartões mostram até 40 filhos
  (a tela Famílias permite consultar o núcleo completo). A escolha da pessoa,
  filtros e posição são estados da sessão, não mudanças no arquivo genealógico.

A etapa não altera o formato de backup, IndexedDB ou GEDCOM. O teste de
navegador usa exclusivamente dados sintéticos e salva capturas como artefato
do workflow **Navegação genealógica · Chromium**.

## Ancestrais comuns (etapa 6)

Em **Ancestrais comuns**, selecione duas pessoas para enumerar ancestrais compartilhados e caminhos familiares registrados. Os resultados exibem IDs, profundidade, tipo de filiação e fontes/citações disponíveis. A busca não deduz parentesco por sobrenome nem altera registros. Há limites de profundidade, resultados, caminhos, expansões e tempo, além de cancelamento.

## Colapso de pedigree (etapa 7)

Em **Colapso de pedigree**, escolha uma pessoa e uma profundidade para contar, por geração, posições ancestrais, pessoas distintas, repetições e posições desconhecidas. A tabela informa os denominadores absolutos, sem percentuais de cobertura. A visualização usa barras para a quantidade de pessoas distintas. O cálculo percorre vínculos registrados, incluindo filiação biológica, adotiva e desconhecida, e preserva IDs repetidos em caminhos diferentes.

## GEDCOM 5.5.1

Em **Importar e Exportar**, salve primeiro o backup JSON. **Importar GEDCOM**
abre uma prévia e permite baixar o relatório antes de substituir o projeto.
Não há mesclagem. A opção **Exportar GEDCOM** gera uma cópia UTF-8.
Consulte o [subconjunto, as extensões e os limites](docs/gedcom.md).
Arquivos 5.5 e 7.0 são recusados.

## Privacidade e dados

O Linhara não envia dados a servidores e não possui conta ou telemetria.
Registros permanecem no navegador e dispositivo usados. Limpar os dados do
navegador pode removê-los; exporte backups regulares e proteja os arquivos, que
podem conter dados pessoais. Restauração substitui o projeto atual após
confirmação.

## Arquitetura e contribuição

Consulte [docs/architecture.md](docs/architecture.md) e
[CONTRIBUTING.md](CONTRIBUTING.md). Consulte [CHANGELOG.md](CHANGELOG.md) para
o histórico.

Consulte o [roteiro de conferência](docs/publishing.md) e a
[comparação oficial do RootsMagic Essentials](https://www.rootsmagic.com/rootsmagic/essentials).
A referência funcional não implica paridade com o RootsMagic 12.

## Licença

MIT; consulte [LICENSE](LICENSE).


## Endogamia genealógica (etapa 8)

Em **Endogamia**, selecione uma pessoa para estimar o coeficiente genealógico de endogamia de Wright. O cálculo exige dois genitores biológicos registrados e usa a matriz de parentesco para incorporar múltiplos caminhos e ancestrais já endogâmicos. Pais repetidos em mais de um núcleo são deduplicados por ID.

O resultado é sempre condicional à hipótese de fundadores não aparentados e não endogâmicos. Se faltarem genitores essenciais, houver ambiguidade de mais de dois possíveis genitores biológicos ou a profundidade for insuficiente, o sistema não fornece coeficiente. Filiações adotivas/desconhecidas não são consideradas biológicas. O coeficiente não é uma medição de DNA. Redes endogâmicas populacionais não fazem parte desta etapa.


## Auditoria genealógica (etapa 9)

A tela **Auditoria** executa uma verificação não destrutiva e classifica achados como críticos, atenção ou informativos. Examina identificadores e referências quebradas, vínculos duplicados, conflitos de filiação, ciclos, datas cronologicamente incompatíveis, possíveis fichas duplicadas e fatos sem citação. Nenhum dado é corrigido, excluído ou mesclado.

A interpretação de datas é deliberadamente conservadora: anos, datas ISO, datas GEDCOM com meses em inglês e alguns qualificadores/intervalos são comparados. Textos não reconhecidos são contabilizados, não adivinhados. Candidatos a duplicata exigem coincidência de nome normalizado e nascimento; são apenas pistas para revisão humana.

A auditoria roda em Web Worker quando disponível, para não bloquear a interface em projetos maiores. Se Worker não estiver disponível ou falhar, usa execução local de contingência. A busca de pessoas mantém um índice normalizado em memória por versão imutável do projeto, incluindo nomes alternativos, datas, localidades e eventos. O navegador descarta esse índice quando uma nova versão do projeto é criada.

Os testes de regressão cobrem edição, backup JSON, importação/exportação GEDCOM e cálculo de endogamia. A árvore genealógica mantém limite visual de 120 nós por página; esta etapa não altera o modelo de dados nem o formato de backup.
