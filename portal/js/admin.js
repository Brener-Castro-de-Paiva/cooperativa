
/* ============================================================
   COJURIS — PAINEL ADMINISTRATIVO

   ARQUIVO: portal/js/admin.js

   FUNCIONALIDADES:

   01 — Importações do Firebase
   02 — Referências aos elementos HTML
   03 — Estado da aplicação
   04 — Mensagens e controle da interface
   05 — Autorização administrativa
   06 — Leitura dos interessados
   07 — Indicadores e filtros
   08 — Cartões dos interessados
   09 — Aprovação e rejeição
   10 — Verificação profissional
   11 — Seleção individual
   12 — Exclusão de registro
   13 — Limpeza e atualização
   14 — Encerramento de sessão

   IMPORTANTE:
   A exclusão aqui remove documentos do Firestore.
   Não exclui contas do Firebase Authentication.

   As regras do Firestore também devem ser atualizadas.
   ============================================================ */


// ============================================================
// 01 — IMPORTAÇÕES
// ============================================================

import { auth, db } from "./firebase-config.js";

import {
    onAuthStateChanged,
    signOut
} from "https://www.gstatic.com/firebasejs/12.4.0/firebase-auth.js";

import {
    collection,
    doc,
    getDoc,
    getDocs,
    updateDoc,
    deleteDoc,
    serverTimestamp,
    query,
    where,
    orderBy,
    documentId,
    limit,
    startAfter,
    getCountFromServer,
    writeBatch
} from "https://www.gstatic.com/firebasejs/12.4.0/firebase-firestore.js";


// ============================================================
// 02 — ELEMENTOS HTML
// ============================================================

const mensagem = document.getElementById("admin-mensagem");

const lista = document.getElementById("lista-interessados");

const btnSair = document.getElementById("admin-sair");

const btnLimpar = document.getElementById("btn-limpar-tela");

const btnRecarregar = document.getElementById(
    "btn-recarregar-lista"
);

const btnExcluir = document.getElementById(
    "btn-excluir-selecionado"
);

const selecionarTodos = document.getElementById(
    "selecionar-todos"
);

const contadorSelecao = document.getElementById(
    "contador-selecao"
);

const campoPesquisa = document.getElementById(
    "admin-pesquisa"
);

const filtroStatus = document.getElementById(
    "admin-filtro-status"
);

const telaGestao = document.getElementById(
    "gestao-interessados"
);

const telaAcesso = document.getElementById(
    "admin-acesso"
);

const mensagemAcesso = document.getElementById(
    "admin-acesso-mensagem"
);


// ============================================================
// 03 — ESTADO DA APLICAÇÃO
//
// Mantemos os dados em memória para permitir filtros
// sem consultar novamente o Firebase a cada digitação.
//
// A seleção é armazenada em um Set, evitando UID
// repetido.
// ============================================================

let administradorAtual = null;

let acessoAutorizado = false;

let operacaoEmAndamento = false;

let interessados = [];

const selecionados = new Set();

// Paginação visual: usa somente a lista já carregada.
// Consultas paginadas no Firestore serão a próxima fase.
let paginaAtual = 1;
const tamanhoPagina = document.getElementById("admin-tamanho-pagina");
const paginaAnterior = document.getElementById("admin-pagina-anterior");
const paginaProxima = document.getElementById("admin-pagina-proxima");
const paginaIndicador = document.getElementById("admin-pagina-atual");
const paginaResumo = document.getElementById("admin-paginacao-resumo");

// Cada posição guarda o último documento da página anterior.
// A consulta seguinte continua pelo cursor, sem ler registros anteriores.
let cursores = [null];
let existeProximaPagina = false;
let totalFiltrado = 0;
let timerPesquisa = null;
let versaoConsulta = 0;
let pesquisaAplicada = "";
let statusAplicado = "todos";
let tamanhoAplicado = 20;



// ============================================================
// 04 — FUNÇÕES AUXILIARES
// ============================================================

function definirMensagem(texto) {

    mensagem.textContent = texto;
}


function definirTexto(id, texto) {

    const elemento = document.getElementById(id);

    if (elemento) {
        elemento.textContent = String(texto);
    }
}


// Mostra ou oculta as ferramentas de administração.

function atualizarFerramentas() {

    const habilitar = (
        acessoAutorizado &&
        !operacaoEmAndamento
    );

    btnSair.disabled = !habilitar;

    btnLimpar.disabled = !habilitar;

    btnRecarregar.disabled = !habilitar;

    campoPesquisa.disabled = !habilitar;

    filtroStatus.disabled = !habilitar;

    selecionarTodos.disabled = !habilitar;
    tamanhoPagina.disabled = !habilitar;
    atualizarPaginacao();

    btnExcluir.disabled = (
        !habilitar ||
        selecionados.size !== 1
    );
}


// Exibe uma mensagem quando o acesso não foi liberado.

function bloquearPainel(texto) {

    acessoAutorizado = false;

    administradorAtual = null;

    interessados = [];
    totalFiltrado = 0;
    versaoConsulta++;
    clearTimeout(timerPesquisa);
    redefinirConsulta();

    lista.replaceChildren();

    telaGestao.hidden = true;

    telaAcesso.hidden = false;

    mensagemAcesso.textContent = texto;

    atualizarFerramentas();
}


// Libera a visualização da administração.

function liberarPainel() {

    acessoAutorizado = true;

    telaAcesso.hidden = true;

    telaGestao.hidden = false;

    atualizarFerramentas();
}


// ============================================================
// 05 — VERIFICAÇÃO ADMINISTRATIVA
//
// Apenas usuários que possuam um documento ativo
// em administradores/{uid} poderão acessar.
//
// O próprio JavaScript não concede privilégios.
// ============================================================

async function verificarAdministrador(usuario) {

    const referencia = doc(
        db,
        "administradores",
        usuario.uid
    );

    const resultado = await getDoc(referencia);

    return (
        resultado.exists() &&
        resultado.data().ativo === true
    );
}


// ============================================================
// 06 — OBSERVADOR DE AUTENTICAÇÃO
// ============================================================

onAuthStateChanged(

    auth,

    async (usuario) => {

        if (!usuario) {

            window.location.replace("./index.html");

            return;
        }

        bloquearPainel(
            "Verificando suas permissões administrativas..."
        );

        try {

            const ehAdministrador =
                await verificarAdministrador(usuario);

            if (!ehAdministrador) {

                bloquearPainel(
                    "Acesso não autorizado. " +
                    "Esta área é exclusiva da administração."
                );

                return;
            }

            administradorAtual = usuario;

            liberarPainel();

            await carregarInteressados();

        } catch (erro) {

            console.error(
                "Erro de autorização:",
                erro.code || erro.message
            );

            bloquearPainel(
                "Não foi possível verificar suas permissões."
            );
        }
    },

    (erro) => {

        console.error("Erro na autenticação:", erro);

        bloquearPainel(
            "Não foi possível verificar sua sessão."
        );
    }

);


// ============================================================
// 07 — PAGINAÇÃO REAL NO FIRESTORE
//
// A coleção não é carregada integralmente. Cada solicitação
// recupera no máximo (tamanho da página + 1) documentos.
// O documento adicional informa se existe a próxima página.
// ============================================================

const colecaoInteressados = collection(db, "interessados");

function consultaBase() {
    const restricoes = [];
    if (statusAplicado !== "todos") {
        restricoes.push(where("status", "==", statusAplicado));
    }
    const busca = pesquisaAplicada.trim();

    if (busca.includes("@")) {
        // Pesquisa exata por e-mail cadastrado.
        restricoes.push(where("email", "==", busca));
        restricoes.push(orderBy(documentId()));
    } else if (busca) {
        // Prefixo do nome, conforme grafia registrada.
        restricoes.push(where("nome", ">=", busca));
        restricoes.push(where("nome", "<=", busca + "\uf8ff"));
        restricoes.push(orderBy("nome"));
        restricoes.push(orderBy(documentId()));
    } else {
        // Preserva a apresentação alfabética da versão anterior.
        restricoes.push(orderBy("nome"));
        restricoes.push(orderBy(documentId()));
    }

    return query(colecaoInteressados, ...restricoes);
}

async function contar(consulta) {
    const resultado = await getCountFromServer(consulta);
    return resultado.data().count;
}

// Contagens agregadas: não baixam os documentos individuais.
async function atualizarIndicadores() {
    try {
        const [total, pendentes, aprovados, verificados] = await Promise.all([
            contar(colecaoInteressados),
            contar(query(colecaoInteressados, where("status", "==", "pendente"))),
            contar(query(colecaoInteressados, where("status", "==", "aprovado"))),
            contar(query(colecaoInteressados,
                where("verificacaoProfissional", "==", "verificada")))
        ]);
        if (!acessoAutorizado) return;
        definirTexto("total-interessados", total);
        definirTexto("total-pendentes", pendentes);
        definirTexto("total-aprovados", aprovados);
        definirTexto("total-verificados", verificados);
    } catch (erro) {
        console.error("Falha nas contagens administrativas:", erro.code || erro.message);
        // Nunca apresentar o tamanho da página como se fosse o total geral.
        ["total-interessados", "total-pendentes",
         "total-aprovados", "total-verificados"].forEach(id => definirTexto(id, "—"));
    }
}

function redefinirConsulta() {
    paginaAtual = 1;
    cursores = [null];
    existeProximaPagina = false;
    selecionados.clear();
}

async function carregarInteressados({ redefinir = true, atualizarTotais = true } = {}) {
    if (!acessoAutorizado || operacaoEmAndamento) return;
    if (redefinir) {
        pesquisaAplicada = campoPesquisa.value.trim();
        statusAplicado = filtroStatus.value;
        tamanhoAplicado = Number(tamanhoPagina.value) || 20;
        redefinirConsulta();
    }

    const numeroConsulta = ++versaoConsulta;
    const usuarioConsulta = administradorAtual?.uid;
    definirMensagem("Consultando cadastros no Firestore...");
    operacaoEmAndamento = true;
    atualizarFerramentas();

    try {
        const base = consultaBase();
        const cursor = cursores[paginaAtual - 1] || null;
        const restricoes = [limit(tamanhoAplicado + 1)];
        if (cursor) restricoes.unshift(startAfter(cursor));

        const [resultado, total] = await Promise.all([
            getDocs(query(base, ...restricoes)),
            // Navegação entre páginas reutiliza a contagem do mesmo filtro.
            redefinir ? contar(base) : Promise.resolve(totalFiltrado)
        ]);

        if (numeroConsulta !== versaoConsulta ||
            !acessoAutorizado ||
            administradorAtual?.uid !== usuarioConsulta) return;

        totalFiltrado = total;
        existeProximaPagina = resultado.docs.length > tamanhoAplicado;
        const documentosPagina = resultado.docs.slice(0, tamanhoAplicado);
        interessados = documentosPagina.map(documento => ({
            ...documento.data(),
            uid: documento.id
        }));

        // O cursor aponta para o último documento EXIBIDO.
        // A consulta de página seguinte inclui somente documentos posteriores.
        if (existeProximaPagina && documentosPagina.length) {
            cursores[paginaAtual] = documentosPagina[documentosPagina.length - 1];
        } else {
            cursores.length = paginaAtual;
        }

        selecionados.clear();
        renderizarInteressados();
        definirMensagem(`${interessados.length} cadastro(s) exibido(s) nesta página.`);
        if (atualizarTotais) void atualizarIndicadores();
    } catch (erro) {
        console.error("Erro na paginação dos interessados:", erro.code || erro.message);
        interessados = [];
        totalFiltrado = 0;
        existeProximaPagina = false;
        selecionados.clear();
        renderizarInteressados();
        definirMensagem(erro.code === "failed-precondition"
            ? "A consulta requer um índice do Firestore. Verifique os índices publicados."
            : "Não foi possível consultar os interessados.");
    } finally {
        operacaoEmAndamento = false;
        atualizarFerramentas();
        atualizarPaginacao();
    }
}


// ============================================================
// 10 — CONSTRUÇÃO SEGURA DOS ELEMENTOS
//
// Utilizamos textContent em vez de inserir dados
// de usuários por innerHTML.
//
// Isso evita interpretar nomes e e-mails
// como código HTML.
// ============================================================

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


// ============================================================
// 11 — TABELA E CURSORES DE NAVEGAÇÃO
// ============================================================

function atualizarPaginacao() {
    const paginas = Math.max(1, Math.ceil(totalFiltrado / tamanhoAplicado));
    const primeiro = totalFiltrado ? (paginaAtual - 1) * tamanhoAplicado + 1 : 0;
    const ultimo = totalFiltrado
        ? Math.min(primeiro + interessados.length - 1, totalFiltrado)
        : 0;
    paginaResumo.textContent = totalFiltrado
        ? `${primeiro}–${ultimo} de ${totalFiltrado} cadastros`
        : "Nenhum cadastro encontrado";
    paginaIndicador.textContent = `${paginaAtual} de ${paginas}`;
    paginaAnterior.disabled = !acessoAutorizado || operacaoEmAndamento ||
        paginaAtual <= 1;
    paginaProxima.disabled = !acessoAutorizado || operacaoEmAndamento ||
        !existeProximaPagina;
}

function renderizarInteressados() {
    lista.replaceChildren();
    const fragmento = document.createDocumentFragment();

    if (!interessados.length) {
        const linha = document.createElement("tr");
        const celula = criarElemento("td", "admin-tabela-vazio",
            "Nenhum interessado encontrado.");
        celula.colSpan = 6;
        linha.appendChild(celula);
        fragmento.appendChild(linha);
    } else {
        interessados.forEach(dados => {
            const [linha, detalhes] = criarLinhaInteressado(dados);
            fragmento.append(linha, detalhes);
        });
    }
    lista.appendChild(fragmento);
    atualizarPaginacao();
    atualizarSelecao();
    atualizarFerramentas();
}

// ============================================================
// 12 — LINHA DO INTERESSADO E DETALHES EXPANSÍVEIS
// Mantém as funções de aprovação, rejeição e verificação.
// ============================================================

function criarLinhaInteressado(dados) {
    const linha = document.createElement("tr");
    linha.className = "admin-tabela-linha";
    linha.dataset.uid = dados.uid;

    const celulaSelecao = document.createElement("td");
    const checkbox = document.createElement("input");
    checkbox.type = "checkbox";
    checkbox.className = "checkbox-interessado";
    checkbox.value = dados.uid;
    checkbox.checked = selecionados.has(dados.uid);
    checkbox.setAttribute("aria-label",
        `Selecionar ${dados.nome || "interessado"}`);
    checkbox.addEventListener("change", () => {
        if (checkbox.checked) selecionados.add(dados.uid);
        else selecionados.delete(dados.uid);
        atualizarSelecao();
    });
    celulaSelecao.appendChild(checkbox);

    const celulaNome = document.createElement("td");
    celulaNome.append(
        criarElemento("strong", "admin-tabela-nome",
            dados.nome || "Nome não informado"),
        criarElemento("small", "admin-tabela-email",
            dados.email || "E-mail não informado")
    );

    const celulaOab = criarElemento("td", "",
        dados.oab || "Não informada");

    const celulaStatus = document.createElement("td");
    const rotulos = {
        pendente: "Pendente",
        aprovado: "Aprovado",
        rejeitado: "Rejeitado",
        suspenso: "Suspenso"
    };
    const situacao = criarElemento(
        "span", `admin-tabela-status status-${dados.status || "indefinido"}`,
        rotulos[dados.status] || dados.status || "Indefinida"
    );
    celulaStatus.appendChild(situacao);

    const verificado = dados.verificacaoProfissional === "verificada";
    const celulaVerificacao = criarElemento("td", "",
        verificado ? "Verificada" : "Não verificada");

    const celulaAcao = document.createElement("td");
    const botaoDetalhes = criarElemento("button", "admin-tabela-abrir",
        "Analisar");
    botaoDetalhes.type = "button";

    const detalhes = document.createElement("tr");
    detalhes.className = "admin-tabela-detalhes";
    detalhes.hidden = true;
    const detalheCelula = document.createElement("td");
    detalheCelula.colSpan = 6;
    const corpo = criarElemento("div", "admin-detalhes-conteudo");

    const identificacao = criarElemento("div", "admin-detalhes-dados");
    const informacao = (rotulo, valor) => {
        const p = document.createElement("p");
        p.append(criarElemento("strong", "", rotulo + ": "),
                 document.createTextNode(String(valor)));
        return p;
    };

    const declaracao = dados.declaracaoAdvogado === true
        ? "Registrada"
        : dados.oab ? "Cadastro anterior à autodeclaração" : "Não identificada";

    identificacao.append(
        informacao("Nome", dados.nome || "Não informado"),
        informacao("E-mail", dados.email || "Não informado"),
        informacao("OAB", dados.oab || "Não informada"),
        informacao("Declaração profissional", declaracao),
        informacao("Verificação profissional",
            verificado ? "Verificada" : "Não verificada"),
        informacao("Situação", rotulos[dados.status] ||
            dados.status || "Indefinida")
    );

    const acoes = criarElemento("div", "admin-acoes admin-acoes-tabela");

    if (dados.status === "pendente") {
        const aprovar = criarElemento("button", "btn-aprovar", "Aprovar");
        aprovar.type = "button";
        aprovar.addEventListener("click", () =>
            alterarStatus(dados.uid, "aprovado", acoes));

        const rejeitar = criarElemento("button", "btn-rejeitar", "Rejeitar");
        rejeitar.type = "button";
        rejeitar.addEventListener("click", () =>
            alterarStatus(dados.uid, "rejeitado", acoes));
        acoes.append(aprovar, rejeitar);
    }

    if (dados.status === "aprovado") {
        const suspender = criarElemento("button", "btn-suspender", "Suspender cadastro");
        suspender.type = "button";
        suspender.addEventListener("click", () =>
            alterarSuspensao(dados, false, acoes));
        acoes.appendChild(suspender);
    }

    if (dados.status === "suspenso") {
        const reativar = criarElemento("button", "btn-reativar", "Reativar cadastro");
        reativar.type = "button";
        reativar.addEventListener("click", () =>
            alterarSuspensao(dados, true, acoes));
        acoes.appendChild(reativar);
        if (dados.suspensaoMotivo) {
            identificacao.append(
                informacao("Motivo da última suspensão", dados.suspensaoMotivo)
            );
        }
    }

    if (dados.status === "aprovado" || dados.status === "suspenso") {
        const historico = criarElemento("div", "admin-historico");
        const titulo = criarElemento("strong", "", "Histórico administrativo");
        const listaHistorico = document.createElement("ul");
        historico.append(titulo, listaHistorico);
        identificacao.appendChild(historico);
        botaoDetalhes.addEventListener("click", () => {
            if (!detalhes.hidden) {
                void exibirHistoricoCooperado(dados.uid, listaHistorico);
            }
        });
    }

    if (dados.status === "aprovado" && !verificado) {
        const verificar = criarElemento("button", "btn-verificar",
            "Confirmar verificação profissional");
        verificar.type = "button";
        verificar.addEventListener("click", () =>
            confirmarVerificacao(dados.uid, dados.nome, acoes));
        acoes.appendChild(verificar);
    }

    corpo.appendChild(identificacao);
    if (acoes.children.length) corpo.appendChild(acoes);
    detalheCelula.appendChild(corpo);
    detalhes.appendChild(detalheCelula);

    botaoDetalhes.setAttribute("aria-expanded", "false");
    botaoDetalhes.setAttribute("aria-label",
        `Analisar cadastro de ${dados.nome || "interessado"}`);
    botaoDetalhes.addEventListener("click", () => {
        detalhes.hidden = !detalhes.hidden;
        botaoDetalhes.setAttribute("aria-expanded", String(!detalhes.hidden));
        botaoDetalhes.textContent = detalhes.hidden ? "Analisar" : "Fechar";
    });
    celulaAcao.appendChild(botaoDetalhes);

    linha.append(celulaSelecao, celulaNome, celulaOab,
        celulaStatus, celulaVerificacao, celulaAcao);
    return [linha, detalhes];
}


// ============================================================
// 13 — APROVAR OU REJEITAR
// ============================================================

async function alterarStatus(uid, novoStatus, acoes) {

    if (!acessoAutorizado || operacaoEmAndamento) {
        return;
    }

    const pergunta = novoStatus === "aprovado"
        ? "Confirma a aprovação desta solicitação?"
        : "Confirma a rejeição desta solicitação?";

    if (!window.confirm(pergunta)) return;


    operacaoEmAndamento = true;

    atualizarFerramentas();

    const botoes = acoes.querySelectorAll("button");

    botoes.forEach((botao) => {
        botao.disabled = true;
    });


    try {

        await updateDoc(
            doc(db, "interessados", uid),
            {
                status: novoStatus
            }
        );

        operacaoEmAndamento = false;

        await carregarInteressados({ atualizarTotais: true });

    } catch (erro) {

        console.error(
            "Erro ao alterar status:",
            erro.code || erro.message
        );

        definirMensagem(
            "Não foi possível atualizar a situação cadastral."
        );

    } finally {

        operacaoEmAndamento = false;

        atualizarFerramentas();

        botoes.forEach((botao) => {
            botao.disabled = false;
        });
    }
}



/* Suspensão reversível de cooperados.
   O registro de decisão e a alteração de status são atômicos. */
async function alterarSuspensao(dados, reativar, acoes) {
    if (!acessoAutorizado || !administradorAtual || operacaoEmAndamento) return;
    const anterior = reativar ? "suspenso" : "aprovado";
    const proximo = reativar ? "aprovado" : "suspenso";
    if (dados.status !== anterior) return;
    if (dados.uid === administradorAtual.uid) {
        definirMensagem("Não é permitido suspender ou reativar o próprio registro administrativo.");
        return;
    }

    const resposta = window.prompt(
        `Informe a justificativa para ${reativar ? "reativar" : "suspender"} o cadastro de ${dados.nome || "cooperado"} (10 a 500 caracteres):`
    );
    if (resposta === null) return;
    const motivo = resposta.trim();
    if (motivo.length < 10 || motivo.length > 500) {
        definirMensagem("Informe uma justificativa de 10 a 500 caracteres.");
        return;
    }
    if (!window.confirm(
        `Confirma ${reativar ? "a reativação" : "a suspensão"} de ${dados.nome || "cooperado"}? O ato ficará registrado no histórico.`
    )) return;

    operacaoEmAndamento = true;
    atualizarFerramentas();
    const botoes = acoes.querySelectorAll("button");
    botoes.forEach(botao => { botao.disabled = true; });
    let sucesso = false;

    try {
        const referencia = doc(db, "interessados", dados.uid);
        const historico = doc(collection(referencia, "historico"));
        const lote = writeBatch(db);
        const novosDados = {
            status: proximo,
            atualizadoEm: serverTimestamp(),
            atualizadoPor: administradorAtual.uid
        };
        if (reativar) {
            novosDados.reativadoEm = serverTimestamp();
            novosDados.reativadoPor = administradorAtual.uid;
        } else {
            novosDados.suspensaoMotivo = motivo;
            novosDados.suspensoEm = serverTimestamp();
            novosDados.suspensoPor = administradorAtual.uid;
        }
        lote.update(referencia, novosDados);
        lote.set(historico, {
            statusAnterior: anterior,
            statusNovo: proximo,
            motivo,
            administradorUid: administradorAtual.uid,
            ocorridoEm: serverTimestamp()
        });
        await lote.commit();
        sucesso = true;
    } catch (erro) {
        console.error("Falha na suspensão de cooperado:", erro.code || erro.message);
        definirMensagem("Não foi possível registrar a decisão. Verifique as permissões do Firestore.");
    } finally {
        operacaoEmAndamento = false;
        atualizarFerramentas();
        botoes.forEach(botao => { botao.disabled = false; });
    }

    if (sucesso) {
        await carregarInteressados({ atualizarTotais: true });
        definirMensagem(reativar
            ? "Cooperado reativado. Justificativa registrada no histórico."
            : "Cooperado suspenso. O acesso à comunidade está bloqueado pelas regras do Firestore.");
    }
}

async function exibirHistoricoCooperado(uid, lista) {
    lista.replaceChildren();
    lista.appendChild(criarElemento("li", "", "Consultando histórico..."));
    try {
        const resultado = await getDocs(collection(db, "interessados", uid, "historico"));
        if (!lista.isConnected) return;
        const eventos = resultado.docs.map(item => item.data()).sort((a, b) =>
            (b.ocorridoEm?.toMillis?.() || 0) - (a.ocorridoEm?.toMillis?.() || 0)
        );
        lista.replaceChildren();
        if (!eventos.length) {
            lista.appendChild(criarElemento("li", "", "Nenhuma suspensão ou reativação registrada."));
            return;
        }
        eventos.forEach(evento => {
            const quando = evento.ocorridoEm?.toDate?.().toLocaleString("pt-BR") || "Data não disponível";
            const ato = evento.statusNovo === "suspenso" ? "Suspensão" : "Reativação";
            lista.appendChild(criarElemento("li", "",
                `${quando} — ${ato}: ${evento.motivo || "Sem justificativa"}`));
        });
    } catch (erro) {
        if (lista.isConnected) {
            lista.replaceChildren();
            lista.appendChild(criarElemento("li", "", "Histórico indisponível. Verifique as regras."));
        }
    }
}


// ============================================================
// 14 — VERIFICAÇÃO PROFISSIONAL
//
// ATENÇÃO:
//
// A confirmação deve ocorrer somente depois de
// consultar os registros oficiais da OAB e comprovar
// que o cadastro pertence ao profissional.
//
// O botão não consulta a OAB automaticamente.
//
// Campos gravados:
// - verificacaoProfissional
// - verificadoEm
// - verificadoPor
// ============================================================

async function confirmarVerificacao(uid, nome, acoes) {

    if (
        !acessoAutorizado ||
        !administradorAtual ||
        operacaoEmAndamento
    ) {
        return;
    }


    const confirmacao = window.confirm(
        `Você realizou a conferência profissional de ` +
        `${nome || "este interessado"} nos registros ` +
        `oficiais da OAB e confirmou a identidade ` +
        `do titular?\n\n` +
        `Selecione OK somente se a verificação ` +
        `foi efetivamente realizada.`
    );

    if (!confirmacao) return;


    operacaoEmAndamento = true;

    atualizarFerramentas();

    const botoes = acoes.querySelectorAll("button");

    botoes.forEach((botao) => {
        botao.disabled = true;
    });


    try {

        await updateDoc(
            doc(db, "interessados", uid),
            {
                verificacaoProfissional: "verificada",

                verificadoEm: serverTimestamp(),

                verificadoPor: administradorAtual.uid
            }
        );

        operacaoEmAndamento = false;

        await carregarInteressados({ atualizarTotais: true });

        definirMensagem(
            "Verificação profissional registrada com sucesso."
        );

    } catch (erro) {

        console.error(
            "Erro na verificação:",
            erro.code || erro.message
        );

        definirMensagem(
            "Não foi possível registrar a verificação profissional."
        );

    } finally {

        operacaoEmAndamento = false;

        atualizarFerramentas();

        botoes.forEach((botao) => {
            botao.disabled = false;
        });
    }
}


// ============================================================
// 15 — CONTROLE DE SELEÇÃO
// ============================================================

function atualizarSelecao() {

    const quantidade = selecionados.size;

    contadorSelecao.textContent = quantidade === 0
        ? "Nenhum selecionado"
        : quantidade === 1
            ? "1 registro selecionado"
            : `${quantidade} registros selecionados`;


    const visiveis = interessados;

    const idsVisiveis = visiveis.map(
        (item) => item.uid
    );


    selecionarTodos.checked = (
        idsVisiveis.length > 0 &&
        idsVisiveis.every(
            (uid) => selecionados.has(uid)
        )
    );


    const marcados = idsVisiveis.filter(
        (uid) => selecionados.has(uid)
    ).length;

    selecionarTodos.indeterminate = (
        marcados > 0 &&
        marcados < idsVisiveis.length
    );

    atualizarFerramentas();
}


// Selecionar ou desmarcar os itens visíveis.

selecionarTodos.addEventListener("change", () => {

    if (!acessoAutorizado || operacaoEmAndamento) {
        return;
    }

    const visiveis = interessados;

    visiveis.forEach((item) => {

        if (selecionarTodos.checked) {

            selecionados.add(item.uid);

        } else {

            selecionados.delete(item.uid);
        }
    });

    renderizarInteressados();
});


// ============================================================
// 16 — EXCLUSÃO DO REGISTRO SELECIONADO
//
// REGRAS:
//
// 1. Somente um registro por operação.
// 2. Exige confirmação explícita.
// 3. Não permite excluir o registro do próprio admin.
// 4. Exclui somente o documento do Firestore.
//
// A conta no Authentication permanece existente.
// ============================================================

async function excluirRegistroSelecionado() {

    if (
        !acessoAutorizado ||
        !administradorAtual ||
        operacaoEmAndamento
    ) {
        return;
    }


    if (selecionados.size !== 1) {

        definirMensagem(
            "Selecione exatamente um cadastro para excluir."
        );

        return;
    }


    const uid = [...selecionados][0];

    if (uid === administradorAtual.uid) {

        definirMensagem(
            "Não é permitido excluir seu próprio registro administrativo."
        );

        return;
    }


    const interessado = interessados.find(
        (item) => item.uid === uid
    );

    if (!interessado) {

        definirMensagem(
            "O registro selecionado não está disponível."
        );

        return;
    }


    // Confirmação forte: digitando a palavra EXCLUIR.

    const resposta = window.prompt(
        `Você está prestes a excluir o registro de:\n\n` +
        `${interessado.nome || "Interessado"}\n` +
        `${interessado.email || ""}\n\n` +
        `O documento será removido do Firestore.\n` +
        `A conta no Authentication permanecerá ativa.\n\n` +
        `Para confirmar, digite EXCLUIR:`
    );


    if (resposta !== "EXCLUIR") {

        definirMensagem(
            "Exclusão cancelada. Nenhum documento foi removido."
        );

        return;
    }


    operacaoEmAndamento = true;

    atualizarFerramentas();


    try {

        await deleteDoc(
            doc(db, "interessados", uid)
        );

        operacaoEmAndamento = false;

        await carregarInteressados({ atualizarTotais: true });

        definirMensagem(
            "Registro excluído do Firestore. " +
            "A conta de autenticação não foi excluída."
        );

    } catch (erro) {

        console.error(
            "Erro ao excluir registro:",
            erro.code || erro.message
        );

        definirMensagem(
            "Não foi possível excluir o registro. " +
            "Verifique suas permissões."
        );

    } finally {

        operacaoEmAndamento = false;

        atualizarFerramentas();
    }
}


// ============================================================
// 17 — EVENTOS DA INTERFACE
// ============================================================

// Navegação remota: cada página executa uma consulta limitada.
paginaAnterior.addEventListener("click", async () => {
    if (!acessoAutorizado || operacaoEmAndamento || paginaAtual <= 1) return;
    paginaAtual--;
    await carregarInteressados({ redefinir: false, atualizarTotais: false });
});
paginaProxima.addEventListener("click", async () => {
    if (!acessoAutorizado || operacaoEmAndamento || !existeProximaPagina) return;
    paginaAtual++;
    await carregarInteressados({ redefinir: false, atualizarTotais: false });
});
tamanhoPagina.addEventListener("change", () => {
    if (!acessoAutorizado || operacaoEmAndamento) return;
    void carregarInteressados();
});

// Debounce reduz consultas a cada tecla; a pesquisa cobre toda a coleção.
campoPesquisa.addEventListener("input", () => {
    if (!acessoAutorizado) return;
    clearTimeout(timerPesquisa);
    timerPesquisa = setTimeout(() => {
        if (operacaoEmAndamento) return;
        void carregarInteressados({ atualizarTotais: false });
    }, 450);
});

filtroStatus.addEventListener("change", () => {
    if (!acessoAutorizado || operacaoEmAndamento) return;
    clearTimeout(timerPesquisa);
    void carregarInteressados({ atualizarTotais: false });
});


// Limpar somente a apresentação visual.
//
// Os documentos continuam no Firestore.

btnLimpar.addEventListener("click", () => {

    if (!acessoAutorizado || operacaoEmAndamento) {
        return;
    }

    lista.replaceChildren();

    selecionados.clear();

    selecionarTodos.checked = false;

    selecionarTodos.indeterminate = false;

    atualizarSelecao();

    definirMensagem(
        "A visualização foi limpa. " +
        "Os cadastros permanecem no Firebase."
    );
});


// Recarregar os documentos.

btnRecarregar.addEventListener("click", async () => {

    if (!acessoAutorizado || operacaoEmAndamento) {
        return;
    }

    await carregarInteressados();
});


// Excluir o registro selecionado.

btnExcluir.addEventListener(
    "click",
    excluirRegistroSelecionado
);


// ============================================================
// 18 — ENCERRAR SESSÃO
// ============================================================

btnSair.addEventListener("click", async () => {

    if (!acessoAutorizado || operacaoEmAndamento) {
        return;
    }

    btnSair.disabled = true;

    try {

        await signOut(auth);

        window.location.replace("./index.html");

    } catch (erro) {

        console.error(
            "Erro ao encerrar sessão:",
            erro.code || erro.message
        );

        definirMensagem(
            "Não foi possível encerrar a sessão."
        );

        btnSair.disabled = false;
    }
});
