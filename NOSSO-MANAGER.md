# Nosso Manager: Evolution Manager com a tela de chat melhorada

> Este é o **Evolution Manager** (Evolution API Team, licença em [`LICENSE`](LICENSE): Apache 2.0 com
> condições). É um fork com mudanças só na tela de chat. Logo, créditos, rodapé e o nome "Evolution
> Manager" continuam como no original. Os arquivos alterados levam um aviso no topo.

Fork: `giovaniquatrini/evolution-manager-v2`, branch `nosso-manager`.

## Commit base

**`f054b9bc28083152d4948f835e3346fd0add39db`** (15/10/2025, "Merge branch 'develop' ... into develop").

Por que esse, e não o que a tag 2.3.8 aponta:

- Na tag `2.3.8` da evolution-api, o submódulo `evolution-manager-v2` aponta `3137df4` (abr/2026). Esse
  commit já traz a refatoração para `@evoapi/design-system` e o suporte a evolution-go: é código da 2.4.
- Só que a imagem **não compila o submódulo**. O Dockerfile da 2.3.8 faz `COPY ./manager ./manager`: usa o
  Manager **já compilado** e versionado em `manager/dist`. A última mudança nessa pasta antes da tag é o
  commit `8468690d` da evolution-api (15/10/2025), e nele o submódulo aponta `f054b9bc`.
- Conferido na Evolution real: `GET /manager/` serve `index-CO3NSIFj.js` e `index-DsIrum0U.css`, os mesmos
  arquivos de `manager/dist` na tag 2.3.8.

## O que mudou

Só a tela de chat (`/manager/instance/:id/chat`), e a lógica veio do protótipo `evolution-chats`:

| Área | Antes | Agora |
| --- | --- | --- |
| Lista | duas abas (Contatos/Grupos), nome ou número cru | uma lista por data da última mensagem, com prévia (✓/✓✓, autor em grupo), horário e não lidas |
| @lid | a mesma pessoa aparecia duas vezes | @lid e telefone unidos numa conversa só (50 unidas na GiovaniBusiness, 57 na Cris) |
| Nomes | `pushName` do findChats | também os nomes da agenda (`findContacts`) e o nome atual dos grupos (`fetchAllGroups`), carregados em segundo plano |
| Filtros e busca | não havia | Todas / Não lidas / Grupos / Contatos com contagem; busca por nome ou número |
| Instâncias | só pelo menu | barra no topo da lista com foto e bolinha de status (verde, amarelo, cinza); troca com um clique (~1,5 s) |
| Conversa | sem paginação, mídia só se viesse `base64` | as 40 últimas, depois "Carregar mensagens anteriores" atravessando @lid e telefone sem repetir |
| Mídia | quase sempre "couldn't be loaded" | baixada sob demanda (`getBase64FromMediaMessage`): imagem com miniatura e ampliação, áudio e nota de voz, vídeo (clique para carregar), documento (nome, páginas, tamanho, baixar), figurinha. A que expirou na CDN do WhatsApp aparece como "indisponível (expirou no WhatsApp)" |
| Mensagem | texto, alguns tipos | citação (clique leva à mensagem citada), reações como selo, encaminhada, apagada, editada, localização, enquete e eventos de sistema como texto; autor colorido em grupo; separador por dia |
| Atualização | só WebSocket (desligado no servidor) | o WebSocket continua; além dele, a conversa aberta é consultada a cada 5 s e a lista a cada 30 s |
| Envio | | **igual ao original** (mesmo campo, anexo e chamadas). Não foi testado, de propósito |

Detalhes técnicos:

- `src/lib/queries/chat/format.ts`: normalização (porte do `format.mjs` do protótipo).
- `findChats.ts` / `findMessages.ts`: as leituras usam a chave global do login (`chatClient`), então a troca de
  instância não depende do token que o Dashboard grava no `localStorage`. Sem chave global (modo
  embutido `/manager/embed-chat`), usam o token da instância, como antes. O `useFindMessages` original ficou
  para o EmbedChat.
- O `findChats` leva ~4 s na instância grande, porque agrupa 232 mil mensagens. O resultado fica em cache do
  react-query (15 s fresco, 30 min na memória): voltar a uma instância já aberta é instantâneo.
- Ao abrir uma instância, o chat grava `instanceName`/`instanceToken` no `localStorage`, como o Dashboard
  já faz, para o envio original usar o token da instância certa depois da troca rápida.

Logo: o endereço externo que o Manager original usava (`evolution-api.com/files/evo/evolution-logo*.svg`) dá 404.
O cabeçalho, a página inicial e o login agora usam `/assets/images/evolution-logo.png`, o logo da Evolution que já
vem no pacote. O crédito continua visível.

## Como foi testado

- `tsc` e `eslint` nos arquivos tocados: ok. `vite dev` subiu e compilou todos os módulos do chat. `vite build`: ok (~10 s).
- Contra a Evolution 2.3.8 real, só leitura:
  - lógica pura (Node + esbuild): 470 linhas do findChats viram 418 conversas na GiovaniBusiness; 6 páginas
    para trás deram 235 mensagens distintas (as repetidas na fronteira são descartadas por `key.id`);
  - navegador: `scripts/prints.mjs` abre o build num Chrome headless que serve os arquivos pela própria
    interceptação do DevTools, sem servidor local. Login pelo formulário do Manager: ok. Lista com 418 conversas e
    9 instâncias. Conversa com imagens baixadas. Duas páginas antigas sem repetir. Filtros (Grupos 89, Não
    lidas 31). Busca. Troca de instância em ~1,5 s. Único erro no console: o WebSocket do próprio Manager
    (está desligado no servidor).
- Prints em `prints/`, com nomes, números, fotos, textos e mídia borrados. Os crus ficam em `prints/raw/`, fora do git.

```
npm run build
node scripts/prints.mjs <.env com EVOLUTION_API_URL e EVOLUTION_API_KEY> <instância>
```

## Imagem final

`Dockerfile.evolution`: parte de `evoapicloud/evolution-api@sha256:b2712c06…deb3` (a 2.3.8 que roda hoje) e troca **só** `/evolution/manager/dist` pelo build deste fork. Caminho
conferido no código da 2.3.8: `WORKDIR /evolution` + `COPY ./manager ./manager` no Dockerfile, e
`ViewsRouter` (`/manager`) e a rota `/assets/*` leem de `process.cwd()/manager/dist`. API, banco,
variáveis e ENTRYPOINT ficam intactos.

O workflow `.github/workflows/nosso-manager-image.yml` ("Imagem Evolution + nosso Manager") monta a imagem
e faz o deploy. **O deploy é só por ele.**

- **Quando roda:** a cada push na branch `nosso-manager`, menos quando o push mexe só em `prints/**` ou em
  arquivos `.md`. Também dá para rodar à mão (Actions → Run workflow). Um deploy por vez: um push novo espera
  o anterior terminar.
- **Job `build`:** só `linux/amd64` (a VPS é x86_64). Publica no GHCR:
  - `ghcr.io/giovaniquatrini/evolution-api-nosso-manager:2.3.8-nosso-manager`
  - `ghcr.io/giovaniquatrini/evolution-api-nosso-manager:2.3.8-<sha7>`
- **Job `deploy`** (depois do build), por SSH como `root` no nó manager:
  1. `docker login ghcr.io` com o `GITHUB_TOKEN` do próprio job, passado pela entrada padrão do ssh (não
     aparece em log nem na linha de comando);
  2. `docker service update --with-registry-auth --image ghcr.io/giovaniquatrini/evolution-api-nosso-manager:2.3.8-<sha7> evolution_api`.
     O serviço tem 1 réplica, fica preso no nó manager e usa update stop-first, então o WhatsApp nunca roda em
     duas cópias. Logo depois, `docker logout ghcr.io`;
  3. conferência por até 3 min: a task nova precisa estar `Running` com a imagem nova, e
     `https://apiwp.quatriniconsulting.com.br/manager/` (com barra no fim: sem ela a resposta é 301) e a raiz `https://apiwp.quatriniconsulting.com.br/`
     precisam responder 200;
  4. se a conferência ou a troca falhar, o job volta sozinho para `evoapicloud/evolution-api:v2.3.8-antes-2712`
     (com `--no-resolve-image`, porque essa imagem só existe no nó manager) e termina com erro.
- **Segredos do repositório** (Settings → Secrets and variables → Actions): `VPS_HOST`, `VPS_SSH_KEY` (chave
  privada que entra como root) e `VPS_KNOWN_HOSTS` (linha de `ssh-keyscan` do host, conferida). Nenhum é
  impresso. O pacote no GHCR pode ficar privado, porque a VPS entra com o token do job.

Não use tag no formato `x.y.z` neste fork: o workflow `publish_docker_image.yml` do upstream dispara com ela.

## Como subir

1. Cadastrar os três segredos acima (uma vez só).
2. Fazer push da branch `nosso-manager`. O workflow compila, publica e troca a imagem do `evolution_api`. O
   serviço reinicia em 1 a 2 min e as instâncias reconectam sozinhas; banco e variáveis não mudam.
3. Acompanhar em Actions. Verde quer dizer que a task nova ficou `Running` e que `/manager/` e a raiz responderam
   200. Vermelho no `deploy` quer dizer que o próprio job voltou para a imagem de antes.

Se a stack for gerenciada pelo Portainer, o YAML da stack continua com a imagem antiga, e o próximo deploy da stack
pelo Portainer desfaz este. Nesse caso, troque a imagem no YAML também.

## Como voltar

O próprio workflow volta sozinho quando a conferência falha. Para voltar à mão, a imagem de antes está no nó
manager como `evoapicloud/evolution-api:v2.3.8-antes-2712`:

```bash
docker service update --no-resolve-image --image evoapicloud/evolution-api:v2.3.8-antes-2712 evolution_api
```

Também reinicia em 1 a 2 min. Para subir de novo depois, faça um push na branch ou rode o workflow à mão.
