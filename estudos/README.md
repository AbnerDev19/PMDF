# Meu foco · Soldado PMDF

Site pessoal para organizar matérias, marcar assuntos estudados, registrar anotações e acompanhar revisões. Interface responsiva em português.

**Estrutura:** React + Vite + TypeScript na Vercel; login Google com Firebase Authentication; dados no Cloud Firestore. Esta versão não depende de Cloudflare D1 nem do login do ChatGPT Sites.

## Conteúdo de estudos

O plano inicial contém **12 matérias e 48 assuntos resumidos**, baseado no Edital nº 04/2023-DGP/PMDF para **Soldado**. A lista é editável e não é a transcrição integral ou consolidada de todos os conteúdos e retificações.

O PDF analisado nesta revisão é do **CFO/Oficiais, Edital nº 03/2025**, e teve alterações posteriores. Ele não foi usado para substituir o plano de Soldado. Veja [a análise do edital](docs/edital-analisado.md).

## Localização no GitHub

Este aplicativo fica na pasta **`estudos/`** do repositório **`AbnerDev19/PMDF`**. O projeto da Vercel deve apontar para essa pasta em **Root Directory**. Os arquivos que já existiam na raiz do repositório pertencem a outro site.

## Rodar o código

Requisitos: uma versão atualizada do Node.js 24.x (24.12.0 ou superior). O projeto usa essa série na Vercel e no GitHub Actions. Os testes das regras precisam de Java 21.

```sh
cd estudos
npm ci
cp .env.example .env.local
npm run dev
```

Preencha a configuração web do Firebase em `.env.local`. Sem ela, o app exibe uma tela de configuração e não simula um salvamento na nuvem.

```sh
npm run build
npm run preview
```

## Conectar o Firebase

Use um projeto dedicado para este aplicativo. O código usa o banco padrão `(default)` do Firestore.

1. No Firebase, registre uma **Web App** e copie a configuração pública.
2. Crie um banco **Cloud Firestore**, edição Standard e modo Native, escolhendo a região antes da criação. Não use regras de teste abertas.
3. Em **Authentication > Sign-in method**, habilite **Google** e configure o e-mail de suporte solicitado pelo serviço.
4. Em **Authentication > Settings > Authorized domains**, cadastre o hostname definitivo da Vercel. Cadastre também `localhost` se for testar com login real local. Domínios de previews não ganham autorização automaticamente.
5. Publique as regras deste projeto no Firebase escolhido:

```sh
npx firebase login
npx firebase deploy --only firestore:rules --project SEU_PROJECT_ID
```

6. Configure as quatro variáveis abaixo localmente e na Vercel.
7. Abra o site e entre com a conta Google que será usada para estudar. O primeiro login registra a conta em **Authentication > Users**, mas ainda não libera o banco.
8. Copie o **UID** dessa conta no Firebase Authentication. Pelo console do Firestore, crie o documento **`access/SEU_UID`**, com o campo **`enabled`**, do tipo **boolean**, igual a **`true`**. Essa liberação é administrativa; o próprio navegador não consegue criá-la.
9. No site, toque em **“Já fui autorizado. Tentar novamente”**. O plano inicial será criado uma única vez.

Não crie o documento de acesso para outras contas se o aplicativo deve continuar pessoal. Remover ou desativar essa autorização bloqueia as próximas operações protegidas.

### Configuração web

| Variável | Origem |
| --- | --- |
| `VITE_FIREBASE_API_KEY` | `apiKey` da configuração web |
| `VITE_FIREBASE_AUTH_DOMAIN` | `authDomain` da configuração web |
| `VITE_FIREBASE_PROJECT_ID` | `projectId` do projeto |
| `VITE_FIREBASE_APP_ID` | `appId` da aplicação web |

Esses campos identificam a aplicação cliente e ficam no código entregue ao navegador. A segurança dos dados é feita pelas regras e pela autenticação. **Chaves privadas, contas de serviço e tokens administrativos nunca devem usar prefixo `VITE_` nem entrar no repositório.**

## Conectar a Vercel ao GitHub

Crie um projeto Vercel para o aplicativo de estudos e importe **AbnerDev19/PMDF**. Use:

| Configuração | Valor |
| --- | --- |
| Root Directory | `estudos` |
| Framework Preset | `Vite` |
| Node.js Version | `24.x` |
| Install Command | `npm ci` |
| Build Command | `npm run build` |
| Output Directory | `dist` |
| Production Branch | `main` |

Adicione as quatro variáveis Firebase em **Environment Variables** antes do primeiro deploy. Mantenha `VITE_USE_EMULATORS=false`. O build na Vercel falha com uma mensagem clara se as variáveis estiverem ausentes, para evitar publicar uma versão sem login e banco configurados.

Depois de importado, o Git integration da Vercel acompanha os commits de `main` e publica novas versões. Não é necessário um `VERCEL_TOKEN` para esse fluxo. Mudanças nas variáveis precisam de um novo deploy.

Os previews de branches continuam restritos pelas mesmas regras Firebase. Se quiser testar login em um preview, autorize explicitamente o seu hostname no Firebase ou use um domínio de preview estável.

## Publicação automática das regras do Firebase

O workflow `/.github/workflows/estudos.yml` verifica o código e executa testes de segurança. Ele também contém um job de deploy de regras, desativado até que a conexão administrativa seja configurada.

A publicação do site pela Vercel e a publicação de `firestore.rules` são operações diferentes. Para automatizar as regras sem salvar uma chave privada no GitHub, configure **Workload Identity Federation** entre GitHub Actions e Google Cloud:

- restrinja o provedor a `AbnerDev19/PMDF` e à referência `refs/heads/main`;
- use uma conta de serviço dedicada, com as permissões necessárias para publicar Firebase Security Rules no projeto correto;
- permita que somente a identidade federada desse repositório use essa conta de serviço;
- configure as variáveis de repositório abaixo em GitHub > Settings > Secrets and variables > Actions > Variables.

| Variável de repositório | Conteúdo |
| --- | --- |
| `FIREBASE_PROJECT_ID` | ID do projeto de destino |
| `FIREBASE_WORKLOAD_IDENTITY_PROVIDER` | Nome completo do provedor WIF, começando por `projects/` |
| `FIREBASE_SERVICE_ACCOUNT_EMAIL` | Conta de serviço autorizada para publicar as regras |
| `FIREBASE_DEPLOY_ENABLED` | `true`, somente depois de configurar e verificar a conexão |

Sem esses valores, o job administrativo é pulado e não tenta acessar nenhum projeto. Nenhum `FIREBASE_TOKEN` legado ou JSON de conta de serviço acompanha este código.

As regras versionadas substituem as regras publicadas no console. Revise mudanças no arquivo antes de enviá-las à branch de produção. O job só roda para `main`, depois da verificação, e não em pull requests.

## Segurança e dados

- Cada conta lê e escreve apenas em `users/{uid}`, com UID autenticado e autorização administrativa em `access/{uid}`.
- A tela de login e a configuração do frontend não concedem acesso ao banco por si sós.
- As regras validam campos, tipos, tamanho dos textos e datas de criação; negam a alteração dessas datas.
- Uma matéria em exclusão bloqueia novos assuntos e edições dos filhos. Os assuntos são apagados em lotes; a operação pode ser retomada se a conexão cair.
- A interface informa salvamento somente depois da confirmação do Firestore. Sem conexão, novas marcações são bloqueadas. Se a gravação foi confirmada mas a atualização da lista falhou, a mensagem distingue as duas situações.
- Nenhum progresso de outra instalação é enviado ao GitHub. Migrar registros de uma instalação anterior é uma operação separada de migrar o código.

## Testar as regras

```sh
npm run test:rules
```

O comando inicia um Firestore Emulator isolado no projeto fictício `demo-meu-foco-pmdf`. Os testes verificam autorização do dono, bloqueio de anônimos e outras contas, autorização administrativa, validação de dados, datas imutáveis, inicialização em lote e exclusão de matérias.

Para experimentar o app com emuladores locais:

1. Em `.env.local`, defina `VITE_USE_EMULATORS=true`.
2. Em um terminal, execute `npm run dev:emulators`.
3. Em outro, execute `npm run dev`.
4. Use o login Google simulado do Auth Emulator e autorize o UID apenas no Firestore Emulator. A interface do emulador é exibida no endereço informado pelo CLI.

Essa opção é ignorada no build de produção. Não habilite acesso aberto no banco real para testar.

## Arquivos principais

- `src/App.tsx`: login e autorização inicial.
- `src/StudyDashboard.tsx`: painel, filtros, formulários e marcações.
- `src/lib/firebase.ts`: configuração e autenticação.
- `src/lib/study-store.ts`: operações no Firestore.
- `src/lib/study-seed.ts`: conteúdo inicial de Soldado.
- `firestore.rules`: autorização e validação dos dados.
- `tests/firestore.rules.test.mjs`: testes no emulador.
- `vercel.json`: configuração de publicação da aplicação.
- `docs/edital-analisado.md`: avaliação do PDF enviado.

## Documentação oficial

- [Vercel e GitHub](https://vercel.com/docs/git/vercel-for-github)
- [Vite na Vercel](https://vercel.com/docs/frameworks/frontend/vite)
- [Login Google no Firebase](https://firebase.google.com/docs/auth/web/google-signin)
- [Condições de segurança do Firestore](https://firebase.google.com/docs/firestore/security/rules-conditions)
- [Testes das regras](https://firebase.google.com/docs/firestore/security/test-rules-emulator)
- [Autenticação do GitHub Actions no Google Cloud](https://github.com/google-github-actions/auth)
