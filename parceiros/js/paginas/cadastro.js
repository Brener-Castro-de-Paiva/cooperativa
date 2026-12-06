/*
 * COJURIS — Credenciamento público de parceiros.
 * Cada usuário autenticado pode criar UM pedido com ID igual ao UID.
 * A decisão depende de administrador e das regras do Firestore.
 */
import { auth, db } from "../../../portal/js/firebase-config.js";
import {
    onAuthStateChanged, createUserWithEmailAndPassword,
    signInWithEmailAndPassword, signOut
} from "https://www.gstatic.com/firebasejs/12.4.0/firebase-auth.js";
import {
    doc, getDoc, setDoc, serverTimestamp
} from "https://www.gstatic.com/firebasejs/12.4.0/firebase-firestore.js";
import {
    exigeSegundoFator, resolverDesafioTotp, mensagemErroMfa
} from "../../../portal/js/recursos/desafio-totp.js";

const el = id => document.getElementById(id);
const secoes = ["secao-acesso", "secao-solicitacao", "secao-protocolo"];
let ocupado = false;
let sessaoVersao = 0;
let usuarioAtual = null;

const STATUS = Object.freeze({
    pendente: "Pendente",
    em_analise: "Em análise",
    complementacao: "Complementação solicitada",
    aprovado: "Aprovado",
    indeferido: "Indeferido",
    suspenso: "Suspenso"
});

function mensagem(texto, erro = false) {
    const elemento = el("cadastro-mensagem");
    elemento.textContent = texto;
    elemento.classList.toggle("erro", erro);
}
function mostrar(id) {
    secoes.forEach(secao => {
        el(secao).hidden = secao !== id;
    });
}
function definirOcupado(valor) {
    ocupado = valor;
    ["btn-entrar", "btn-criar-conta", "btn-sair", "btn-enviar",
     "btn-sair-protocolo"].forEach(id => { el(id).disabled = valor; });
}
function explicarErro(erro) {
    const textoMfa = mensagemErroMfa(erro);
    if (textoMfa) return textoMfa;
    if (erro.code === "auth/email-already-in-use")
        return "Este e-mail já tem conta. Use Entrar, com a senha existente.";
    if (erro.code === "auth/invalid-credential")
        return "E-mail ou senha incorretos.";
    if (erro.code === "auth/weak-password")
        return "Utilize uma senha mais forte (mínimo de 6 caracteres).";
    if (erro.code === "auth/invalid-email")
        return "Informe um e-mail válido.";
    if (erro.code === "permission-denied")
        return "O Firebase ainda não autorizou o envio. Confira se as novas regras de credenciamento foram publicadas.";
    if (erro.code === "unavailable")
        return "O Firebase está indisponível. Confira a conexão e tente novamente.";
    return "Não foi possível concluir a operação. Tente novamente.";
}

async function carregarSolicitacao(usuario, versao) {
    if (ocupado) return;
    definirOcupado(true);
    mensagem("Consultando sua solicitação...");
    try {
        const registro = await getDoc(doc(db, "parceiros_credenciamentos", usuario.uid));
        if (sessaoVersao !== versao || auth.currentUser?.uid !== usuario.uid) return;
        if (registro.exists()) {
            const dados = registro.data();
            mostrar("secao-protocolo");
            el("protocolo-status").textContent = STATUS[dados.status] || "Em avaliação";
            el("protocolo-texto").textContent =
                "A solicitação de " + (dados.nome || "profissional parceiro") +
                " foi localizada no Firebase.";
            mensagem("Consulta concluída.");
        } else {
            el("email-conectado").textContent = usuario.email || "Conta autenticada";
            mostrar("secao-solicitacao");
            mensagem("Preencha os dados e envie sua solicitação.");
        }
    } catch (erro) {
        if (sessaoVersao === versao) {
            console.error("Consulta do credenciamento:", erro.code || erro.message);
            mostrar("secao-acesso");
            mensagem(explicarErro(erro), true);
        }
    } finally {
        if (sessaoVersao === versao) definirOcupado(false);
    }
}

onAuthStateChanged(auth, usuario => {
    const versao = ++sessaoVersao;
    usuarioAtual = usuario;
    if (!usuario) {
        mostrar("secao-acesso");
        mensagem("Entre com sua conta ou crie uma conta para solicitar credenciamento.");
        return;
    }
    void carregarSolicitacao(usuario, versao);
}, erro => {
    console.error("Autenticação de parceiros:", erro);
    mostrar("secao-acesso");
    mensagem("Não foi possível verificar sua sessão.", true);
});

el("form-acesso").addEventListener("submit", async evento => {
    evento.preventDefault();
    if (ocupado) return;
    definirOcupado(true);
    mensagem("Entrando...");
    try {
        try {
            await signInWithEmailAndPassword(auth,
                el("acesso-email").value.trim(), el("acesso-senha").value);
        } catch (erroLogin) {
            // Conta com Google Authenticator: pedir o código
            if (!exigeSegundoFator(erroLogin)) throw erroLogin;
            await resolverDesafioTotp(auth, erroLogin);
        }
        mensagem("Conta autenticada.");
    } catch (erro) {
        console.error("Login de parceiro:", erro.code || erro.message);
        mensagem(explicarErro(erro), true);
    } finally {
        definirOcupado(false);
        if (auth.currentUser) void carregarSolicitacao(auth.currentUser, sessaoVersao);
    }
});

el("btn-criar-conta").addEventListener("click", async () => {
    if (ocupado || !el("form-acesso").reportValidity()) return;
    definirOcupado(true);
    mensagem("Criando sua conta...");
    try {
        await createUserWithEmailAndPassword(auth,
            el("acesso-email").value.trim(), el("acesso-senha").value);
        mensagem("Conta criada. Complete o credenciamento profissional.");
    } catch (erro) {
        console.error("Cadastro de conta de parceiro:", erro.code || erro.message);
        mensagem(explicarErro(erro), true);
    } finally {
        definirOcupado(false);
        if (auth.currentUser) void carregarSolicitacao(auth.currentUser, sessaoVersao);
    }
});

el("form-credenciamento").addEventListener("submit", async evento => {
    evento.preventDefault();
    if (ocupado || !el("form-credenciamento").reportValidity()) return;
    const usuario = auth.currentUser;
    if (!usuario?.email) {
        mensagem("Entre com sua conta antes de enviar a solicitação.", true);
        mostrar("secao-acesso");
        return;
    }
    const nome = el("parceiro-nome").value.trim();
    const especialidade = el("parceiro-especialidade").value;
    const cidade = el("parceiro-cidade").value.trim();
    const uf = el("parceiro-uf").value;
    const registro = el("parceiro-registro").value.trim();
    if (!nome || !cidade || !registro || !especialidade || !uf ||
        !el("parceiro-declaracao").checked) {
        mensagem("Preencha todos os campos obrigatórios.", true);
        return;
    }
    definirOcupado(true);
    mensagem("Registrando sua solicitação...");
    try {
        const ref = doc(db, "parceiros_credenciamentos", usuario.uid);
        // A regra exige criação única e bloqueia alterações de status pelo titular.
        const existe = await getDoc(ref);
        if (existe.exists()) {
            mostrar("secao-protocolo");
            el("protocolo-status").textContent = STATUS[existe.data().status] || "Em avaliação";
            el("protocolo-texto").textContent = "Esta conta já possui um pedido de credenciamento.";
            mensagem("Solicitação existente localizada.");
            return;
        }
        await setDoc(ref, {
            nome,
            email: usuario.email,
            especialidade,
            localidade: `${cidade} / ${uf}`,
            registro,
            status: "pendente",
            recebidoEm: serverTimestamp(),
            declaracaoVerdadeira: true
        });
        mostrar("secao-protocolo");
        el("protocolo-status").textContent = "Pendente";
        el("protocolo-texto").textContent =
            "Sua solicitação foi registrada no Firestore e encaminhada à análise administrativa.";
        mensagem("Solicitação enviada com sucesso.");
        el("form-credenciamento").reset();
    } catch (erro) {
        console.error("Envio do credenciamento:", erro.code || erro.message);
        mensagem(explicarErro(erro), true);
    } finally {
        definirOcupado(false);
    }
});

async function sair() {
    if (ocupado) return;
    definirOcupado(true);
    try {
        await signOut(auth);
        el("form-acesso").reset();
        mensagem("Sessão encerrada.");
    } catch (erro) {
        console.error("Sair do credenciamento:", erro.code || erro.message);
        mensagem("Não foi possível encerrar a sessão.", true);
    } finally {
        definirOcupado(false);
    }
}
el("btn-sair").addEventListener("click", sair);
el("btn-sair-protocolo").addEventListener("click", sair);
