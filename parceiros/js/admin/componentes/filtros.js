
/*
 * COJURIS — FILTROS ADMINISTRATIVOS
 * Arquivo: parceiros/js/admin/componentes/filtros.js
 */

export function filtrarRegistros(registros, opcoes = {}) {

    const busca = String(opcoes.busca || "")
        .normalize("NFD")
        .replace(/[\u0300-\u036f]/g, "")
        .toLocaleLowerCase("pt-BR")
        .trim();

    const status = opcoes.status || "todos";
    const ordenacao = opcoes.ordenacao || "recentes";

    const normalizar = valor => String(valor || "")
        .normalize("NFD")
        .replace(/[\u0300-\u036f]/g, "")
        .toLocaleLowerCase("pt-BR");

    const resultado = registros.filter(registro => {

        const texto = normalizar([
            registro.nome,
            registro.especialidade,
            registro.localidade,
            registro.id
        ].join(" "));

        const correspondeBusca =
            !busca || texto.includes(busca);

        const correspondeStatus =
            status === "todos" || registro.status === status;

        return correspondeBusca && correspondeStatus;
    });

    resultado.sort((a, b) => {

        if (ordenacao === "nome") {
            return a.nome.localeCompare(b.nome, "pt-BR");
        }

        if (ordenacao === "antigos") {
            return a.data.localeCompare(b.data);
        }

        return b.data.localeCompare(a.data);
    });

    return resultado;
}

export function paginarRegistros(
    registros,
    pagina = 1,
    tamanhoPagina = 10
) {
    const total = registros.length;

    const totalPaginas = Math.max(
        1,
        Math.ceil(total / tamanhoPagina)
    );

    const paginaAtual = Math.min(
        Math.max(1, pagina),
        totalPaginas
    );

    const inicio = (paginaAtual - 1) * tamanhoPagina;

    return {
        registros: registros.slice(inicio, inicio + tamanhoPagina),
        pagina: paginaAtual,
        totalPaginas,
        total,
        inicio: total === 0 ? 0 : inicio + 1,
        fim: Math.min(inicio + tamanhoPagina, total)
    };
}
