
/* ==========================================================
   COJURIS — NAVEGAÇÃO ADMINISTRATIVA

   Arquivo:
   parceiros/js/admin/componentes/navegacao.js

   Responsabilidades:
   - Abrir e fechar menu em dispositivos móveis
   - Fechar pelo Escape
   - Fechar ao selecionar navegação
   - Gerenciar atributos de acessibilidade
   ========================================================== */

export function iniciarNavegacaoAdmin() {

    const botao = document.getElementById(
        "alternar-menu"
    );

    const menu = document.getElementById(
        "menu-administrativo"
    );

    const sobreposicao = document.getElementById(
        "sobreposicao-menu"
    );

    if (!botao || !menu || !sobreposicao) {
        return;
    }

    const consultaDesktop = window.matchMedia(
        "(min-width: 901px)"
    );

    function estaAberto() {
        return menu.classList.contains("aberto");
    }

    function fecharMenu(devolverFoco = false) {

        const estavaAberto = estaAberto();

        menu.classList.remove("aberto");

        sobreposicao.hidden = true;

        botao.setAttribute(
            "aria-expanded",
            "false"
        );

        botao.setAttribute(
            "aria-label",
            "Abrir navegação"
        );

        if (estavaAberto && devolverFoco) {
            botao.focus();
        }
    }

    function abrirMenu() {

        if (consultaDesktop.matches) {
            return;
        }

        menu.classList.add("aberto");

        sobreposicao.hidden = false;

        botao.setAttribute(
            "aria-expanded",
            "true"
        );

        botao.setAttribute(
            "aria-label",
            "Fechar navegação"
        );

        const primeiroLink = menu.querySelector("a");

        primeiroLink?.focus();
    }

    botao.addEventListener("click", () => {

        if (estaAberto()) {

            fecharMenu();

        } else {

            abrirMenu();

        }
    });

    sobreposicao.addEventListener(
        "click",
        () => fecharMenu(true)
    );

    document.addEventListener("keydown", evento => {

        if (
            evento.key === "Escape" &&
            estaAberto()
        ) {
            fecharMenu(true);
        }

        // Mantém a navegação por teclado dentro do
        // menu quando ele estiver aberto no celular.

        if (
            evento.key === "Tab" &&
            estaAberto() &&
            !consultaDesktop.matches
        ) {

            const focaveis = Array.from(
                menu.querySelectorAll(
                    "a[href], button:not([disabled])"
                )
            );

            if (!focaveis.length) {
                return;
            }

            const primeiro = focaveis[0];
            const ultimo = focaveis[focaveis.length - 1];

            if (
                evento.shiftKey &&
                document.activeElement === primeiro
            ) {

                evento.preventDefault();
                ultimo.focus();

            } else if (
                !evento.shiftKey &&
                document.activeElement === ultimo
            ) {

                evento.preventDefault();
                primeiro.focus();
            }
        }
    });

    menu.querySelectorAll("a").forEach(link => {

        link.addEventListener("click", () => {
            fecharMenu();
        });
    });

    consultaDesktop.addEventListener(
        "change",
        evento => {

            if (evento.matches) {
                fecharMenu();
            }
        }
    );
}
