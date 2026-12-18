# Publicação em GitHub Pages

O projeto é compilado pelo Vite com `base: "/linhara/"`. O HTML usa um caminho
relativo para o favicon, e o Vite reescreve a entrada TypeScript e gera os
recursos compilados sob `/linhara/assets/`. Não publique `src/` como se fosse
JavaScript executável.

## Conferir a origem do site

Em **Settings → Pages → Build and deployment → Source**, confira se está
selecionado **GitHub Actions**. Publicar a raiz de uma branch expõe o HTML de
desenvolvimento. Se a página estiver em branco e pedir `/src/main.ts`, confira
essa opção mesmo quando o deploy aparecer em verde. Depois de corrigir a
origem, em **Actions → Build and deploy Linhara to GitHub Pages → Run workflow**,
selecione **main** e confirme apenas quando quiser publicar a versão integrada.

## Workflow

`.github/workflows/pages.yml` executa `npm ci`, testes, typecheck e build em
pull requests e pushes para `main`. Em PRs, apenas valida; não envia artefato
para Pages nem publica. Em `main`, o único artefato enviado é `dist`, e o job
de deploy recebe somente `pages: write` e `id-token: write`. O workflow
também pode ser acionado manualmente, mas só publica quando a referência é
`main`.

O build verifica o HTML e os recursos em dist. Após o deploy, uma etapa separada verifica o HTML, o JavaScript e o CSS em
<https://jsinatro.github.io/linhara/>. O site não é considerado publicado até o
workflow terminar com sucesso e a URL responder corretamente.

## Prévia Vite e privacidade

Dev e preview Vite aceitam apenas `localhost` e `127.0.0.1`. Um proxy externo
temporário não é permitido por padrão; seu hostname precisa ser explicitamente
autorizado antes de adicioná-lo. `allowedHosts: true` não deve ser usado.

Nenhum registro genealógico é enviado pelo workflow. Dados da aplicação ficam
no IndexedDB local do navegador; `dist` contém apenas o bundle estático e
recursos públicos, e não contém o armazenamento do navegador.


## Conferência por cliques

Use um perfil de navegador separado e dados fictícios. Não apague dados de um perfil em uso.

1. Abra o site e clique em **Criar projeto**. Em **Pessoas**, cadastre Ana, Beto e Cris.
2. Em **Famílias**, escolha Ana e Beto, clique em **Criar família**, selecione Cris e clique em **Vincular filho(a)**.
3. Recarregue e abra **Árvore**. Confira os três nomes e a filiação.
4. Em **Importar e Exportar**, clique em **Exportar backup JSON**. Confira o download.
5. No projeto de teste, exclua Cris. Em **Restaurar backup JSON**, selecione a cópia. Cancele e confira que Cris continua ausente.
6. Selecione o mesmo arquivo, confirme, recarregue e confira a família em **Árvore**.
