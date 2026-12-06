// Firebase Auth simulado para testes de interface (sem rede).
//
// Senha válida: senha123 (qualquer outra no login → auth/invalid-credential)
// Código de ativação: 123456 | código de login/reautenticação: 654321
//
// Modos pela URL (?modo1&modo2):
//   sem-sessao       inicia sem usuário autenticado
//   sem-mfa          a conta NÃO tem 2FA: login conclui direto
//   com-2fa          a conta já começa com o TOTP cadastrado
//   unenroll-expira  unenroll() remove o fator e invalida a sessão,
//                    como o SDK real (_logoutIfInvalidated)
const q = location.search;
const estado = window.__mock = { enrolled: [], log: [], ouvintes: [] };
const usuario = {
  uid: "u1",
  email: "teste@gmail.com",
  reload: async () => { if (!atual) throw erro("auth/user-token-expired"); }
};
let atual = q.includes("sem-sessao") ? null : usuario;
const erro = (code) => Object.assign(new Error(code), { code });
const notificar = () => estado.ouvintes.forEach((cb) => cb(atual));
const fatorTotp = () => ({ factorId: "totp", uid: "f1", displayName: "Google Authenticator", enrollmentTime: new Date().toUTCString() });
if (q.includes("com-2fa")) estado.enrolled.push(fatorTotp());

export const getAuth = () => ({ get currentUser() { return atual; } });
export function onAuthStateChanged(auth, cb) { estado.ouvintes.push(cb); setTimeout(() => cb(atual), 10); return () => {}; }
export const EmailAuthProvider = { credential: (e, s) => ({ e, s }) };
export async function reauthenticateWithCredential(u, c) {
  estado.log.push("reauth");
  if (c.s !== "senha123") throw erro("auth/wrong-password");
  if (estado.enrolled.length) throw erro("auth/multi-factor-auth-required");
}
export function multiFactor() {
  return {
    enrolledFactors: estado.enrolled,
    getSession: async () => "sessao",
    enroll: async (a, n) => {
      if (a.code !== "123456") throw erro("auth/invalid-verification-code");
      estado.enrolled.push({ ...fatorTotp(), displayName: n });
    },
    unenroll: async () => {
      estado.enrolled.length = 0;
      estado.log.push("unenroll");
      if (q.includes("unenroll-expira")) { atual = null; notificar(); throw erro("auth/user-token-expired"); }
    }
  };
}
export function getMultiFactorResolver() {
  return {
    hints: [{ factorId: "totp", uid: "f1" }],
    resolveSignIn: async (a) => {
      if (a.code !== "654321") throw erro("auth/invalid-verification-code");
      estado.log.push("resolved"); atual = usuario; notificar(); return { user: usuario };
    }
  };
}
export const TotpMultiFactorGenerator = {
  FACTOR_ID: "totp",
  generateSecret: async () => ({
    secretKey: "JBSWY3DPEHPK3PXPJBSWY3DP",
    generateQrCodeUrl: (a, i) => `otpauth://totp/${i}:${a}?secret=JBSWY3DPEHPK3PXPJBSWY3DP&issuer=${i}`
  }),
  assertionForEnrollment: (s, code) => ({ code }),
  assertionForSignIn: (uid, code) => ({ code })
};
export async function sendEmailVerification() {}
export async function signOut() { atual = null; notificar(); }
export async function createUserWithEmailAndPassword() {}
export async function signInWithEmailAndPassword(auth, email, senha) {
  estado.log.push("signin");
  if (senha !== "senha123") throw erro("auth/invalid-credential");
  if (q.includes("sem-mfa")) { atual = usuario; notificar(); return { user: usuario }; }
  throw erro("auth/multi-factor-auth-required");
}
export async function sendPasswordResetEmail() {}
