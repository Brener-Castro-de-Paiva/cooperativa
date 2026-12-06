
/*
 * COJURIS — Profissionais Parceiros
 * Arquivo: parceiros/js/admin/profissionais.js
 *
 * Integração com Firebase Authentication e Firestore.
 * Consultas paginadas, indicadores, filtros e histórico.
 * Suspensão e reativação por transação atômica.
 */

import {
    auth,
    db,
    observarAdministrador
} from "../core/admin-firebase.js";

import {
    iniciarNavegacaoAdmin
} from "./componentes/navegacao.js";

import {
    collection,
    doc,
    query,
    where,
    limit,
    startAfter,
    getDocs,
    getCountFromServer,
    orderBy,
    runTransaction,
    serverTimestamp
} from "https://www.gstatic.com/firebasejs/12.4.0/firebase-firestore.js";


// ============================================================
// 01 — CONFIGURAÇÕES
// ============================================================

const COLECAO = "parceiros_credenciamentos";

const STATUS = Object.freeze({
    aprovado: "Aprovado",
    suspenso: "Suspenso"
});

const TAMANHOS = [20, 50, 100];
const HISTORICO_LIMITE = 30;

const el = id => document.getElementById(id);


// ============================================================
// 02 — ELEMENTOS DA INTERFACE
// ============================================================

const ui = {
    estrutura: document.querySelector(".adm-estrutura"),

    acesso: el("adm-estado-acesso"),
    acessoTexto: el("adm-texto-acesso"),

    mensagem: el("pro-mensagem"),

    aprovados: el("pro-total-aprovados"),
    suspensos: el("pro-total-suspensos"),
    total: el("pro-total-rede"),

    busca: el("pro-busca"),
    situacao: el("pro-situacao"),
    tamanho: el("pro-tamanho"),
    atualizar: el("pro-atualizar"),

    corpo: el("pro-corpo"),

    resumo: el("pro-resumo"),
    pagina: el("pro-pagina"),
    anterior: el("pro-anterior"),
    proxima: el("pro-proxima"),

    detalhes: el("pro-detalhes"),
    fechar: el("pro-fechar"),

    historico: el("pro-historico-lista"),

    suspender: el("pro-suspender"),
    reativar: el("pro-reativar")
};


// ============================================================
// 03 — ESTADO DA APLICAÇÃO
// ============================================================

const estado = {
    administrador: null,
    registros: [],
    selecionado: null,

    pagina: 1,
    tamanho: 20,
    cursores: [null],
    temProxima: false,

    carregando: false,
    operacao: false,

    versaoConsulta: 0,
    versaoDetalhes: 0,
    versaoSessao: 0
};


// ============================================================
// 04 — FUNÇÕES AUXILIARES
// ============================================================

function informar(mensagem, tipo = "") {
    ui.mensagem.textContent = mensagem;

    ui.mensagem.classList.remove(
        "erro",
        "sucesso"
    );

    if (tipo) {
        ui.mensagem.classList.add(tipo);
    }
}

function criar(tag, classe, valor) {
    const elemento = document.createElement(tag);

    if (classe) {
        elemento.className = classe;
    }

    if (valor !== undefined) {
        elemento.textContent = String(valor);
    }

    return elemento;
}

function preencher(id, valor) {
    el(id).textContent = String(valor ?? "—");
}

function normalizar(valor) {
    return String(valor ?? "")
        .normalize("NFD")
        .replace(/[\u0300-\u036f]/g, "")
        .toLocaleLowerCase("pt-BR")
        .trim();
}

function dataFormatada(valor) {
    return valor?.toDate
        ? valor.toDate().toLocaleString("pt-BR")
        : "—";
}

function sessaoValida(admin, versao) {
    return (
        estado.administrador?.uid === admin?.uid &&
        auth.currentUser?.uid === admin?.uid &&
        estado.versaoSessao === versao
    );
}


// ============================================================
// 05 — CONTROLE DA INTERFACE
// ============================================================

function atualizarControles() {
    const habilitar =
        Boolean(estado.administrador) &&
        !estado.carregando &&
        !estado.operacao;

    [
        ui.busca,
        ui.situacao,
        ui.tamanho,
        ui.atualizar
    ].forEach(campo => {
        campo.disabled = !habilitar;
    });

    ui.anterior.disabled =
        !habilitar || estado.pagina <= 1;

    ui.proxima.disabled =
        !habilitar || !estado.temProxima;

    ui.suspender.disabled = !habilitar;
    ui.reativar.disabled = !habilitar;

    ui.pagina.textContent = `Página ${estado.pagina}`;
}

function fecharDetalhes() {
    estado.versaoDetalhes++;
    estado.selecionado = null;

    ui.detalhes.hidden = true;
}

function reiniciarPaginacao() {
    estado.versaoConsulta++;

    estado.pagina = 1;
    estado.cursores = [null];
    estado.temProxima = false;
    estado.registros = [];

    ui.busca.value = "";

    fecharDetalhes();
    atualizarControles();
}


// ============================================================
// 06 — AUTENTICAÇÃO ADMINISTRATIVA
// ============================================================

function bloquear(motivo) {
    estado.versaoSessao++;
    estado.versaoConsulta++;

    estado.administrador = null;
    estado.carregando = false;
    estado.operacao = false;

    estado.registros = [];
    estado.pagina = 1;
    estado.cursores = [null];
    estado.temProxima = false;

    fecharDetalhes();

    ui.estrutura.hidden = true;
    ui.acesso.hidden = false;
    ui.acessoTexto.textContent = motivo;

    ui.corpo.replaceChildren();

    [
        ui.aprovados,
        ui.suspensos,
        ui.total
    ].forEach(elemento => {
        elemento.textContent = "—";
    });

    informar("Aguardando autorização administrativa.");
    atualizarControles();
}

function autorizar(usuario) {
    estado.versaoSessao++;
    estado.administrador = usuario;

    estado.carregando = false;
    estado.operacao = false;

    ui.acesso.hidden = true;
    ui.estrutura.hidden = false;

    reiniciarPaginacao();

    void carregarIndicadores();
    void carregarProfissionais();
}


// ============================================================
// 07 — INDICADORES
// ============================================================

async function carregarIndicadores() {
    const admin = estado.administrador;

    if (!admin) return;

    const versaoSessao = estado.versaoSessao;

    const referencia = collection(
        db,
        COLECAO
    );

    try {
        const [a, s] = await Promise.all([
            getCountFromServer(
                query(
                    referencia,
                    where("status", "==", "aprovado")
                )
            ),

            getCountFromServer(
                query(
                    referencia,
                    where("status", "==", "suspenso")
                )
            )
        ]);

        if (!sessaoValida(admin, versaoSessao)) {
            return;
        }

        const aprovados = a.data().count;
        const suspensos = s.data().count;

        ui.aprovados.textContent = String(aprovados);
        ui.suspensos.textContent = String(suspensos);

        ui.total.textContent = String(
            aprovados + suspensos
        );

    } catch (erro) {
        console.error(
            "Indicadores:",
            erro.code || erro.message
        );

        if (sessaoValida(admin, versaoSessao)) {
            [
                ui.aprovados,
                ui.suspensos,
                ui.total
            ].forEach(elemento => {
                elemento.textContent = "—";
            });
        }
    }
}


// ============================================================
// 08 — CONSULTA PAGINADA
// ============================================================

function construirConsulta() {
    const referencia = collection(
        db,
        COLECAO
    );

    const filtro = ui.situacao.value;

    const restricoes = [
        filtro === "aprovado" || filtro === "suspenso"
            ? where("status", "==", filtro)
            : where(
                "status",
                "in",
                ["aprovado", "suspenso"]
            ),

        limit(estado.tamanho + 1)
    ];

    const cursor =
        estado.cursores[estado.pagina - 1];

    if (cursor) {
        restricoes.push(startAfter(cursor));
    }

    return query(
        referencia,
        ...restricoes
    );
}


// ============================================================
// 09 — CARREGAMENTO DOS PROFISSIONAIS
// ============================================================

async function carregarProfissionais() {
    const admin = estado.administrador;

    if (
        !admin ||
        estado.carregando ||
        estado.operacao
    ) {
        return;
    }

    const versaoSessao = estado.versaoSessao;
    const versao = ++estado.versaoConsulta;

    estado.carregando = true;
    atualizarControles();

    informar("Consultando profissionais no Firestore...");

    try {
        const resultado = await getDocs(
            construirConsulta()
        );

        if (
            versao !== estado.versaoConsulta ||
            !sessaoValida(admin, versaoSessao)
        ) {
            return;
        }

        const docs = resultado.docs;

        estado.temProxima =
            docs.length > estado.tamanho;

        const documentosPagina = docs.slice(
            0,
            estado.tamanho
        );

        estado.registros = documentosPagina.map(
            documento => ({
                ...documento.data(),
                id: documento.id
            })
        );

        const ultimo = documentosPagina.at(-1);

        if (estado.temProxima && ultimo) {
            estado.cursores[estado.pagina] = ultimo;
        }

        renderizarTabela();

        informar(
            `${estado.registros.length} registro(s) carregado(s).`
        );

    } catch (erro) {
        if (
            versao !== estado.versaoConsulta ||
            !sessaoValida(admin, versaoSessao)
        ) {
            return;
        }

        console.error(
            "Consulta de profissionais:",
            erro.code || erro.message
        );

        estado.registros = [];
        estado.temProxima = false;

        renderizarTabela();

        informar(
            "Não foi possível consultar os profissionais. " +
            "Verifique as permissões e os índices do Firestore.",
            "erro"
        );

    } finally {
        if (
            versao === estado.versaoConsulta &&
            sessaoValida(admin, versaoSessao)
        ) {
            estado.carregando = false;
            atualizarControles();
        }
    }
}


// ============================================================
// 10 — PESQUISA NA PÁGINA ATUAL
// ============================================================

function registrosFiltrados() {
    const pesquisa = normalizar(ui.busca.value);

    if (!pesquisa) {
        return estado.registros;
    }

    return estado.registros.filter(profissional => [
        profissional.nome,
        profissional.email,
        profissional.especialidade,
        profissional.localidade,
        profissional.registro
    ].some(valor =>
        normalizar(valor).includes(pesquisa)
    ));
}


// ============================================================
// 11 — RENDERIZAÇÃO DA TABELA
// ============================================================

function renderizarTabela() {
    const registros = registrosFiltrados();

    const fragmento =
        document.createDocumentFragment();

    if (!registros.length) {
        const linha = criar("tr");

        const celula = criar(
            "td",
            "adm-tabela-vazia",
            "Nenhum profissional encontrado nesta página."
        );

        celula.colSpan = 5;

        linha.appendChild(celula);
        fragmento.appendChild(linha);

    } else {
        for (const profissional of registros) {
            const linha = criar("tr");

            const nome = criar("td");

            nome.append(
                criar(
                    "strong",
                    "pro-nome",
                    profissional.nome || "Não informado"
                ),

                criar(
                    "small",
                    "pro-email",
                    profissional.email || "—"
                )
            );

            const situacao = criar("td");

            situacao.appendChild(
                criar(
                    "span",
                    `adm-status adm-status-${profissional.status}`,
                    STATUS[profissional.status] || "—"
                )
            );

            const acao = criar("td");

            const botao = criar(
                "button",
                "pro-acao",
                "Gerenciar"
            );

            botao.type = "button";

            botao.setAttribute(
                "aria-label",
                `Gerenciar cadastro de ${profissional.nome || "profissional"}`
            );

            botao.addEventListener(
                "click",
                () => abrirDetalhes(profissional)
            );

            acao.appendChild(botao);

            linha.append(
                nome,

                criar(
                    "td",
                    "",
                    profissional.especialidade || "—"
                ),

                criar(
                    "td",
                    "",
                    profissional.localidade || "—"
                ),

                situacao,
                acao
            );

            fragmento.appendChild(linha);
        }
    }

    ui.corpo.replaceChildren(fragmento);

    ui.resumo.textContent =
        `${registros.length} exibido(s) na página ${estado.pagina}.` +
        (
            estado.temProxima
                ? " Existem mais registros."
                : ""
        );

    atualizarControles();
}


// ============================================================
// 12 — DETALHES DO PROFISSIONAL
// ============================================================

function abrirDetalhes(profissional) {
    if (
        !estado.administrador ||
        estado.carregando ||
        estado.operacao
    ) {
        return;
    }

    estado.selecionado = profissional;
    estado.versaoDetalhes++;

    const campos = {
        "pro-detalhe-nome": profissional.nome,

        "pro-detalhe-especialidade":
            profissional.especialidade,

        "pro-detalhe-email": profissional.email,

        "pro-detalhe-localidade":
            profissional.localidade,

        "pro-detalhe-registro":
            profissional.registro,

        "pro-detalhe-status":
            STATUS[profissional.status] || "—"
    };

    for (const [campo, valor] of Object.entries(campos)) {
        preencher(campo, valor);
    }

    ui.suspender.hidden =
        profissional.status !== "aprovado";

    ui.reativar.hidden =
        profissional.status !== "suspenso";

    ui.detalhes.hidden = false;

    void carregarHistorico(profissional.id);

    ui.detalhes.scrollIntoView({
        behavior: "auto",
        block: "start"
    });

    ui.detalhes.focus({
        preventScroll: true
    });
}


// ============================================================
// 13 — HISTÓRICO ADMINISTRATIVO
// ============================================================

async function carregarHistorico(uid) {
    const admin = estado.administrador;

    if (!admin) return;

    const versaoSessao = estado.versaoSessao;
    const versao = estado.versaoDetalhes;

    ui.historico.replaceChildren(
        criar(
            "li",
            "",
            "Consultando histórico administrativo..."
        )
    );

    try {
        const consulta = query(
            collection(
                db,
                COLECAO,
                uid,
                "historico"
            ),

            orderBy("ocorridoEm", "desc"),
            limit(HISTORICO_LIMITE)
        );

        const resultado = await getDocs(consulta);

        if (
            versao !== estado.versaoDetalhes ||
            estado.selecionado?.id !== uid ||
            !sessaoValida(admin, versaoSessao)
        ) {
            return;
        }

        const fragmento =
            document.createDocumentFragment();

        if (resultado.empty) {
            fragmento.appendChild(
                criar(
                    "li",
                    "",
                    "Nenhuma suspensão ou reativação registrada."
                )
            );

        } else {
            for (const documento of resultado.docs) {
                const evento = documento.data();

                const ato =
                    evento.statusNovo === "suspenso"
                        ? "Suspensão"
                        : "Reativação";

                fragmento.appendChild(
                    criar(
                        "li",
                        "",
                        `${dataFormatada(evento.ocorridoEm)} — ` +
                        `${ato}. Motivo: ` +
                        `${evento.motivo || "Não informado"}`
                    )
                );
            }
        }

        ui.historico.replaceChildren(fragmento);

    } catch (erro) {
        console.error(
            "Histórico:",
            erro.code || erro.message
        );

        if (
            versao === estado.versaoDetalhes &&
            estado.selecionado?.id === uid &&
            sessaoValida(admin, versaoSessao)
        ) {
            ui.historico.replaceChildren(
                criar(
                    "li",
                    "",
                    "Histórico indisponível. Confira as permissões."
                )
            );
        }
    }
}


// ============================================================
// 14 — SUSPENSÃO E REATIVAÇÃO
// ============================================================

async function alterarSituacao(reativar) {
    const profissional = estado.selecionado;
    const admin = estado.administrador;

    if (
        !profissional ||
        !admin ||
        estado.carregando ||
        estado.operacao
    ) {
        return;
    }

    const versaoSessao = estado.versaoSessao;

    const statusAnterior =
        reativar ? "suspenso" : "aprovado";

    const statusNovo =
        reativar ? "aprovado" : "suspenso";

    if (profissional.status !== statusAnterior) {
        informar(
            "A situação exibida não permite esta operação. " +
            "Atualize a lista.",
            "erro"
        );

        return;
    }

    // Justificativa administrativa obrigatória.

    const resposta = window.prompt(
        `Informe a justificativa para ` +
        `${reativar ? "reativar" : "suspender"} o cadastro de ` +
        `${profissional.nome || "profissional"} ` +
        `(10 a 500 caracteres):`
    );

    if (resposta === null) return;

    const motivo = resposta.trim();

    if (
        motivo.length < 10 ||
        motivo.length > 500
    ) {
        informar(
            "A justificativa deve ter entre 10 e 500 caracteres.",
            "erro"
        );

        return;
    }

    const confirmacao = window.confirm(
        `Confirma a ${reativar ? "reativação" : "suspensão"} ` +
        `de ${profissional.nome || "profissional"}?\n\n` +
        "A decisão será registrada no histórico."
    );

    if (!confirmacao) return;

    if (!sessaoValida(admin, versaoSessao)) {
        return;
    }

    estado.operacao = true;

    atualizarControles();

    informar("Registrando decisão administrativa...");

    let sucesso = false;
    let falhaStatus = false;

    try {
        const registroRef = doc(
            db,
            COLECAO,
            profissional.id
        );

        const eventoRef = doc(
            collection(
                registroRef,
                "historico"
            )
        );

        // A transação relê o cadastro antes de gravar.

        await runTransaction(db, async transacao => {
            const atual = await transacao.get(registroRef);

            if (!atual.exists()) {
                throw new Error("registro_inexistente");
            }

            if (atual.data().status !== statusAnterior) {
                throw new Error("status_alterado");
            }

            if (!sessaoValida(admin, versaoSessao)) {
                throw new Error("sessao_alterada");
            }

            // Dados da mudança administrativa.

            const campos = {
                status: statusNovo,

                atualizadoEm: serverTimestamp(),

                atualizadoPor: admin.uid
            };

            if (reativar) {
                campos.reativadoEm = serverTimestamp();
                campos.reativadoPor = admin.uid;

            } else {
                campos.suspensaoMotivo = motivo;
                campos.suspensoEm = serverTimestamp();
                campos.suspensoPor = admin.uid;
            }

            // Atualização do cadastro.

            transacao.update(
                registroRef,
                campos
            );

            // Registro do histórico administrativo.

            transacao.set(
                eventoRef,
                {
                    statusAnterior,
                    statusNovo,
                    motivo,

                    administradorUid: admin.uid,

                    ocorridoEm: serverTimestamp()
                }
            );
        });

        sucesso = true;

    } catch (erro) {
        falhaStatus = erro.message === "status_alterado";

        console.error(
            "Decisão administrativa:",
            erro.code || erro.message
        );

        if (sessaoValida(admin, versaoSessao)) {
            if (falhaStatus) {
                informar(
                    "A situação deste profissional foi alterada " +
                    "por outra operação. Atualize os registros.",
                    "erro"
                );

            } else if (
                erro.message === "registro_inexistente"
            ) {
                informar(
                    "O cadastro não foi localizado no Firestore.",
                    "erro"
                );

            } else if (
                erro.message !== "sessao_alterada"
            ) {
                informar(
                    "Não foi possível concluir a operação. " +
                    "Confira as permissões do Firestore.",
                    "erro"
                );
            }
        }

    } finally {
        if (sessaoValida(admin, versaoSessao)) {
            estado.operacao = false;
            atualizarControles();
        }
    }

    if (!sessaoValida(admin, versaoSessao)) {
        return;
    }

    if (sucesso) {
        reiniciarPaginacao();

        await carregarProfissionais();
        await carregarIndicadores();

        if (sessaoValida(admin, versaoSessao)) {
            informar(
                reativar
                    ? "Profissional reativado. Decisão registrada no histórico."
                    : "Profissional suspenso. Decisão registrada no histórico.",
                "sucesso"
            );
        }

    } else if (falhaStatus) {
        // Recarrega o cadastro quando outro administrador
        // realizou uma alteração concorrente.

        reiniciarPaginacao();
        await carregarProfissionais();
    }
}


// ============================================================
// 15 — EVENTOS
// ============================================================

function iniciarEventos() {

    // Pesquisa textual na página atual.

    ui.busca.addEventListener(
        "input",
        renderizarTabela
    );

    // Filtro de situação.

    ui.situacao.addEventListener("change", () => {
        if (
            estado.carregando ||
            estado.operacao
        ) {
            return;
        }

        reiniciarPaginacao();

        void carregarProfissionais();
    });

    // Quantidade de registros.

    ui.tamanho.addEventListener("change", () => {
        if (
            estado.carregando ||
            estado.operacao
        ) {
            return;
        }

        const tamanho = Number(ui.tamanho.value);

        if (!TAMANHOS.includes(tamanho)) {
            return;
        }

        estado.tamanho = tamanho;

        reiniciarPaginacao();

        void carregarProfissionais();
    });

    // Atualizar registros e indicadores.

    ui.atualizar.addEventListener("click", () => {
        if (
            estado.carregando ||
            estado.operacao
        ) {
            return;
        }

        reiniciarPaginacao();

        void carregarProfissionais();
        void carregarIndicadores();
    });

    // Página anterior.

    ui.anterior.addEventListener("click", () => {
        if (
            estado.carregando ||
            estado.operacao ||
            estado.pagina <= 1
        ) {
            return;
        }

        estado.pagina--;

        fecharDetalhes();

        void carregarProfissionais();
    });

    // Próxima página.

    ui.proxima.addEventListener("click", () => {
        if (
            estado.carregando ||
            estado.operacao ||
            !estado.temProxima
        ) {
            return;
        }

        estado.pagina++;

        fecharDetalhes();

        void carregarProfissionais();
    });

    // Fechar detalhes.

    ui.fechar.addEventListener("click", () => {
        if (!estado.operacao) {
            fecharDetalhes();
        }
    });

    // Suspensão.

    ui.suspender.addEventListener(
        "click",
        () => void alterarSituacao(false)
    );

    // Reativação.

    ui.reativar.addEventListener(
        "click",
        () => void alterarSituacao(true)
    );
}


// ============================================================
// 16 — INICIALIZAÇÃO
// ============================================================

function iniciar() {
    iniciarNavegacaoAdmin();

    iniciarEventos();
    atualizarControles();

    observarAdministrador({
        autorizado: autorizar,
        bloqueado: bloquear
    });
}

if (document.readyState === "loading") {
    document.addEventListener(
        "DOMContentLoaded",
        iniciar,
        { once: true }
    );

} else {
    iniciar();
}
