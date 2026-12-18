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

As telas de Endogamia e Auditoria indicam claramente que estão em
desenvolvimento. Árvore gráfica navegável e análises
genealógicas não estão incluídos no MVP.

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
