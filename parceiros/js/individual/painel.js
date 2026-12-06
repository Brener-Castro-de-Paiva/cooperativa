
/*
 * COJURIS — Painel Individual de Parceiros
 *
 * Consulta:
 * parceiros_credenciamentos/{uid}
 *
 * Não autoriza modificações cadastrais.
 * Não libera acesso a serviços ainda não implantados.
 */

import {
    auth,
    onAuthStateChanged,
    consultarCredenciamento,
    encerrarSessao,
    mensagemErro
} from "../core/auth.js";

const el = id => document.getElementById(id);

// ============================================================
// 01 — SITUAÇÕES
// ============================================================

const STATUS = Object.freeze({

    pendente: {
        titulo: "Pendente",
        descricao:
            "Seu pedido foi recebido e aguarda análise administrativa."
    },

    em_analise: {
        titulo: "Em análise",
        descricao:
            "A administração está avaliando o seu credenciamento."
    },

    complementacao: {
        titulo: "Complementação solicitada",
        descricao:
            "Seu pedido necessita de informações complementares. " +
            "Aguarde orientações pelos canais oficiais."
    },

    aprovado: {
        titulo: "Aprovado",
        descricao:
            "Seu credenciamento foi aprovado. " +
            "As funcionalidades profissionais serão liberadas " +
            "conforme a implantação dos módulos."
    },

    indeferido: {
        titulo: "Indeferido",
        descricao:
            "O credenciamento não foi aprovado. " +
            "Contate a administração para esclarecimentos."
    },

    suspenso: {
        titulo: "Suspenso",
        descricao:
            "Seu credenciamento encontra-se suspenso. " +
            "As funcionalidades profissionais estão indisponíveis."
    }

});

// ============================================================
// 02 — ESTADO
// ============================================================

let usuarioAtual = null;
let versaoSessao = 0;
let ocupado = false;
let saindo = false;

function informar(texto, erro = false) {
    const elemento = el("painel-mensagem");

    elemento.textContent = texto;
    elemento.classList.toggle("erro", erro);
}

function preencher(id, valor) {
    el(id).textContent = String(valor ?? "—");
}

function formatarData(valor) {
    if (typeof valor?.toDate !== "function") {
        return "—";
    }

    const data = valor.toDate();

    return Number.isNaN(data.getTime())
        ? "—"
        : data.toLocaleString("pt-BR");
}

function sessaoValida(usuario, versao) {
    return (
        !saindo &&
        versaoSessao === versao &&
        auth.currentUser?.uid === usuario.uid
    );
}

function ocultarConteudo() {
    el("painel-conteudo").hidden = true;
    el("painel-sem-cadastro").hidden = true;
}

function atualizarBotoes() {
    el("botao-sair-parceiro").disabled =
        !usuarioAtual || ocupado;

    el("botao-atualizar-painel").disabled =
        !usuarioAtual || ocupado;

    el("botao-trocar-conta").disabled =
        !usuarioAtual || ocupado || saindo;
}

// ============================================================
// 03 — CONSULTAR CREDENCIAMENTO
// ============================================================

async function carregarPainel(usuario, versao) {
    if (ocupado || !usuario) {
        return;
    }

    ocupado = true;

    ocultarConteudo();
    atualizarBotoes();

    informar("Consultando seu credenciamento...");

    try {
        const documento =
            await consultarCredenciamento(usuario.uid);

        if (!sessaoValida(usuario, versao)) {
            return;
        }

        if (!documento.exists()) {
            preencher(
                "painel-conta-atual",
                usuario.email || "conta autenticada"
            );

            el("painel-sem-cadastro").hidden = false;

            informar(
                "Não foi encontrado credenciamento para a conta atual. " +
                "Se você já se cadastrou, escolha Entrar com outra conta."
            );

            return;
        }

        const dados = documento.data();

        const situacao =
            STATUS[dados.status] || {
                titulo: "Situação não identificada",
                descricao:
                    "Contate a administração para verificar seu credenciamento."
            };

        // Informações cadastrais.

        preencher("painel-nome", dados.nome);

        preencher(
            "painel-email",
            dados.email || usuario.email
        );

        preencher(
            "painel-especialidade",
            dados.especialidade
        );

        preencher(
            "painel-localidade",
            dados.localidade
        );

        preencher(
            "painel-registro",
            dados.registro
        );

        preencher(
            "painel-data",
            formatarData(dados.recebidoEm)
        );

        // Status.

        preencher(
            "painel-status",
            situacao.titulo
        );

        preencher(
            "painel-descricao-status",
            situacao.descricao
        );

        const etiqueta = el("painel-status");

        etiqueta.className = "individual-status";

        if (
            Object.prototype.hasOwnProperty.call(
                STATUS,
                dados.status
            )
        ) {
            etiqueta.classList.add(
                `status-${dados.status}`
            );
        }

        // Suspensão.

        const suspenso =
            dados.status === "suspenso";

        el("painel-suspensao").hidden = !suspenso;

        preencher(
            "painel-motivo-suspensao",
            suspenso
                ? dados.suspensaoMotivo || "Não informado"
                : "—"
        );

        preencher(
            "painel-data-suspensao",
            suspenso
                ? formatarData(dados.suspensoEm)
                : "—"
        );

        // Área informativa de recursos futuros.

        el("painel-recursos").hidden =
            dados.status !== "aprovado";

        el("painel-conteudo").hidden = false;

        informar(
            "Informações atualizadas com sucesso."
        );

    } catch (erro) {

        if (sessaoValida(usuario, versao)) {

            console.error(
                "Erro ao carregar painel:",
                erro.code || erro.message
            );

            informar(
                mensagemErro(erro),
                true
            );
        }

    } finally {

        // Uma consulta antiga não deve modificar os
        // controles de uma nova sessão nem o fluxo de saída.
        if (sessaoValida(usuario, versao)) {
            ocupado = false;
            atualizarBotoes();
        }
    }
}

// ============================================================
// 04 — AUTENTICAÇÃO
// ============================================================

onAuthStateChanged(
    auth,
    usuario => {

        const versao = ++versaoSessao;

        usuarioAtual = usuario;

        // Uma nova sessão invalida qualquer consulta anterior.
        // Durante a saída, os controles permanecem bloqueados.
        if (!saindo) {
            ocupado = false;
        }

        ocultarConteudo();
        atualizarBotoes();

        if (!usuario) {
            window.location.replace("./acesso.html");
            return;
        }

        if (!saindo) {
            void carregarPainel(usuario, versao);
        }

    },

    erro => {

        console.error(
            "Falha na autenticação:",
            erro.code || erro.message
        );

        ocultarConteudo();

        informar(
            "Não foi possível verificar a autenticação.",
            true
        );
    }
);

// ============================================================
// 05 — ATUALIZAÇÃO MANUAL
// ============================================================

el("botao-atualizar-painel").addEventListener(
    "click",
    () => {

        if (!usuarioAtual || ocupado) {
            return;
        }

        void carregarPainel(
            usuarioAtual,
            versaoSessao
        );
    }
);

// ============================================================
// 06 — TROCAR CONTA E ENCERRAR SESSÃO
// ============================================================

// Reutiliza o mesmo procedimento seguro de encerramento.
// Após sair, a página de acesso exibe e-mail e senha.
el("botao-trocar-conta").addEventListener(
    "click",
    () => el("botao-sair-parceiro").click()
);

el("botao-sair-parceiro").addEventListener(
    "click",
    async () => {

        if (ocupado || saindo) {
            return;
        }

        saindo = true;
        ocupado = true;

        atualizarBotoes();

        informar("Encerrando sua sessão...");

        try {
            await encerrarSessao();

            window.location.replace("./acesso.html");

        } catch (erro) {

            console.error(
                "Erro ao encerrar sessão:",
                erro.code || erro.message
            );

            informar(
                mensagemErro(erro),
                true
            );

            saindo = false;
            ocupado = false;

            atualizarBotoes();
        }
    }
);
