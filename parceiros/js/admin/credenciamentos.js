
/*
 * COJURIS — GESTÃO DE CREDENCIAMENTOS
 * Arquivo: parceiros/js/admin/credenciamentos.js
 *
 * Versão demonstrativa:
 * - Busca e filtros
 * - Ordenação
 * - Paginação
 * - Consulta individual
 *
 * Nenhum dado é enviado ou alterado.
 */

import {
    iniciarNavegacaoAdmin
} from "./componentes/navegacao.js";

import {
    credenciamentosMock,
    rotulosStatus
} from "../dados/mock.js";

import {
    filtrarRegistros,
    paginarRegistros
} from "./componentes/filtros.js";

import {
    renderizarTabela,
    formatarData
} from "./componentes/tabela.js";

const TAMANHO_PAGINA = 10;

const estado = {
    busca: "",
    status: "todos",
    ordenacao: "recentes",
    pagina: 1
};

function iniciarCredenciamentos() {

    iniciarNavegacaoAdmin();

    const elementos = {
        busca: document.getElementById("busca-credenciamento"),
        status: document.getElementById("filtro-status"),
        ordenacao: document.getElementById("ordenacao"),
        limpar: document.getElementById("limpar-filtros"),
        corpo: document.getElementById("corpo-credenciamentos"),
        resumo: document.getElementById("resumo-paginacao"),
        numero: document.getElementById("pagina-atual"),
        anterior: document.getElementById("pagina-anterior"),
        proxima: document.getElementById("proxima-pagina"),
        detalhes: document.getElementById("detalhes-credenciamento"),
        fechar: document.getElementById("fechar-detalhes")
    };

    function preencherDetalhe(id, valor) {

        const elemento = document.getElementById(id);

        if (elemento) {
            elemento.textContent = String(valor ?? "—");
        }
    }

    function fecharDetalhes() {
        elementos.detalhes.hidden = true;
    }

    function abrirDetalhes(registro) {

        preencherDetalhe("detalhe-nome", registro.nome);
        preencherDetalhe("detalhe-area", registro.especialidade);
        preencherDetalhe("detalhe-localidade", registro.localidade);
        preencherDetalhe("detalhe-registro", registro.registro);
        preencherDetalhe("detalhe-data", formatarData(registro.data));

        preencherDetalhe(
            "detalhe-status",
            rotulosStatus[registro.status] || "Não definido"
        );

        elementos.detalhes.hidden = false;

        elementos.detalhes.scrollIntoView({
            behavior: window.matchMedia(
                "(prefers-reduced-motion: reduce)"
            ).matches ? "auto" : "smooth",
            block: "start"
        });

        elementos.detalhes.focus({
            preventScroll: true
        });
    }

    function atualizarLista() {

        const filtrados = filtrarRegistros(
            credenciamentosMock,
            estado
        );

        const resultado = paginarRegistros(
            filtrados,
            estado.pagina,
            TAMANHO_PAGINA
        );

        estado.pagina = resultado.pagina;

        renderizarTabela({
            corpo: elementos.corpo,
            registros: resultado.registros,
            rotulosStatus,
            aoSelecionar: abrirDetalhes
        });

        elementos.resumo.textContent =
            resultado.total === 0
                ? "Nenhum resultado"
                : `${resultado.inicio}–${resultado.fim} de ${resultado.total} registros`;

        elementos.numero.textContent =
            `${resultado.pagina} de ${resultado.totalPaginas}`;

        elementos.anterior.disabled =
            resultado.pagina <= 1;

        elementos.proxima.disabled =
            resultado.pagina >= resultado.totalPaginas;

        fecharDetalhes();
    }

    // Busca

    elementos.busca.addEventListener("input", evento => {
        estado.busca = evento.target.value;
        estado.pagina = 1;
        atualizarLista();
    });

    // Filtro de situação

    elementos.status.addEventListener("change", evento => {
        estado.status = evento.target.value;
        estado.pagina = 1;
        atualizarLista();
    });

    // Ordenação

    elementos.ordenacao.addEventListener("change", evento => {
        estado.ordenacao = evento.target.value;
        estado.pagina = 1;
        atualizarLista();
    });

    // Limpeza dos filtros

    elementos.limpar.addEventListener("click", () => {

        estado.busca = "";
        estado.status = "todos";
        estado.ordenacao = "recentes";
        estado.pagina = 1;

        elementos.busca.value = "";
        elementos.status.value = "todos";
        elementos.ordenacao.value = "recentes";

        atualizarLista();
    });

    // Paginação

    elementos.anterior.addEventListener("click", () => {

        if (estado.pagina > 1) {
            estado.pagina--;
            atualizarLista();
        }
    });

    elementos.proxima.addEventListener("click", () => {
        estado.pagina++;
        atualizarLista();
    });

    // Consulta individual

    elementos.fechar.addEventListener("click", fecharDetalhes);

    // Primeira renderização

    atualizarLista();
}

if (document.readyState === "loading") {

    document.addEventListener(
        "DOMContentLoaded",
        iniciarCredenciamentos,
        { once: true }
    );

} else {

    iniciarCredenciamentos();
}
