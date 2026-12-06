/* ============================================================
   COJURIS — DESAFIO TOTP COMPARTILHADO (GOOGLE AUTHENTICATOR)

   Usado pelos fluxos que fazem login com e-mail e senha fora
   da página principal do Portal (ex.: Portal dos Parceiros).

   Quando o Firebase responde "auth/multi-factor-auth-required",
   abre uma janela pedindo o código de 6 dígitos e conclui o
   login com resolveSignIn(). A validação é feita pelo Firebase.

   Uso:
       try {
           await signInWithEmailAndPassword(auth, email, senha);
       } catch (erro) {
           if (!exigeSegundoFator(erro)) throw erro;
           await resolverDesafioTotp(auth, erro);
       }

   Rejeita com { code: "cojuris/mfa-cancelado" } se o usuário
   fechar a janela, e propaga erros não recuperáveis.
   ============================================================ */

import {
    getMultiFactorResolver,
    TotpMultiFactorGenerator
} from "https://www.gstatic.com/firebasejs/12.4.0/firebase-auth.js";


export const MFA_CANCELADO = "cojuris/mfa-cancelado";
export const MFA_NAO_SUPORTADO = "cojuris/mfa-nao-suportado";

// Erros em que vale pedir o código de novo na mesma janela
const ERROS_REPETIVEIS = [
    "auth/invalid-verification-code",
    "auth/missing-code"
];


export function exigeSegundoFator(erro) {

    return erro?.code === "auth/multi-factor-auth-required";
}


function erroComCodigo(code) {

    const erro = new Error(code);

    erro.code = code;

    return erro;
}


export function mensagemErroMfa(erro) {

    switch (erro?.code) {

        case MFA_CANCELADO:
            return "Login cancelado. O código do Google Authenticator é obrigatório para esta conta.";

        case MFA_NAO_SUPORTADO:
            return "Esta conta exige um segundo fator não suportado aqui. Fale com a administração.";

        case "auth/invalid-verification-code":
            return "Código inválido ou expirado.";

        case "auth/code-expired":
        case "auth/missing-multi-factor-session":
        case "auth/invalid-multi-factor-session":
        case "auth/totp-challenge-timeout":
            return "O tempo para informar o código expirou. Entre novamente.";

        case "auth/too-many-requests":
            return "Muitas tentativas. Aguarde alguns minutos.";

        default:
            return null;
    }
}


// ------------------------------------------------------------
// Janela (dialog nativo, estilos próprios para não depender
// do CSS de cada página)
// ------------------------------------------------------------

function criarJanela() {

    const dialogo = document.createElement("dialog");

    dialogo.setAttribute("aria-labelledby", "cojuris-totp-titulo");

    Object.assign(dialogo.style, {
        width: "min(92vw, 380px)",
        padding: "24px",
        border: "0",
        borderRadius: "18px",
        boxShadow: "0 24px 70px rgba(6,32,45,.25)",
        fontFamily: "Arial, Helvetica, sans-serif",
        color: "#1c3948"
    });

    const titulo = document.createElement("h2");
    titulo.id = "cojuris-totp-titulo";
    titulo.textContent = "Verificação em duas etapas";
    Object.assign(titulo.style, { margin: "0 0 8px", fontSize: "1.2rem" });

    const texto = document.createElement("p");
    texto.textContent =
        "Digite o código de 6 dígitos do Google Authenticator (COJURIS).";
    Object.assign(texto.style, { margin: "0 0 16px", color: "#557080", lineHeight: "1.5" });

    const form = document.createElement("form");
    form.method = "dialog";
    form.noValidate = true;

    const rotulo = document.createElement("label");
    rotulo.textContent = "Código de verificação";
    rotulo.htmlFor = "cojuris-totp-codigo";
    Object.assign(rotulo.style, { display: "block", fontWeight: "700", marginBottom: "6px" });

    const campo = document.createElement("input");
    Object.assign(campo, {
        id: "cojuris-totp-codigo",
        type: "text",
        inputMode: "numeric",
        autocomplete: "one-time-code",
        maxLength: 6,
        placeholder: "000000",
        required: true
    });
    campo.setAttribute("pattern", "[0-9]{6}");
    Object.assign(campo.style, {
        width: "100%",
        boxSizing: "border-box",
        padding: "12px",
        border: "1px solid #dce8eb",
        borderRadius: "10px",
        fontSize: "1.5rem",
        letterSpacing: ".4em",
        textAlign: "center"
    });

    const aviso = document.createElement("p");
    aviso.setAttribute("role", "alert");
    Object.assign(aviso.style, { minHeight: "1.2em", margin: "10px 0", color: "#923f4b", fontSize: ".88rem" });

    const confirmar = document.createElement("button");
    confirmar.type = "submit";
    confirmar.textContent = "Verificar";
    Object.assign(confirmar.style, {
        width: "100%",
        minHeight: "48px",
        border: "0",
        borderRadius: "11px",
        background: "#139d9d",
        color: "#fff",
        fontWeight: "700",
        cursor: "pointer"
    });

    const cancelar = document.createElement("button");
    cancelar.type = "button";
    cancelar.textContent = "Cancelar";
    Object.assign(cancelar.style, {
        width: "100%",
        minHeight: "44px",
        marginTop: "8px",
        border: "0",
        background: "transparent",
        color: "#718793",
        fontWeight: "700",
        cursor: "pointer"
    });

    form.append(rotulo, campo, aviso, confirmar, cancelar);

    dialogo.append(titulo, texto, form);

    document.body.appendChild(dialogo);

    campo.addEventListener("input", () => {
        campo.value = campo.value.replace(/\D/g, "").slice(0, 6);
    });

    return { dialogo, form, campo, aviso, confirmar, cancelar };
}


export function resolverDesafioTotp(auth, erroMfa) {

    const resolver = getMultiFactorResolver(auth, erroMfa);

    const dica = resolver.hints.find(
        (item) => item.factorId === TotpMultiFactorGenerator.FACTOR_ID
    );

    if (!dica) {
        return Promise.reject(erroComCodigo(MFA_NAO_SUPORTADO));
    }

    const ui = criarJanela();

    return new Promise((resolve, reject) => {

        let concluido = false;

        function encerrar() {
            concluido = true;
            ui.dialogo.close();
            ui.dialogo.remove();
        }

        function cancelarLogin() {
            if (concluido) return;
            encerrar();
            reject(erroComCodigo(MFA_CANCELADO));
        }

        ui.cancelar.addEventListener("click", cancelarLogin);

        // Esc fecha o dialog: tratar como cancelamento
        ui.dialogo.addEventListener("cancel", (evento) => {
            evento.preventDefault();
            cancelarLogin();
        });

        ui.form.addEventListener("submit", async (evento) => {

            evento.preventDefault();

            const codigo = ui.campo.value.trim();

            if (!/^\d{6}$/.test(codigo)) {
                ui.aviso.textContent = "Digite os 6 números do aplicativo.";
                ui.campo.focus();
                return;
            }

            if (ui.confirmar.disabled) return;

            ui.confirmar.disabled = true;
            ui.confirmar.textContent = "Verificando...";
            ui.aviso.textContent = "";

            try {

                const credencial = await resolver.resolveSignIn(
                    TotpMultiFactorGenerator.assertionForSignIn(dica.uid, codigo)
                );

                encerrar();

                resolve(credencial);

            } catch (erro) {

                console.error("COJURIS — Código TOTP:", erro.code || erro.message);

                if (ERROS_REPETIVEIS.includes(erro.code)) {

                    ui.aviso.textContent =
                        "Código inválido. Confira o aplicativo e tente de novo.";

                    ui.campo.select();

                    return;
                }

                encerrar();

                reject(erro);

            } finally {

                ui.confirmar.disabled = false;
                ui.confirmar.textContent = "Verificar";
            }
        });

        ui.dialogo.showModal();

        ui.campo.focus();
    });
}
