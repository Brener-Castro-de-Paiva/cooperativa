/* ============================================================
   COJURIS — RECUPERAÇÃO DE ACESSO (PERDA DO CELULAR)

   Remove o Google Authenticator (TOTP) de UMA conta, depois que
   a identidade do titular foi confirmada pela administração
   (ver docs/autenticacao-dois-fatores.md → Recuperação de acesso).

   Uso (no computador do responsável, nunca no site):
      export GOOGLE_APPLICATION_CREDENTIALS=/caminho/chave.json
      npm run remover -- titular@gmail.com            # mostra e pede confirmação
      npm run remover -- titular@gmail.com --confirmar

   Efeitos:
   - remove todos os segundos fatores da conta;
   - revoga os refresh tokens (revokeRefreshTokens): nenhum dispositivo
     consegue RENOVAR a sessão e precisará entrar de novo;
   - não altera senha, cadastro no Firestore nem permissões.

   Atenção: revokeRefreshTokens() NÃO invalida de imediato os ID tokens
   já emitidos. Um ID token continua aceito até expirar (até 1 hora),
   inclusive pelas regras do Firestore, que não consultam revogação.
   Se houver suspeita de que um terceiro está com a sessão aberta,
   trate como incidente (ver docs/autenticacao-dois-fatores.md §6).
   ============================================================ */

import { initializeApp, applicationDefault } from "firebase-admin/app";
import { getAuth } from "firebase-admin/auth";

const PROJETO = process.env.FIREBASE_PROJECT_ID || "cojuris";

const email = process.argv.slice(2).find((arg) => !arg.startsWith("--"));
const confirmar = process.argv.includes("--confirmar");

if (!email) {
    console.error("Informe o e-mail: npm run remover -- titular@gmail.com [--confirmar]");
    process.exit(1);
}

initializeApp({ credential: applicationDefault(), projectId: PROJETO });

const auth = getAuth();

const usuario = await auth.getUserByEmail(email.trim().toLowerCase());

const fatores = usuario.multiFactor?.enrolledFactors ?? [];

console.log(`Projeto: ${PROJETO}`);
console.log(`Conta:   ${usuario.email} (uid ${usuario.uid})`);
console.log(`Fatores: ${fatores.length
    ? fatores.map((f) => `${f.factorId} "${f.displayName ?? ""}" desde ${f.enrollmentTime}`).join("; ")
    : "nenhum"}`);

if (!fatores.length) {
    console.log("Nada a remover.");
    process.exit(0);
}

if (!confirmar) {
    console.log("\nSimulação: nada foi alterado. Repita com --confirmar para remover.");
    process.exit(0);
}

await auth.updateUser(usuario.uid, { multiFactor: { enrolledFactors: null } });

await auth.revokeRefreshTokens(usuario.uid);

console.log(`\n✔ Segundo fator removido e refresh tokens revogados em ${new Date().toISOString()}.`);
console.log("  ID tokens já emitidos podem continuar válidos por até 1 hora (expiração natural).");
console.log("Registre este atendimento (quem pediu, como a identidade foi confirmada, quem executou).");
