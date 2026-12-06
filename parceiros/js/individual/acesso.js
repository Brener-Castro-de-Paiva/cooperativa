
/*
 * COJURIS — Acesso individual dos parceiros
 *
 * Arquivo: parceiros/js/individual/acesso.js
 */

import {
    auth,
    onAuthStateChanged,
    entrar,
    recuperarSenha,
    mensagemErro
} from "../core/auth.js";

const el = id => document.getElementById(id);

const formulario = el("form-login-parceiro");
const mensagem = el("acesso-mensagem");

const email = el("login-email-parceiro");
const senha = el("login-senha-parceiro");

const botaoEntrar = el("botao-entrar-parceiro");
const botaoRecuperar = el("botao-recuperar-senha");

let ocupado = false;
let redirecionando = false;
let sessaoVerificada = false;

function informar(texto, erro = false) {
    mensagem.textContent = texto;
    mensagem.classList.toggle(
        "erro",
        erro
    );
}

function definirOcupado(valor) {
    ocupado = valor;

    botaoEntrar.disabled = valor;
    botaoRecuperar.disabled = valor;
    email.disabled = valor;
    senha.disabled = valor;
}

function abrirPainel() {
    if (redirecionando) return;

    redirecionando = true;

    window.location.replace("./painel.html");
}

// ============================================================
// VERIFICAR SESSÃO EXISTENTE
// ============================================================

onAuthStateChanged(
    auth,
    usuario => {

        sessaoVerificada = true;

        if (usuario) {
            informar("Conta autenticada. Abrindo painel...");
            abrirPainel();
            return;
        }

        redirecionando = false;

        formulario.hidden = false;

        informar(
            "Informe seu e-mail e senha para continuar."
        );
    },

    erro => {
        sessaoVerificada = true;

        console.error(
            "Erro de autenticação:",
            erro.code || erro.message
        );

        formulario.hidden = false;

        informar(
            "Não foi possível verificar a sessão.",
            true
        );
    }
);

// ============================================================
// LOGIN
// ============================================================

formulario.addEventListener(
    "submit",
    async evento => {

        evento.preventDefault();

        if (
            ocupado ||
            redirecionando ||
            !sessaoVerificada ||
            !formulario.reportValidity()
        ) {
            return;
        }

        definirOcupado(true);

        informar("Autenticando sua conta...");

        try {
            await entrar(
                email.value,
                senha.value
            );

            abrirPainel();

        } catch (erro) {

            console.error(
                "Falha no login:",
                erro.code || erro.message
            );

            informar(
                mensagemErro(erro),
                true
            );

        } finally {
            definirOcupado(false);
        }
    }
);

// ============================================================
// RECUPERAÇÃO DE SENHA
// ============================================================

botaoRecuperar.addEventListener(
    "click",
    async () => {

        if (
            ocupado ||
            redirecionando ||
            !sessaoVerificada
        ) return;

        const endereco = email.value.trim();

        if (!endereco || !email.checkValidity()) {
            informar(
                "Informe um e-mail válido para recuperar a senha.",
                true
            );

            email.focus();
            return;
        }

        definirOcupado(true);

        informar(
            "Solicitando recuperação de senha..."
        );

        try {
            await recuperarSenha(endereco);

            informar(
                "Se existir uma conta vinculada a esse e-mail, " +
                "você receberá as instruções de recuperação."
            );

        } catch (erro) {
            console.error(
                "Recuperação de senha:",
                erro.code || erro.message
            );

            informar(
                mensagemErro(erro),
                true
            );

        } finally {
            definirOcupado(false);
        }
    }
);
