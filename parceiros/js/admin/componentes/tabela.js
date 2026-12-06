
/*
 * COJURIS — COMPONENTE DE TABELA
 * Arquivo: parceiros/js/admin/componentes/tabela.js
 */

export function formatarData(dataISO) {

    const partes = String(dataISO).split("-");

    if (partes.length !== 3) {
        return "—";
    }

    return `${partes[2]}/${partes[1]}/${partes[0]}`;
}

function criarElemento(tag, classe, texto) {

    const elemento = document.createElement(tag);

    if (classe) {
        elemento.className = classe;
    }

    if (texto !== undefined) {
        elemento.textContent = String(texto);
    }

    return elemento;
}

export function renderizarTabela({
    corpo,
    registros,
    rotulosStatus,
    aoSelecionar
}) {
    if (!corpo) return;

    const fragmento = document.createDocumentFragment();

    if (!registros.length) {

        const linha = document.createElement("tr");

        const celula = criarElemento(
            "td",
            "adm-tabela-vazia",
            "Nenhum registro encontrado."
        );

        celula.colSpan = 6;
        linha.appendChild(celula);
        corpo.replaceChildren(linha);

        return;
    }

    registros.forEach(registro => {

        const linha = document.createElement("tr");

        const nome = criarElemento(
            "td",
            "adm-coluna-principal",
            registro.nome
        );

        const especialidade = criarElemento(
            "td",
            "",
            registro.especialidade
        );

        const localidade = criarElemento(
            "td",
            "",
            registro.localidade
        );

        const data = criarElemento(
            "td",
            "",
            formatarData(registro.data)
        );

        const colunaStatus = document.createElement("td");

        const status = criarElemento(
            "span",
            `adm-status adm-status-${registro.status}`,
            rotulosStatus[registro.status] || "Não definido"
        );

        colunaStatus.appendChild(status);

        const colunaAcao = document.createElement("td");

        const botao = criarElemento(
            "button",
            "adm-acao-tabela",
            "Analisar"
        );

        botao.type = "button";

        botao.setAttribute(
            "aria-label",
            `Ver detalhes de ${registro.nome}`
        );

        botao.addEventListener("click", () => {
            aoSelecionar(registro);
        });

        colunaAcao.appendChild(botao);

        linha.append(
            nome,
            especialidade,
            localidade,
            data,
            colunaStatus,
            colunaAcao
        );

        fragmento.appendChild(linha);
    });

    corpo.replaceChildren(fragmento);
}
