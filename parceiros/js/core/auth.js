/*
 * COJURIS — Autenticação compartilhada dos profissionais parceiros.
 *
 * Reutiliza a configuração Firebase do Portal do Cooperado.
 * As permissões de leitura e escrita dependem das regras do Firestore.
 */
import {
    auth,
    db
} from "../../../portal/js/firebase-config.js";

import {
    onAuthStateChanged,
    signInWithEmailAndPassword,
    sendPasswordResetEmail,
    signOut
} from "https://www.gstatic.com/firebasejs/12.4.0/firebase-auth.js";

import {
    doc,
    getDoc
} from "https://www.gstatic.com/firebasejs/12.4.0/firebase-firestore.js";

export { auth, db, onAuthStateChanged };

export function entrar(email, senha) {
    return signInWithEmailAndPassword(auth, email.trim(), senha);
}

export function recuperarSenha(email) {
    return sendPasswordResetEmail(auth, email.trim());
}

export function encerrarSessao() {
    return signOut(auth);
}

export function consultarCredenciamento(uid) {
    if (!uid || auth.currentUser?.uid !== uid) {
        throw new Error("sessao_invalida");
    }

    return getDoc(
        doc(db, "parceiros_credenciamentos", uid)
    );
}

export function mensagemErro(erro) {
    switch (erro?.code) {
        case "auth/invalid-credential":
        case "auth/wrong-password":
        case "auth/user-not-found":
            return "E-mail ou senha incorretos.";

        case "auth/invalid-email":
            return "Informe um e-mail válido.";

        case "auth/too-many-requests":
            return "Muitas tentativas de acesso. Tente novamente mais tarde.";

        case "auth/network-request-failed":
        case "unavailable":
            return "Falha de conexão. Verifique sua internet.";

        case "auth/user-disabled":
            return "Esta conta está desabilitada. Entre em contato com a administração.";

        case "permission-denied":
            return "A consulta foi negada pelas regras de segurança.";

        default:
            return "Não foi possível concluir a operação. Tente novamente.";
    }
}
