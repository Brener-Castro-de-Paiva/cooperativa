
/* ==========================================================
   COJURIS — VISÃO GERAL ADMINISTRATIVA

   Arquivo: parceiros/js/admin/index.js

   Esta versão apresenta os módulos do sistema.
   Não consulta banco de dados.
   Não utiliza dados pessoais.
   Não executa decisões administrativas.
   ========================================================== */

import {
    iniciarNavegacaoAdmin
} from "./componentes/navegacao.js";
import { observarAdministrador } from "../core/admin-firebase.js";


/* ==========================================================
   01 — DEFINIÇÃO DOS MÓDULOS

   Estes registros descrevem apenas a estrutura
   do projeto e não representam dados reais.
   ========================================================== */

const modulos = [

    {
        nome: "Credenciamentos",
        descricao: "Análise de novas inscrições",
        situacao: "Conectado ao Firestore"
    },

    {
        nome: "Profissionais",
        descricao: "Gestão dos parceiros aprovados e suspensos",
        situacao: "Conectado ao Firestore"
    },

    {
        nome: "Solicitações",
        descricao: "Acompanhamento de demandas profissionais",
        situacao: "Em preparação"
    },

    {
        nome: "Documentos",
        descricao: "Organização e conferência documental",
        situacao: "Planejado"
    }

];


/* ==========================================================
   02 — FUNÇÃO DE CRIAÇÃO DE ELEMENTOS

   Utilizamos textContent para inserir textos
   sem interpretar dados como código HTML.
   ========================================================== */

function criarElemento(
    tag,
    classe,
    conteudo
) {

    const elemento = document.createElement(tag);

    if (classe) {
        elemento.className = classe;
    }

    if (conteudo !== undefined) {
        elemento.textContent = conteudo;
    }

    return elemento;
}


/* ==========================================================
   03 — EXIBIÇÃO DA LISTA DE MÓDULOS
   ========================================================== */

function apresentarModulos() {

    const corpo = document.getElementById(
        "lista-modulos"
    );

    if (!corpo) {
        return;
    }

    corpo.replaceChildren();

    const fragmento = document.createDocumentFragment();

    modulos.forEach(modulo => {

        const linha = document.createElement("tr");

        const colunaNome = criarElemento(
            "td",
            "adm-coluna-principal",
            modulo.nome
        );

        const colunaDescricao = criarElemento(
            "td",
            "adm-coluna-descricao",
            modulo.descricao
        );

        const colunaSituacao = document.createElement(
            "td"
        );

        const situacao = criarElemento(
            "span",
            "adm-status",
            modulo.situacao
        );

        colunaSituacao.appendChild(situacao);

        linha.append(
            colunaNome,
            colunaDescricao,
            colunaSituacao
        );

        fragmento.appendChild(linha);
    });

    corpo.appendChild(fragmento);
}


/* ==========================================================
   04 — INICIALIZAÇÃO
   ========================================================== */

function iniciarPaginaAdmin() {

    iniciarNavegacaoAdmin();

    observarAdministrador({
        autorizado: () => {
            document.getElementById("adm-estado-acesso").hidden = true;
            document.querySelector(".adm-estrutura").hidden = false;
            apresentarModulos();
        },
        bloqueado: texto => {
            document.querySelector(".adm-estrutura").hidden = true;
            document.getElementById("adm-estado-acesso").hidden = false;
            document.getElementById("adm-texto-acesso").textContent = texto;
        }
    });

}


if (document.readyState === "loading") {

    document.addEventListener(
        "DOMContentLoaded",
        iniciarPaginaAdmin,
        { once: true }
    );

} else {

    iniciarPaginaAdmin();

}
