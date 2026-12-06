
/* ============================================================
   COJURIS — PÁGINA INICIAL DOS PARCEIROS
   ARQUIVO: parceiros/js/paginas/index.js

   Importa os componentes necessários para a página.

   Futuras integrações serão realizadas nos módulos
   específicos, sem comprometer a apresentação.
   ============================================================ */

import {
    iniciarMenu
} from "../componentes/menu.js";


// ============================================================
// 01 — INICIALIZAÇÃO
// ============================================================

function iniciarPagina() {

    iniciarMenu();

}


// ============================================================
// 02 — EXECUÇÃO
// ============================================================

if (document.readyState === "loading") {

    document.addEventListener(
        "DOMContentLoaded",
        iniciarPagina,
        { once: true }
    );

} else {

    iniciarPagina();

}
