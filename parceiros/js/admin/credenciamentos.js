/*
 * COJURIS — Credenciamentos reais de profissionais parceiros.
 * Firestore: parceiros_credenciamentos/{id}
 * Leitura paginada e decisões administrativas autenticadas.
 * Pesquisa e ordenação textuais são locais à página exibida.
 * A segurança efetiva deve ser publicada em firestore.rules.
 */
import { iniciarNavegacaoAdmin } from "./componentes/navegacao.js";
import { auth, db, observarAdministrador } from "../core/admin-firebase.js";
import {
    collection, query, where, limit, startAfter, getDocs,
    doc, updateDoc, deleteDoc, serverTimestamp
} from "https://www.gstatic.com/firebasejs/12.4.0/firebase-firestore.js";
import { renderizarTabela } from "./componentes/tabela.js";

const colecao = collection(db, "parceiros_credenciamentos");
const TAMANHO_PAGINA = 10;
const STATUS = {
    pendente: "Pendente",
    em_analise: "Em análise",
    aprovado: "Aprovado",
    complementacao: "Complementação",
    indeferido: "Indeferido"
};
const estado = {
    usuario: null, pagina: 1, cursores: [null], proxima: false,
    registros: [], selecionado: null, carregando: false, versao: 0
};

const el = id => document.getElementById(id);
const ui = {
    ambiente: document.querySelector(".adm-estrutura"),
    acesso: el("adm-estado-acesso"),
    acessoTexto: el("adm-texto-acesso"),
    mensagem: el("adm-mensagem"),
    atualizar: el("atualizar-credenciamentos"),
    busca: el("busca-credenciamento"),
    status: el("filtro-status"),
    ordenacao: el("ordenacao"),
    limpar: el("limpar-filtros"),
    corpo: el("corpo-credenciamentos"),
    resumo: el("resumo-paginacao"),
    numero: el("pagina-atual"),
    anterior: el("pagina-anterior"),
    proxima: el("proxima-pagina"),
    detalhes: el("detalhes-credenciamento"),
    fechar: el("fechar-detalhes")
};

function informar(texto) {
    ui.mensagem.textContent = texto;
}
function emOperacao(ocupado) {
    estado.carregando = ocupado;
    [ui.atualizar, ui.status, ui.ordenacao, ui.busca, ui.limpar].forEach(
        elemento => elemento.disabled = ocupado
    );
    ui.anterior.disabled = ocupado || estado.pagina <= 1;
    ui.proxima.disabled = ocupado || !estado.proxima;
    ["adm-aprovar", "adm-analisar", "adm-complementar",
     "adm-indeferir", "adm-excluir"].forEach(id => {
        el(id).disabled = ocupado;
    });
}
function bloquear(motivo) {
    estado.versao++;
    estado.usuario = null;
    estado.selecionado = null;
    estado.registros = [];
    estado.proxima = false;
    ui.ambiente.hidden = true;
    ui.acesso.hidden = false;
    ui.acessoTexto.textContent = motivo;
    ui.detalhes.hidden = true;
}
function iniciarSessao(usuario) {
    estado.usuario = usuario;
    ui.acesso.hidden = true;
    ui.ambiente.hidden = false;
    ui.atualizar.disabled = false;
    reiniciarPaginacao();
    void carregar();
}
function reiniciarPaginacao() {
    estado.pagina = 1;
    estado.cursores = [null];
    estado.proxima = false;
    estado.selecionado = null;
    ui.detalhes.hidden = true;
}

function converterData(dados) {
    if (dados.recebidoEm?.toDate) {
        const data = dados.recebidoEm.toDate();
        const ano = data.getFullYear();
        const mes = String(data.getMonth() + 1).padStart(2, "0");
        const dia = String(data.getDate()).padStart(2, "0");
        return `${ano}-${mes}-${dia}`;
    }
    return typeof dados.data === "string" ? dados.data : "";
}

async function carregar() {
    if (!estado.usuario || estado.carregando) return;
    const atual = ++estado.versao;
    const uidAdmin = estado.usuario.uid;
    emOperacao(true);
    informar("Consultando credenciamentos no Firestore...");
    try {
        const restricoes = [];
        if (ui.status.value !== "todos") {
            restricoes.push(where("status", "==", ui.status.value));
        }
        if (estado.pagina > 1 && estado.cursores[estado.pagina - 1]) {
            restricoes.push(startAfter(estado.cursores[estado.pagina - 1]));
        }
        restricoes.push(limit(TAMANHO_PAGINA + 1));
        const resultado = await getDocs(query(colecao, ...restricoes));
        if (atual !== estado.versao ||
            auth.currentUser?.uid !== uidAdmin || !estado.usuario) return;

        estado.proxima = resultado.docs.length > TAMANHO_PAGINA;
        const docsPagina = resultado.docs.slice(0, TAMANHO_PAGINA);
        estado.registros = docsPagina.map(documento => {
            const dados = documento.data();
            return {
                id: documento.id,
                nome: dados.nome || "Não informado",
                especialidade: dados.especialidade || "Não informada",
                localidade: dados.localidade || "Não informada",
                registro: dados.registro || "Não informado",
                data: converterData(dados),
                status: dados.status || "pendente"
            };
        });
        if (estado.proxima && docsPagina.length) {
            estado.cursores[estado.pagina] = docsPagina[docsPagina.length - 1];
        } else {
            estado.cursores.length = estado.pagina;
        }
        estado.selecionado = null;
        ui.detalhes.hidden = true;
        renderizar();
        informar("Consulta concluída. Operações sujeitas às permissões do Firestore.");
    } catch (erro) {
        console.error("Credenciamentos: falha de leitura:", erro.code || erro.message);
        estado.registros = [];
        estado.proxima = false;
        renderizar();
        informar(erro.code === "permission-denied"
            ? "Acesso negado pelo Firestore. Publique as regras específicas para parceiros."
            : erro.code === "failed-precondition"
                ? "Índice exigido pela consulta. Confira o link exibido pelo Firebase no console."
                : "Não foi possível consultar o Firestore. Verifique a conexão e as regras.");
    } finally {
        if (atual === estado.versao) {
            emOperacao(false);
            renderizarNavegacao();
        }
    }
}

function filtrarPagina() {
    const termo = ui.busca.value.trim().toLocaleLowerCase("pt-BR");
    let registros = estado.registros.filter(registro => {
        return [registro.nome, registro.especialidade, registro.localidade]
            .some(valor => String(valor).toLocaleLowerCase("pt-BR").includes(termo));
    });
    if (ui.ordenacao.value === "nome") {
        registros = [...registros].sort((a, b) => a.nome.localeCompare(b.nome, "pt-BR"));
    } else {
        registros = [...registros].sort((a, b) => {
            const comparacao = String(a.data).localeCompare(String(b.data));
            return ui.ordenacao.value === "antigos" ? comparacao : -comparacao;
        });
    }
    return registros;
}

function renderizarNavegacao() {
    ui.resumo.textContent = `Página ${estado.pagina} · ${estado.registros.length} registro(s) carregado(s) · busca nesta página`;
    ui.numero.textContent = `Página ${estado.pagina}`;
    ui.anterior.disabled = estado.carregando || estado.pagina <= 1;
    ui.proxima.disabled = estado.carregando || !estado.proxima;
}
function renderizar() {
    renderizarTabela({
        corpo: ui.corpo,
        registros: filtrarPagina(),
        rotulosStatus: STATUS,
        aoSelecionar: abrirDetalhes
    });
    renderizarNavegacao();
}
function preencher(id, valor) {
    el(id).textContent = String(valor ?? "—");
}
function abrirDetalhes(registro) {
    estado.selecionado = registro;
    preencher("detalhe-nome", registro.nome);
    preencher("detalhe-area", registro.especialidade);
    preencher("detalhe-localidade", registro.localidade);
    preencher("detalhe-registro", registro.registro);
    preencher("detalhe-data", registro.data ? registro.data.split("-").reverse().join("/") : "—");
    preencher("detalhe-status", STATUS[registro.status] || "Não definido");

    const pendente = ["pendente", "em_analise", "complementacao"].includes(registro.status);
    el("adm-aprovar").hidden = !pendente;
    el("adm-indeferir").hidden = !pendente;
    el("adm-analisar").hidden = registro.status !== "pendente";
    el("adm-complementar").hidden = !["pendente", "em_analise"].includes(registro.status);
    ui.detalhes.hidden = false;
    ui.detalhes.scrollIntoView({ behavior: "auto", block: "start" });
    ui.detalhes.focus({ preventScroll: true });
}

async function alterarStatus(status) {
    const registro = estado.selecionado;
    if (!registro || !estado.usuario || estado.carregando) return;
    if (!["pendente", "em_analise", "complementacao"].includes(registro.status)) return;
    if (!window.confirm(`Confirmar alteração de ${registro.nome} para "${STATUS[status]}"?`)) return;
    emOperacao(true);
    try {
        await updateDoc(doc(colecao, registro.id), {
            status,
            atualizadoEm: serverTimestamp(),
            atualizadoPor: estado.usuario.uid
        });
        informar(`Credenciamento atualizado para ${STATUS[status]}.`);
    } catch (erro) {
        console.error("Falha na decisão:", erro.code || erro.message);
        informar("Não foi possível registrar a decisão. Confira as permissões do Firestore.");
    } finally {
        emOperacao(false);
        reiniciarPaginacao();
        await carregar();
    }
}

async function excluir() {
    const registro = estado.selecionado;
    if (!registro || !estado.usuario || estado.carregando) return;
    const confirmacao = window.prompt(
        `Excluir definitivamente o credenciamento de ${registro.nome}?\n\n` +
        "Esta operação remove somente o registro no Firestore.\n" +
        "Para confirmar, digite EXCLUIR:"
    );
    if (confirmacao !== "EXCLUIR") return;
    emOperacao(true);
    try {
        await deleteDoc(doc(colecao, registro.id));
        informar("Registro de credenciamento excluído do Firestore.");
    } catch (erro) {
        console.error("Falha na exclusão:", erro.code || erro.message);
        informar("Não foi possível excluir. Verifique as permissões do Firestore.");
    } finally {
        emOperacao(false);
        reiniciarPaginacao();
        await carregar();
    }
}

function iniciar() {
    iniciarNavegacaoAdmin();
    ui.busca.addEventListener("input", renderizar);
    ui.ordenacao.addEventListener("change", renderizar);
    ui.status.addEventListener("change", () => {
        if (estado.carregando) return;
        reiniciarPaginacao();
        void carregar();
    });
    ui.limpar.addEventListener("click", () => {
        ui.busca.value = "";
        ui.ordenacao.value = "recentes";
        ui.status.value = "todos";
        reiniciarPaginacao();
        void carregar();
    });
    ui.atualizar.addEventListener("click", () => {
        reiniciarPaginacao();
        void carregar();
    });
    ui.anterior.addEventListener("click", () => {
        if (estado.carregando || estado.pagina <= 1) return;
        estado.pagina--;
        void carregar();
    });
    ui.proxima.addEventListener("click", () => {
        if (estado.carregando || !estado.proxima) return;
        estado.pagina++;
        void carregar();
    });
    ui.fechar.addEventListener("click", () => {
        ui.detalhes.hidden = true;
        estado.selecionado = null;
    });
    [
        ["adm-aprovar", "aprovado"],
        ["adm-analisar", "em_analise"],
        ["adm-complementar", "complementacao"],
        ["adm-indeferir", "indeferido"]
    ].forEach(([id, status]) =>
        el(id).addEventListener("click", () => void alterarStatus(status))
    );
    el("adm-excluir").addEventListener("click", () => void excluir());

    observarAdministrador({
        autorizado: iniciarSessao,
        bloqueado: bloquear
    });
}

if (document.readyState === "loading") {
    document.addEventListener("DOMContentLoaded", iniciar, { once: true });
} else {
    iniciar();
}
