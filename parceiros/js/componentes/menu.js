
/* ============================================================
   COJURIS — COMPONENTE DE NAVEGAÇÃO
   ARQUIVO: parceiros/js/componentes/menu.js

   Responsabilidades:
   - Abrir e fechar menu mobile
   - Atualizar atributos de acessibilidade
   - Fechar ao clicar em um link
   - Fechar pela tecla Escape
   - Fechar ao retornar à largura desktop
   ============================================================ */

export function iniciarMenu() {

    const botao = document.querySelector(
        ".menu-alternar"
    );

    const menu = document.getElementById(
        "menu-principal"
    );

    if (!botao || !menu) {
        return;
    }

    function fecharMenu() {

        menu.classList.remove("aberto");

        botao.setAttribute(
            "aria-expanded",
            "false"
        );

        botao.setAttribute(
            "aria-label",
            "Abrir menu"
        );
    }

    function alternarMenu() {

        const aberto = menu.classList.toggle(
            "aberto"
        );

        botao.setAttribute(
            "aria-expanded",
            String(aberto)
        );

        botao.setAttribute(
            "aria-label",
            aberto ? "Fechar menu" : "Abrir menu"
        );
    }

    botao.addEventListener(
        "click",
        alternarMenu
    );

    menu.querySelectorAll("a").forEach(link => {

        link.addEventListener(
            "click",
            fecharMenu
        );
    });

    document.addEventListener("keydown", evento => {

        if (evento.key === "Escape") {
            fecharMenu();
        }
    });

    const larguraDesktop = window.matchMedia(
        "(min-width: 901px)"
    );

    larguraDesktop.addEventListener(
        "change",
        evento => {

            if (evento.matches) {
                fecharMenu();
            }
        }
    );
}
