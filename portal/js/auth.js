/* COJURIS — AUTENTICAÇÃO */

import { auth } from "./firebase-config.js";
import {
    createUserWithEmailAndPassword,
    signInWithEmailAndPassword,
    signOut
} from "https://www.gstatic.com/firebasejs/12.4.0/firebase-auth.js";
import {
    exigeSegundoFator,
    resolverDesafioTotp
} from "./recursos/desafio-totp.js";

// Criar conta
export async function criarConta(email, senha) {
    return await createUserWithEmailAndPassword(auth, email, senha);
}

// Entrar no portal (pede o código TOTP se a conta tiver 2FA)
export async function entrar(email, senha) {
    try {
        return await signInWithEmailAndPassword(auth, email, senha);
    } catch (erro) {
        if (!exigeSegundoFator(erro)) throw erro;
        return resolverDesafioTotp(auth, erro);
    }
}

// Encerrar sessão
export async function sair() {
    await signOut(auth);
}