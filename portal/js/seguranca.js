/* ============================================================
   COJURIS — SEGURANÇA DA CONTA
   Verificação em duas etapas com Google Authenticator (TOTP)

   Usa o TOTP nativo do Firebase Authentication
   (Identity Platform). O segredo é gerado e validado pelo
   Firebase: nada fica salvo no Firestore nem no navegador.

   Fluxos:
   1. Ativar: senha → QR code/chave → código → enroll()
   2. Desativar: senha + código → unenroll()
   ============================================================ */


// ============================================================
// 01 — IMPORTAÇÕES
// ============================================================

import { auth, db } from "./firebase-config.js";

import {
    onAuthStateChanged,
    EmailAuthProvider,
    reauthenticateWithCredential,
    multiFactor,
    getMultiFactorResolver,
    TotpMultiFactorGenerator,
    sendEmailVerification,
    signOut
} from "https://www.gstatic.com/firebasejs/12.4.0/firebase-auth.js";

import {
    doc,
    getDoc
} from "https://www.gstatic.com/firebasejs/12.4.0/firebase-firestore.js";


// ============================================================
// 02 — CONFIGURAÇÃO
// ============================================================

// Nome exibido no Google Authenticator
const EMISSOR = "COJURIS";

// Nome do fator na conta do usuário
const NOME_FATOR = "Google Authenticator";

// Biblioteca do QR code (versão fixa + integridade SRI).
// O hash corresponde ao qrcode.js do pacote npm qrcode-generator@1.4.4
// (conferido contra o dist.integrity do registro npm). Se o CDN falhar,
// demorar ou entregar arquivo diferente, a configuração manual continua
// disponível (chave + link otpauth://).
const QR_TEMPO_LIMITE_MS = 8000;

// Página de login e aviso exibido após o Firebase encerrar a sessão
const LOGIN_APOS_DESATIVAR = "index.html?aviso=2fa-desativado";

const QR_SCRIPT = {
    src: "https://cdn.jsdelivr.net/npm/qrcode-generator@1.4.4/qrcode.js",
    integrity:
        "sha384-8FWZA6BGMXhsfO+BLtrJK0We6gg5o1JyO8xQm6peWDEUs17ACA5ziE/NIAkl9z2k"
};


// ============================================================
// 03 — ELEMENTOS
// ============================================================

const $ = (id) => document.getElementById(id);

const carregando = $("seguranca-carregando");
const cartao = $("cartao-2fa");
const campoEmail = $("seguranca-email");
const linkVoltar = $("seguranca-voltar");
const selo = $("status-2fa");

const etapaInativa = $("etapa-inativa");
const etapaAtiva = $("etapa-ativa");
const dataAtivacao = $("data-2fa");

const formSenha = $("form-confirmar-senha");
const formCadastro = $("form-cadastrar-totp");
const formDesativar = $("form-desativar");

const imgQr = $("qr-totp");
const qrIndisponivel = $("qr-indisponivel");
const linkApp = $("link-app-totp");
const chave = $("chave-totp");
const detalhesChave = document.querySelector(".seguranca-chave");

const mensagem = $("mensagem-2fa");
const botaoReenviar = $("btn-reenviar-verificacao");

const todasEtapas = [
    etapaInativa,
    etapaAtiva,
    formSenha,
    formCadastro,
    formDesativar
];


// Segredo TOTP pendente (somente em memória)

let segredoPendente = null;
let usuarioAtual = null;

// Verdadeiro enquanto a desativação estiver em andamento ou concluída:
// o Firebase pode encerrar a sessão logo após unenroll().
let desativacaoEmCurso = false;


// ============================================================
// 04 — AUXILIARES
// ============================================================

function mostrarMensagem(texto, tipo = "erro") {

    mensagem.textContent = texto;

    mensagem.className = `mensagem ${tipo}`;
}


function limparMensagem() {

    mensagem.textContent = "";

    mensagem.className = "mensagem hidden";

    botaoReenviar.hidden = true;
}


function mostrarEtapa(etapa) {

    todasEtapas.forEach((item) => {
        item.hidden = item !== etapa;
    });

    etapa?.querySelector("input")?.focus();
}


function fatorTotp(usuario) {

    return multiFactor(usuario).enrolledFactors.find(
        (fator) =>
            fator.factorId === TotpMultiFactorGenerator.FACTOR_ID
    );
}


function apenasDigitos(campo) {

    campo.addEventListener("input", () => {
        campo.value = campo.value.replace(/\D/g, "").slice(0, 6);
    });
}


function codigoValido(codigo) {

    return /^\d{6}$/.test(codigo);
}


// Agrupa a chave em blocos de 4 para facilitar a digitação

function formatarChave(texto) {

    return texto.replace(/(.{4})/g, "$1 ").trim();
}


async function travarBotao(form, textoTemporario, acao) {

    const botao = form.querySelector('button[type="submit"]');

    if (botao.disabled) return;

    const original = botao.textContent;

    botao.disabled = true;

    botao.textContent = textoTemporario;

    try {
        await acao();
    } finally {
        botao.disabled = false;
        botao.textContent = original;
    }
}


// Carrega a biblioteca do QR code somente quando necessário

let promessaQr = null;

function carregarBibliotecaQr() {

    if (window.qrcode) return Promise.resolve(window.qrcode);

    if (promessaQr) return promessaQr;

    promessaQr = new Promise((resolve, reject) => {

        const script = document.createElement("script");

        const falhar = (motivo) => {
            clearTimeout(limite);
            promessaQr = null;
            script.remove();
            reject(new Error(motivo));
        };

        // CDN lento ou bloqueado: não deixar a tela esperando
        const limite = setTimeout(
            () => falhar("QR: tempo limite excedido"),
            QR_TEMPO_LIMITE_MS
        );

        script.src = QR_SCRIPT.src;
        script.integrity = QR_SCRIPT.integrity;
        script.crossOrigin = "anonymous";
        script.referrerPolicy = "no-referrer";

        script.onload = () => {
            clearTimeout(limite);
            if (typeof window.qrcode === "function") {
                resolve(window.qrcode);
            } else {
                falhar("QR: biblioteca carregada sem a função esperada");
            }
        };

        // Também dispara quando o hash SRI não confere
        script.onerror = () => falhar("QR: falha no carregamento ou SRI inválido");

        document.head.appendChild(script);
    });

    return promessaQr;
}


async function desenharQr(url) {

    imgQr.hidden = true;

    qrIndisponivel.hidden = true;

    detalhesChave.open = false;

    try {

        const qrcode = await carregarBibliotecaQr();

        const qr = qrcode(0, "M");

        qr.addData(url);

        qr.make();

        imgQr.src = qr.createDataURL(6, 2);

        imgQr.hidden = false;

    } catch (erro) {

        console.warn("COJURIS — QR code:", erro.message);

        qrIndisponivel.hidden = false;

        // Alternativa manual já aberta
        detalhesChave.open = true;
    }
}


// Mensagens de erro do Firebase em português

function traduzirErro(erro) {

    switch (erro.code) {

        case "auth/wrong-password":
        case "auth/invalid-credential":
        case "auth/invalid-login-credentials":
            return "Senha incorreta.";

        case "auth/invalid-verification-code":
            return "Código inválido. Confira o Google Authenticator " +
                   "(o código muda a cada 30 segundos) e tente de novo.";

        case "auth/too-many-requests":
            return "Muitas tentativas. Aguarde alguns minutos.";

        case "auth/requires-recent-login":
            return "Por segurança, confirme sua senha novamente.";

        case "auth/unverified-email":
            return "Antes de ativar, confirme seu e-mail. Enviaremos " +
                   "um link de confirmação para sua caixa de entrada.";

        case "auth/operation-not-allowed":
        case "auth/admin-restricted-operation":
            return "A verificação em duas etapas ainda não foi " +
                   "habilitada no sistema. Avise a administração.";

        case "auth/maximum-second-factor-count-exceeded":
            return "Sua conta já atingiu o limite de fatores.";

        case "auth/network-request-failed":
            return "Sem conexão. Verifique sua internet.";

        default:
            return "Não foi possível concluir. Tente novamente.";
    }
}


// ============================================================
// 05 — ESTADO DO CARTÃO
// ============================================================

function atualizarEstado() {

    segredoPendente = null;

    formSenha.reset();
    formCadastro.reset();
    formDesativar.reset();

    const fator = fatorTotp(usuarioAtual);

    if (fator) {

        selo.textContent = "Ativada";

        selo.classList.add("ativo");

        const data = fator.enrollmentTime
            ? new Date(fator.enrollmentTime)
            : null;

        dataAtivacao.textContent = data && !isNaN(data)
            ? data.toLocaleDateString("pt-BR")
            : "—";

        mostrarEtapa(etapaAtiva);

    } else {

        selo.textContent = "Desativada";

        selo.classList.remove("ativo");

        mostrarEtapa(etapaInativa);
    }
}


// ============================================================
// 06 — ATIVAR (PASSO 1: SENHA → GERAR SEGREDO)
// ============================================================

$("btn-ativar-2fa").addEventListener("click", () => {

    limparMensagem();

    mostrarEtapa(formSenha);
});


formSenha.addEventListener("submit", (evento) => {

    evento.preventDefault();

    limparMensagem();

    const senha = $("confirmar-senha").value;

    if (!senha) {
        mostrarMensagem("Informe sua senha atual.");
        return;
    }

    travarBotao(formSenha, "Gerando código...", async () => {

        try {

            // O Firebase exige login recente para cadastrar fator

            await reauthenticateWithCredential(
                usuarioAtual,
                EmailAuthProvider.credential(usuarioAtual.email, senha)
            );

            const sessao = await multiFactor(usuarioAtual).getSession();

            segredoPendente =
                await TotpMultiFactorGenerator.generateSecret(sessao);

            const url = segredoPendente.generateQrCodeUrl(
                usuarioAtual.email,
                EMISSOR
            );

            chave.textContent = formatarChave(segredoPendente.secretKey);

            linkApp.href = url;

            mostrarEtapa(formCadastro);

            await desenharQr(url);

        } catch (erro) {

            console.error("COJURIS — Ativar 2FA:", erro.code || erro.message);

            mostrarMensagem(traduzirErro(erro));

            if (erro.code === "auth/unverified-email") {
                botaoReenviar.hidden = false;
            }
        }
    });
});


// ============================================================
// 07 — ATIVAR (PASSO 2/3: CONFIRMAR CÓDIGO)
// ============================================================

formCadastro.addEventListener("submit", (evento) => {

    evento.preventDefault();

    limparMensagem();

    const campo = $("codigo-cadastro");

    const codigo = campo.value.trim();

    if (!segredoPendente) {
        atualizarEstado();
        mostrarMensagem("A configuração expirou. Comece novamente.");
        return;
    }

    if (!codigoValido(codigo)) {
        mostrarMensagem("Digite os 6 números exibidos no aplicativo.");
        campo.focus();
        return;
    }

    travarBotao(formCadastro, "Ativando...", async () => {

        try {

            const asseguracao =
                TotpMultiFactorGenerator.assertionForEnrollment(
                    segredoPendente,
                    codigo
                );

            await multiFactor(usuarioAtual).enroll(
                asseguracao,
                NOME_FATOR
            );

            atualizarEstado();

            mostrarMensagem(
                "Pronto! A partir do próximo acesso, o portal vai " +
                "pedir o código do Google Authenticator.",
                "sucesso"
            );

        } catch (erro) {

            console.error("COJURIS — Confirmar 2FA:", erro.code || erro.message);

            mostrarMensagem(traduzirErro(erro));

            campo.select();
        }
    });
});


$("btn-copiar-chave").addEventListener("click", async () => {

    if (!segredoPendente) return;

    try {
        await navigator.clipboard.writeText(segredoPendente.secretKey);
        mostrarMensagem("Chave copiada.", "sucesso");
    } catch {
        mostrarMensagem("Não foi possível copiar. Selecione a chave manualmente.");
    }
});


// ============================================================
// 08 — DESATIVAR
// ============================================================

$("btn-desativar-2fa").addEventListener("click", () => {

    limparMensagem();

    mostrarEtapa(formDesativar);
});


formDesativar.addEventListener("submit", (evento) => {

    evento.preventDefault();

    limparMensagem();

    const senha = $("desativar-senha").value;

    const codigo = $("desativar-codigo").value.trim();

    if (!senha || !codigoValido(codigo)) {
        mostrarMensagem("Informe sua senha e o código de 6 dígitos.");
        return;
    }

    travarBotao(formDesativar, "Desativando...", async () => {

        // 8.1 — Reautenticar com senha + código

        try {

            await reauthenticateWithCredential(
                usuarioAtual,
                EmailAuthProvider.credential(usuarioAtual.email, senha)
            );

        } catch (erro) {

            if (erro.code !== "auth/multi-factor-auth-required") {
                console.error("COJURIS — Reautenticar:", erro.code || erro.message);
                mostrarMensagem(traduzirErro(erro));
                return;
            }

            try {

                const resolver = getMultiFactorResolver(auth, erro);

                const dica = resolver.hints.find(
                    (item) =>
                        item.factorId === TotpMultiFactorGenerator.FACTOR_ID
                );

                await resolver.resolveSignIn(
                    TotpMultiFactorGenerator.assertionForSignIn(
                        dica.uid,
                        codigo
                    )
                );

            } catch (erroCodigo) {

                console.error("COJURIS — Código:", erroCodigo.code || erroCodigo.message);
                mostrarMensagem(traduzirErro(erroCodigo));
                return;
            }
        }

        // 8.2 — Remover o fator

        const fator = fatorTotp(usuarioAtual);

        if (!fator) {
            atualizarEstado();
            return;
        }

        desativacaoEmCurso = true;

        try {

            await multiFactor(usuarioAtual).unenroll(fator);

        } catch (erro) {

            // Ao remover o fator usado no login, o Firebase pode
            // invalidar a sessão: o SDK já encerra o usuário
            // localmente e lança auth/user-token-expired. O fator
            // foi removido no servidor; é preciso entrar de novo.

            if (erro.code === "auth/user-token-expired") {
                exigirNovoLogin();
                return;
            }

            desativacaoEmCurso = false;

            console.error("COJURIS — Desativar 2FA:", erro.code || erro.message);

            mostrarMensagem(traduzirErro(erro));

            return;
        }

        // Sessão ainda válida: confirmar o estado com o servidor

        try {
            await usuarioAtual.reload();
        } catch (erro) {
            if (erro.code === "auth/user-token-expired") {
                exigirNovoLogin();
                return;
            }
        }

        if (!auth.currentUser) {
            exigirNovoLogin();
            return;
        }

        desativacaoEmCurso = false;

        atualizarEstado();

        mostrarMensagem(
            "Verificação em duas etapas desativada. Você já pode " +
            "remover a COJURIS do Google Authenticator.",
            "sucesso"
        );
    });
});


// Encerra a sessão (se ainda houver) e leva ao login com aviso

let redirecionandoLogin = false;

function exigirNovoLogin() {

    if (redirecionandoLogin) return;

    redirecionandoLogin = true;

    todasEtapas.forEach((item) => { item.hidden = true; });

    mostrarMensagem(
        "Verificação em duas etapas desativada. Por segurança, " +
        "o Firebase encerrou sua sessão. Entre novamente.",
        "sucesso"
    );

    signOut(auth)
        .catch(() => {})
        .finally(() => {
            setTimeout(
                () => window.location.replace(LOGIN_APOS_DESATIVAR),
                1500
            );
        });
}


// ============================================================
// 09 — CANCELAR, E-MAIL DE CONFIRMAÇÃO, CAMPOS
// ============================================================

document.querySelectorAll(".seguranca-cancelar").forEach((botao) => {

    botao.addEventListener("click", () => {
        limparMensagem();
        atualizarEstado();
    });
});


botaoReenviar.addEventListener("click", async () => {

    botaoReenviar.disabled = true;

    try {

        auth.languageCode = "pt-BR";

        await sendEmailVerification(usuarioAtual);

        mostrarMensagem(
            "Enviamos um link para " + usuarioAtual.email +
            ". Depois de clicar no link, volte aqui e " +
            "toque em Ativar novamente.",
            "sucesso"
        );

        botaoReenviar.hidden = true;

    } catch (erro) {

        console.error("COJURIS — Verificação de e-mail:", erro.code || erro.message);
        mostrarMensagem(traduzirErro(erro));

    } finally {

        botaoReenviar.disabled = false;
    }
});


["codigo-cadastro", "desativar-codigo"].forEach((id) => apenasDigitos($(id)));


// ============================================================
// 10 — SESSÃO
// ============================================================

onAuthStateChanged(auth, async (usuario) => {

    if (!usuario) {

        // Sessão encerrada pelo Firebase durante a desativação
        if (desativacaoEmCurso) {
            exigirNovoLogin();
            return;
        }

        if (!redirecionandoLogin) window.location.replace("index.html");

        return;
    }

    // Eventos posteriores (ex.: token renovado) não reiniciam a tela
    if (usuarioAtual && usuarioAtual.uid === usuario.uid && !cartao.hidden) {
        usuarioAtual = usuario;
        return;
    }

    usuarioAtual = usuario;

    campoEmail.textContent = usuario.email || "—";

    // Administradores voltam para o painel administrativo

    try {

        const admin = await getDoc(doc(db, "administradores", usuario.uid));

        if (admin.exists() && admin.data().ativo === true) {
            linkVoltar.href = "./admin.html";
        }

    } catch {
        // Sem permissão: mantém o retorno ao painel do cooperado
    }

    carregando.hidden = true;

    cartao.hidden = false;

    atualizarEstado();
});
