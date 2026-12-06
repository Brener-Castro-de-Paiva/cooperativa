
/* ============================================================
   COJURIS — SCRIPT.JS | INTERATIVIDADE E NAVEGAÇÃO

   ARQUIVO: js/script.js

   FUNCIONALIDADES:
   01 — Menu mobile responsivo
   02 — Acessibilidade do menu
   03 — Cabeçalho com efeito glass
   04 — Navegação suave entre seções
   05 — Conteúdo permanentemente visível

   ATUALIZAÇÃO:
   Removido o efeito Scroll Reveal.

   Textos, seções e cartões são apresentados
   imediatamente, sem depender da rolagem.

   ============================================================ */

"use strict";

document.addEventListener("DOMContentLoaded", () => {

    // ========================================================
    // 01 — ELEMENTOS PRINCIPAIS
    // ========================================================

    const menuToggle = document.querySelector(
        ".menu-toggle"
    );

    const menu = document.querySelector(
        ".menu"
    );

    const menuLinks = document.querySelectorAll(
        ".menu a"
    );

    const header = document.querySelector(
        ".topo"
    );


    // ========================================================
    // 02 — MENU MOBILE
    // ========================================================

    if (menuToggle && menu) {

        // Estado inicial do menu.
        menuToggle.setAttribute(
            "aria-expanded",
            "false"
        );

        // Abre e fecha o menu.
        menuToggle.addEventListener("click", () => {

            menu.classList.toggle("active");

            const aberto = menu.classList.contains(
                "active"
            );

            menuToggle.setAttribute(
                "aria-expanded",
                String(aberto)
            );

            menuToggle.setAttribute(
                "aria-label",
                aberto
                    ? "Fechar menu de navegação"
                    : "Abrir menu de navegação"
            );

        });


        // ----------------------------------------------------
        // Fecha o menu ao selecionar qualquer opção.
        // ----------------------------------------------------

        menuLinks.forEach(link => {

            link.addEventListener("click", () => {

                menu.classList.remove("active");

                menuToggle.setAttribute(
                    "aria-expanded",
                    "false"
                );

                menuToggle.setAttribute(
                    "aria-label",
                    "Abrir menu de navegação"
                );

            });

        });


        // ----------------------------------------------------
        // Fecha o menu pela tecla Escape.
        // ----------------------------------------------------

        document.addEventListener("keydown", evento => {

            if (evento.key === "Escape") {

                menu.classList.remove("active");

                menuToggle.setAttribute(
                    "aria-expanded",
                    "false"
                );

                menuToggle.setAttribute(
                    "aria-label",
                    "Abrir menu de navegação"
                );
            }

        });

    }


    // ========================================================
    // 03 — CABEÇALHO COM EFEITO GLASS
    //
    // Preserva o comportamento original:
    //
    // - Transparente no início da página.
    // - Fixo e com fundo claro após a rolagem.
    // ========================================================

    if (header) {

        const atualizarCabecalho = () => {

            if (window.scrollY > 50) {

                header.classList.add("scrolled");

            } else {

                header.classList.remove("scrolled");

            }

        };


        // Verifica a posição atual ao carregar.
        atualizarCabecalho();


        // Atualiza o cabeçalho durante a rolagem.
        window.addEventListener(
            "scroll",
            atualizarCabecalho,
            { passive: true }
        );

    }


    // ========================================================
    // 04 — CONTEÚDO PERMANENTEMENTE VISÍVEL
    //
    // REMOVIDO:
    //
    // - IntersectionObserver
    // - Adição da classe "reveal"
    // - Espera para exibir cartões e seções
    //
    // As seções passam a ser apresentadas normalmente.
    // ========================================================

    // Limpa classes de revelação, caso tenham sido
    // adicionadas por algum código anterior.

    document.querySelectorAll(
        ".reveal"
    ).forEach(elemento => {

        elemento.classList.remove(
            "reveal",
            "active"
        );

    });


    // ========================================================
    // 05 — NAVEGAÇÃO SUAVE PARA LINKS INTERNOS
    //
    // Preserva os links:
    //
    // #inicio
    // #sobre
    // #vantagens
    // #atuacao
    // #contato
    //
    // O novo portal "parceiros/index.html" continua
    // sendo aberto normalmente pelo navegador.
    // ========================================================

    const movimentoReduzido = window.matchMedia(
        "(prefers-reduced-motion: reduce)"
    );


    document.querySelectorAll(
        'a[href^="#"]'
    ).forEach(anchor => {

        anchor.addEventListener("click", evento => {

            const targetId = anchor.getAttribute(
                "href"
            );

            if (
                !targetId ||
                targetId === "#"
            ) {
                return;
            }


            // Localiza o destino pelo ID.
            const targetElement = document.getElementById(
                targetId.slice(1)
            );

            if (!targetElement) {
                return;
            }

            evento.preventDefault();


            // ------------------------------------------------
            // Altura do cabeçalho.
            // ------------------------------------------------

            const headerHeight = header
                ? header.offsetHeight
                : 0;


            // ------------------------------------------------
            // Calcula a posição do destino.
            // ------------------------------------------------

            const elementPosition =
                targetElement.getBoundingClientRect().top;

            const offsetPosition =
                elementPosition +
                window.scrollY -
                headerHeight -
                12;


            // ------------------------------------------------
            // Realiza a rolagem.
            // ------------------------------------------------

            window.scrollTo({

                top: Math.max(0, offsetPosition),

                behavior: movimentoReduzido.matches
                    ? "auto"
                    : "smooth"

            });

        });

    });

});


/* ============================================================
   FIM — SCRIPT.JS / COJURIS

   RESULTADO:
   - Menu responsivo preservado.
   - Cabeçalho institucional preservado.
   - Navegação entre seções preservada.
   - Scroll Reveal removido.
   - Conteúdo sempre visível.
   ============================================================ */
