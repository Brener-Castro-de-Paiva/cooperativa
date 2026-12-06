// Firebase Auth simulado para testes de interface (sem rede).
// Senha válida: senha123 | código de ativação: 123456 | código de login: 654321
// "?sem-sessao" na URL inicia sem usuário autenticado.
const estado = window.__mock = { enrolled: [], log: [], ouvintes: [] };
const usuario = { uid: "u1", email: "teste@gmail.com" };
let atual = location.search.includes("sem-sessao") ? null : usuario;
const erro = (code) => Object.assign(new Error(code), { code });
const notificar = () => estado.ouvintes.forEach((cb) => cb(atual));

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
      estado.enrolled.push({ factorId: "totp", uid: "f1", displayName: n, enrollmentTime: new Date().toUTCString() });
    },
    unenroll: async () => { estado.enrolled.length = 0; }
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
export async function signInWithEmailAndPassword() { throw erro("auth/multi-factor-auth-required"); }
export async function sendPasswordResetEmail() {}
