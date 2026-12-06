
/* ============================================================
   COJURIS — ADMINISTRAÇÃO DE PROFISSIONAIS PARCEIROS

   Arquivo: parceiros/js/admin/profissionais.js

   01 — Importações e configuração
   02 — Estado e elementos da interface
   03 — Autenticação administrativa
   04 — Indicadores
   05 — Consultas e paginação
   06 — Pesquisa na página atual
   07 — Tabela de profissionais
   08 — Detalhes individuais
   09 — Histórico administrativo
   10 — Suspensão e reativação
   11 — Eventos e inicialização

   Coleção:
   parceiros_credenciamentos/{uid}

   Histórico:
   parceiros_credenciamentos/{uid}/historico/{eventoId}

   Segurança:
   As permissões efetivas dependem das regras do Firestore.

   ============================================================ */


// ============================================================
// 01 — IMPORTAÇÕES
// ============================================================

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
    writeBatch,
    serverTimestamp
} from "https://www.gstatic.com/firebasejs/12.4.0/firebase-firestore.js";


// ============================================================
// 02 — CONFIGURAÇÕES
// ============================================================

const COLECAO = "parceiros_credenciamentos";

const STATUS = Object.freeze({
    aprovado: "Aprovado",
    suspenso: "Suspenso"
});

const STATUS_PERMITIDOS = [
    "aprovado",
    "suspenso"
];

const TAMANHOS_PERMITIDOS = [
    20,
    50,
    100
];

const LIMITE_HISTORICO = 30;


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

    versao: 0,
    versaoDetalhes: 0
};


// ============================================================
// 04 — REFERÊNCIAS DA INTERFACE
// ============================================================

const el = id => document.getElementById(id);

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
// 05 — FUNÇÕES AUXILIARES
// ============================================================

function informar(texto, tipo = "") {
    ui.mensagem.textContent = texto;

    ui.mensagem.classList.remove(
        "erro",
        "sucesso"
    );

    if (tipo) {
        ui.mensagem.classList.add(tipo);
    }
}


function texto(id, valor) {
    const elemento = el(id);

    if (elemento) {
        elemento.textContent = String(valor ?? "—");
    }
}


function criarElemento(tag, classe, conteudo) {
    const elemento = document.createElement(tag);

    if (classe) {
        elemento.className = classe;
    }

    if (conteudo !== undefined) {
        elemento.textContent = String(conteudo);
    }

    return elemento;
}


function normalizar(valor) {
    return String(valor || "")
        .normalize("NFD")
        .replace(/[\u0300-\u036f]/g, "")
        .toLocaleLowerCase("pt-BR")
        .trim();
}


function dataFormatada(valor) {
    if (!valor?.toDate) {
        return "—";
    }

    const data = valor.toDate();

    return data.toLocaleString("pt-BR");
}


function verificarSessao(uid) {
    return Boolean(
        estado.administrador &&
        estado.administrador.uid === uid &&
        auth.currentUser?.uid === uid
    );
}


// ============================================================
// 06 — CONTROLE DOS BOTÕES
// ============================================================

function atualizarControles() {
    const ocupado =
        estado.carregando ||
        estado.operacao;

    const habilitado =
        Boolean(estado.administrador) &&
        !ocupado;

    [
        ui.busca,
        ui.situacao,
        ui.tamanho,
        ui.atualizar
    ].forEach(elemento => {
        elemento.disabled = !habilitado;
    });

    ui.anterior.disabled =
        !habilitado ||
        estado.pagina <= 1;

    ui.proxima.disabled =
        !habilitado ||
        !estado.temProxima;

    ui.suspender.disabled = !habilitado;
    ui.reativar.disabled = !habilitado;

    ui.pagina.textContent =
        `Página ${estado.pagina}`;
}


// ============================================================
// 07 — AUTENTICAÇÃO ADMINISTRATIVA
// ============================================================

function bloquear(motivo) {
    estado.versao++;
    estado.versaoDetalhes++;

    estado.administrador = null;
    estado.registros = [];
    estado.selecionado = null;

    estado.pagina = 1;
    estado.cursores = [null];
    estado.temProxima = false;

    ui.estrutura.hidden = true;
    ui.acesso.hidden = false;

    ui.acessoTexto.textContent = motivo;

    ui.detalhes.hidden = true;

    ui.corpo.replaceChildren();

    ui.aprovados.textContent = "—";
    ui.suspensos.textContent = "—";
    ui.total.textContent = "—";

    informar("Aguardando autorização administrativa.");

    atualizarControles();
}


function autorizar(usuario) {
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
// 08 — INDICADORES
// ============================================================

async function carregarIndicadores() {
    const admin = estado.administrador;

    if (!admin) {
        return;
    }

    const colecao = collection(
        db,
        COLECAO
    );

    try {
        const [
            resultadoAprovados,
            resultadoSuspensos
        ] = await Promise.all([
            getCountFromServer(
                query(
                    colecao,
                    where("status", "==", "aprovado")
                )
            ),

            getCountFromServer(
                query(
                    colecao,
                    where("status", "==", "suspenso")
                )
            )
        ]);

        if (!verificarSessao(admin.uid)) {
            return;
        }

        const aprovados =
            resultadoAprovados.data().count;

        const suspensos =
            resultadoSuspensos.data().count;

        ui.aprovados.textContent = aprovados;
        ui.suspensos.textContent = suspensos;

        ui.total.textContent =
            aprovados + suspensos;

    } catch (erro) {
        console.error(
            "Erro nos indicadores:",
            erro.code || erro.message
        );

        if (verificarSessao(admin.uid)) {
            ui.aprovados.textContent = "—";
            ui.suspensos.textContent = "—";
            ui.total.textContent = "—";
        }
    }
}


// ============================================================
// 09 — PAGINAÇÃO
// ============================================================

function reiniciarPaginacao() {
    estado.versao++;

    estado.pagina = 1;
    estado.cursores = [null];

    estado.temProxima = false;
    estado.registros = [];
    estado.selecionado = null;

    estado.versaoDetalhes++;

    ui.detalhes.hidden = true;

    atualizarControles();
}


function construirConsulta() {
    const colecao = collection(
        db,
        COLECAO
    );

    const restricoes = [];

    const filtro = ui.situacao.value;

    if (filtro === "aprovado" ||
        filtro === "suspenso") {

        restricoes.push(
            where("status", "==", filtro)
        );

    } else {

        restricoes.push(
            where(
                "status",
                "in",
                STATUS_PERMITIDOS
            )
        );
    }

    // Uma consulta a mais permite identificar
    // se existe a próxima página.
    restricoes.push(
        limit(estado.tamanho + 1)
    );

    const cursor =
        estado.cursores[estado.pagina - 1];

    if (cursor) {
        restricoes.push(
            startAfter(cursor)
        );
    }

    return query(
        colecao,
        ...restricoes
    );
}


// ============================================================
// 10 — CARREGAR PROFISSIONAIS
// ============================================================

async function carregarProfissionais() {
    const admin = estado.administrador;

    if (!admin ||
        estado.carregando ||
        estado.operacao) {
        return;
    }

    const versao = ++estado.versao;

    estado.carregando = true;

    atualizarControles();

    informar(
        "Consultando profissionais no Firestore..."
    );

    try {
        const consulta = construirConsulta();

        const resultado = await getDocs(consulta);

        if (
            versao !== estado.versao ||
            !verificarSessao(admin.uid)
        ) {
            return;
        }

        const documentos = resultado.docs;

        estado.temProxima =
            documentos.length > estado.tamanho;

        const paginaDocs =
            documentos.slice(
                0,
                estado.tamanho
            );

        estado.registros =
            paginaDocs.map(documento => ({
                id: documento.id,
                ...documento.data()
            }));

        const ultimo =
            paginaDocs[paginaDocs.length - 1];

        if (estado.temProxima && ultimo) {
            estado.cursores[estado.pagina] =
                ultimo;
        }

        ui.busca.value = "";

        renderizarTabela();

        informar(
            `${estado.registros.length} registro(s) carregado(s).`
        );

    } catch (erro) {
        if (versao !== estado.versao) {
            return;
        }

        console.error(
            "Erro ao consultar profissionais:",
            erro.code || erro.message
        );

        estado.registros = [];
        estado.temProxima = false;

        renderizarTabela();

        informar(
            "Não foi possível consultar os profissionais. " +
            "Confira as permissões do Firestore e os índices da consulta.",
            "erro"
        );

    } finally {
        if (versao === estado.versao) {
            estado.carregando = false;
            atualizarControles();
        }
    }
}


// ============================================================
// 11 — PESQUISA NA PÁGINA ATUAL
// ============================================================

function registrosFiltrados() {
    const pesquisa = normalizar(
        ui.busca.value
    );

    if (!pesquisa) {
        return [...estado.registros];
    }

    return estado.registros.filter(
        profissional => {
            const campos = [
                profissional.nome,
                profissional.email,
                profissional.especialidade,
                profissional.localidade,
                profissional.registro
            ];

            return campos.some(campo =>
                normalizar(campo).includes(pesquisa)
            );
        }
    );
}


// ============================================================
// 12 — RENDERIZAR TABELA
// ============================================================

function renderizarTabela() {
    const registros = registrosFiltrados();

    const fragmento =
        document.createDocumentFragment();

    if (!registros.length) {
        const linha = document.createElement("tr");

        const celula = criarElemento(
            "td",
            "adm-tabela-vazia",
            "Nenhum profissional encontrado nesta página."
        );

        celula.colSpan = 5;

        linha.appendChild(celula);
        fragmento.appendChild(linha);

    } else {

        registros.forEach(profissional => {
            const linha =
                document.createElement("tr");

            // Profissional

            const celulaNome =
                document.createElement("td");

            celulaNome.append(
                criarElemento(
                    "strong",
                    "pro-nome",
                    profissional.nome || "Não informado"
                ),

                criarElemento(
                    "small",
                    "pro-email",
                    profissional.email || "—"
                )
            );

            // Especialidade

            const celulaEspecialidade =
                criarElemento(
                    "td",
                    "",
                    profissional.especialidade || "—"
                );

            // Localidade

            const celulaLocalidade =
                criarElemento(
                    "td",
                    "",
                    profissional.localidade || "—"
                );

            // Situação

            const celulaStatus =
                document.createElement("td");

            const status = criarElemento(
                "span",
                `adm-status adm-status-${profissional.status}`,
                STATUS[profissional.status] || "—"
            );

            celulaStatus.appendChild(status);

            // Ação

            const celulaAcao =
                document.createElement("td");

            const botao = criarElemento(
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

            celulaAcao.appendChild(botao);

            linha.append(
                celulaNome,
                celulaEspecialidade,
                celulaLocalidade,
                celulaStatus,
                celulaAcao
            );

            fragmento.appendChild(linha);
        });
    }

    ui.corpo.replaceChildren(fragmento);

    ui.resumo.textContent =
        `${registros.length} exibido(s) na página ${estado.pagina}.` +
        (estado.temProxima
            ? " Existem mais registros."
            : "");

    atualizarControles();
}


// ============================================================
// 13 — DETALHES DO PROFISSIONAL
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

    texto(
        "pro-detalhe-nome",
        profissional.nome
    );

    texto(
        "pro-detalhe-especialidade",
        profissional.especialidade
    );

    texto(
        "pro-detalhe-email",
        profissional.email
    );

    texto(
        "pro-detalhe-localidade",
        profissional.localidade
    );

    texto(
        "pro-detalhe-registro",
        profissional.registro
    );

    texto(
        "pro-detalhe-status",
        STATUS[profissional.status] || "—"
    );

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
// 14 — HISTÓRICO ADMINISTRATIVO
// ============================================================

async function carregarHistorico(uid) {
    const admin = estado.administrador;

    if (!admin) {
        return;
    }

    const versao = estado.versaoDetalhes;

    ui.historico.replaceChildren(
        criarElemento(
            "li",
            "",
            "Consultando histórico administrativo..."
        )
    );

    try {
        const referencia = collection(
            db,
            COLECAO,
            uid,
            "historico"
        );

        const resultado =
            await getDocs(referencia);

        if (
            versao !== estado.versaoDetalhes ||
            estado.selecionado?.id !== uid ||
            !verificarSessao(admin.uid)
        ) {
            return;
        }

        const eventos = resultado.docs
            .map(documento => documento.data())
            .sort((a, b) =>
                (b.ocorridoEm?.toMillis?.() || 0) -
                (a.ocorridoEm?.toMillis?.() || 0)
            )
            .slice(0, LIMITE_HISTORICO);

        const fragmento =
            document.createDocumentFragment();

        if (!eventos.length) {
            fragmento.appendChild(
                criarElemento(
                    "li",
                    "",
                    "Nenhuma suspensão ou reativação registrada."
                )
            );

        } else {

            eventos.forEach(evento => {
                const ato =
                    evento.statusNovo === "suspenso"
                        ? "Suspensão"
                        : "Reativação";

                const data =
                    dataFormatada(evento.ocorridoEm);

                const motivo =
                    evento.motivo || "Não informado";

                const item = criarElemento(
                    "li",
                    "",
                    `${data} — ${ato}. Motivo: ${motivo}`
                );

                fragmento.appendChild(item);
            });
        }

        ui.historico.replaceChildren(fragmento);

    } catch (erro) {
        console.error(
            "Erro ao consultar histórico:",
            erro.code || erro.message
        );

        if (
            versao === estado.versaoDetalhes &&
            estado.selecionado?.id === uid
        ) {
            ui.historico.replaceChildren(
                criarElemento(
                    "li",
                    "",
                    "Histórico indisponível. Confira as permissões."
                )
            );
        }
    }
}


// ============================================================
// 15 — SUSPENSÃO E REATIVAÇÃO
// ============================================================

async function alterarSituacao(reativar) {
    const profissional = estado.selecionado;
    const administrador = estado.administrador;

    if (
        !profissional ||
        !administrador ||
        estado.operacao ||
        estado.carregando
    ) {
        return;
    }

    const statusAnterior =
        reativar ? "suspenso" : "aprovado";

    const statusNovo =
        reativar ? "aprovado" : "suspenso";

    if (profissional.status !== statusAnterior) {
        informar(
            "A situação atual não permite esta operação.",
            "erro"
        );

        return;
    }

    // Exigência administrativa de justificativa.

    const resposta = window.prompt(
        reativar
            ? `Informe o motivo da reativação de ${profissional.nome} (10 a 500 caracteres):`
            : `Informe o motivo da suspensão de ${profissional.nome} (10 a 500 caracteres):`
    );

    if (resposta === null) {
        return;
    }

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
        `de ${profissional.nome}?\n\n` +
        "A decisão será registrada no histórico administrativo."
    );

    if (!confirmacao) {
        return;
    }

    estado.operacao = true;

    atualizarControles();

    informar("Registrando decisão administrativa...");

    let sucesso = false;

    try {
        const registroRef = doc(
            db,
            COLECAO,
            profissional.id
        );

        const historicoRef = doc(
            collection(
                registroRef,
                "historico"
            )
        );

        const lote = writeBatch(db);

        // Campos da mudança de situação.

        const campos = {
            status: statusNovo,
            atualizadoEm: serverTimestamp(),
            atualizadoPor: administrador.uid
        };

        if (reativar) {
            campos.reativadoEm = serverTimestamp();
            campos.reativadoPor = administrador.uid;

        } else {
            campos.suspensaoMotivo = motivo;
            campos.suspensoEm = serverTimestamp();
            campos.suspensoPor = administrador.uid;
        }

        // Atualizar situação do profissional.

        lote.update(
            registroRef,
            campos
        );

        // Criar histórico administrativo.

        lote.set(
            historicoRef,
            {
                statusAnterior,
                statusNovo,
                motivo,
                administradorUid: administrador.uid,
                ocorridoEm: serverTimestamp()
            }
        );

        // As operações são gravadas em um
        // único lote atômico no Firestore.

        await lote.commit();

        sucesso = true;

    } catch (erro) {
        console.error(
            "Erro na decisão administrativa:",
            erro.code || erro.message
        );

        informar(
            "Não foi possível concluir a operação. " +
            "Confira as permissões do Firestore.",
            "erro"
        );

    } finally {
        estado.operacao = false;
        atualizarControles();
    }

    if (sucesso) {
        reiniciarPaginacao();

        await carregarProfissionais();
        await carregarIndicadores();

        informar(
            reativar
                ? "Profissional reativado. Histórico registrado."
                : "Profissional suspenso. Histórico registrado.",
            "sucesso"
        );
    }
}


// ============================================================
// 16 — EVENTOS
// ============================================================

function iniciarEventos() {

    // Pesquisa textual local.

    ui.busca.addEventListener(
        "input",
        () => renderizarTabela()
    );

    // Filtro de situação.

    ui.situacao.addEventListener(
        "change",
        () => {
            if (
                estado.carregando ||
                estado.operacao
            ) {
                return;
            }

            reiniciarPaginacao();

            void carregarProfissionais();
        }
    );

    // Tamanho da página.

    ui.tamanho.addEventListener(
        "change",
        () => {
            if (
                estado.carregando ||
                estado.operacao
            ) {
                return;
            }

            const valor = Number(
                ui.tamanho.value
            );

            if (!TAMANHOS_PERMITIDOS.includes(valor)) {
                return;
            }

            estado.tamanho = valor;

            reiniciarPaginacao();

            void carregarProfissionais();
        }
    );

    // Atualização manual.

    ui.atualizar.addEventListener(
        "click",
        () => {
            if (
                estado.carregando ||
                estado.operacao
            ) {
                return;
            }

            reiniciarPaginacao();

            void carregarProfissionais();
            void carregarIndicadores();
        }
    );

    // Página anterior.

    ui.anterior.addEventListener(
        "click",
        () => {
            if (
                estado.carregando ||
                estado.operacao ||
                estado.pagina <= 1
            ) {
                return;
            }

            estado.pagina--;

            void carregarProfissionais();
        }
    );

    // Próxima página.

    ui.proxima.addEventListener(
        "click",
        () => {
            if (
                estado.carregando ||
                estado.operacao ||
                !estado.temProxima
            ) {
                return;
            }

            estado.pagina++;

            void carregarProfissionais();
        }
    );

    // Fechar detalhes.

    ui.fechar.addEventListener(
        "click",
        () => {
            if (estado.operacao) {
                return;
            }

            estado.versaoDetalhes++;
            estado.selecionado = null;

            ui.detalhes.hidden = true;
        }
    );

    // Suspensão administrativa.

    ui.suspender.addEventListener(
        "click",
        () => void alterarSituacao(false)
    );

    // Reativação administrativa.

    ui.reativar.addEventListener(
        "click",
        () => void alterarSituacao(true)
    );
}


// ============================================================
// 17 — INICIALIZAÇÃO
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
