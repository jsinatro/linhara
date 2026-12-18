# Publicação em GitHub Pages

O projeto é compilado pelo Vite com `base: "/linhara/"`. O HTML usa um caminho
relativo para o favicon, e o Vite reescreve a entrada TypeScript e gera os
recursos compilados sob `/linhara/assets/`. Não publique `src/` como se fosse
JavaScript executável.

## Uma única configuração manual no GitHub

O Pages ainda não está habilitado no repositório. Um administrador deve abrir
**jsinatro/linhara → Settings → Pages → Build and deployment → Source**,
selecionar **GitHub Actions** e salvar. A API atual do repositório retorna
`has_pages: false`; o token desta sessão não tem acesso de leitura às
permissões de Actions nem autorização para alterar Settings.

## Workflow

`.github/workflows/pages.yml` executa `npm ci`, testes, typecheck e build em
pull requests e pushes para `main`. Em PRs, apenas valida; não envia artefato
para Pages nem publica. Em `main`, o único artefato enviado é `dist`, e o job
de deploy recebe somente `pages: write` e `id-token: write`. O workflow
também pode ser acionado manualmente, mas só publica quando a referência é
`main`.

Depois que a mudança for integrada, a URL prevista é
<https://jsinatro.github.io/linhara/>. O site não é considerado publicado até o
workflow terminar com sucesso e a URL responder corretamente.

## Prévia Vite e privacidade

Dev e preview Vite aceitam apenas `localhost` e `127.0.0.1`. Um proxy externo
temporário não é permitido por padrão; seu hostname precisa ser explicitamente
autorizado antes de adicioná-lo. `allowedHosts: true` não deve ser usado.

Nenhum registro genealógico é enviado pelo workflow. Dados da aplicação ficam
no IndexedDB local do navegador; `dist` contém apenas o bundle estático e
recursos públicos, e não contém o armazenamento do navegador.
