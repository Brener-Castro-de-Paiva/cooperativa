# Verificação em duas etapas (Google Authenticator)

O Portal do Cooperado aceita um código de 6 dígitos do **Google Authenticator**
(ou de qualquer app TOTP: Microsoft Authenticator, Authy, 1Password…) como
segundo fator no login.

O recurso usa o **TOTP nativo do Firebase Authentication**. O segredo é gerado
e o código é conferido pelo próprio Firebase, nos servidores do Google: nada é
salvo no Firestore nem no navegador, e o login só termina depois que o código
for validado.

## Como funciona para o usuário

1. **Ativar:** Painel → aba *Perfil* → **Verificação em duas etapas**
   (administradores: botão no topo do painel administrativo).
   Confirma a senha → lê o QR code no Google Authenticator (ou toca no link,
   se estiver no celular, ou digita a chave) → informa o código → pronto.
2. **Entrar:** e-mail e senha → tela *Verificação em duas etapas* → código do app.
3. **Desativar:** mesma página, com senha + código atual.

A verificação é **opcional**: quem não ativar continua entrando só com a senha.

## Ativação no Firebase (uma única vez, pelo responsável pelo projeto)

Sem estes passos o botão de ativação mostra *"ainda não foi habilitada no sistema"*.

1. **Atualize para Identity Platform**
   Console do Firebase → *Authentication* → *Settings* → **Upgrade to Firebase
   Authentication with Identity Platform**. Esse upgrade é requisito do Google
   para usar TOTP. Ele tem uma cota gratuita, mas confira os preços atuais antes.
2. **Habilite o TOTP** com o script do repositório:

   ```bash
   cd scripts/ativar-autenticador
   npm install
   # Chave em: Configurações do projeto → Contas de serviço → Gerar nova chave privada
   export GOOGLE_APPLICATION_CREDENTIALS=/caminho/para/chave.json
   npm run ativar
   npm run status   # confere a configuração
   ```

   Não coloque a chave da conta de serviço no repositório (o `.gitignore` da pasta
   já bloqueia os nomes comuns). Apague-a ou guarde-a em lugar seguro depois.

   Alternativa sem Node (Cloud Shell / gcloud):

   ```bash
   curl -X PATCH "https://identitytoolkit.googleapis.com/admin/v2/projects/cojuris/config?updateMask=mfa" \
     -H "Authorization: Bearer $(gcloud auth print-access-token)" \
     -H "Content-Type: application/json" \
     -H "X-Goog-User-Project: cojuris" \
     -d '{"mfa":{"providerConfigs":[{"state":"ENABLED","totpProviderConfig":{"adjacentIntervals":2}}]}}'
   ```

3. **E-mail confirmado:** o Firebase só deixa ativar o segundo fator em contas
   com e-mail verificado. Se não estiver, a página de segurança mostra o botão
   **Enviar e-mail de confirmação**.

## Arquivos

| Arquivo | Função |
| --- | --- |
| `portal/index.html` | Etapa `#mfa-box` para digitar o código no login |
| `portal/js/cadastro.js` | Trata `auth/multi-factor-auth-required` e conclui o login com `resolveSignIn` |
| `portal/seguranca.html`, `js/seguranca.js`, `css/seguranca.css` | Ativar e desativar o Google Authenticator |
| `scripts/ativar-autenticador/` | Script único que habilita o TOTP no projeto |

## Próximo passo opcional: tornar obrigatório para administradores

Depois que **todos os administradores** tiverem ativado o recurso, o Firestore
pode exigir o segundo fator de verdade, no servidor. Em `firestore.rules`, na
função `administrador()`, acrescente:

```
&& request.auth.token.firebase.sign_in_second_factor == 'totp'
```

Antes de publicar essa regra, confirme que todos os administradores ativaram:
quem entrar só com senha perde as permissões administrativas.

## Recuperação de acesso

Se alguém perder o celular, um responsável pelo projeto remove o fator no
Console do Firebase (*Authentication → Users →* usuário → remover MFA) ou pelo
Admin SDK (`updateUser(uid, { multiFactor: { enrolledFactors: null } })`).
Em seguida o usuário entra só com a senha e pode ativar de novo.
