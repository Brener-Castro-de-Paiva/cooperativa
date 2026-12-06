# Verificação em duas etapas (Google Authenticator)

Todos os fluxos de login da COJURIS aceitam um código de 6 dígitos do
**Google Authenticator** como segundo fator. Também funcionam outros apps TOTP,
como Microsoft Authenticator, Authy e 1Password.

O recurso usa o **TOTP nativo do Firebase Authentication (Identity Platform)**:

- o segredo é gerado pelo Firebase e mostrado **uma única vez**, em QR code ou chave, ao próprio usuário;
- o código é conferido pelos servidores do Google;
- nada é gravado no Firestore, no `localStorage` ou no repositório;
- o login só termina depois da validação do código.

A verificação é **opcional por usuário**: quem não ativar continua entrando só com a senha.

---

## 1. Fluxos cobertos

Os três portais usam o mesmo projeto Firebase (`cojuris`). Por isso, uma conta
com o autenticador ativado precisa conseguir informar o código em todos eles.

| Fluxo | Arquivo | Comportamento com 2FA |
| --- | --- | --- |
| Login do Portal do Cooperado (cooperados e administradores) | `portal/js/cadastro.js` | Etapa `#mfa-box` na própria página |
| Login do Portal Individual dos Parceiros | `parceiros/js/core/auth.js` → `entrar()` | Janela de código (`desafio-totp.js`) |
| "Entrar" no credenciamento de parceiros | `parceiros/js/paginas/cadastro.js` | Janela de código (`desafio-totp.js`) |
| Módulo legado `portal/js/auth.js` (sem uso atual) | `entrar()` | Janela de código, para não quebrar se for reutilizado |
| Páginas com sessão já aberta (painel, admin, comunidade, mural, comunicados, notificações, administração de parceiros) | `onAuthStateChanged` | Sem mudança: a sessão só existe depois do 2º fator |
| Recuperação de senha | `sendPasswordResetEmail` | Sem mudança: depois da nova senha, o código continua sendo pedido |
| Criação de conta | `createUserWithEmailAndPassword` | Sem mudança: conta nova não tem 2FA |

Contas **sem** 2FA seguem exatamente o fluxo anterior. O novo código só age
quando o Firebase devolve `auth/multi-factor-auth-required`. Qualquer outro erro
é repassado como antes.

## 2. Desafio MFA em cada operação

| Operação | Como o desafio é tratado |
| --- | --- |
| **Login** | `getMultiFactorResolver` → `assertionForSignIn` → `resolveSignIn`. Um código inválido pode ser corrigido na mesma tela. Se a sessão expirar, o usuário volta à senha. "Cancelar" encerra a tentativa. |
| **Ativação** | Reautenticação com senha (o Firebase exige login recente) → `generateSecret` → QR/chave → `assertionForEnrollment` → `enroll`. E-mail não verificado (`auth/unverified-email`) mostra o botão de envio da confirmação. TOTP desabilitado no projeto mostra uma mensagem específica. |
| **Desativação** | Exige **senha e código atual**: a reautenticação de uma conta com 2FA dispara o desafio. Depois `unenroll`. Ver detalhes da sessão na seção 2.1. |
| **Recuperação (perda do celular)** | Feita pela administração, depois de confirmar a identidade do titular (seção 6). |

### 2.1 Sessão após desativar (`unenroll()`)

Ao remover o fator usado no login, o Firebase pode invalidar a sessão atual.
Nesse caso, o SDK web já encerra o usuário localmente e lança
`auth/user-token-expired`, mesmo com o fator removido no servidor. A página
`seguranca.html` trata os dois resultados:

| Resultado | Tratamento |
| --- | --- |
| `unenroll()` conclui e a sessão continua válida | `user.reload()` confirma com o servidor; status passa a "Desativada" |
| `auth/user-token-expired`, ou sessão encerrada durante a operação (`onAuthStateChanged` com `null`) | Mensagem na tela, `signOut()`, redirecionamento para `index.html?aviso=2fa-desativado`; o login exibe o aviso e remove o parâmetro da URL |
| Outro erro (rede, código inválido, `requires-recent-login`) | Mensagem de erro; nada é considerado desativado |

O aviso no login avisa ainda que, **se o código continuar sendo pedido, a desativação
não foi concluída**. Isso cobre o caso raro de a sessão cair antes da confirmação do servidor.

## 3. Habilitar no Firebase (uma vez por projeto)

Sem estes passos, o botão de ativação mostra *"ainda não foi habilitada no sistema"*.
O restante do portal funciona normalmente.

1. **Upgrade para Identity Platform:** Console → *Authentication* → *Settings* →
   **Upgrade to Firebase Authentication with Identity Platform**. O upgrade é
   requisito do Google para TOTP. Há uma cota gratuita, mas confira os preços atuais.
2. **Habilitar o TOTP:**

   ```bash
   cd scripts/autenticador-2fa
   npm install
   export GOOGLE_APPLICATION_CREDENTIALS=/caminho/fora/do/repositorio/chave.json
   export FIREBASE_PROJECT_ID=cojuris        # ou o projeto de homologação
   npm run ativar
   npm run status
   ```

   Alternativa sem Node (Cloud Shell):

   ```bash
   curl -X PATCH "https://identitytoolkit.googleapis.com/admin/v2/projects/cojuris/config?updateMask=mfa" \
     -H "Authorization: Bearer $(gcloud auth print-access-token)" \
     -H "Content-Type: application/json" \
     -H "X-Goog-User-Project: cojuris" \
     -d '{"mfa":{"providerConfigs":[{"state":"ENABLED","totpProviderConfig":{"adjacentIntervals":2}}]}}'
   ```

   `adjacentIntervals: 2` aceita códigos de até cerca de 60 s antes ou depois,
   para cobrir pequenas diferenças de relógio.

## 4. Segurança das operações administrativas

Hoje o 2FA é **opcional também para administradores**. As regras do Firestore
**não foram alteradas** neste PR, para preservar o funcionamento atual.

**Proposta, para um PR separado** depois que todos os administradores ativarem
o autenticador: exigir o segundo fator no servidor. Em `firestore.rules`, dentro
de `administrador()`:

```
function administrador() {
  return autenticado()
    && request.auth.token.firebase.sign_in_second_factor == 'totp'   // ← novo
    && exists(/databases/$(database)/documents/administradores/$(request.auth.uid))
    && get(/databases/$(database)/documents/administradores/$(request.auth.uid)).data.ativo == true;
}
```

Cuidados antes de publicar a regra:

- Verifique que **todos** os documentos `administradores/{uid}` com `ativo == true`
  pertencem a contas com TOTP ativo. Quem entrar só com a senha perde as permissões
  administrativas. O cadastro de cooperado não é afetado.
- Teste a regra antes no Emulator ou em homologação. O teste precisa cobrir as
  operações de aprovação, verificação, suspensão e exclusão, os comunicados, a moderação
  e a administração de parceiros.
- Faça a publicação junto com um aviso aos administradores.

Observação: a página `admin.html` também pode exibir um alerta para administradores
sem 2FA. Isso fica de fora deste PR, por ser só visual e não uma barreira de segurança.

## 5. Segredos e credenciais

- **Nenhuma chave privada, segredo TOTP ou credencial** está no repositório. A varredura
  usada neste PR procurou chaves PEM, `private_key`, `client_email`,
  `service_account`, URIs `otpauth` com segredo, AWS e Stripe.
- O segredo TOTP existe apenas no Firebase e no app do usuário. No navegador,
  ele fica em memória só durante a ativação.
- A chave da conta de serviço usada pelos scripts deve ficar **fora** do repositório.
  O `.gitignore` da raiz e o de `scripts/autenticador-2fa/` bloqueiam os nomes comuns.
  O arquivo antigo `gitignore`, sem o ponto, não tinha efeito no Git.
- `apiKey` em `portal/js/firebase-config.js` **não é segredo**: é o identificador
  público do app web do Firebase. Mesmo assim, recomenda-se restringi-la por
  *HTTP referrer* no Google Cloud Console (APIs e serviços → Credenciais).
- A biblioteca do QR code vem de versão fixa no jsDelivr, com integridade SRI. Detalhes na seção 5.1.

### 5.1 Biblioteca do QR code e SRI

- Origem: `https://cdn.jsdelivr.net/npm/qrcode-generator@1.4.4/qrcode.js`, com
  `integrity="sha384-8FWZA6BGMXhsfO+BLtrJK0We6gg5o1JyO8xQm6peWDEUs17ACA5ziE/NIAkl9z2k"`,
  `crossorigin="anonymous"` e `referrerpolicy="no-referrer"`.
- Validação feita: o pacote baixado do registro npm confere com o `dist.integrity`
  publicado (`sha512-HM7yY8O2…guuw==`), e o `sha384` do `qrcode.js` desse pacote
  é exatamente o hash usado no código. O jsDelivr serve os arquivos do pacote npm
  sem modificação.
- **Pendente na homologação** (o CDN não estava acessível no ambiente de
  desenvolvimento): confirmar o hash direto no CDN.

  ```bash
  curl -s https://cdn.jsdelivr.net/npm/qrcode-generator@1.4.4/qrcode.js \
    | openssl dgst -sha384 -binary | openssl base64 -A
  # esperado: 8FWZA6BGMXhsfO+BLtrJK0We6gg5o1JyO8xQm6peWDEUs17ACA5ziE/NIAkl9z2k
  ```

- A biblioteca só é carregada ao ativar, nunca no login. Ela recebe a URL
  `otpauth://` apenas na memória da página e gera a imagem localmente (data URL),
  sem enviar o segredo a nenhum servidor.
- **Se o CDN falhar, demorar mais de 8 s ou entregar um arquivo diferente** (SRI
  divergente), o navegador não executa o script. A página esconde o QR, mostra o
  aviso e **abre automaticamente a configuração manual**. A ativação continua
  possível pela chave ou pelo link `otpauth://`.

## 6. Recuperação de acesso (perda ou troca do celular)

O Firebase **não oferece códigos de backup** para TOTP. A recuperação é feita pela
administração.

**Antes de perder o celular (orientação aos usuários):** ao ativar, guarde a chave
de configuração em local seguro (gerenciador de senhas). Ou use a exportação de
contas do Google Authenticator ao trocar de aparelho.

**Procedimento quando o titular perdeu o acesso:**

1. **Pedido:** o titular solicita pelo canal oficial da COJURIS, a partir do
   e-mail cadastrado.
2. **Confirmação de identidade,** por pelo menos dois destes meios:
   - resposta enviada do e-mail cadastrado;
   - dados do cadastro (nome completo, OAB, data aproximada do cadastro);
   - videochamada ou contato telefônico já registrado.

   **Nunca** remova o fator só com base em mensagem de terceiros ou de outro e-mail.
3. **Remoção do fator** por um responsável com acesso ao projeto:

   ```bash
   cd scripts/autenticador-2fa
   export GOOGLE_APPLICATION_CREDENTIALS=/caminho/fora/do/repositorio/chave.json
   npm run remover -- titular@gmail.com              # simulação: mostra os fatores
   npm run remover -- titular@gmail.com --confirmar  # remove e revoga refresh tokens
   ```

   **Efeito sobre sessões abertas:** o script chama `revokeRefreshTokens()`. Isso
   impede que **qualquer** dispositivo renove a sessão. Mas os **ID tokens já
   emitidos não são invalidados de imediato**: continuam aceitos até expirar
   (até 1 hora), inclusive pelas regras do Firestore, que não verificam
   revogação. Na prática, um aparelho perdido com a sessão aberta pode
   continuar acessando por até uma hora.

   Se houver suspeita de uso indevido da conta, trate como incidente:
   - **troque a senha** da conta (Console ou `updateUser`) e revogue de novo;
   - para bloqueio imediato, **desabilite a conta** temporariamente
     (`updateUser(uid, { disabled: true })`) ou suspenda o cadastro no Firestore;
   - reabilite depois de 1 hora ou após a troca de senha.

   Verificação imediata de revogação só existe em backend próprio, com
   `verifyIdToken(token, true)` ou `verifySessionCookie(cookie, true)` no Admin SDK.
   O portal hoje não tem backend; isso fica como possível evolução.

   Também é possível pelo Console do Firebase (*Authentication → Users →* conta
   → remover autenticação multifator).
4. **Registro:** anote a data, quem pediu, como a identidade foi confirmada e
   quem executou.
5. **Reativação:** o titular entra só com a senha e ativa novamente em *Segurança
   da conta*. O segredo antigo deixa de valer.

**Administradores:** mantenha pelo menos **dois** administradores com acesso ao
Console do Firebase. Assim, um pode recuperar o outro.

## 7. Testes

### 7.1 Teste de interface automatizado (sem rede)

`tests/e2e-2fa/testar.py` abre as páginas reais num navegador, com o Firebase
simulado (`tests/e2e-2fa/mocks/`) e a biblioteca do QR servida localmente. O hash
SRI continua sendo exigido pelo navegador.

| Grupo | Cenários |
| --- | --- |
| A — contas **sem** 2FA | Cooperado, Parceiros e credenciamento: senha errada mantém a mensagem original; senha certa entra direto, sem etapa ou janela de código |
| B — contas **com** 2FA | Os três logins: código errado, cancelar e código certo |
| C — ativação e QR | QR com SRI válido; SRI divergente e CDN bloqueado → QR oculto, configuração manual aberta e ativação concluída |
| D — desativação | Código errado não desativa; sessão mantida; sessão encerrada pelo Firebase (`auth/user-token-expired`) → aviso e novo login |

```bash
pip install playwright && python -m playwright install chromium
npm pack qrcode-generator@1.4.4 && tar xzf qrcode-generator-1.4.4.tgz
python tests/e2e-2fa/testar.py package/qrcode.js
```

### 7.2 Integração com Firebase real (homologação, antes de produção)

Recomenda-se um **projeto Firebase separado** (ex.: `cojuris-homolog`), com as mesmas
regras. Aponte `portal/js/firebase-config.js` para ele **somente na cópia local de
teste**. Isso não deve ser commitado.

| # | Cenário | Resultado esperado |
| --- | --- | --- |
| 1 | Upgrade para Identity Platform + `npm run ativar` + `npm run status` | `multiFactorConfig` com TOTP `ENABLED` |
| 2 | Conta **sem** 2FA entra no Cooperado, Admin, Parceiros e credenciamento | Igual a hoje, nenhuma tela nova |
| 3 | Ativar com e-mail **não verificado** | Mensagem + botão de confirmação; após confirmar, ativa |
| 4 | Ativar com senha errada; com código errado; com código certo | Erro, erro, sucesso; QR lido pelo Google Authenticator real |
| 5 | Sair e entrar no Portal do Cooperado | Pede código; código errado mostra erro; certo leva ao painel |
| 6 | Mesmo usuário no Portal dos Parceiros e no credenciamento | Janela de código; cancelar não entra; certo entra |
| 7 | Administrador com 2FA entra e faz uma aprovação de teste | Fluxo administrativo normal |
| 8 | Esperar mais de 5 min na tela do código | Mensagem de expiração e volta para a senha |
| 9 | Recuperação de senha de conta com 2FA | Redefine a senha e o código continua sendo pedido |
| 10 | Desativar (senha + código) | Status "Desativada", **ou** sessão encerrada com aviso no login (§2.1); próximo login sem código |
| 11 | `npm run remover -- email` (simulação e `--confirmar`) | Fator removido; outro dispositivo logado deixa de renovar a sessão (pode seguir até ~1 h com o ID token atual); login só com senha |
| 14 | Hash SRI direto no CDN (comando da §5.1) | Igual ao hash do código |
| 15 | Bloquear `cdn.jsdelivr.net` no navegador (DevTools → Network request blocking) e ativar | Configuração manual aberta; ativação pela chave funciona |
| 12 | Celular com relógio adiantado ~1 min | Código aceito (`adjacentIntervals: 2`) |
| 13 | Navegadores: Chrome Android, Safari iOS, Chrome/Edge desktop | Layout e campo numérico corretos; link `otpauth://` abre o app no celular |

Só habilite em produção (passo 3 no projeto `cojuris`) depois de todos os
cenários passarem.

## 8. Arquivos

| Arquivo | Função |
| --- | --- |
| `portal/index.html`, `portal/js/cadastro.js`, `portal/css/portal.css` | Etapa do código no login do Cooperado |
| `portal/seguranca.html`, `portal/js/seguranca.js`, `portal/css/seguranca.css` | Ativar e desativar |
| `portal/js/recursos/desafio-totp.js` | Janela de código reutilizável (Parceiros e módulo legado) |
| `parceiros/js/core/auth.js`, `parceiros/js/paginas/cadastro.js` | Suporte ao 2FA nos logins dos Parceiros |
| `portal/painel.html`, `portal/css/painel.css`, `portal/admin.html` | Links para *Segurança da conta* |
| `scripts/autenticador-2fa/` | `ativar.mjs` (habilitar TOTP) e `remover-2fa.mjs` (recuperação) |
| `tests/e2e-2fa/` | Teste de interface com Firebase simulado |
| `.gitignore` | Bloqueia chaves e `.env` |
